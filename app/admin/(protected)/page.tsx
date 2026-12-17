'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle, CheckCircle2, Clock, RefreshCw, Users, CreditCard, TrendingUp, TrendingDown,
  XCircle, Mail, Activity, Filter, UserPlus, MinusCircle,
} from 'lucide-react'
import type { AdminOverview } from '@/app/api/admin/overview/route'

interface Earnings { mrrCents: number; activeCount: number; trialCount: number }

const money = (cents: number) => `$${(cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const pct = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 100)}%` : '—')
const weekLabel = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })

function ago(iso: string | null) {
  if (!iso) return 'never'
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000)
  if (mins < 60) return `${mins}m ago`
  const hours = Math.round(mins / 60)
  if (hours < 48) return `${hours}h ago`
  return `${Math.round(hours / 24)}d ago`
}

const FUNNEL_LABEL: Record<string, string> = {
  free_limit_hit: 'Hit the free limit',
  pricing_viewed: 'Viewed pricing',
  subscribe_viewed: 'Viewed subscribe page',
  checkout_started: 'Started checkout',
  checkout_completed: 'Completed checkout',
  checkout_expired: 'Abandoned checkout',
}

const CANCEL_REASON: Record<string, string> = {
  too_expensive: 'Too expensive',
  switched_service: 'Switched service',
  unused: 'Not using it',
  missing_features: 'Missing features',
  low_quality: 'Quality issues',
  too_complex: 'Too complex',
  customer_service: 'Customer service',
  other: 'Other',
  'not given': 'No reason given',
}

const EMAIL_LABEL: Record<string, string> = {
  upgrade_nudge: 'Upgrade nudge',
  win_back: 'Win-back',
  payment_failed: 'Payment failed',
  weekly_to_monthly: 'Weekly → monthly',
  cancellation: 'Cancellation',
  checkout_reminder: 'Checkout reminder',
}

function Card({ title, icon, children, aside }: { title: string; icon: React.ReactNode; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
      <div className="flex items-center gap-2 mb-4">
        <span className="text-slate-500">{icon}</span>
        <h2 className="text-sm font-semibold text-slate-700">{title}</h2>
        {aside && <div className="ml-auto">{aside}</div>}
      </div>
      {children}
    </section>
  )
}

function Stat({ label, value, sub, trend }: { label: string; value: string; sub?: string; trend?: 'up' | 'down' | 'bad-up' | null }) {
  const TrendIcon = trend === 'down' ? TrendingDown : TrendingUp
  const trendClass = trend === 'up' ? 'text-emerald-600' : trend === 'down' || trend === 'bad-up' ? 'text-red-600' : ''
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{value}</p>
      {sub && (
        <p className={`text-xs mt-1 flex items-center gap-1 ${trendClass || 'text-slate-400'}`}>
          {trend && <TrendIcon size={12} />}
          {sub}
        </p>
      )}
    </div>
  )
}

const HEALTH: Record<string, { label: string; className: string; icon: React.ReactNode }> = {
  ok: { label: 'OK', className: 'bg-emerald-50 text-emerald-700', icon: <CheckCircle2 size={12} /> },
  warn: { label: 'Partial', className: 'bg-amber-50 text-amber-700', icon: <AlertTriangle size={12} /> },
  fail: { label: 'Failed', className: 'bg-red-50 text-red-700', icon: <XCircle size={12} /> },
  overdue: { label: 'Overdue', className: 'bg-red-50 text-red-700', icon: <Clock size={12} /> },
  never: { label: 'No runs logged', className: 'bg-slate-100 text-slate-500', icon: <MinusCircle size={12} /> },
}

