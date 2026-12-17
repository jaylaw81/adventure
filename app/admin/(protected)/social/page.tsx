'use client'

import { Fragment, useEffect, useState } from 'react'
import {
  Heart, Repeat2, MessageCircle, MousePointerClick, UserPlus, ExternalLink,
  AlertTriangle, Users, RefreshCw, Eye,
} from 'lucide-react'
import type { PostFormat, PlatformResult } from '@/lib/socialStats'
import type { AdminSocial } from '@/app/api/admin/social/route'
import { PLATFORM_LABEL, type Platform } from '@/lib/socialPlatforms'
import TestPostPanel from './TestPostPanel'
import SocialTrendChart, { PLATFORM_COLOR } from '@/components/admin/SocialTrendChart'
import { SHARE_METHOD_LABEL } from '@/lib/shareMethods'


const FORMAT_LABEL: Record<PostFormat, string> = {
  story: 'Featured story', blog: 'Blog post', choose: 'What would you choose?', prompt: 'Writing prompt', tip: 'Craft tip',
}
const FORMAT_CHIP: Record<PostFormat, string> = {
  story: 'bg-amber-100 text-amber-800', blog: 'bg-emerald-100 text-emerald-800',
  choose: 'bg-violet-100 text-violet-800', prompt: 'bg-sky-100 text-sky-800', tip: 'bg-slate-100 text-slate-700',
}

const n1 = (x: number) => (Math.round(x * 10) / 10).toString()
const dayLabel = (iso: string) => new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })
const dateLabel = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

