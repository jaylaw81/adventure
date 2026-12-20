'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Coins, Wallet, Percent, Lock, CalendarDays, BookOpen, AlertTriangle } from 'lucide-react'
import type { AdminChapterSales } from '@/lib/adminChapterSales'
import { money, monthLabel, dateLabel, STATUS_CHIP, Stat, Panel } from './TipEarnings'

export default function ChapterSalesEarnings() {
  const [data, setData] = useState<AdminChapterSales | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    fetch('/api/admin/earnings/chapters')
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then(setData)
      .catch(() => setError(true))
  }, [])

  return (
    <section className="mt-10" aria-labelledby="chapter-sales-heading">
      <div className="mb-4">
        <h2 id="chapter-sales-heading" className="text-xl font-bold text-slate-900">Chapter sales</h2>
        <p className="text-slate-500 text-sm mt-1">
          Readers unlocking paid chapters or whole stories. StoryQuestor keeps a {data?.feePercent ?? 10}% platform fee; Stripe&apos;s processing fee comes out of the writer&apos;s share.
        </p>
      </div>

      {error && <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-400 text-sm">Failed to load chapter sales.</div>}
      {!error && !data && <div className="p-8 text-center text-slate-400 text-sm">Loading chapter sales…</div>}
      {data && <SalesBody data={data} />}
    </section>
  )
}

function Rows({ items }: { items: [string, number, string?][] }) {
  return (
    <dl className="divide-y divide-slate-50 text-sm">
      {items.map(([label, n, tone]) => (
        <div key={label} className="flex items-center justify-between px-5 py-2.5">
          <dt className="text-slate-700">{label}</dt>
          <dd className={`font-semibold tabular-nums ${tone ?? 'text-slate-900'}`}>{n}</dd>
        </div>
      ))}
    </dl>
  )
}

