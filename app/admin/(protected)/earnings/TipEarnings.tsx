'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { HandCoins, Wallet, Percent, Heart, CalendarDays, BookOpen } from 'lucide-react'
import { formatCents } from '@/lib/pricing'

interface TipData {
  feePercent: number
  totals: {
    paidCount: number; pendingCount: number; failedCount: number
    grossCents: number; feeCents: number; netCents: number
    fee30dCents: number; gross30dCents: number; paid30dCount: number
    supporterCount: number; tippedCreatorCount: number; anonymousCount: number
  }
  setup: { connected: number; payoutsEnabled: number; onboardingIncomplete: number; tipsHidden: number }
  months: { month: string; tips: number; grossCents: number; feeCents: number; netCents: number }[]
  creators: {
    email: string; displayName: string | null; username: string | null; payoutsEnabled: boolean
    tips: number; supporters: number; grossCents: number; feeCents: number; netCents: number; lastTipAt: string
  }[]
  stories: { id: string; title: string; storySlug: string | null; creator: string | null; tips: number; grossCents: number }[]
  recent: {
    id: string; createdAt: string; paidAt: string | null; status: string; amountCents: number; feeCents: number
    fromName: string | null; toName: string | null; toEmail: string; storyTitle: string | null; hasMessage: boolean
  }[]
}

export const money = (c: number) => formatCents(Math.round(c))

export function monthLabel(ym: string) {
  const [y, m] = ym.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
}

