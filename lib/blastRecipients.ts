import { inArray, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { users } from '@/lib/schema'
import { contactUnsubscribeToken } from '@/lib/unsubscribe'

export interface BlastRecipient {
  email: string
  displayName: string | null
  unsubscribeToken: string
}

/**
 * Addresses that have bounced or marked an email as spam, lowercased. A soft bounce doesn't unsubscribe
 * anyone, so without this a full inbox or a dead imported address gets every later blast too, and a high
 * bounce rate pushes all our email towards spam folders.
 */
export async function undeliverable(emails: string[]): Promise<Set<string>> {
  if (emails.length === 0) return new Set()
  const list = sql.join(emails.map(e => sql`${e.toLowerCase()}`), sql`, `)
  const res = await db.execute<{ email: string }>(sql`
    select lower(email) as email from email_blast_recipients
      where status in ('bounced', 'complained') and lower(email) in (${list})
    union
    select lower(recipient) from email_events
      where event in ('bounced', 'complained') and lower(recipient) in (${list})
  `)
  return new Set(res.rows.map(r => r.email))
}

// A blast landing a day after an automatic email (trial reminder, upgrade nudge…) reads as two emails in a row
const AUTO_EMAIL_GAP_DAYS = 3

/**
 * Addresses that got an automatic email in the last few days, lowercased. Lifecycle emails logged per
 * send live in email_events; the older ones only keep their last send time on the user.
 */
export async function recentlyAutoEmailed(emails: string[]): Promise<Set<string>> {
  if (emails.length === 0) return new Set()
  const list = sql.join(emails.map(e => sql`${e.toLowerCase()}`), sql`, `)
  // The database's own clock: these columns have no time zone, so a JS Date would be read as local time
  const since = sql`now() - make_interval(days => ${AUTO_EMAIL_GAP_DAYS})`
  const res = await db.execute<{ email: string }>(sql`
    select lower(recipient) as email from email_events
      where event = 'sent' and created_at > ${since} and lower(recipient) in (${list})
    union
    select lower(email) from users
      where lower(email) in (${list}) and greatest(
        welcome_email_sent_at, trial_reminder_sent_at, re_engagement_sent_at,
        inactivity_reminder_sent_at, upgrade_nudge_sent_at, checkout_reminder_sent_at
      ) > ${since}
  `)
  return new Set(res.rows.map(r => r.email))
}

/** Everyone a blast must skip: dead or complaining addresses, and anyone just emailed automatically. */
export async function blastExclusions(emails: string[]): Promise<Set<string>> {
  const [bad, recent] = await Promise.all([undeliverable(emails), recentlyAutoEmailed(emails)])
  return new Set([...bad, ...recent])
}

/** Drops recipients a blast must skip (see blastExclusions). */
export async function withoutExcluded<T extends { email: string }>(recipients: T[]): Promise<T[]> {
  const skip = await blastExclusions(recipients.map(r => r.email))
  return skip.size ? recipients.filter(r => !skip.has(r.email.toLowerCase())) : recipients
}

/** People in a Resend audience who can be emailed: still subscribed there, not opted out in their account, and not excluded (see blastExclusions). */
export async function audienceRecipients(audienceId: string): Promise<BlastRecipient[]> {
  const res = await fetch(`https://api.resend.com/audiences/${audienceId}/contacts`, {
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`Resend API ${res.status}`)
  const body = await res.json() as { data?: { email: string; first_name: string | null; unsubscribed: boolean }[] }
  const contacts = (body.data ?? []).filter(c => !c.unsubscribed)
  if (contacts.length === 0) return []

  const accounts = await db.select({ email: users.email, emailSubscribed: users.emailSubscribed })
    .from(users).where(inArray(users.email, contacts.map(c => c.email.toLowerCase())))
  const optedOut = new Set(accounts.filter(a => !a.emailSubscribed).map(a => a.email))
  const bad = await blastExclusions(contacts.map(c => c.email))
  return contacts
    .filter(c => !optedOut.has(c.email.toLowerCase()) && !bad.has(c.email.toLowerCase()))
    .map(c => ({ email: c.email, displayName: c.first_name || null, unsubscribeToken: contactUnsubscribeToken(c.email, audienceId) }))
}

/**
 * Who in a queued blast can still be emailed, keyed by address. Someone may unsubscribe or delete their
 * account while waiting in the queue; anyone missing from the result must not be sent to.
 */
export async function sendableRecipients(
  blast: { audience: string | null; segmentConditions: string | null },
  emails: string[],
): Promise<Map<string, BlastRecipient>> {
  if (emails.length === 0) return new Map()
  if (blast.audience === 'resend_audience') {
    const { audienceId } = JSON.parse(blast.segmentConditions ?? '{}') as { audienceId?: string }
    if (!audienceId) return new Map()
    const wanted = new Set(emails)
    return new Map((await audienceRecipients(audienceId)).filter(r => wanted.has(r.email)).map(r => [r.email, r]))
  }
  const rows = await db
    .select({ email: users.email, displayName: users.displayName, unsubscribeToken: users.unsubscribeToken, emailSubscribed: users.emailSubscribed })
    .from(users).where(inArray(users.email, emails))
  const bad = await blastExclusions(emails)
  return new Map(rows.flatMap(u => u.emailSubscribed && u.unsubscribeToken && !bad.has(u.email.toLowerCase())
    ? [[u.email, { email: u.email, displayName: u.displayName || null, unsubscribeToken: u.unsubscribeToken }] as const]
    : []))
}
