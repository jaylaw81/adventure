import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { and, eq, gte, inArray, ne, sql } from 'drizzle-orm'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { emailBlasts, emailBlastRecipients } from '@/lib/schema'
import { sendEmailBlast, isQuotaError } from '@/lib/email'
import { sendableRecipients } from '@/lib/blastRecipients'

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ blastId: string }> }
) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.isAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const siteUrl = process.env.NEXTAUTH_URL ?? ''
  if (siteUrl.includes('localhost') || siteUrl.includes('127.0.0.1')) {
    return NextResponse.json({ error: 'Email blasts are disabled on localhost' }, { status: 403 })
  }

  const { blastId } = await params

  const [original] = await db.select().from(emailBlasts).where(eq(emailBlasts.id, blastId))
  if (!original) return NextResponse.json({ error: 'Blast not found' }, { status: 404 })

  const allQueued = await db
    .select({ id: emailBlastRecipients.id, email: emailBlastRecipients.email })
    .from(emailBlastRecipients)
    .where(and(eq(emailBlastRecipients.blastId, blastId), eq(emailBlastRecipients.status, 'queued')))

  // Leave out anyone who unsubscribed while waiting in the queue
  let userMap: Awaited<ReturnType<typeof sendableRecipients>>
  try {
    userMap = await sendableRecipients(original, allQueued.map(r => r.email))
  } catch {
    return NextResponse.json({ error: 'Failed to fetch Resend audience contacts' }, { status: 502 })
  }
  const optedOut = allQueued.filter(r => !userMap.has(r.email))
  if (optedOut.length > 0) {
    await db.update(emailBlastRecipients).set({ status: 'skipped', error: 'No longer subscribed' })
      .where(inArray(emailBlastRecipients.id, optedOut.map(r => r.id)))
  }
  const queued = allQueued.filter(r => userMap.has(r.email))

  if (queued.length === 0) {
    return NextResponse.json({ error: 'No queued recipients for this blast' }, { status: 400 })
  }

  // Check remaining daily quota
  const DAILY_LIMIT = parseInt(process.env.RESEND_DAILY_LIMIT ?? '0', 10)
  const dayStart = new Date(new Date().setHours(0, 0, 0, 0))
  let canSend = queued.length

  if (DAILY_LIMIT > 0) {
    const [{ sentToday }] = await db
      .select({ sentToday: sql<number>`count(*)::int` })
      .from(emailBlastRecipients)
      .where(and(
        gte(emailBlastRecipients.sentAt, dayStart),
        ne(emailBlastRecipients.status, 'failed'),
        ne(emailBlastRecipients.status, 'queued'),
        ne(emailBlastRecipients.status, 'skipped'),
      ))
    const remaining = Math.max(0, DAILY_LIMIT - sentToday)
    if (remaining === 0) {
      return NextResponse.json({ error: 'Daily send limit reached. The queued recipients will be sent automatically after midnight.' }, { status: 429 })
    }
    canSend = Math.min(queued.length, remaining)
  }

  const toSend = queued.slice(0, canSend)
  const stillQueued = queued.slice(canSend)

  const BATCH_SIZE = 4
  const BATCH_DELAY_MS = 1100
  let successCount = 0
  let failCount = 0

  for (let i = 0; i < toSend.length; i += BATCH_SIZE) {
    const batch = toSend.slice(i, i + BATCH_SIZE)
    const results = await Promise.allSettled(
      batch.map(r => {
        const u = userMap.get(r.email)!
        return sendEmailBlast({
          to: r.email,
          displayName: u.displayName,
          subject: original.subject,
          bodyHtml: original.bodyHtml,
          unsubscribeToken: u.unsubscribeToken,
        })
      })
    )

    for (let j = 0; j < batch.length; j++) {
      const r = results[j]
      const row = batch[j]
      const quota = r.status === 'rejected' && isQuotaError(r.reason)
      await db
        .update(emailBlastRecipients)
        .set({
          status: r.status === 'fulfilled' ? 'sent' : quota ? 'queued' : 'failed',
          resendId: r.status === 'fulfilled' ? r.value : null,
          error: r.status === 'rejected' && !quota ? String(r.reason) : null,
          sentAt: new Date(),
        })
        .where(eq(emailBlastRecipients.id, row.id))

      if (r.status === 'fulfilled') successCount++
      else if (!quota) failCount++
    }

    if (i + BATCH_SIZE < toSend.length) {
      await new Promise(resolve => setTimeout(resolve, BATCH_DELAY_MS))
    }
  }

  // Increment blast's recipientCount by newly sent
  await db
    .update(emailBlasts)
    .set({ recipientCount: sql`${emailBlasts.recipientCount} + ${successCount}` })
    .where(eq(emailBlasts.id, blastId))

  return NextResponse.json({
    sent: successCount,
    failed: failCount,
    stillQueued: stillQueued.length,
  })
}
