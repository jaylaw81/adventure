// Loads the data behind Admin → Insights → Pricing. Money and cancellations come from Stripe, which has every
// charge since the first subscriber; views, checkouts and reasons come from our own events (since 2026-11-03).
import type Stripe from 'stripe'
import { sql, type SQL } from 'drizzle-orm'
import { db } from '@/lib/db'
import { stripe } from '@/lib/stripe'
import { getPricingConfig, type BillingInterval } from '@/lib/pricing'
import { getPriceHistory } from '@/lib/pricingHistory'
import { breakEven, monthlyTrend, planResults, recommend, verdict, type Signals, type Subscriber } from '@/lib/pricingAnalysis'

const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? 'jaylaw81@gmail.com'
const MAX_INVOICES = 5000

async function rows<T>(query: SQL): Promise<T[]> {
  const result = await db.execute(query)
  return result.rows as T[]
}

const customerId = (c: string | { id: string } | null) => (typeof c === 'string' ? c : c?.id ?? null)

/** The plan an invoice billed for, read from the invoice itself so later plan switches don't rewrite it. */
function invoicePlan(inv: Stripe.Invoice): { interval: BillingInterval; priceCents: number } | null {
  const line = inv.lines.data.find(l => l.amount > 0 && l.pricing)
  if (!line) return null
  const days = (line.period.end - line.period.start) / 86_400
  const interval = days < 2 ? 'day' : days < 10 ? 'week' : days < 45 ? 'month' : 'year'
  return { interval, priceCents: Math.round(Number(line.pricing?.unit_amount_decimal ?? line.amount)) }
}

async function loadStripe(excludeCustomers: Set<string>) {
  const subsByCustomer = new Map<string, Stripe.Subscription[]>()
  const invoices: Stripe.Invoice[] = []

  await Promise.all([
    (async () => {
      for await (const s of stripe.subscriptions.list({ status: 'all', limit: 100 })) {
        const c = customerId(s.customer)
        if (c) subsByCustomer.set(c, [...(subsByCustomer.get(c) ?? []), s])
      }
    })(),
    (async () => {
      for await (const inv of stripe.invoices.list({ status: 'paid', limit: 100 })) {
        invoices.push(inv)
        if (invoices.length >= MAX_INVOICES) break
      }
    })(),
  ])

  const paidByCustomer = new Map<string, Stripe.Invoice[]>()
  for (const inv of invoices) {
    const details = inv.parent?.subscription_details
    const c = customerId(inv.customer)
    if (!c || !details || details.metadata?.kind === 'org' || inv.amount_paid <= 0 || excludeCustomers.has(c)) continue
    paidByCustomer.set(c, [...(paidByCustomer.get(c) ?? []), inv])
  }

  const subscribers: Subscriber[] = []
  const charges: { at: number; cents: number; interval: BillingInterval }[] = []
  for (const [c, list] of paidByCustomer) {
    const paid = list
      .map(inv => ({ at: (inv.status_transitions.paid_at ?? inv.created) * 1000, cents: inv.amount_paid, plan: invoicePlan(inv) }))
      .sort((a, b) => a.at - b.at)
    const first = paid.find(p => p.plan)
    if (!first?.plan) continue
    for (const p of paid) charges.push({ at: p.at, cents: p.cents, interval: (p.plan ?? first.plan).interval })

    const subs = (subsByCustomer.get(c) ?? []).filter(s => s.metadata?.kind !== 'org')
    const live = subs.filter(s => !s.ended_at && s.status !== 'incomplete' && s.status !== 'incomplete_expired')
    subscribers.push({
      ...first.plan,
      firstPaidAt: paid[0].at,
      endedAt: live.length ? null : Math.max(paid[paid.length - 1].at, ...subs.map(s => (s.ended_at ?? 0) * 1000)),
      cancelScheduled: live.length > 0 && live.every(s => s.cancel_at_period_end || !!s.cancel_at),
      paymentFailing: live.some(s => s.status === 'past_due' || s.status === 'unpaid'),
      charges: paid.map(p => ({ at: p.at, cents: p.cents })),
    })
  }
  return { subscribers, charges, truncated: invoices.length >= MAX_INVOICES }
}

