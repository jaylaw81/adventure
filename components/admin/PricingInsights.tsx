'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, CircleCheck, Hourglass, Wrench } from 'lucide-react'
import type { PricingInsightsData } from '@/lib/pricingInsights'
import type { Recommendation, TrendMonth } from '@/lib/pricingAnalysis'
import { Card, Empty, Table, pct } from './GrowthInsights'

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`
const PLAN: Record<string, string> = { day: 'Daily', week: 'Weekly', month: 'Monthly', year: 'Yearly' }
const SERIES = ['week', 'month', 'year'] as const
const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
/** Keeps a table's first column on one line; the table scrolls sideways on phones */
const oneLine = (s: string) => s.replace(/ /g, '\u00a0')
const REASONS: Record<string, string> = {
  unused: 'Not using it', too_expensive: 'Too expensive', missing_features: 'Missing features', switched_service: 'Switched service',
  too_complex: 'Too complex', low_quality: 'Low quality', customer_service: 'Customer service', other: 'Other', 'not given': 'No reason given',
}

const KIND: Record<Recommendation['kind'], { label: string; badge: string; Icon: typeof Wrench }> = {
  do:   { label: 'Do now', badge: 'bg-violet-100 text-violet-700', Icon: Wrench },
  wait: { label: 'Wait',   badge: 'bg-amber-100 text-amber-700',   Icon: Hourglass },
  keep: { label: 'Keep',   badge: 'bg-emerald-100 text-emerald-700', Icon: CircleCheck },
}

function niceMax(v: number) {
  if (v <= 4) return 4
  const p = 10 ** Math.floor(Math.log10(v)), n = v / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 4 ? 4 : n <= 6 ? 6 : n <= 8 ? 8 : 10) * p
}

/** Stacked columns per month, split by plan. Colours are the validated slots 1–3, with dark steps in admin dark mode. */
function TrendChart({ rows }: { rows: TrendMonth[] }) {
  const [metric, setMetric] = useState<'revenue' | 'started'>('revenue')
  const [table, setTable] = useState(false)
  const [hover, setHover] = useState<number | null>(null)
  const scale = metric === 'revenue' ? 100 : 1
  const total = (r: TrendMonth) => SERIES.reduce((n, s) => n + r[metric][s], 0) / scale
  const max = niceMax(Math.max(0, ...rows.map(total)))
  const show = (v: number) => (metric === 'revenue' ? usd(v) : v.toLocaleString())
  const label = (key: string, long = false) =>
    new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: long ? 'numeric' : undefined, timeZone: 'UTC' })
  const seg = (on: boolean) => `px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${on ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`

  return (
    <div className="pricing-chart">
      <style>{`
        .pricing-chart { --plan-week: #257de0; --plan-month: #f47230; --plan-year: #00b894 }
        .admin-root[data-admin-theme="dark"] .pricing-chart { --plan-week: #338ced; --plan-month: #e76624; --plan-year: #00a888 }
      `}</style>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div role="group" aria-label="Measure" className="inline-flex bg-slate-100 rounded-lg p-0.5">
          <button type="button" aria-pressed={metric === 'revenue'} onClick={() => setMetric('revenue')} className={seg(metric === 'revenue')}>Money collected</button>
          <button type="button" aria-pressed={metric === 'started'} onClick={() => setMetric('started')} className={seg(metric === 'started')}>New subscribers</button>
        </div>
        <div className="flex items-center gap-4">
          {SERIES.map(s => (
            <span key={s} className="flex items-center gap-1.5 text-xs text-slate-600">
              <span aria-hidden className="w-2.5 h-2.5 rounded-sm" style={{ background: `var(--plan-${s})` }} />{PLAN[s]}
            </span>
          ))}
          <button type="button" onClick={() => setTable(t => !t)} className="px-2.5 py-1 text-xs rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50">
            {table ? 'Show chart' : 'Show table'}
          </button>
        </div>
      </div>

      {table ? (
        <Table
          head={['Month', ...SERIES.map(s => PLAN[s]), 'Total']}
          rows={[...rows].reverse().map(r => [label(r.month, true), ...SERIES.map(s => show(r[metric][s])), show(total(r) * scale)])}
        />
      ) : (
        <div className="flex gap-2">
          <div aria-hidden className="relative w-9 h-48 text-[11px] text-slate-500 tabular-nums">
            {[0, 0.5, 1].map(f => (
              <span key={f} className="absolute right-0 translate-y-1/2" style={{ bottom: `${f * 100}%` }}>{metric === 'revenue' && '$'}{(f * max).toLocaleString()}</span>
            ))}
          </div>
          <div className="flex-1 min-w-0">
            <div className="relative h-48" onPointerLeave={() => setHover(null)}>
              {[0, 0.5, 1].map(f => <div key={f} aria-hidden className={`absolute inset-x-0 border-t ${f === 0 ? 'border-slate-300' : 'border-slate-100'}`} style={{ bottom: `${f * 100}%` }} />)}
              <div className="absolute inset-0 flex">
                {rows.map((r, i) => {
                  const parts = SERIES.filter(s => r[metric][s] > 0)
                  return (
                    <button
                      key={r.month}
                      type="button"
                      aria-label={`${label(r.month, true)}: ${SERIES.map(s => `${PLAN[s]} ${show(r[metric][s])}`).join(', ')}`}
                      onPointerEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                      className={`relative flex-1 min-w-0 flex flex-col-reverse items-center gap-0.5 cursor-default rounded-t focus-visible:outline-2 focus-visible:outline-violet-500 ${hover === i ? 'bg-slate-50' : ''}`}
                    >
                      {parts.map((s, k) => (
                        <span key={s} aria-hidden className={`w-3/5 max-w-6 shrink-0 ${k === parts.length - 1 ? 'rounded-t' : ''}`}
                          style={{ height: `calc(${(r[metric][s] / scale / max) * 100}% - ${k > 0 ? 2 : 0}px)`, minHeight: 2, background: `var(--plan-${s})` }} />
                      ))}
                    </button>
                  )
                })}
              </div>
              {hover !== null && (
                <div
                  className="pointer-events-none absolute top-1 z-10 w-40 rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-lg text-xs"
                  style={hover < rows.length / 2 ? { left: `${((hover + 1) / rows.length) * 100}%` } : { right: `${((rows.length - hover) / rows.length) * 100}%` }}
                >
                  <p className="font-medium text-slate-500 mb-1">{label(rows[hover].month, true)}</p>
                  {SERIES.map(s => (
                    <p key={s} className="flex items-center gap-2 py-0.5 text-slate-600">
                      <span aria-hidden className="w-2 h-2 rounded-sm" style={{ background: `var(--plan-${s})` }} />{PLAN[s]}
                      <span className="ml-auto font-semibold text-slate-900 tabular-nums">{show(rows[hover][metric][s])}</span>
                    </p>
                  ))}
                </div>
              )}
            </div>
            <div aria-hidden className="flex mt-1.5 text-[11px] text-slate-500">
              {rows.map((r, i) => <span key={r.month} className={`flex-1 min-w-0 text-center ${i % 2 === rows.length % 2 ? 'max-sm:invisible' : ''}`}>{label(r.month)}</span>)}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default function PricingInsights() {
  const [data, setData] = useState<PricingInsightsData | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    fetch('/api/admin/insights/pricing')
      .then(r => { if (!r.ok) throw new Error(); return r.json() })
      .then(setData)
      .catch(() => setError(true))
  }, [])

  const heading = (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 id="pricing" className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Pricing</h2>
      <p className="text-xs text-slate-500">
        Recalculated each time you open this page. Change prices in <Link href="/admin/pricing" className="text-violet-600 hover:underline">Pricing</Link>.
      </p>
    </div>
  )
  if (error) return <section>{heading}<p className="text-sm text-red-600">Couldn&apos;t load pricing data.</p></section>
  if (!data) return <section>{heading}<p className="text-sm text-slate-400">Loading…</p></section>

  const { verdict: v, breakEven: be, signals } = data
  const avg = (x: { n: number; meanCents: number | null }) => (x.meanCents === null ? '–' : `${usd(x.meanCents)} (${x.n})`)

  return (
    <section>
      {heading}
      {data.testMode && (
        <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          This copy of the site uses Stripe test keys, so the money and subscriber figures below are test data. The live site shows the real ones.
        </p>
      )}
      {!data.stripeOk && <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">Stripe didn&apos;t respond, so plan results and recommendations are missing. Reload to try again.</p>}
      {data.truncated && <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Only the 5,000 most recent payments are included, so older subscribers may be missing.</p>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {v && (
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 shadow-sm grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="text-lg font-semibold text-slate-900">{v.headline}</h3>
              <p className="text-sm text-slate-600 mt-1.5 max-w-prose">{v.detail}</p>
            </div>
            <div className="space-y-4">
              {v.progress.map(p => (
                <div key={p.interval}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-700 font-medium">{PLAN[p.interval]} at {usd(p.priceCents)}</span>
                    <span className="text-slate-500 tabular-nums">{p.ready} of {p.target} ready</span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-violet-500 rounded-full" style={{ width: `${Math.min(100, (p.ready / p.target) * 100)}%` }} />
                  </div>
                  {p.ready < p.target && (
                    <p className="text-xs text-slate-500 mt-1">
                      {p.started - p.ready > 0 && `${p.started - p.ready} started under 4 weeks ago and will count later. `}
                      {p.etaMonths === null ? 'Nobody has started at this price in the last 60 days.'
                        : p.etaMonths > 12 ? 'More than a year away at the current pace.'
                        : `About ${p.etaMonths} month${p.etaMonths === 1 ? '' : 's'} away at the current pace.`}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {data.recommendations.length > 0 && (
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-700">What to do next</h3>
            <ul className="mt-3 divide-y divide-slate-100">
              {data.recommendations.map(r => {
                const k = KIND[r.kind]
                return (
                  <li key={r.title} className="py-3 flex flex-col sm:flex-row gap-x-4 gap-y-2">
                    <span className={`inline-flex items-center gap-1.5 h-6 w-24 shrink-0 px-2 rounded-full text-xs font-semibold ${k.badge}`}><k.Icon size={12} aria-hidden />{k.label}</span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800">{r.title}</p>
                      <p className="text-sm text-slate-500 mt-0.5 max-w-prose">{r.why}</p>
                    </div>
                    {r.href && (
                      <Link href={r.href} className="sm:ml-auto shrink-0 inline-flex items-center gap-1 text-xs font-medium text-violet-600 hover:underline h-fit">{r.cta} <ArrowRight size={12} aria-hidden /></Link>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {data.stripeOk && (
          <div className="lg:col-span-2">
            <Card title="Results by plan" note="Everyone who has paid, by the first plan they paid for. Your own account and grandfathered accounts are left out. Brackets show how many people an average covers.">
              <Table
                head={['Plan', 'Started', 'Still subscribed', 'Set to cancel', 'Payment failing', 'Stayed 5+ weeks', 'Kept per person, 4 weeks', 'Kept per person, 12 weeks', 'Collected', 'After fees']}
                rows={data.plans.map(p => [
                  oneLine(`${PLAN[p.interval]} ${usd(p.priceCents)}${p.current ? '' : ' (old price)'}`),
                  p.started, p.active, p.leaving, p.failing,
                  p.kept5w.n ? `${p.kept5w.kept} of ${p.kept5w.n}` : '–',
                  avg(p.net4w), avg(p.net12w), usd(p.collectedCents), usd(p.netCents),
                ])}
              />
              <p className="text-xs text-slate-500 mt-3 max-w-prose">&ldquo;Kept&rdquo; is what&apos;s left after an estimated 2.9% + 30¢ card fee per charge. It counts only people who started at least that long ago. Refunds aren&apos;t taken off.</p>
            </Card>
          </div>
        )}

        {data.stripeOk && (
          <div className="lg:col-span-2">
            <Card title="Month by month" note="Last 12 months, by the plan billed. This month is still filling up.">
              <TrendChart rows={data.trend} />
            </Card>
          </div>
        )}

        <Card title="What each price is worth" note="Worked out from today's prices, assuming nobody cancels.">
          <Table
            head={['Plan', 'Price', 'Lost to fees', 'Kept per month']}
            rows={be.plans.map(p => [PLAN[p.interval], usd(p.priceCents), `${Math.round(p.feeShare * 100)}%`, usd(p.netPerMonthCents)])}
          />
          <p className="text-xs text-slate-500 mt-3">
            {be.weeksToMatchMonth && `A weekly subscriber has to make ${be.weeksToMatchMonth} payments to match one monthly payment. `}
            {be.monthsToMatchYear && `A monthly subscriber has to stay ${be.monthsToMatchYear} months to match one yearly payment.`}
          </p>
        </Card>

        <Card title="Why people cancel" note="Last 180 days, one reason per person, from Stripe's cancellation form.">
          {signals.cancelReasons.length === 0
            ? <Empty>No cancellations recorded.</Empty>
            : <Table head={['Reason', 'People']} rows={signals.cancelReasons.map(r => [REASONS[r.reason] ?? r.reason, r.people])} />}
        </Card>

        <div className="lg:col-span-2">
          <Card title="Results by price period" note="A new row starts whenever prices or the price quoted on the site change. Tracking began Nov 3, 2026. Recent periods look low until people have had time to subscribe.">
            <Table
              head={['Period', 'Weekly', 'Monthly', 'Yearly', 'Days', 'Signups', 'Started checkout', 'Subscribed', 'Chose W / M / Y', 'Per 100 signups']}
              rows={data.periods.map(p => {
                const sold = p.week + p.month + p.year
                const price = (c: number | null) => (c === null ? 'Off' : usd(c))
                return [
                  oneLine(`${day(p.from)} – ${p.until ? day(p.until) : 'now'}`),
                  price(p.prices.week), price(p.prices.month), price(p.prices.year), p.days, p.signups, p.started, sold,
                  `${p.week} / ${p.month} / ${p.year}`, p.signups ? ((sold / p.signups) * 100).toFixed(1) : '–',
                ]
              })}
            />
            <p className="text-xs text-slate-500 mt-3">
              Last 60 days: {signals.plansViewers} people saw the plans, including during signup. {signals.checkoutStarted} started checkout ({pct(signals.checkoutStarted, signals.plansViewers)}) and {signals.checkoutCompleted} finished.
            </p>
          </Card>
        </div>
      </div>
    </section>
  )
}