export function dateLabel(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export const STATUS_CHIP: Record<string, string> = {
  paid: 'bg-green-100 text-green-700',
  pending: 'bg-slate-100 text-slate-500',
  failed: 'bg-red-100 text-red-700',
}

export function Stat({ label, value, sub, icon, accent }: { label: string; value: string; sub?: string; icon: React.ReactNode; accent: string }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs text-slate-500 font-medium uppercase tracking-wide">{label}</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{value}</p>
          {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
        </div>
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${accent}`}>{icon}</div>
      </div>
    </div>
  )
}

export function Panel({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-700">{title}</h3>
        {note && <span className="text-xs text-slate-400">{note}</span>}
      </div>
      {children}
    </div>
  )
}

export default function TipEarnings() {
  const [data, setData] = useState<TipData | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    fetch('/api/admin/earnings/tips')
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then(setData)
      .catch(() => setError(true))
  }, [])

  return (
    <section className="mt-10" aria-labelledby="tip-earnings-heading">
      <div className="mb-4">
        <h2 id="tip-earnings-heading" className="text-xl font-bold text-slate-900">Creator tips</h2>
        <p className="text-slate-500 text-sm mt-1">
          One-off tips from readers to creators. StoryQuestor keeps a {data?.feePercent ?? 10}% platform fee; Stripe&apos;s processing fee comes out of the creator&apos;s share.
        </p>
      </div>

      {error && <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-400 text-sm">Failed to load tip data.</div>}
      {!error && !data && <div className="p-8 text-center text-slate-400 text-sm">Loading tips…</div>}
      {data && <TipBody data={data} />}
    </section>
  )
}

function TipBody({ data }: { data: TipData }) {
  const { totals, setup, months, creators, stories, recent } = data
  const avg = totals.paidCount ? totals.grossCents / totals.paidCount : 0
  const maxMonth = Math.max(...months.map(m => m.grossCents), 1)

  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Stat
          label="Platform fees earned"
          value={money(totals.feeCents)}
          sub={`${money(totals.fee30dCents)} in the last 30 days`}
          icon={<Percent size={18} className="text-green-700" />}
          accent="bg-green-100"
        />
        <Stat
          label="Total tipped"
          value={money(totals.grossCents)}
          sub={`${money(totals.gross30dCents)} in the last 30 days`}
          icon={<HandCoins size={18} className="text-amber-700" />}
          accent="bg-amber-100"
        />
        <Stat
          label="Sent to creators"
          value={money(totals.netCents)}
          sub={`across ${totals.tippedCreatorCount} ${totals.tippedCreatorCount === 1 ? 'creator' : 'creators'}, before Stripe fees`}
          icon={<Wallet size={18} className="text-blue-700" />}
          accent="bg-blue-100"
        />
        <Stat
          label="Tips"
          value={String(totals.paidCount)}
          sub={totals.paidCount ? `avg ${money(avg)} · ${totals.supporterCount} supporters` : 'none yet'}
          icon={<Heart size={18} className="text-rose-700" />}
          accent="bg-rose-100"
        />
      </div>

      <div className="grid lg:grid-cols-2 gap-6 mb-6">
        <Panel title="By month" note="paid tips, last 12 months">
          {months.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-400">No paid tips yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[420px]">
                <thead>
                  <tr className="text-xs text-slate-500 uppercase tracking-wide border-b border-slate-100">
                    <th className="text-left px-5 py-2.5 font-semibold">Month</th>
                    <th className="text-right px-3 py-2.5 font-semibold">Tips</th>
                    <th className="text-left px-3 py-2.5 font-semibold w-[35%]">Tipped</th>
                    <th className="text-right px-5 py-2.5 font-semibold">Fees</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {months.map(m => (
                    <tr key={m.month}>
                      <td className="px-5 py-2.5 text-slate-700">{monthLabel(m.month)}</td>
                      <td className="px-3 py-2.5 text-right text-slate-600 tabular-nums">{m.tips}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 bg-slate-100 rounded-full h-2 overflow-hidden">
                            <div className="h-full bg-amber-500 rounded-full" style={{ width: `${(m.grossCents / maxMonth) * 100}%` }} />
                          </div>
                          <span className="text-xs text-slate-600 tabular-nums w-16 text-right">{money(m.grossCents)}</span>
                        </div>
                      </td>
                      <td className="px-5 py-2.5 text-right font-semibold text-slate-900 tabular-nums">{money(m.feeCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Payout setup" note="creator accounts">
          <dl className="divide-y divide-slate-50 text-sm">
            {[
              ['Started Stripe setup', setup.connected],
              ['Ready to receive tips', setup.payoutsEnabled],
              ['Setup not finished', setup.onboardingIncomplete],
              ['Ready but tip button hidden', setup.tipsHidden],
            ].map(([label, n]) => (
              <div key={label} className="flex items-center justify-between px-5 py-2.5">
                <dt className="text-slate-700">{label}</dt>
                <dd className="font-semibold text-slate-900 tabular-nums">{n}</dd>
              </div>
            ))}
          </dl>
          <div className="px-5 py-3 border-t border-slate-100 text-xs text-slate-400 flex flex-wrap gap-x-4 gap-y-1">
            <span>{totals.pendingCount} checkout{totals.pendingCount === 1 ? '' : 's'} pending</span>
            <span>{totals.failedCount} abandoned</span>
            <span>{totals.anonymousCount} paid tip{totals.anonymousCount === 1 ? '' : 's'} from guests</span>
          </div>
        </Panel>
      </div>

      <div className="grid lg:grid-cols-3 gap-6 mb-6">
        <div className="lg:col-span-2">
          <Panel title="Top creators" note="by amount tipped">
            {creators.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-400">No creator has been tipped yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[560px]">
                  <thead>
                    <tr className="text-xs text-slate-500 uppercase tracking-wide border-b border-slate-100">
                      <th className="text-left px-5 py-2.5 font-semibold">Creator</th>
                      <th className="text-right px-3 py-2.5 font-semibold">Tips</th>
                      <th className="text-right px-3 py-2.5 font-semibold">Tipped</th>
                      <th className="text-right px-3 py-2.5 font-semibold">To creator</th>
                      <th className="text-right px-5 py-2.5 font-semibold">Fees</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {creators.map(c => (
                      <tr key={c.email} className="hover:bg-slate-50 transition-colors">
                        <td className="px-5 py-3">
                          <p className="font-medium text-slate-800">
                            {c.username
                              ? <Link href={`/u/${c.username}`} className="hover:underline">{c.displayName || c.username}</Link>
                              : (c.displayName || '(no name)')}
                            {!c.payoutsEnabled && (
                              <span className="ml-2 inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium bg-orange-100 text-orange-700 align-middle">payouts off</span>
                            )}
                          </p>
                          <p className="text-xs text-slate-400 font-mono">{c.email}</p>
                        </td>
                        <td className="px-3 py-3 text-right text-slate-600 tabular-nums">
                          {c.tips}
                          <span className="block text-xs text-slate-400">{c.supporters} {c.supporters === 1 ? 'person' : 'people'}</span>
                        </td>
                        <td className="px-3 py-3 text-right text-slate-700 tabular-nums">{money(c.grossCents)}</td>
                        <td className="px-3 py-3 text-right text-slate-700 tabular-nums">{money(c.netCents)}</td>
                        <td className="px-5 py-3 text-right font-semibold text-slate-900 tabular-nums">{money(c.feeCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>

        <Panel title="Top stories">
          {stories.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-400">No story tips yet. Tips from a profile page aren&apos;t tied to a story.</p>
          ) : (
            <ul className="divide-y divide-slate-50">
              {stories.map(s => (
                <li key={s.id} className="px-5 py-3 flex items-start gap-3">
                  <BookOpen size={14} className="text-slate-400 mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <Link href={s.storySlug ? `/story/${s.storySlug}` : `/play/${s.id}`} className="block text-sm font-medium text-slate-800 truncate hover:underline">
                      {s.title}
                    </Link>
                    <p className="text-xs text-slate-400 truncate">{s.creator ?? 'Unknown creator'} · {s.tips} {s.tips === 1 ? 'tip' : 'tips'}</p>
                  </div>
                  <span className="text-sm font-semibold text-slate-900 tabular-nums">{money(s.grossCents)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Recent tips" note="latest 25, all statuses">
        {recent.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-400">No tips yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead>
                <tr className="text-xs text-slate-500 uppercase tracking-wide border-b border-slate-100">
                  <th className="text-left px-5 py-2.5 font-semibold">Date</th>
                  <th className="text-left px-3 py-2.5 font-semibold">From → to</th>
                  <th className="text-left px-3 py-2.5 font-semibold">For</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Status</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Amount</th>
                  <th className="text-right px-5 py-2.5 font-semibold">Fee</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {recent.map(r => (
                  <tr key={r.id}>
                    <td className="px-5 py-2.5 text-slate-500 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5"><CalendarDays size={12} />{dateLabel(r.paidAt ?? r.createdAt)}</span>
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">
                      <span className={r.fromName ? '' : 'text-slate-400 italic'}>{r.fromName ?? 'Guest'}</span>
                      <span className="text-slate-300 mx-1.5">→</span>
                      {r.toName ?? r.toEmail}
                      {r.hasMessage && <span className="ml-2 text-xs text-slate-400">with note</span>}
                    </td>
                    <td className="px-3 py-2.5 text-slate-500 max-w-[200px] truncate">{r.storyTitle ?? 'Profile'}</td>
                    <td className="px-3 py-2.5">
                      <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_CHIP[r.status] ?? STATUS_CHIP.pending}`}>
                        {r.status === 'failed' ? 'abandoned' : r.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-700 tabular-nums">{money(r.amountCents)}</td>
                    <td className="px-5 py-2.5 text-right text-slate-900 font-semibold tabular-nums">{r.status === 'paid' ? money(r.feeCents) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  )
}
