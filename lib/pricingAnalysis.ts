// Pricing analysis for Admin → Insights. Pure functions: no database or Stripe calls, so the rules can be
// checked against made-up data. Loading lives in lib/pricingInsights.ts.
import type { BillingInterval, PricingConfig } from '@/lib/pricing'

const DAY = 86_400_000

/** People needed on each plan, with 4 weeks of history, before weekly and monthly are compared for real. */
export const TARGET_PER_PLAN = 20
/** Enough to mention a pattern, not enough to act on it alone. */
export const EARLY_SIGNAL = 5

// Stripe's standard US card fee. International cards cost more, so real fees run a little higher.
const FEE_RATE = 0.029
const FEE_FIXED_CENTS = 30
export const netOfFees = (cents: number) => (cents > 0 ? cents - Math.round(cents * FEE_RATE) - FEE_FIXED_CENTS : 0)

/** One paying customer, placed on the plan they first paid for (later switches don't move them). */
export interface Subscriber {
  interval: BillingInterval
  priceCents: number
  firstPaidAt: number
  /** null while they still have a subscription */
  endedAt: number | null
  cancelScheduled: boolean
  paymentFailing: boolean
  charges: { at: number; cents: number }[]
}

export interface PlanResult {
  key: string
  interval: BillingInterval
  priceCents: number
  current: boolean // still sold at this price
  started: number
  active: number
  leaving: number // active, but set to cancel
  failing: number
  collectedCents: number
  netCents: number
  /** Kept after fees per person in their first 4 / 12 weeks, only counting people who started that long ago */
  net4w: { n: number; meanCents: number | null }
  net12w: { n: number; meanCents: number | null }
  /** Still subscribed 5 weeks in: long enough for a monthly plan to have renewed once */
  kept5w: { n: number; kept: number }
}

const ORDER: Record<BillingInterval, number> = { day: 0, week: 1, month: 2, year: 3 }
const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null)

/** Half a day short of the full window, so the charge that opens the next period never slips in. */
function netInWindow(s: Subscriber, days: number) {
  const end = s.firstPaidAt + (days - 0.5) * DAY
  return s.charges.filter(c => c.at < end).reduce((sum, c) => sum + netOfFees(c.cents), 0)
}
const startedBefore = (list: Subscriber[], days: number, now: number) => list.filter(s => s.firstPaidAt + days * DAY <= now)

export function planResults(subs: Subscriber[], config: PricingConfig, now: number): PlanResult[] {
  const groups = new Map<string, Subscriber[]>()
  const isCurrent = (interval: string, cents: number) =>
    config.intervals.some(i => i.enabled && i.interval === interval && i.priceCents === cents)
  // Every plan on sale gets a row, even with nobody on it yet
  for (const i of config.intervals) if (i.enabled) groups.set(`${i.interval}:${i.priceCents}`, [])
  for (const s of subs) {
    const key = `${s.interval}:${s.priceCents}`
    groups.set(key, [...(groups.get(key) ?? []), s])
  }

  return [...groups.entries()].map(([key, list]) => {
    const [interval, cents] = key.split(':')
    const w4 = startedBefore(list, 28, now), w12 = startedBefore(list, 84, now), w5 = startedBefore(list, 35, now)
    const active = list.filter(s => s.endedAt === null)
    return {
      key,
      interval: interval as BillingInterval,
      priceCents: Number(cents),
      current: isCurrent(interval, Number(cents)),
      started: list.length,
      active: active.length,
      leaving: active.filter(s => s.cancelScheduled).length,
      failing: active.filter(s => s.paymentFailing).length,
      collectedCents: list.reduce((n, s) => n + s.charges.reduce((a, c) => a + c.cents, 0), 0),
      netCents: list.reduce((n, s) => n + s.charges.reduce((a, c) => a + netOfFees(c.cents), 0), 0),
      net4w: { n: w4.length, meanCents: mean(w4.map(s => netInWindow(s, 28))) },
      net12w: { n: w12.length, meanCents: mean(w12.map(s => netInWindow(s, 84))) },
      kept5w: { n: w5.length, kept: w5.filter(s => s.endedAt === null || s.endedAt >= s.firstPaidAt + 35 * DAY).length },
    }
  }).sort((a, b) => Number(b.current) - Number(a.current) || ORDER[a.interval] - ORDER[b.interval] || b.priceCents - a.priceCents)
}

