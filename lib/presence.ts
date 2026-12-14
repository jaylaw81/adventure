import { and, eq, isNull, lt, or } from 'drizzle-orm'
import { db } from '@/lib/db'
import { users } from '@/lib/schema'

// Signed-in pages check in every 2 minutes while visible, so 5 minutes allows for one missed check
export const ONLINE_MS = 5 * 60_000
const MIN_GAP_MS = 60_000 // several open tabs still cost at most one write a minute

/** Records that a signed-in user is on the site, for Admin → Users and the inactivity email. Never throws. */
export async function touchLastSeen(email: string): Promise<void> {
  const now = new Date()
  try {
    await db.update(users).set({ lastSeenAt: now }).where(and(
      eq(users.email, email),
      or(isNull(users.lastSeenAt), lt(users.lastSeenAt, new Date(now.getTime() - MIN_GAP_MS))),
    ))
  } catch (err) {
    console.error('Could not update last seen:', err)
  }
}