export async function getPricingInsights() {
  const now = Date.now()
  const [config, history, excluded] = await Promise.all([
    getPricingConfig(),
    getPriceHistory(),
    rows<{ id: string }>(sql`select stripe_customer_id as id from users where stripe_customer_id is not null and (email = ${ADMIN_EMAIL} or grandfathered)`),
  ])

  const yearlyPeriod = [...history].reverse().findIndex(p => p.prices.year === null)
  const yearlySince = (yearlyPeriod === -1 ? history[0] : history[history.length - yearlyPeriod])?.from ?? null

  const [stripeData, periods, funnel, cancelReasons, failed, yearlyViews, signupMonths] = await Promise.all([
    // The rest of the section still works if Stripe doesn't answer
    loadStripe(new Set(excluded.map(e => e.id))).catch(err => { console.error('[insights/pricing] Stripe failed:', err); return null }),

    Promise.all(history.map(async (p, i) => {
      const until = history[i + 1]?.from ?? new Date(now).toISOString()
      const [r] = await rows<{ signups: number; started: number; week: number; month: number; year: number }>(sql`
        select
          (select count(*) from users u where u.created_at >= ${p.from}::timestamp and u.created_at < ${until}::timestamp
            and u.tier <> 'organization' and not u.grandfathered and u.email <> ${ADMIN_EMAIL})::int as signups,
          (select count(distinct user_email) from funnel_events where event = 'checkout_started'
            and created_at >= ${p.from}::timestamp and created_at < ${until}::timestamp and user_email <> ${ADMIN_EMAIL})::int as started,
          count(*) filter (where interval = 'week')::int as week,
          count(*) filter (where interval = 'month')::int as month,
          count(*) filter (where interval = 'year')::int as year
        from subscription_events where type = 'subscribed' and user_email is distinct from ${ADMIN_EMAIL}
          and created_at >= ${p.from}::timestamp and created_at < ${until}::timestamp`)
      return { ...p, until: history[i + 1]?.from ?? null, days: Math.max(1, Math.round((Date.parse(until) - Date.parse(p.from)) / 86_400_000)), ...r }
    })),

    rows<{ plans: number; started: number; completed: number }>(sql`
      select
        count(distinct user_email) filter (where event = 'subscribe_viewed')::int as plans,
        count(distinct user_email) filter (where event = 'checkout_started')::int as started,
        count(distinct user_email) filter (where event = 'checkout_completed')::int as completed
      from funnel_events where created_at >= now() - interval '60 days' and user_email <> ${ADMIN_EMAIL}`),

    // One reason per person: scheduling a cancellation and the plan ending are two events
    rows<{ reason: string; people: number }>(sql`
      with last_reason as (
        select distinct on (coalesce(user_email, id::text)) coalesce(nullif(detail, ''), 'not given') as reason
        from subscription_events
        where type in ('canceled', 'cancel_scheduled') and created_at >= now() - interval '180 days'
        order by coalesce(user_email, id::text), (nullif(detail, '') is null), created_at desc
      )
      select reason, count(*)::int as people from last_reason group by 1 order by 2 desc`),

    rows<{ people: number; charges: number }>(sql`
      select count(distinct user_email)::int as people, count(*)::int as charges
      from subscription_events where type = 'payment_failed' and created_at >= now() - interval '90 days'`),

    rows<{ viewers: number; sold: number }>(sql`
      select
        (select count(distinct user_email) from funnel_events where event = 'subscribe_viewed' and created_at >= ${yearlySince}::timestamp)::int as viewers,
        (select count(*) from subscription_events where type = 'subscribed' and interval = 'year')::int as sold`),

    // Same people as the signups in the price periods: no organization, grandfathered or admin accounts
    rows<{ month: string; signups: number }>(sql`
      select to_char(created_at, 'YYYY-MM') as month, count(*)::int as signups from users
      where created_at >= date_trunc('month', now()) - interval '11 months'
        and tier <> 'organization' and not grandfathered and email <> ${ADMIN_EMAIL}
      group by 1`),
  ])

  const subscribers = stripeData?.subscribers ?? []
  const plans = planResults(subscribers, config, now)
  const v = verdict(subscribers, config, now)
  const signals: Signals = {
    plansViewers: funnel[0].plans,
    checkoutStarted: funnel[0].started,
    checkoutCompleted: funnel[0].completed,
    cancelReasons,
    failedPayments: failed[0],
    yearly: { onSaleSince: yearlySince, ...yearlyViews[0] },
  }

  return {
    generatedAt: new Date(now).toISOString(),
    stripeOk: !!stripeData,
    testMode: /^(sk|rk)_test/.test(process.env.STRIPE_SECRET_KEY ?? ''),
    truncated: stripeData?.truncated ?? false,
    // Without Stripe there are no people to count, so a verdict would be wrong rather than cautious
    verdict: stripeData ? v : null,
    recommendations: stripeData ? recommend(v, plans, config, signals) : [],
    plans: stripeData ? plans : [],
    breakEven: breakEven(config),
    trend: stripeData ? monthlyTrend(subscribers, stripeData.charges, now, Object.fromEntries(signupMonths.map(m => [m.month, m.signups]))) : [],
    periods: periods.reverse(),
    signals,
  }
}
export type PricingInsightsData = Awaited<ReturnType<typeof getPricingInsights>>