/** What today's prices are worth if nobody cancels, and how long someone must stay for one plan to match another. */
export function breakEven(config: PricingConfig) {
  const price = (i: BillingInterval) => config.intervals.find(x => x.interval === i && x.enabled)?.priceCents ?? null
  const perYear: Record<BillingInterval, number> = { day: 365, week: 52, month: 12, year: 1 }
  const plans = config.intervals.filter(i => i.enabled).map(i => ({
    interval: i.interval,
    priceCents: i.priceCents,
    netPerChargeCents: netOfFees(i.priceCents),
    feeShare: (i.priceCents - netOfFees(i.priceCents)) / i.priceCents,
    netPerMonthCents: Math.round(netOfFees(i.priceCents) * perYear[i.interval] / 12),
  }))
  const w = price('week'), m = price('month'), y = price('year')
  const need = (target: number | null, step: number | null) => {
    if (!target || !step || netOfFees(step) <= 0) return null
    return Math.ceil(netOfFees(target) / netOfFees(step))
  }
  return { plans, weeksToMatchMonth: need(m, w), monthsToMatchYear: need(y, m) }
}

export interface Progress { interval: BillingInterval; priceCents: number; ready: number; started: number; target: number; perMonth: number; etaMonths: number | null }

export interface Verdict {
  status: 'not_enough' | 'too_close' | 'winner'
  winner: 'week' | 'month' | null
  headline: string
  detail: string
  progress: Progress[]
}

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`
const times = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`

/** Weekly against monthly at today's prices, on money kept per person over the same number of weeks. */
export function verdict(subs: Subscriber[], config: PricingConfig, now: number): Verdict {
  const compared = config.intervals.filter(i => i.enabled && (i.interval === 'week' || i.interval === 'month'))
  const onPlan = (interval: BillingInterval, cents: number) => subs.filter(s => s.interval === interval && s.priceCents === cents)

  const progress = compared.map(i => {
    const list = onPlan(i.interval, i.priceCents)
    const perMonth = list.filter(s => s.firstPaidAt >= now - 60 * DAY).length / 2
    const missing = Math.max(0, TARGET_PER_PLAN - list.length)
    return {
      interval: i.interval, priceCents: i.priceCents, target: TARGET_PER_PLAN,
      ready: startedBefore(list, 28, now).length, started: list.length, perMonth,
      // Time to sign up the rest at the recent pace, plus the 4 weeks the last ones need to build history
      etaMonths: missing === 0 ? 1 : perMonth > 0 ? Math.ceil(missing / perMonth + 1) : null,
    }
  })

  if (compared.length < 2) {
    return { status: 'not_enough', winner: null, progress, headline: 'Only one of weekly and monthly is on sale', detail: 'Both need to be available to compare them.' }
  }

  if (progress.some(p => p.ready < p.target)) {
    const ready = progress.map(p => `${p.ready} on ${p.interval === 'week' ? 'weekly' : 'monthly'}`).join(' and ')
    return {
      status: 'not_enough', winner: null, progress,
      headline: 'Not enough data yet to say which plan works best',
      detail: `A fair comparison needs about ${TARGET_PER_PLAN} people on each plan who started at least 4 weeks ago. At today's prices there are ${ready}.`,
    }
  }

  // Prefer 12 weeks, where cancellations have had time to show, once both plans have enough people that far in
  const lists = compared.map(i => onPlan(i.interval, i.priceCents))
  const days = lists.every(l => startedBefore(l, 84, now).length >= TARGET_PER_PLAN) ? 84 : 28
  const stats = compared.map((i, ix) => {
    const v = startedBefore(lists[ix], days, now).map(s => netInWindow(s, days))
    const m = mean(v)!
    const variance = v.reduce((a, x) => a + (x - m) ** 2, 0) / Math.max(1, v.length - 1)
    return { interval: i.interval as 'week' | 'month', mean: m, se2: variance / v.length }
  }).sort((a, b) => b.mean - a.mean)
  const [best, other] = stats
  const gap = best.mean - other.mean
  const name = (i: string) => (i === 'week' ? 'Weekly' : 'Monthly')
  const figures = `${name(best.interval)} keeps ${usd(best.mean)} per person after fees in the first ${days / 7} weeks; ${name(other.interval).toLowerCase()} keeps ${usd(other.mean)}.`

  // About 95% confidence, and big enough to matter
  if (gap < 1.96 * Math.sqrt(best.se2 + other.se2) || gap < other.mean * 0.1) {
    return { status: 'too_close', winner: null, progress, headline: 'Weekly and monthly earn about the same', detail: `${figures} The gap is small enough to be chance.` }
  }
  return {
    status: 'winner', winner: best.interval, progress,
    headline: `${name(best.interval)} earns more per person`,
    detail: `${figures} The gap is bigger than chance would explain.${days === 28 ? ' Check again once people reach 12 weeks, since more will have cancelled by then.' : ''}`,
  }
}

