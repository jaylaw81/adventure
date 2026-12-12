import { NextResponse } from 'next/server'
import { and, eq, isNotNull, ne, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { users } from '@/lib/schema'
import { stripe } from '@/lib/stripe'
import { getPricingConfig } from '@/lib/pricing'
import { sendWeeklyToMonthlyEmail, isQuotaError } from '@/lib/email'
import { withCronLog } from '@/lib/cronJobs'

export const maxDuration = 60

const MIN_PAID_WEEKS = 3 // after the third weekly charge they've seen what weekly really costs
const BATCH_SIZE = 25

// Once per weekly subscriber: show what they've paid against the monthly price.
async function handler(req: Request) {
  const authHeader = req.headers.get('authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const pricing = await getPricingConfig()
  const monthly = pricing.intervals.find(i => i.interval === 'month' && i.enabled)
  if (!monthly) return NextResponse.json({ sent: 0, skipped: 'monthly plan disabled' })

  const candidates = await db
    .select({
      email: users.email,
      displayName: users.displayName,
      unsubscribeToken: users.unsubscribeToken,
      stripeSubscriptionId: users.stripeSubscriptionId,
      weeklyCents: users.subscriptionAmountCents,
    })
    .from(users)
    .where(and(
      eq(users.subscriptionStatus, 'active'),
      eq(users.subscriptionInterval, 'week'),
      isNotNull(users.stripeSubscriptionId),
      eq(users.emailSubscribed, true),
      eq(users.status, 'active'),
      ne(users.tier, 'organization'),
      eq(users.grandfathered, false),
      sql`not exists (select 1 from email_events e where e.recipient = ${users.email} and e.email_type = 'weekly_to_monthly')`,
    ))
    .limit(BATCH_SIZE)

  let sent = 0
  let failed = 0
  let notYet = 0

  for (const u of candidates) {
    if (!u.unsubscribeToken || !u.stripeSubscriptionId || !u.weeklyCents) continue
    // Only pitch monthly when it really is cheaper than what this person pays
    if (monthly.priceCents >= Math.round(u.weeklyCents * 52 / 12)) continue
    try {
      // Real charges, not an estimate from the signup date (trials and old prices would skew it)
      const invoices = await stripe.invoices.list({ subscription: u.stripeSubscriptionId, status: 'paid', limit: 100 })
      const paid = invoices.data.filter(inv => inv.amount_paid > 0)
      if (paid.length < MIN_PAID_WEEKS) { notYet++; continue }

      // sendWeeklyToMonthlyEmail records a 'weekly_to_monthly' event, which prevents a second send
      await sendWeeklyToMonthlyEmail({
        to: u.email,
        displayName: u.displayName || null,
        weeksPaid: paid.length,
        totalPaidCents: paid.reduce((sum, inv) => sum + inv.amount_paid, 0),
        weeklyCents: u.weeklyCents,
        monthlyCents: monthly.priceCents,
        unsubscribeToken: u.unsubscribeToken,
      })
      sent++
      await new Promise(r => setTimeout(r, 600)) // stay under Resend's per-second rate limit
    } catch (err) {
      console.error(`Weekly-to-monthly email failed for ${u.email}:`, err)
      failed++
      if (isQuotaError(err)) break
    }
  }

  return NextResponse.json({ sent, failed, notYet })
}

export const GET = withCronLog('weekly-to-monthly', handler)