function Sparkline({ points }: { points: number[] }) {
  if (points.length < 2) return null
  const min = Math.min(...points), max = Math.max(...points), span = max - min || 1
  const d = points.map((p, i) => `${(i / (points.length - 1)) * 100},${28 - ((p - min) / span) * 24}`).join(' ')
  return (
    <svg viewBox="0 0 100 30" className="w-24 h-7" preserveAspectRatio="none" aria-hidden>
      <polyline points={d} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

function Metric({ icon, value, label }: { icon: React.ReactNode; value: number | string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1 tabular-nums" title={label}>
      {icon}<span>{value}</span><span className="sr-only">{label}</span>
    </span>
  )
}

function PlatformCell({ r }: { r?: PlatformResult }) {
  if (!r) return <span className="text-xs text-slate-300">not posted</span>
  if (r.error) {
    return (
      <span className="inline-flex items-start gap-1 text-xs text-red-600" title={r.error}>
        <AlertTriangle size={13} className="mt-px shrink-0" /> Failed
      </span>
    )
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
      {r.stats ? (
        <>
          <Metric icon={<Heart size={12} className="text-rose-500" />} value={r.stats.likes} label="likes" />
          <Metric icon={<Repeat2 size={12} className="text-emerald-600" />} value={r.stats.reposts} label="reposts" />
          <Metric icon={<MessageCircle size={12} className="text-sky-600" />} value={r.stats.replies} label="replies" />
          {r.stats.views !== null && <Metric icon={<Eye size={12} className="text-slate-500" />} value={r.stats.views} label="views" />}
        </>
      ) : <span className="text-slate-300">no stats</span>}
      <Metric icon={<MousePointerClick size={12} className="text-amber-600" />} value={r.visits} label="visits to the site" />
      {r.signups > 0 && <Metric icon={<UserPlus size={12} className="text-violet-600" />} value={r.signups} label="signups" />}
      {r.url && (
        <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-slate-400 hover:text-slate-700" aria-label="Open post">
          <ExternalLink size={12} />
        </a>
      )}
    </div>
  )
}

export default function AdminSocialPage() {
  const [data, setData] = useState<AdminSocial | null>(null)
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(true)

  const fetchData = () =>
    fetch('/api/admin/social')
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then(d => { setData(d); setError(false) })
      .catch(() => setError(true))
      .finally(() => setLoading(false))
  const load = () => { setLoading(true); fetchData() }
  useEffect(() => { fetchData() }, [])

  return (
    <div className="p-4 md:p-8">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Social</h1>
          <p className="text-slate-500 text-sm mt-1">
            Automated social posts, how people responded, and the visits they sent to the site. Platform numbers refresh every 10 minutes.
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {error && <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-400 text-sm">Failed to load social data.</div>}
      {!error && !data && <div className="p-8 text-center text-slate-400 text-sm">Loading…</div>}
      {!error && <TestPostPanel onPosted={load} />}
      {data && <Upcoming data={data} />}
      {data && <Overview data={data} />}
    </div>
  )
}

/** Scheduled posts for the next 7 days, in the viewer's own time zone. */
function Upcoming({ data }: { data: AdminSocial }) {
  return (
    <section aria-labelledby="upcoming-heading" className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden mb-6">
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id="upcoming-heading" className="text-sm font-semibold text-slate-700">Upcoming posts</h2>
        <span className="text-xs text-slate-500">
          Next 7 days, in your time zone{data.enabled.length > 0 && `. Goes to ${data.enabled.map(p => PLATFORM_LABEL[p]).join(', ')}`}
        </span>
      </div>
      {data.upcoming.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-slate-500">No posts are scheduled.</p>
      ) : (
        <ol className="divide-y divide-slate-100">
          {data.upcoming.map((p, i) => {
            const day = dayLabel(p.at)
            const sameDay = i > 0 && dayLabel(data.upcoming[i - 1].at) === day
            return (
              <li key={p.at} className="px-5 py-2.5 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
                <time dateTime={p.at} className="flex w-52 shrink-0 gap-2 tabular-nums">
                  <span className={`w-24 ${sameDay ? 'text-slate-400' : 'font-medium text-slate-800'}`}>{day}</span>
                  <span className="text-slate-600">{timeLabel(p.at)}</span>
                </time>
                <span className={`shrink-0 px-2 py-0.5 rounded-full text-xs font-medium ${FORMAT_CHIP[p.format]}`}>{FORMAT_LABEL[p.format]}</span>
                <span className="min-w-0 text-slate-600">{p.detail}</span>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

function Overview({ data }: { data: AdminSocial }) {
  const [openPoll, setOpenPoll] = useState<string | null>(null)

  return (
    <>
      {!data.trackingReady && (
        <div className="mb-6 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm text-amber-900">
          Visit and signup tracking isn&apos;t switched on yet: the <code className="font-mono text-xs">social_events</code> table hasn&apos;t been created.
        </div>
      )}

      {data.platforms.length > 0 && <SocialTrendChart rows={data.trend} platforms={data.enabled} />}

      {/* Platform summaries */}
      <div className="grid md:grid-cols-2 gap-4 mb-6">
        {data.platforms.map(p => {
          const hist = data.followerHistory.map(h => h[p.platform as Platform]).filter((x): x is number => x !== null)
          return (
            <div key={p.platform} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
              <div className="flex items-center gap-2 mb-4">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: PLATFORM_COLOR[p.platform as Platform] }} />
                <h2 className="text-sm font-semibold text-slate-700">{PLATFORM_LABEL[p.platform as Platform]}</h2>
              </div>
              <div className="flex items-end justify-between gap-4 mb-4">
                <div>
                  <p className="text-xs text-slate-500 font-medium uppercase tracking-wide">Followers</p>
                  <p className="text-3xl font-bold text-slate-900 tabular-nums">{p.followers ?? '—'}</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {p.followerChange30d === null
                      ? 'growth shows after a few daily snapshots'
                      : `${p.followerChange30d >= 0 ? '+' : ''}${p.followerChange30d} in the last 30 days`}
                  </p>
                </div>
                <span className="text-slate-400"><Sparkline points={hist} /></span>
              </div>
              <dl className="grid grid-cols-4 gap-2 pt-4 border-t border-slate-100 text-center">
                {[
                  ['Posts', p.postsLast30d],
                  ['Failed', p.failuresLast30d],
                  ['Visits', p.visits30d],
                  ['Signups', p.signups30d],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dd className={`text-lg font-semibold tabular-nums ${label === 'Failed' && Number(value) > 0 ? 'text-red-600' : 'text-slate-900'}`}>{value}</dd>
                    <dt className="text-[11px] text-slate-500">{label}</dt>
                  </div>
                ))}
              </dl>
              <p className="text-[11px] text-slate-400 mt-3">
                Last 30 days. All time: {p.visitsAllTime} {p.visitsAllTime === 1 ? 'visit' : 'visits'}, {p.signupsAllTime} {p.signupsAllTime === 1 ? 'signup' : 'signups'}.
              </p>
            </div>
          )
        })}
      </div>

      {/* Format performance */}
      {data.byFormat.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden mb-6">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-700">What works</h2>
            <span className="text-xs text-slate-400">average per post</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[620px]">
              <thead>
                <tr className="text-xs text-slate-500 uppercase tracking-wide border-b border-slate-100">
                  <th className="text-left px-5 py-2.5 font-semibold">Format</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Posts</th>
                  {data.enabled.map(pl => (
                    <th key={pl} className="text-left px-3 py-2.5 font-semibold">{PLATFORM_LABEL[pl]}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {data.byFormat.map(f => (
                  <tr key={f.format}>
                    <td className="px-5 py-2.5">
                      <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${FORMAT_CHIP[f.format]}`}>{FORMAT_LABEL[f.format]}</span>
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-600 tabular-nums">{f.posts}</td>
                    {data.enabled.map(pl => {
                      const s = f.platforms[pl]
                      return (
                        <td key={pl} className="px-3 py-2.5 text-xs text-slate-600">
                          {s ? (
                            <span className="flex flex-wrap gap-x-3">
                              <Metric icon={<Heart size={12} className="text-rose-500" />} value={n1(s.avgLikes)} label="average likes" />
                              <Metric icon={<Repeat2 size={12} className="text-emerald-600" />} value={n1(s.avgReposts)} label="average reposts" />
                              <Metric icon={<MessageCircle size={12} className="text-sky-600" />} value={n1(s.avgReplies)} label="average replies" />
                              <Metric icon={<MousePointerClick size={12} className="text-amber-600" />} value={n1(s.visits / s.posts)} label="average visits" />
                            </span>
                          ) : <span className="text-slate-300">—</span>}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {data.writerShares && <WriterSharesPanel shares={data.writerShares} />}

      {/* Post history */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-700">Post history</h2>
          <span className="text-xs text-slate-400 flex flex-wrap gap-x-3">
            <span className="inline-flex items-center gap-1"><Heart size={11} /> likes</span>
            <span className="inline-flex items-center gap-1"><Repeat2 size={11} /> reposts</span>
            <span className="inline-flex items-center gap-1"><MessageCircle size={11} /> replies</span>
            <span className="inline-flex items-center gap-1"><MousePointerClick size={11} /> visits</span>
            <span className="inline-flex items-center gap-1"><UserPlus size={11} /> signups</span>
          </span>
        </div>
        {data.posts.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-400">No automated posts yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[820px]">
              <thead>
                <tr className="text-xs text-slate-500 uppercase tracking-wide border-b border-slate-100">
                  <th className="text-left px-5 py-2.5 font-semibold w-20">Date</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Post</th>
                  <th className="text-left px-5 py-2.5 font-semibold w-[22rem]">Results</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {data.posts.map(p => {
                  const poll = p.platforms.mastodon?.stats?.poll
                  const isOpen = openPoll === p.id
                  return (
                    <Fragment key={p.id}>
                      <tr className="align-top hover:bg-slate-50/60">
                        <td className="px-5 py-3 text-slate-500 whitespace-nowrap">{dateLabel(p.at)}</td>
                        <td className="px-3 py-3">
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium mb-1 ${FORMAT_CHIP[p.format]}`}>{FORMAT_LABEL[p.format]}</span>
                          <p className="font-medium text-slate-800 leading-snug">{p.title}</p>
                          {p.text && <p className="text-xs text-slate-500 mt-0.5 line-clamp-2 max-w-xl">{p.text}</p>}
                          {poll && poll.total > 0 && (
                            <button onClick={() => setOpenPoll(isOpen ? null : p.id)} className="mt-1 text-xs text-indigo-600 hover:underline">
                              {isOpen ? 'Hide' : 'Show'} poll results ({poll.total} {poll.total === 1 ? 'vote' : 'votes'}{poll.expired ? '' : ', still open'})
                            </button>
                          )}
                        </td>
                        <td className="px-5 py-3">
                          <div className="space-y-1.5">
                            {data.enabled.map(pl => (
                              <div key={pl} className="flex items-start gap-2">
                                <span className="inline-flex items-center gap-1.5 w-20 shrink-0 text-xs text-slate-500">
                                  <span className="w-1.5 h-1.5 rounded-full" style={{ background: PLATFORM_COLOR[pl] }} />{PLATFORM_LABEL[pl]}
                                </span>
                                <PlatformCell r={p.platforms[pl]} />
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                      {poll && isOpen && (
                        <tr className="bg-indigo-50/40">
                          <td />
                          <td colSpan={2} className="px-3 py-3">
                            <div className="max-w-md space-y-2">
                              {poll.options.map(o => {
                                const pct = poll.total ? Math.round((o.votes / poll.total) * 100) : 0
                                return (
                                  <div key={o.title}>
                                    <div className="flex justify-between text-xs text-slate-700 mb-0.5">
                                      <span>{o.title}</span><span className="tabular-nums">{o.votes} · {pct}%</span>
                                    </div>
                                    <div className="h-2 bg-white rounded-full overflow-hidden border border-indigo-100">
                                      <div className="h-full bg-indigo-500" style={{ width: `${pct}%` }} />
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="px-5 py-3 border-t border-slate-100 text-[11px] text-slate-400 flex items-center gap-1.5">
          <Users size={12} />
          Only Threads reports views. On Facebook, likes are all reactions and reposts are shares. Visits count people who clicked a post&apos;s link, from when tracking started. Mastodon and Threads stats cover the newest {data.perPostLimit} posts.
        </p>
      </div>
    </>
  )
}

/** Shares writers made from the publish popup, kept apart from our own automated posts above. */
function WriterSharesPanel({ shares }: { shares: NonNullable<AdminSocial['writerShares']> }) {
  const { last30d, allTime } = shares
  const rate = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '—')
  const used = shares.byMethod.filter(m => m.clicks + m.visits + m.signups > 0)
  return (
    <section id="writer-shares" aria-labelledby="writer-shares-heading" className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden mb-6 scroll-mt-6">
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id="writer-shares-heading" className="text-sm font-semibold text-slate-700">Shared by writers</h2>
        <span className="text-xs text-slate-500">From the popup after publishing. Last 30 days</span>
      </div>

      <dl className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-slate-100 border-b border-slate-100">
        {[
          { label: 'Share clicks', value: last30d.clicks, note: `${last30d.storiesShared} ${last30d.storiesShared === 1 ? 'story' : 'stories'}` },
          { label: 'Visits from shares', value: last30d.visits, note: last30d.clicks > 0 ? `${(last30d.visits / last30d.clicks).toFixed(1)} per click` : '—' },
          { label: 'Signups from shares', value: last30d.signups, note: `${rate(last30d.signups, last30d.visits)} of visits` },
          { label: 'All-time clicks', value: allTime.clicks, note: `${allTime.visits} visits, ${allTime.signups} signups` },
        ].map(s => (
          <div key={s.label} className="px-5 py-4">
            <dt className="text-xs text-slate-500">{s.label}</dt>
            <dd className="text-2xl font-bold text-slate-900 tabular-nums mt-0.5">{s.value.toLocaleString()}</dd>
            <dd className="text-[11px] text-slate-400 mt-0.5">{s.note}</dd>
          </div>
        ))}
      </dl>

      {used.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-slate-500">No writer shares in the last 30 days yet.</p>
      ) : (
        <div className="grid lg:grid-cols-2 items-start divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
          <div><table className="w-full text-sm">
            <caption className="sr-only">Writer shares by method</caption>
            <thead>
              <tr className="text-xs text-slate-500 border-b border-slate-100">
                <th className="text-left px-5 py-2.5 font-semibold">Shared to</th>
                <th className="text-right px-3 py-2.5 font-semibold">Clicks</th>
                <th className="text-right px-3 py-2.5 font-semibold">Visits</th>
                <th className="text-right px-5 py-2.5 font-semibold">Signups</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {used.map(m => (
                <tr key={m.method}>
                  <td className="px-5 py-2 text-slate-700">{SHARE_METHOD_LABEL[m.method]}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-600">{m.clicks}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-600">{m.visits}</td>
                  <td className="px-5 py-2 text-right tabular-nums text-slate-600">{m.signups}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
          <div><table className="w-full text-sm">
            <caption className="sr-only">Most shared stories</caption>
            <thead>
              <tr className="text-xs text-slate-500 border-b border-slate-100">
                <th className="text-left px-5 py-2.5 font-semibold">Story</th>
                <th className="text-right px-3 py-2.5 font-semibold">Clicks</th>
                <th className="text-right px-3 py-2.5 font-semibold">Visits</th>
                <th className="text-right px-5 py-2.5 font-semibold">Signups</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {shares.topStories.map(s => (
                <tr key={s.id}>
                  <td className="px-5 py-2 max-w-0 w-full">
                    <a href={s.slug ? `/story/${s.slug}` : `/play/${s.id}`} target="_blank" rel="noopener noreferrer" className="block truncate text-slate-700 hover:text-violet-700 hover:underline">{s.title}</a>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-600">{s.clicks}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-600">{s.visits}</td>
                  <td className="px-5 py-2 text-right tabular-nums text-slate-600">{s.signups}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </div>
      )}
      <p className="px-5 py-2.5 border-t border-slate-100 text-[11px] text-slate-400">
        A click means the writer opened the share window; the networks don&apos;t tell us whether they posted. Visits and signups come from the tagged links (utm_medium=share).
      </p>
    </section>
  )
}