export interface Signals {
  /** Unique signed-in people in the last 60 days, including the plans step during signup (not labelled before 2026-12-17) */
  plansViewers: number
  checkoutStarted: number
  checkoutCompleted: number
  cancelReasons: { reason: string; people: number }[]
  failedPayments: { people: number; charges: number }
  yearly: { onSaleSince: string | null; viewers: number; sold: number }
}

export interface Recommendation { kind: 'do' | 'wait' | 'keep'; title: string; why: string; href?: string; cta?: string }

export function recommend(v: Verdict, plans: PlanResult[], config: PricingConfig, s: Signals): Recommendation[] {
  const out: Recommendation[] = []
  const pricing = { href: '/admin/pricing', cta: 'Open pricing' }
  const { weeksToMatchMonth } = breakEven(config)
  const weekly = plans.find(p => p.current && p.interval === 'week')
  const monthly = plans.find(p => p.current && p.interval === 'month')

  // 1. Prices
  if (v.status === 'winner') {
    const win = v.winner === 'week' ? 'weekly' : 'monthly'
    out.push(config.displayInterval === v.winner
      ? { kind: 'keep', title: `Keep leading with ${win}`, why: `It earns more per person, and the site already quotes the ${win} price first.` }
      : { kind: 'do', title: `Lead with ${win}`, why: `It earns more per person, but the site quotes the ${config.displayInterval}ly price in its copy. Change the display interval.`, ...pricing })
  } else if (v.status === 'too_close') {
    out.push({ kind: 'do', title: 'Test a different price next', why: `Weekly and monthly are level, so choosing between them won't move revenue. Change one price, leave the other alone, and compare the periods below.`, ...pricing })
  } else {
    out.push({ kind: 'wait', title: 'Hold prices where they are', why: 'Each price change restarts the count, because people on the old price no longer describe the new one.' })
  }

  // 2. Are weekly people staying long enough to be worth more than one monthly payment?
  if (v.status === 'not_enough' && weekly && monthly && weeksToMatchMonth && weekly.net4w.n >= EARLY_SIGNAL && weekly.net4w.meanCents !== null) {
    const got = weekly.net4w.meanCents, month = netOfFees(monthly.priceCents)
    const base = `Based on ${people(weekly.net4w.n)}, a weekly subscriber leaves you ${usd(got)} after fees in 4 weeks. One monthly payment leaves ${usd(month)} up front.`
    out.push(got < month * 0.9
      ? { kind: 'wait', title: 'Early sign: monthly may be worth more', why: `${base} Weekly only catches up after ${times(weeksToMatchMonth, 'payment')}. Too few people to act on yet.` }
      : { kind: 'wait', title: 'Early sign: weekly is holding its own', why: `${base} Too few people to act on yet.` })
  }

  // 3. Is the leak before checkout?
  if (s.plansViewers >= 30) {
    const rate = s.checkoutStarted / s.plansViewers
    if (rate < 0.1) {
      out.push({ kind: 'do', title: 'Get more people from the plans to checkout', why: `In the last 60 days ${people(s.plansViewers)} saw the plans and ${s.checkoutStarted} started checkout. This limits revenue, and how fast you learn, more than the choice of plan does.` })
    } else if (s.checkoutStarted >= 10 && s.checkoutCompleted / s.checkoutStarted < 0.6) {
      out.push({ kind: 'do', title: 'Look at why people leave checkout', why: `${s.checkoutStarted} people started checkout in the last 60 days and ${s.checkoutCompleted} finished.` })
    }
  }

  // 4. Why people leave
  const given = s.cancelReasons.filter(r => r.reason !== 'not given')
  const total = given.reduce((n, r) => n + r.people, 0)
  const count = (r: string) => given.find(x => x.reason === r)?.people ?? 0
  if (total >= 3) {
    if (count('too_expensive') / total >= 0.4) {
      out.push({ kind: 'do', title: 'Price is a common reason for leaving', why: `${count('too_expensive')} of ${total} people who gave a reason said it was too expensive. A lower price or an offer when they cancel is worth testing.`, ...pricing })
    } else if (count('unused') / total >= 0.5) {
      out.push({ kind: 'do', title: 'Work on keeping subscribers writing, not on lowering the price', why: `${count('unused')} of ${total} people who gave a reason for cancelling said they weren't using it. ${count('too_expensive') === 0 ? 'Nobody' : count('too_expensive')} said it was too expensive.` })
    }
  }

  // 5. Failed payments
  if (s.failedPayments.people > 0 && s.failedPayments.charges / s.failedPayments.people >= 3) {
    out.push({ kind: 'do', title: 'Chase repeated failed payments', why: `${s.failedPayments.charges} charges failed for ${people(s.failedPayments.people)} in the last 90 days. Ask for a new card, or end the plan. Weekly billing makes this worse because it charges a card about four times a month.`, href: '/admin', cta: 'See who' })
  }

  // 6. Yearly
  if (config.intervals.some(i => i.interval === 'year' && i.enabled)) {
    if (s.yearly.sold > 0) {
      out.push({ kind: 'keep', title: 'Keep the yearly plan', why: `${people(s.yearly.sold)} chose it. Each one pays up front, so a later cancellation costs you nothing that year.` })
    } else if (s.yearly.viewers >= 100) {
      out.push({ kind: 'do', title: 'Rework or drop the yearly plan', why: `${s.yearly.viewers} people have seen the plans since it went on sale and nobody chose it.`, ...pricing })
    } else {
      out.push({ kind: 'wait', title: 'Give the yearly plan more time', why: `Nobody has chosen it, but only ${people(s.yearly.viewers)} have seen the plans since it went on sale. Judge it after about 100.` })
    }
  }

  const rank = { do: 0, wait: 1, keep: 2 }
  return out.sort((a, b) => rank[a.kind] - rank[b.kind])
}

/** Last 12 calendar months (UTC): signups, plus money collected and new subscribers split by billing interval. */
export function monthlyTrend(subs: Subscriber[], chargesByInterval: { at: number; cents: number; interval: BillingInterval }[], now: number, signups: Record<string, number> = {}) {
  const d = new Date(now)
  const keys = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 11 + i, 1)).toISOString().slice(0, 7))
  const empty = () => ({ week: 0, month: 0, year: 0 })
  const rows = new Map(keys.map(k => [k, { month: k, signups: signups[k] ?? 0, revenue: empty(), started: empty() }]))
  const at = (t: number) => rows.get(new Date(t).toISOString().slice(0, 7))
  for (const c of chargesByInterval) { const r = at(c.at); if (r && c.interval !== 'day') r.revenue[c.interval] += c.cents }
  for (const s of subs) { const r = at(s.firstPaidAt); if (r && s.interval !== 'day') r.started[s.interval]++ }
  return [...rows.values()]
}
export type TrendMonth = ReturnType<typeof monthlyTrend>[number]
