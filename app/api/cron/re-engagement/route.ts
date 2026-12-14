import { NextResponse } from 'next/server'
import { and, eq, exists, gte, isNull, lt, ne, notExists, or, sql } from 'drizzle-orm'
import { inArray } from 'drizzle-orm'
import { db } from '@/lib/db'
import { users, adventures } from '@/lib/schema'
import { emailGap, isQuotaError, sendReEngagementEmail } from '@/lib/email'
import { withCronLog } from '@/lib/cronJobs'

export const maxDuration = 120

const QUIET_DAYS = 30    // no story edited for this long
const MAX_REMINDERS = 3
// Runs every Monday, so three weeks of eligibility means at most three emails until they edit a story again
const STOP_AFTER_DAYS = QUIET_DAYS + MAX_REMINDERS * 7
const PER_USER_COOLDOWN_DAYS = 6 // under a week, so a run starting seconds earlier than last Monday's isn't skipped

async function handler(req: Request) {
  const authHeader = req.headers.get('authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const now = new Date()
  const perUserCutoff = new Date(now.getTime() - PER_USER_COOLDOWN_DAYS * 86_400_000)
  const quietCutoff = new Date(now.getTime() - QUIET_DAYS * 86_400_000)
  const stopCutoff = new Date(now.getTime() - STOP_AFTER_DAYS * 86_400_000)

  // Users whose most recently edited story was last touched 30 to 51 days ago
  const candidates = await db
    .select({
      email: users.email,
      displayName: users.displayName,
      unsubscribeToken: users.unsubscribeToken,
    })
    .from(users)
    .where(and(
      eq(users.emailSubscribed, true),
      eq(users.status, 'active'),
      ne(users.tier, 'organization'),
      or(
        isNull(users.reEngagementSentAt),
        lt(users.reEngagementSentAt, perUserCutoff),
      ),
      sql`not exists (select 1 from organization_members m where m.user_email = ${users.email})`,
      // Edited a story recently enough that they haven't had every reminder yet
      exists(
        db.select({ x: adventures.id })
          .from(adventures)
          .where(and(
            eq(adventures.userEmail, users.email),
            gte(adventures.updatedAt, stopCutoff),
          ))
      ),
      // But not in the last 30 days
      notExists(
        db.select({ x: adventures.id })
          .from(adventures)
          .where(and(
            eq(adventures.userEmail, users.email),
            gte(adventures.updatedAt, quietCutoff),
          ))
      ),
    ))
    .limit(50)

  if (candidates.length === 0) {
    return NextResponse.json({ skipped: 'No candidates' })
  }

  // Get story counts for all candidates in one query
  const emails = candidates.map(u => u.email)
  const storyCounts = await db
    .select({
      userEmail: adventures.userEmail,
      count: sql<number>`count(*)::int`,
    })
    .from(adventures)
    .where(inArray(adventures.userEmail, emails))
    .groupBy(adventures.userEmail)

  const storyCountMap = new Map(storyCounts.map(r => [r.userEmail, r.count]))

  let sent = 0
  let failed = 0

  for (const u of candidates) {
    if (!u.unsubscribeToken) continue
    const storyCount = storyCountMap.get(u.email) ?? 1
    try {
      await sendReEngagementEmail({
        to: u.email,
        displayName: u.displayName || null,
        storyCount,
        unsubscribeToken: u.unsubscribeToken,
      })
      await db
        .update(users)
        .set({ reEngagementSentAt: now })
        .where(eq(users.email, u.email))
      sent++
      await emailGap()
    } catch (err) {
      console.error(`Re-engagement email failed for ${u.email}:`, err)
      failed++
      if (isQuotaError(err)) break
    }
  }


  return NextResponse.json({ sent, failed })
}


export const GET = withCronLog('re-engagement', handler)
