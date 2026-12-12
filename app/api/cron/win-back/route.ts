import { NextResponse } from 'next/server'
import { and, eq, isNull, ne, or, lt, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { users } from '@/lib/schema'
import { sendWinBackEmail, isQuotaError } from '@/lib/email'
import { withCronLog } from '@/lib/cronJobs'

export const maxDuration = 60

// Only people whose trial ended while editing was subscribers-only. Later signups keep
// their first story editable from day one, so they never need this email.
const LOCKED_OUT_BEFORE = new Date('2026-12-11T00:00:00Z')
const MIN_WORDS = 200     // same bar as the upgrade nudge: real writing, not template placeholders
const NUDGE_GAP_DAYS = 14 // don't land right on top of the upgrade nudge
const BATCH_SIZE = 40     // drains the backlog over a couple of days within Resend limits

// One-time campaign: once every eligible user has had it, this finds no one and does nothing.
async function handler(req: Request) {
  const authHeader = req.headers.get('authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const now = new Date()
  const nudgeCutoff = new Date(now.getTime() - NUDGE_GAP_DAYS * 86_400_000)

  // The free story is the user's oldest one; the email links straight to it
  const firstStoryId = sql`(select a.id from adventures a where a.user_email = ${users.email} order by a.created_at asc limit 1)`

  const candidates = await db
    .select({
      email: users.email,
      displayName: users.displayName,
      unsubscribeToken: users.unsubscribeToken,
      storyId: sql<string>`${firstStoryId}`,
      storyTitle: sql<string>`(select a.title from adventures a where a.user_email = ${users.email} order by a.created_at asc limit 1)`,
    })
    .from(users)
    .where(and(
      lt(users.createdAt, LOCKED_OUT_BEFORE),
      eq(users.emailSubscribed, true),
      eq(users.status, 'active'),
      ne(users.tier, 'organization'),
      eq(users.grandfathered, false),
      isNull(users.subscriptionStatus),
      or(isNull(users.trialEndsAt), lt(users.trialEndsAt, now)),
      or(isNull(users.gracePeriodEndsAt), lt(users.gracePeriodEndsAt, now)),
      or(isNull(users.upgradeNudgeSentAt), lt(users.upgradeNudgeSentAt, nudgeCutoff)),
      sql`(
        select coalesce(sum(array_length(regexp_split_to_array(trim(n.content), '\s+'), 1)), 0)
        from nodes n where n.adventure_id = ${firstStoryId} and trim(n.content) <> ''
      ) >= ${MIN_WORDS}`,
      sql`not exists (select 1 from email_events e where e.recipient = ${users.email} and e.email_type = 'win_back')`,
      sql`not exists (select 1 from organization_members m where m.user_email = ${users.email})`,
    ))
    .limit(BATCH_SIZE)

  let sent = 0
  let failed = 0

  for (const u of candidates) {
    if (!u.unsubscribeToken || !u.storyId) continue
    try {
      // sendWinBackEmail records a 'win_back' email event, which is what prevents a second send
      await sendWinBackEmail({
        to: u.email,
        displayName: u.displayName || null,
        storyTitle: u.storyTitle || 'Your story',
        storyId: u.storyId,
        unsubscribeToken: u.unsubscribeToken,
      })
      sent++
      await new Promise(r => setTimeout(r, 600)) // stay under Resend's per-second rate limit
    } catch (err) {
      console.error(`Win-back failed for ${u.email}:`, err)
      failed++
      if (isQuotaError(err)) break
    }
  }

  return NextResponse.json({ sent, failed })
}

export const GET = withCronLog('win-back', handler)
