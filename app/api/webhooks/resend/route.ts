import { NextRequest, NextResponse } from 'next/server'
import { Webhook } from 'svix'
import { eq, inArray, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { emailBlastRecipients, users } from '@/lib/schema'

const TRACKED_EVENTS: Record<string, string> = {
  'email.delivered': 'delivered',
  'email.opened': 'opened',
  'email.clicked': 'clicked',
  'email.bounced': 'bounced',
  'email.complained': 'complained',
}

// Configure this URL in your Resend dashboard:
// Dashboard → Webhooks → Add endpoint → https://yourdomain.com/api/webhooks/resend
// Select events: email.delivered, email.bounced, email.complained, email.opened, email.clicked
// (opens and clicks also need tracking turned on for the sending domain in Resend)
//
// Copy the signing secret from Resend and set RESEND_WEBHOOK_SECRET in your env vars.
// Without it the endpoint accepts all requests unauthenticated.

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const body = await req.text()

  const secret = process.env.RESEND_WEBHOOK_SECRET
  if (secret) {
    const wh = new Webhook(secret)
    try {
      wh.verify(body, {
        'svix-id': req.headers.get('svix-id') ?? '',
        'svix-timestamp': req.headers.get('svix-timestamp') ?? '',
        'svix-signature': req.headers.get('svix-signature') ?? '',
      })
    } catch {
      return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
    }
  }

  let payload: { type: string; data: { email_id: string; to?: string[]; bounce?: { type?: string } } }
  try {
    payload = JSON.parse(body)
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const { type, data } = payload
  if (!data?.email_id) {
    return NextResponse.json({ ok: true }) // ignore unrecognised events
  }

  if (type === 'email.delivered') {
    await db
      .update(emailBlastRecipients)
      .set({ status: 'delivered', deliveredAt: new Date() })
      .where(eq(emailBlastRecipients.resendId, data.email_id))
  } else if (type === 'email.bounced') {
    await db
      .update(emailBlastRecipients)
      .set({ status: 'bounced' })
      .where(eq(emailBlastRecipients.resendId, data.email_id))
  } else if (type === 'email.complained') {
    await db
      .update(emailBlastRecipients)
      .set({ status: 'complained' })
      .where(eq(emailBlastRecipients.resendId, data.email_id))
  }

  // A spam complaint or a dead address ends all optional email, whichever email caused it.
  // Needed ones, like password resets, don't check this setting.
  if (type === 'email.complained' || (type === 'email.bounced' && data.bounce?.type === 'Permanent')) {
    const to = (data.to ?? []).map(e => e.toLowerCase())
    if (to.length > 0) await db.update(users).set({ emailSubscribed: false }).where(inArray(users.email, to))
  }

  // Lifecycle emails: copy the type and recipient from the row written when the email was sent.
  // Other emails have no 'sent' row, so this inserts nothing for them.
  const tracked = TRACKED_EVENTS[type]
  if (tracked) {
    await db.execute(sql`
      insert into email_events (id, resend_id, email_type, recipient, event)
      select gen_random_uuid(), resend_id, email_type, recipient, ${tracked}
      from email_events where resend_id = ${data.email_id} and event = 'sent'
      on conflict (resend_id, event) do nothing
    `)
  }

  return NextResponse.json({ ok: true })
}