function SalesBody({ data }: { data: AdminChapterSales }) {
  const { totals, readerFees, setup, releases, months, writers, stories, recent } = data
  const avg = totals.paidCount ? totals.grossCents / totals.paidCount : 0
  const maxMonth = Math.max(...months.map(m => m.grossCents), 1)
  const allFees = totals.feeCents + readerFees.tipFeeCents
  const allFees30d = totals.fee30dCents + readerFees.tipFee30dCents

  return (
    <>
      {setup.unbuyableStories > 0 && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-800">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <p>
            <strong>{setup.unbuyableStories} published {setup.unbuyableStories === 1 ? 'story has' : 'stories have'} paid chapters readers can&apos;t buy</strong>,
            because the writer hasn&apos;t set up payouts or is no longer on Monthly or Yearly. Readers see those chapters locked.
          </p>
        </div>
      )}
      {totals.stalePendingCount > 0 && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <p>
            <strong>{totals.stalePendingCount} {totals.stalePendingCount === 1 ? 'purchase has' : 'purchases have'} been pending for over a day.</strong>{' '}
            Usually an abandoned checkout, but if Stripe shows it paid, the webhook didn&apos;t arrive. Check the Stripe dashboard.
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Stat
          label="Sales fees earned"
          value={money(totals.feeCents)}
          sub={`${money(totals.fee30dCents)} in the last 30 days`}
          icon={<Percent size={18} className="text-green-700" />}
          accent="bg-green-100"
        />
        <Stat
          label="Total sales"
          value={money(totals.grossCents)}
          sub={`${money(totals.gross30dCents)} in the last 30 days`}
          icon={<Coins size={18} className="text-amber-700" />}
          accent="bg-amber-100"
        />
        <Stat
          label="Sent to writers"
          value={money(totals.netCents)}
          sub={`across ${totals.sellerCount} ${totals.sellerCount === 1 ? 'writer' : 'writers'}, before Stripe fees`}
          icon={<Wallet size={18} className="text-blue-700" />}
          accent="bg-blue-100"
        />
        <Stat
          label="Sales"
          value={String(totals.paidCount)}
          sub={totals.paidCount
            ? `${totals.storyCount} whole story · ${totals.chapterCount} single · avg ${money(avg)}`
            : 'none yet'}
          icon={<Lock size={18} className="text-violet-700" />}
          accent="bg-violet-100"
        />
      </div>

      <div className="mb-6 rounded-xl border border-green-200 bg-green-50/60 px-5 py-4 flex flex-wrap items-baseline justify-between gap-3">
        <p className="text-sm text-green-900">
          <strong>All fees from reader payments:</strong> {money(allFees)}{' '}
          <span className="text-green-800/70">({money(totals.feeCents)} chapter sales + {money(readerFees.tipFeeCents)} tips)</span>
        </p>
        <p className="text-sm text-green-800/80">{money(allFees30d)} in the last 30 days · one-off revenue, not in MRR</p>
      </div>

      <div className="grid lg:grid-cols-3 gap-6 mb-6">
        <Panel title="By month" note="paid sales, last 12 months">
          {months.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-400">No chapter sales yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[360px]">
                <thead>
                  <tr className="text-xs text-slate-500 uppercase tracking-wide border-b border-slate-100">
                    <th className="text-left px-5 py-2.5 font-semibold">Month</th>
                    <th className="text-right px-3 py-2.5 font-semibold">Sales</th>
                    <th className="text-left px-3 py-2.5 font-semibold w-[35%]">Gross</th>
                    <th className="text-right px-5 py-2.5 font-semibold">Fees</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {months.map(m => (
                    <tr key={m.month}>
                      <td className="px-5 py-2.5 text-slate-700">{monthLabel(m.month)}</td>
                      <td className="px-3 py-2.5 text-right text-slate-600 tabular-nums">{m.sales}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 bg-slate-100 rounded-full h-2 overflow-hidden">
                            <div className="h-full bg-violet-500 rounded-full" style={{ width: `${(m.grossCents / maxMonth) * 100}%` }} />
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

        <Panel title="Selling setup" note="writers and stories">
          <Rows items={[
            ['Stories with paid chapters', setup.storiesWithPaid],
            ['Of those, published', setup.liveStoriesWithPaid],
            ['Paid chapters', setup.paidChapters],
            ['Writers with paid chapters', setup.writersWithPaid],
            ['Of those, able to sell', setup.writersReady],
            ['Published, but readers can\u2019t buy', setup.unbuyableStories, setup.unbuyableStories > 0 ? 'text-orange-600' : undefined],
          ]} />
          <div className="px-5 py-3 border-t border-slate-100 text-xs text-slate-400 flex flex-wrap gap-x-4 gap-y-1">
            <span>{totals.pendingCount} checkout{totals.pendingCount === 1 ? '' : 's'} pending</span>
            <span>{totals.failedCount} abandoned</span>
            <span>{totals.buyerCount} {totals.buyerCount === 1 ? 'reader has' : 'readers have'} bought</span>
          </div>
        </Panel>

        <Panel title="Releases and alerts">
          <Rows items={[
            ['Chapters scheduled', releases.scheduled],
            ['Chapters not released', releases.unreleased],
            ['Chapters announced, last 30 days', releases.announced30d],
            ['New-chapter notifications, last 30 days', releases.notifications30d],
            ['Chapter alert sign-ups', releases.alertSignups],
            ['Sign-ups, last 30 days', releases.alertSignups30d],
          ]} />
          <div className="px-5 py-3 border-t border-slate-100 text-xs text-slate-400">
            Alerts set on {releases.alertStories} {releases.alertStories === 1 ? 'story' : 'stories'}
          </div>
        </Panel>
      </div>

      <div className="grid lg:grid-cols-3 gap-6 mb-6">
        <div className="lg:col-span-2">
          <Panel title="Top writers" note="by sales">
            {writers.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-400">No writer has made a sale yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[560px]">
                  <thead>
                    <tr className="text-xs text-slate-500 uppercase tracking-wide border-b border-slate-100">
                      <th className="text-left px-5 py-2.5 font-semibold">Writer</th>
                      <th className="text-right px-3 py-2.5 font-semibold">Sales</th>
                      <th className="text-right px-3 py-2.5 font-semibold">Gross</th>
                      <th className="text-right px-3 py-2.5 font-semibold">To writer</th>
                      <th className="text-right px-5 py-2.5 font-semibold">Fees</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {writers.map(w => (
                      <tr key={w.email} className="hover:bg-slate-50 transition-colors">
                        <td className="px-5 py-3">
                          <p className="font-medium text-slate-800">
                            {w.username
                              ? <Link href={`/u/${w.username}`} className="hover:underline">{w.displayName || w.username}</Link>
                              : (w.displayName || '(no name)')}
                            {!w.payoutsEnabled && (
                              <span className="ml-2 inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium bg-orange-100 text-orange-700 align-middle">payouts off</span>
                            )}
                            {!w.canSell && (
                              <span className="ml-2 inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium bg-orange-100 text-orange-700 align-middle">plan can&apos;t sell</span>
                            )}
                          </p>
                          <p className="text-xs text-slate-400 font-mono">{w.email}</p>
                        </td>
                        <td className="px-3 py-3 text-right text-slate-600 tabular-nums">
                          {w.storySales + w.chapterSales}
                          <span className="block text-xs text-slate-400">{w.storySales} story · {w.chapterSales} single</span>
                        </td>
                        <td className="px-3 py-3 text-right text-slate-700 tabular-nums">{money(w.grossCents)}</td>
                        <td className="px-3 py-3 text-right text-slate-700 tabular-nums">{money(w.netCents)}</td>
                        <td className="px-5 py-3 text-right font-semibold text-slate-900 tabular-nums">{money(w.feeCents)}</td>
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
            <p className="px-5 py-8 text-center text-sm text-slate-400">No story has made a sale yet.</p>
          ) : (
            <ul className="divide-y divide-slate-50">
              {stories.map(s => (
                <li key={s.id} className="px-5 py-3 flex items-start gap-3">
                  <BookOpen size={14} className="text-slate-400 mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <Link href={s.storySlug ? `/story/${s.storySlug}` : `/play/${s.id}`} className="block text-sm font-medium text-slate-800 truncate hover:underline">
                      {s.title}
                    </Link>
                    <p className="text-xs text-slate-400 truncate">
                      {s.creator ?? 'Unknown writer'} · {s.paidChapters} paid {s.paidChapters === 1 ? 'chapter' : 'chapters'}
                      {s.storyPriceCents ? ` · ${money(s.storyPriceCents)} whole` : ''}
                    </p>
                    <p className="text-xs text-slate-400">{s.storySales} story · {s.chapterSales} single</p>
                  </div>
                  <span className="text-sm font-semibold text-slate-900 tabular-nums">{money(s.grossCents)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Recent purchases" note="latest 25, all statuses">
        {recent.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-400">No purchases yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[700px]">
              <thead>
                <tr className="text-xs text-slate-500 uppercase tracking-wide border-b border-slate-100">
                  <th className="text-left px-5 py-2.5 font-semibold">Date</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Reader → writer</th>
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
                      {r.buyerName || r.buyerEmail}
                      <span className="text-slate-300 mx-1.5">→</span>
                      {r.sellerName || r.sellerEmail}
                    </td>
                    <td className="px-3 py-2.5 text-slate-500 max-w-[240px] truncate">
                      {r.storyTitle ?? 'Deleted story'}
                      <span className="text-slate-400"> · {r.scope === 'story' ? 'whole story' : r.chapterTitle ?? 'deleted chapter'}</span>
                    </td>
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
