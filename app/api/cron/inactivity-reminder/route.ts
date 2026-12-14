import { NextResponse } from 'next/server'
import { and, eq, gte, isNull, lt, lte, ne, notInArray, or, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { users } from '@/lib/schema'
import { emailGap, isQuotaError, sendInactivityReminderEmail } from '@/lib/email'
import { withCronLog } from '@/lib/cronJobs'

export const maxDuration = 120

const INACTIVITY_DAYS = 10      // account must be inactive for this long
const COOLDOWN_DAYS = 7         // minimum gap between emails to the same user
const MAX_REMINDERS = 3         // then stop, until they come back and go quiet again
// Weekly emails starting on day 10 reach a fourth on day 31, so stopping there caps them at three without a counter
const STOP_AFTER_DAYS = INACTIVITY_DAYS + MAX_REMINDERS * COOLDOWN_DAYS


async function handler(req: Request) {
  const authHeader = req.headers.get('authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const now = new Date()
  const inactiveCutoff = new Date(now.getTime() - INACTIVITY_DAYS * 86_400_000)
  const cooldownCutoff  = new Date(now.getTime() - COOLDOWN_DAYS  * 86_400_000)

  const stopCutoff = new Date(now.getTime() - STOP_AFTER_DAYS * 86_400_000)

  // Candidates: signed up 10+ days ago, no story yet, not subscribed, inactive 10+ days,
  // but not so long that they've had all their reminders, and not emailed in the last 7 days.
  const candidates = await db
    .select({
      email: users.email,
      displayName: users.displayName,
      unsubscribeToken: users.unsubscribeToken,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(and(
      eq(users.emailSubscribed, true),
      eq(users.status, 'active'),
      ne(users.tier, 'organization'),
      eq(users.grandfathered, false),
      // "Ready to start your story?" only makes sense without one; the re-engagement email covers the rest
      sql`not exists (select 1 from adventures a where a.user_email = ${users.email})`,
      sql`not exists (select 1 from organization_members m where m.user_email = ${users.email})`,
      // No current subscription, including one that's paused or behind on payment
      or(
        isNull(users.subscriptionStatus),
        notInArray(users.subscriptionStatus, ['active', 'trialing', 'past_due', 'paused']),
      ),
      // Account created 10+ days ago
      lte(users.createdAt, inactiveCutoff),
      // Neither signed in nor seen on the site for 10+ days (people stay signed in for weeks)
      or(isNull(users.lastLoginAt), lt(users.lastLoginAt, inactiveCutoff)),
      or(isNull(users.lastSeenAt), lt(users.lastSeenAt, inactiveCutoff)),
      // Active at some point since the stop date, so they haven't had every reminder yet
      or(gte(users.createdAt, stopCutoff), gte(users.lastLoginAt, stopCutoff), gte(users.lastSeenAt, stopCutoff)),
      // Haven't been emailed within the cooldown window
      or(
        isNull(users.inactivityReminderSentAt),
        lt(users.inactivityReminderSentAt, cooldownCutoff),
      ),
    ))
    .limit(50)

  if (candidates.length === 0) {
    return NextResponse.json({ skipped: 'No candidates' })
  }

  let sent = 0
  let failed = 0

  for (const u of candidates) {
    if (!u.unsubscribeToken) continue
    const daysSinceSignup = Math.floor((now.getTime() - u.createdAt.getTime()) / 86_400_000)
    try {
      await sendInactivityReminderEmail({
        to: u.email,
        displayName: u.displayName || null,
        unsubscribeToken: u.unsubscribeToken,
        daysSinceSignup,
      })
      await db
        .update(users)
        .set({ inactivityReminderSentAt: now })
        .where(eq(users.email, u.email))
      sent++
      await emailGap()
    } catch (err) {
      console.error(`Inactivity reminder failed for ${u.email}:`, err)
      failed++
      if (isQuotaError(err)) break
    }
  }


  return NextResponse.json({ sent, failed })
}

export const GET = withCronLog('inactivity-reminder', handler)
