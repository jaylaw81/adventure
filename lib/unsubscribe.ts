import { createHmac, timingSafeEqual } from 'crypto'
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { users } from '@/lib/schema'

// Unsubscribe links. Accounts use their own random token. People in a Resend audience may not have an
// account, so their links carry the address and audience, signed so nobody can unsubscribe someone else.

const sign = (payload: string) =>
  createHmac('sha256', process.env.NEXTAUTH_SECRET!).update(`unsubscribe:${payload}`).digest('base64url')

export function contactUnsubscribeToken(email: string, audienceId: string): string {
  const payload = Buffer.from(JSON.stringify([email, audienceId])).toString('base64url')
  return `c.${payload}.${sign(payload)}`
}

function readContactToken(token: string): { email: string; audienceId: string } | null {
  const [prefix, payload, signature] = token.split('.')
  if (prefix !== 'c' || !payload || !signature) return null
  const expected = Buffer.from(sign(payload))
  const given = Buffer.from(signature)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
  const [email, audienceId] = JSON.parse(Buffer.from(payload, 'base64url').toString()) as [string, string]
  return { email, audienceId }
}

export async function unsubscribe(token: string): Promise<'done' | 'already' | 'unknown' | 'failed'> {
  const contact = readContactToken(token)
  if (contact) {
    const res = await fetch(
      `https://api.resend.com/audiences/${encodeURIComponent(contact.audienceId)}/contacts/${encodeURIComponent(contact.email)}`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ unsubscribed: true }),
      },
    )
    // 404: no longer in that audience, so there's nothing left to unsubscribe from
    if (!res.ok && res.status !== 404) {
      console.error('Could not unsubscribe an audience contact:', res.status)
      return 'failed'
    }
    await db.update(users).set({ emailSubscribed: false }).where(eq(users.email, contact.email.toLowerCase()))
    return 'done'
  }

  const [user] = await db.select({ emailSubscribed: users.emailSubscribed }).from(users).where(eq(users.unsubscribeToken, token))
  if (!user) return 'unknown'
  if (!user.emailSubscribed) return 'already'
  await db.update(users).set({ emailSubscribed: false }).where(eq(users.unsubscribeToken, token))
  return 'done'
}