export default function AdminOverviewPage() {
  const [data, setData] = useState<AdminOverview | null>(null)
  const [earnings, setEarnings] = useState<Earnings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [funnelRange, setFunnelRange] = useState<'last30' | 'allTime'>('last30')

  const fetchData = useCallback(async () => {
    const [o, e] = await Promise.all([
      fetch('/api/admin/overview').then(r => r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))),
      fetch('/api/admin/earnings').then(r => r.ok ? r.json() : null).catch(() => null),
    ])
    return { o: o as AdminOverview, e: e as Earnings | null }
  }, [])

  const load = useCallback(() => {
    setLoading(true)
    fetchData()
      .then(({ o, e }) => { setData(o); setEarnings(e); setError(null) })
      .catch(() => setError('Could not load the overview. Try refreshing.'))
      .finally(() => setLoading(false))
  }, [fetchData])

  useEffect(() => {
    let cancelled = false
    fetchData()
      .then(({ o, e }) => { if (!cancelled) { setData(o); setEarnings(e) } })
      .catch(() => { if (!cancelled) setError('Could not load the overview. Try refreshing.') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [fetchData])

  if (!data) {
    return (
      <div className="p-4 md:p-8">
        <h1 className="text-2xl font-bold text-slate-900">Overview</h1>
        <p className="text-sm text-slate-500 mt-4">{error ?? 'Loading…'}</p>
      </div>
    )
  }

  const { signups, subscriptions: subs, funnel, failedPayments, cohorts, email, attention, jobs } = data
  const unrecovered = failedPayments.people - failedPayments.recovered
  const attentionItems = [
    attention.pendingReports > 0 && { text: `${attention.pendingReports} pending ${attention.pendingReports === 1 ? 'report' : 'reports'}`, href: '/admin/reports' },
    attention.newFeedback > 0 && { text: `${attention.newFeedback} new site feedback`, href: '/admin/feedback' },
    attention.failingJobs > 0 && { text: `${attention.failingJobs} scheduled ${attention.failingJobs === 1 ? 'job' : 'jobs'} failed or overdue`, href: '#system-health' },
    unrecovered > 0 && { text: `${unrecovered} failed ${unrecovered === 1 ? 'payment' : 'payments'} not recovered`, href: '#payments' },
  ].filter(Boolean) as { text: string; href: string }[]

  const steps = funnel[funnelRange]
  const mainSteps = steps.filter(s => ['subscribe_viewed', 'checkout_started', 'checkout_completed'].includes(s.step))
  const abandoned = steps.find(s => s.step === 'checkout_expired')
  const entrySteps = steps.filter(s => !mainSteps.includes(s) && s !== abandoned)
  const funnelMax = Math.max(1, ...mainSteps.map(s => s.users))
  const weeklyMax = Math.max(1, ...data.weekly.map(w => w.signups))
  const signupTrend = signups.d7 > signups.prev7 ? 'up' : signups.d7 < signups.prev7 ? 'down' : null
  const subTrend = subs.subscribed.d30 > subs.subscribed.prev30 ? 'up' : subs.subscribed.d30 < subs.subscribed.prev30 ? 'down' : null
  const churnBase = (earnings?.activeCount ?? 0) + subs.canceled.d30

  return (
    <div className="p-4 md:p-8 space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Overview</h1>
          <p className="text-slate-500 text-sm mt-1">Growth, revenue health, and anything that needs you today</p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {/* Needs attention */}
      {attentionItems.length > 0 ? (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
          <p className="text-sm font-semibold text-amber-900 flex items-center gap-2"><AlertTriangle size={16} /> Needs attention</p>
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
            {attentionItems.map(item => (
              <li key={item.text}>
                <Link href={item.href} className="text-sm text-amber-800 underline underline-offset-2 hover:text-amber-950">{item.text}</Link>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 size={16} /> Nothing needs attention: no pending reports, new feedback, failed jobs or unrecovered payments.
        </div>
      )}

      {/* Headline numbers */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <Stat label="Signups, last 7 days" value={String(signups.d7)} sub={`${signups.prev7} the week before · ${signups.today} today`} trend={signupTrend} />
        <Stat label="New subscribers, 30 days" value={String(subs.subscribed.d30)} sub={`${subs.subscribed.prev30} the 30 days before`} trend={subTrend} />
        <Stat label="MRR" value={earnings ? money(earnings.mrrCents) : '—'} sub={earnings ? `${earnings.activeCount} active · ${earnings.trialCount} in trial` : undefined} />
        <Stat
          label="Cancellations, 30 days"
          value={String(subs.canceled.d30)}
          sub={churnBase > 0 ? `≈${pct(subs.canceled.d30, churnBase)} monthly churn${subs.cancelScheduled.d30 ? ` · ${subs.cancelScheduled.d30} scheduled` : ''}` : undefined}
          trend={subs.canceled.d30 > 0 ? 'bad-up' : null}
        />
        <Stat
          label="Failed payments, 90 days"
          value={String(failedPayments.people)}
          sub={failedPayments.people ? `${failedPayments.recovered} recovered · ${unrecovered} not` : 'none'}
          trend={unrecovered > 0 ? 'bad-up' : null}
        />
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Upgrade funnel */}
        <Card
          title="Upgrade funnel"
          icon={<Filter size={16} />}
          aside={
            <div className="flex text-xs border border-slate-200 rounded-lg overflow-hidden">
              {(['last30', 'allTime'] as const).map(r => (
                <button
                  key={r}
                  onClick={() => setFunnelRange(r)}
                  className={`px-2.5 py-1 ${funnelRange === r ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
                >
                  {r === 'last30' ? '30 days' : 'All time'}
                </button>
              ))}
            </div>
          }
        >
          <div className="space-y-3">
            {mainSteps.map((s, i) => (
              <div key={s.step}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-600">{FUNNEL_LABEL[s.step]}</span>
                  <span className="text-slate-500 tabular-nums">
                    <span className="font-semibold text-slate-800">{s.users}</span> people
                    {i > 0 && <> · {pct(s.users, mainSteps[i - 1].users)} of previous step</>}
                  </span>
                </div>
                <div className="h-5 bg-slate-100 rounded overflow-hidden">
                  <div className="h-full bg-violet-500 rounded" style={{ width: `${(s.users / funnelMax) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-400 mt-4">
            Other ways in: {entrySteps.map(s => `${FUNNEL_LABEL[s.step].toLowerCase()} ${s.users}`).join(' · ')}.
            {abandoned && abandoned.users > 0 && <> Abandoned checkout: {abandoned.users}.</>}
            {' '}Counts are unique signed-in people per step.
          </p>
        </Card>

        {/* Weekly trend */}
        <Card title="Last 12 weeks" icon={<UserPlus size={16} />}>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 text-left">
                  <th className="font-medium pb-2 w-16">Week of</th>
                  <th className="font-medium pb-2">Signups</th>
                  <th className="font-medium pb-2 text-right w-14">Subs</th>
                  <th className="font-medium pb-2 text-right w-16">Cancels</th>
                  <th className="font-medium pb-2 text-right w-16">Failed</th>
                </tr>
              </thead>
              <tbody>
                {data.weekly.map(w => (
                  <tr key={w.week} className="border-t border-slate-50">
                    <td className="py-1 text-slate-500 whitespace-nowrap">{weekLabel(w.week)}</td>
                    <td className="py-1 pr-3">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-3 bg-slate-100 rounded overflow-hidden">
                          <div className="h-full bg-sky-500 rounded" style={{ width: `${(w.signups / weeklyMax) * 100}%` }} />
                        </div>
                        <span className="w-6 text-right tabular-nums text-slate-700">{w.signups}</span>
                      </div>
                    </td>
                    <td className="py-1 text-right tabular-nums font-medium text-emerald-700">{w.subscribed || '·'}</td>
                    <td className="py-1 text-right tabular-nums text-slate-600">{w.canceled || '·'}</td>
                    <td className="py-1 text-right tabular-nums text-red-600">{w.payment_failed || '·'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-400 mt-3">
            &quot;Failed&quot; counts payment attempts; Stripe retries, so one person can fail several times.
            {data.subscribeSpeed.median_days !== null && <> Median time from signing up to subscribing: {Math.round(data.subscribeSpeed.median_days)} days ({data.subscribeSpeed.n} tracked).</>}
          </p>
        </Card>
      </div>

      {/* Activation cohorts */}
      <Card title="Activation by signup week" icon={<Users size={16} />}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-slate-400 text-left">
                <th className="font-medium pb-2">Signed up week of</th>
                <th className="font-medium pb-2 text-right">Signups</th>
                <th className="font-medium pb-2 text-right">Made a story</th>
                <th className="font-medium pb-2 text-right">Published</th>
                <th className="font-medium pb-2 text-right" title="Edited a story 7 or more days after signing up">Still writing after week 1</th>
                <th className="font-medium pb-2 text-right">Subscribed</th>
              </tr>
            </thead>
            <tbody>
              {cohorts.map(c => {
                const young = new Date(data.generatedAt).getTime() - new Date(c.week + 'T00:00:00Z').getTime() < 14 * 86_400_000
                return (
                  <tr key={c.week} className="border-t border-slate-50">
                    <td className="py-1.5 text-slate-600">{weekLabel(c.week)}</td>
                    <td className="py-1.5 text-right tabular-nums font-medium text-slate-800">{c.signups}</td>
                    <td className="py-1.5 text-right tabular-nums">{pct(c.created, c.signups)} <span className="text-slate-400">({c.created})</span></td>
                    <td className="py-1.5 text-right tabular-nums">{pct(c.published, c.signups)} <span className="text-slate-400">({c.published})</span></td>
                    <td className="py-1.5 text-right tabular-nums">
                      {young ? <span className="text-slate-300" title="Too recent to tell">—</span> : <>{pct(c.week2, c.signups)} <span className="text-slate-400">({c.week2})</span></>}
                    </td>
                    <td className="py-1.5 text-right tabular-nums">{pct(c.paid, c.signups)} <span className="text-slate-400">({c.paid})</span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-400 mt-3">
          &quot;Still writing after week 1&quot; means they edited a story at least 7 days after signing up. It shows a dash until the week is two weeks old.
        </p>
      </Card>

      <div id="payments" className="grid lg:grid-cols-2 gap-6 scroll-mt-6">
        {/* Failed payments */}
        <Card title="Failed payments (90 days)" icon={<CreditCard size={16} />}>
          {failedPayments.list.length === 0 ? (
            <p className="text-sm text-slate-400">No failed payments.</p>
          ) : (
            <ul className="divide-y divide-slate-50">
              {failedPayments.list.map(f => (
                <li key={f.email} className="py-2 flex items-center gap-3 text-sm">
                  <div className="min-w-0 flex-1">
                    {f.user_id
                      ? <Link href={`/admin/users/${f.user_id}`} className="text-slate-800 hover:underline truncate block">{f.email}</Link>
                      : <span className="text-slate-500 truncate block">{f.email} (deleted)</span>}
                    <span className="text-xs text-slate-400">
                      last failed {ago(f.failed_at)}{f.amount_cents != null && ` · ${money(f.amount_cents)}`} · now {f.status ?? 'no plan'}
                    </span>
                  </div>
                  {f.recovered
                    ? <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">Recovered</span>
                    : <span className="text-xs px-2 py-0.5 rounded-full bg-red-50 text-red-700">Not recovered</span>}
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Cancellations */}
        <Card title="Why people cancel (180 days)" icon={<XCircle size={16} />}>
          {data.cancelReasons.length === 0 ? (
            <p className="text-sm text-slate-400">No cancellations yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {data.cancelReasons.map(r => (
                <li key={r.reason} className="flex justify-between text-sm">
                  <span className="text-slate-700">{CANCEL_REASON[r.reason] ?? r.reason.replace(/_/g, ' ')}</span>
                  <span className="tabular-nums text-slate-500">{r.count}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-500 space-y-1">
            <p>Accounts deleted in the last 30 days: <span className="font-semibold text-slate-700">{data.deletions.d30}</span>{data.deletions.paid > 0 && ` (${data.deletions.paid} had paid)`} · {data.deletions.total} all time</p>
            <p>
              {data.deletions.by_admin} removed by an admin
              {data.deletions.median_days !== null && <> · median time from signing up to deleting: {data.deletions.median_days < 1 ? 'under a day' : `${Math.round(data.deletions.median_days)} days`}</>}
            </p>
          </div>
        </Card>
      </div>

      {/* Lifecycle emails */}
      <Card title="Lifecycle emails (90 days)" icon={<Mail size={16} />}>
        {!email.trackingEnabled && (
          <div className="mb-4 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
            No opens or clicks have ever been recorded. In Resend, add <code>email.opened</code> and <code>email.clicked</code> to the
            webhook, and turn on open and click tracking for the sending domain. Until then, Opened and Clicked stay at 0.
          </div>
        )}
        {email.types.length === 0 ? (
          <p className="text-sm text-slate-400">No lifecycle emails sent in the last 90 days.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-slate-400 text-left">
                  <th className="font-medium pb-2">Email</th>
                  <th className="font-medium pb-2 text-right">Sent</th>
                  <th className="font-medium pb-2 text-right">Delivered</th>
                  <th className="font-medium pb-2 text-right">Opened</th>
                  <th className="font-medium pb-2 text-right">Clicked</th>
                  <th className="font-medium pb-2 text-right" title="Bounced or marked as spam">Bounced / spam</th>
                  <th className="font-medium pb-2 text-right" title="Recipient subscribed within 7 days of the email">Subscribed within 7 days</th>
                </tr>
              </thead>
              <tbody>
                {email.types.map(t => (
                  <tr key={t.email_type} className="border-t border-slate-50">
                    <td className="py-1.5 text-slate-700">{EMAIL_LABEL[t.email_type] ?? t.email_type}</td>
                    <td className="py-1.5 text-right tabular-nums">{t.sent}</td>
                    <td className="py-1.5 text-right tabular-nums">{pct(t.delivered, t.sent)}</td>
                    <td className="py-1.5 text-right tabular-nums">{email.trackingEnabled ? pct(t.opened, t.delivered) : '—'}</td>
                    <td className="py-1.5 text-right tabular-nums">{email.trackingEnabled ? pct(t.clicked, t.delivered) : '—'}</td>
                    <td className={`py-1.5 text-right tabular-nums ${t.bounced + t.complained > 0 ? 'text-red-600' : ''}`}>{t.bounced + t.complained}</td>
                    <td className="py-1.5 text-right tabular-nums font-medium text-emerald-700">{t.upgraded} <span className="text-slate-400 font-normal">({pct(t.upgraded, t.sent)})</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* System health */}
      <div id="system-health" className="scroll-mt-6">
        <Card title="System health: scheduled jobs" icon={<Activity size={16} />}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-slate-400 text-left">
                  <th className="font-medium pb-2">Job</th>
                  <th className="font-medium pb-2">Schedule</th>
                  <th className="font-medium pb-2">Last run</th>
                  <th className="font-medium pb-2">Status</th>
                  <th className="font-medium pb-2">Result</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map(j => {
                  const h = HEALTH[j.health] ?? HEALTH.ok
                  const summary = Object.entries(j.summary).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join(' · ')
                  return (
                    <tr key={j.name} className="border-t border-slate-50 align-top">
                      <td className="py-2 pr-3 text-slate-800 whitespace-nowrap">{j.label}</td>
                      <td className="py-2 pr-3 text-xs text-slate-500 whitespace-nowrap">{j.schedule}</td>
                      <td className="py-2 pr-3 text-xs text-slate-500 whitespace-nowrap" title={j.lastRunAt ?? undefined}>{ago(j.lastRunAt)}</td>
                      <td className="py-2 pr-3">
                        <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full whitespace-nowrap ${h.className}`}>{h.icon}{h.label}</span>
                      </td>
                      <td className="py-2 text-xs text-slate-500">
                        {summary || (j.health === 'never' ? 'Logging starts with its next scheduled run' : '—')}
                        {j.errors.map(e => <p key={e} className="text-red-600 mt-0.5 break-words">{e}</p>)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-400 mt-3">
            &quot;Partial&quot; means the job ran but some sends or posts failed. &quot;Overdue&quot; means it hasn&apos;t run on schedule.
            Manual and test runs aren&apos;t logged here.
          </p>
        </Card>
      </div>

      <p className="text-xs text-slate-400">Updated {ago(data.generatedAt)}. All times UTC.</p>
    </div>
  )
}
