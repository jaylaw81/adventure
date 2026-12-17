'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Table2, LineChart } from 'lucide-react'
import type { TrendRow } from '@/lib/socialStats'
import { PLATFORM_LABEL, type Platform } from '@/lib/socialPlatforms'

// Colour-blind-safe categorical slots 1–4 (validated: worst adjacent CVD ΔE 11.8, normal-vision ΔE 23.8).
// Three sit under 3:1 on white, so every line carries a direct label and the table view is one click away.
// Colours follow the platform, never its rank, so a filter never repaints a line.
export const PLATFORM_COLOR: Record<Platform, string> = {
  facebook: '#257de0', // blue
  mastodon: '#f47230', // orange
  bluesky:  '#00b894', // aqua
  threads:  '#f2a600', // yellow
}

type Metric = 'followers' | 'visits' | 'signups' | 'posts'
type Range = 'day' | 'month' | 'year' | 'all'
type Grain = 'day' | 'week' | 'month' | 'year'

const METRICS: { value: Metric; label: string }[] = [
  { value: 'followers', label: 'Followers' },
  { value: 'visits',    label: 'Visits' },
  { value: 'signups',   label: 'Signups' },
  { value: 'posts',     label: 'Posts' },
]
const RANGES: { value: Range; label: string; hint: string }[] = [
  { value: 'day',   label: 'Day',      hint: 'Last 30 days, one point per day' },
  { value: 'month', label: 'Month',    hint: 'Last 12 months, one point per month' },
  { value: 'year',  label: 'Year',     hint: 'One point per year' },
  { value: 'all',   label: 'All time', hint: 'Everything since tracking began' },
]

// ── Dates (all UTC, matching how the server buckets days) ───────────────────

const DAY = 86_400_000
const iso = (t: number) => new Date(t).toISOString().slice(0, 10)
const parse = (d: string) => Date.parse(`${d}T00:00:00Z`)
const monday = (d: string) => { const t = parse(d); const wd = (new Date(t).getUTCDay() + 6) % 7; return iso(t - wd * DAY) }
const keyFor = (d: string, g: Grain) => g === 'day' ? d : g === 'week' ? monday(d) : g === 'month' ? d.slice(0, 7) : d.slice(0, 4)
const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { ...opts, timeZone: 'UTC' })
const fDay = fmt({ month: 'short', day: 'numeric' })
const fMonth = fmt({ month: 'short', year: 'numeric' })
function bucketLabel(k: string, g: Grain, long = false) {
  if (g === 'year') return k
  if (g === 'month') return fMonth.format(parse(`${k}-01`))
  const s = fDay.format(parse(k))
  return g === 'week' && long ? `Week of ${s}` : s
}

function buckets(range: Range, first: string | null): { keys: string[]; grain: Grain } {
  const today = iso(Date.now())
  if (range === 'day') return { grain: 'day', keys: Array.from({ length: 30 }, (_, i) => iso(parse(today) - (29 - i) * DAY)) }
  if (range === 'month') {
    const now = new Date()
    return { grain: 'month', keys: Array.from({ length: 12 }, (_, i) => {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (11 - i), 1))
      return iso(d.getTime()).slice(0, 7)
    }) }
  }
  const start = first ?? today
  if (range === 'year') {
    const a = Number(start.slice(0, 4)), b = Number(today.slice(0, 4))
    return { grain: 'year', keys: Array.from({ length: b - a + 1 }, (_, i) => String(a + i)) }
  }
  const span = (parse(today) - parse(start)) / DAY
  const grain: Grain = span <= 120 ? 'day' : span <= 730 ? 'week' : 'month'
  const keys: string[] = []
  for (let t = parse(start); t <= parse(today); t += DAY) {
    const k = keyFor(iso(t), grain)
    if (keys[keys.length - 1] !== k) keys.push(k)
  }
  return { grain, keys }
}

/** Followers are a level (last snapshot in the bucket); the rest are counts (summed). */
function series(rows: TrendRow[], platform: Platform, metric: Metric, keys: string[], grain: Grain): (number | null)[] {
  const idx = new Map(keys.map((k, i) => [k, i]))
  const out: (number | null)[] = keys.map(() => (metric === 'followers' ? null : 0))
  for (const r of rows) {
    if (r.platform !== platform) continue
    const i = idx.get(keyFor(r.date, grain))
    if (i === undefined) continue
    if (metric === 'followers') { if (r.followers !== null) out[i] = r.followers } // rows are date-sorted, so the last wins
    else out[i] = (out[i] ?? 0) + r[metric]
  }
  return out
}

function niceMax(v: number) {
  if (v <= 4) return 4
  const p = 10 ** Math.floor(Math.log10(v)), n = v / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p
}

// ── Component ───────────────────────────────────────────────────────────────

export default function SocialTrendChart({ rows, platforms }: { rows: TrendRow[]; platforms: Platform[] }) {
  const [metric, setMetric] = useState<Metric>('followers')
  const [range, setRange] = useState<Range>('day')
  const [shown, setShown] = useState<Platform[] | 'all'>('all')
  const [table, setTable] = useState(false)
  const [hover, setHover] = useState<number | null>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(720)

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(320, e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [table])

  const visible = shown === 'all' ? platforms : platforms.filter(p => shown.includes(p))
  const first = rows.find(r => metric !== 'followers' || r.followers !== null)?.date ?? null
  const { keys, grain } = useMemo(() => buckets(range, first), [range, first])
  const data = useMemo(
    () => visible.map(p => ({ platform: p, values: series(rows, p, metric, keys, grain) })),
    [rows, visible, metric, keys, grain],
  )
  const firstFollowerDay = rows.find(r => r.followers !== null)?.date

  function toggle(p: Platform) {
    setHover(null)
    if (shown === 'all') return setShown([p]) // from "All", a click focuses on that one platform
    const next = shown.includes(p) ? shown.filter(x => x !== p) : [...shown, p]
    setShown(next.length === 0 || next.length === platforms.length ? 'all' : next)
  }

  // Geometry
  const H = 280, M = { top: 16, right: 132, bottom: 30, left: 44 }
  const iw = width - M.left - M.right, ih = H - M.top - M.bottom
  const max = niceMax(Math.max(0, ...data.flatMap(d => d.values.filter((v): v is number => v !== null))))
  const x = (i: number) => M.left + (keys.length === 1 ? iw / 2 : (i / (keys.length - 1)) * iw)
  const y = (v: number) => M.top + ih - (v / max) * ih
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => f * max)
  const labelEvery = Math.max(1, Math.ceil(keys.length / Math.max(2, Math.floor(iw / 72))))
  const markers = keys.length <= 14
  const empty = data.every(d => d.values.every(v => v === null || v === 0))

  // Direct end labels: at each line's last value, nudged apart so they never collide
  const ends = data
    .map(d => { const i = d.values.findLastIndex(v => v !== null); return i < 0 ? null : { platform: d.platform, value: d.values[i]!, y: y(d.values[i]!) } })
    .filter((e): e is NonNullable<typeof e> => !!e)
    .sort((a, b) => a.y - b.y)
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 16) ends[i].y = ends[i - 1].y + 16
  const overflow = ends.length ? ends[ends.length - 1].y - (M.top + ih) : 0
  if (overflow > 0) for (const e of ends) e.y -= overflow

  const path = (values: (number | null)[]) => {
    let d = '', pen = false
    values.forEach((v, i) => {
      if (v === null) { pen = false; return }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`
      pen = true
    })
    return d
  }

  function pick(clientX: number) {
    const r = wrap.current?.getBoundingClientRect()
    if (!r || keys.length === 0) return
    const px = clientX - r.left - M.left
    setHover(Math.max(0, Math.min(keys.length - 1, Math.round(keys.length === 1 ? 0 : (px / iw) * (keys.length - 1)))))
  }

  const seg = (on: boolean) =>
    `px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${on ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`
  const hoverRows = hover === null ? [] : data
    .map(d => ({ platform: d.platform, v: d.values[hover] }))
    .sort((a, b) => (b.v ?? -1) - (a.v ?? -1))

  return (
    <section aria-labelledby="trend-heading" className="bg-white border border-slate-200 rounded-xl shadow-sm mb-6">
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 rounded-t-xl flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="trend-heading" className="text-sm font-semibold text-slate-700">Platforms over time</h2>
          <p className="text-xs text-slate-400">{RANGES.find(r => r.value === range)!.hint}{grain === 'week' ? ', grouped by week' : ''}. Days are in UTC.</p>
        </div>
        <button
          type="button"
          onClick={() => setTable(t => !t)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
        >
          {table ? <><LineChart size={13} /> Show chart</> : <><Table2 size={13} /> Show table</>}
        </button>
      </div>

      {/* Filters: one row above the chart */}
      <div className="px-5 pt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div role="group" aria-label="Measure" className="inline-flex bg-slate-100 rounded-lg p-0.5">
          {METRICS.map(m => (
            <button key={m.value} type="button" aria-pressed={metric === m.value} onClick={() => { setMetric(m.value); setHover(null) }} className={seg(metric === m.value)}>{m.label}</button>
          ))}
        </div>
        <div role="group" aria-label="Time range" className="inline-flex bg-slate-100 rounded-lg p-0.5">
          {RANGES.map(r => (
            <button key={r.value} type="button" aria-pressed={range === r.value} onClick={() => { setRange(r.value); setHover(null) }} className={seg(range === r.value)} title={r.hint}>{r.label}</button>
          ))}
        </div>
        <div role="group" aria-label="Platforms" className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={shown === 'all'}
            onClick={() => { setShown('all'); setHover(null) }}
            className={`px-2.5 py-1 text-xs font-medium rounded-full border transition-colors ${shown === 'all' ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 text-slate-600 hover:border-slate-400'}`}
          >All platforms</button>
          {platforms.map(p => {
            const on = shown === 'all' || shown.includes(p)
            return (
              <button
                key={p}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(p)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-full border transition-colors ${on ? 'border-slate-300 bg-white text-slate-800' : 'border-dashed border-slate-200 text-slate-400 hover:text-slate-600'}`}
              >
                <span aria-hidden className="w-3.5 h-[3px] rounded-full" style={{ background: on ? PLATFORM_COLOR[p] : '#cbd5e1' }} />
                {PLATFORM_LABEL[p]}
              </button>
            )
          })}
        </div>
      </div>

      <div className="px-5 pb-4 pt-3">
        {table ? (
          <div className="overflow-x-auto max-h-80 overflow-y-auto border border-slate-100 rounded-lg">
            <table className="w-full text-sm">
              <caption className="sr-only">{METRICS.find(m => m.value === metric)!.label} by platform</caption>
              <thead className="bg-slate-50 text-xs text-slate-500 sticky top-0">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold">{grain === 'year' ? 'Year' : grain === 'month' ? 'Month' : grain === 'week' ? 'Week of' : 'Day'}</th>
                  {data.map(d => <th key={d.platform} className="text-right px-3 py-2 font-semibold">{PLATFORM_LABEL[d.platform]}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {keys.map((k, i) => ({ k, i })).reverse().map(({ k, i }) => (
                  <tr key={k}>
                    <td className="px-3 py-1.5 text-slate-600">{bucketLabel(k, grain)}</td>
                    {data.map(d => <td key={d.platform} className="px-3 py-1.5 text-right tabular-nums text-slate-900">{d.values[i] ?? '—'}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div ref={wrap} className="relative" onPointerLeave={() => setHover(null)}>
            <svg width={width} height={H} role="img" aria-label={`${METRICS.find(m => m.value === metric)!.label} by platform over time`} className="block">
              {ticks.map(t => (
                <g key={t}>
                  <line x1={M.left} x2={M.left + iw} y1={y(t)} y2={y(t)} stroke={t === 0 ? '#cbd5e1' : '#f1f5f9'} />
                  <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="#94a3b8" className="tabular-nums">
                    {Number.isInteger(t) ? t.toLocaleString() : t.toFixed(1)}
                  </text>
                </g>
              ))}
              {keys.map((k, i) => (i % labelEvery === 0 || i === keys.length - 1) && (i === keys.length - 1 || keys.length - 1 - i >= labelEvery * 0.6) && (
                <text key={k} x={x(i)} y={H - 8} textAnchor="middle" fontSize={11} fill="#94a3b8">{bucketLabel(k, grain)}</text>
              ))}
              {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + ih} stroke="#94a3b8" strokeDasharray="3 3" />}
              {data.map(d => (
                <g key={d.platform}>
                  <path d={path(d.values)} fill="none" stroke={PLATFORM_COLOR[d.platform]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                  {d.values.map((v, i) => v !== null && (markers || hover === i || d.values[i - 1] == null && d.values[i + 1] == null) && (
                    <circle key={i} cx={x(i)} cy={y(v)} r={4} fill={PLATFORM_COLOR[d.platform]} stroke="#fff" strokeWidth={2} />
                  ))}
                </g>
              ))}
              {ends.map(e => (
                <g key={e.platform}>
                  <line x1={M.left + iw + 8} x2={M.left + iw + 20} y1={e.y} y2={e.y} stroke={PLATFORM_COLOR[e.platform]} strokeWidth={3} strokeLinecap="round" />
                  <text x={M.left + iw + 25} y={e.y} dy="0.32em" fontSize={12} fill="#334155">
                    {PLATFORM_LABEL[e.platform]} <tspan fontWeight={600} fill="#0f172a">{e.value.toLocaleString()}</tspan>
                  </text>
                </g>
              ))}
              {empty && (
                <text x={M.left + iw / 2} y={M.top + ih / 2} textAnchor="middle" fontSize={13} fill="#94a3b8">
                  {metric === 'followers' ? 'No follower snapshots in this range yet' : `No ${metric} in this range yet`}
                </text>
              )}
              <rect
                x={M.left - 10} y={M.top} width={iw + 20} height={ih} fill="transparent" tabIndex={0}
                aria-label="Chart values. Use the left and right arrow keys to move between points."
                className="outline-none focus-visible:stroke-slate-400"
                onPointerMove={e => pick(e.clientX)}
                onFocus={() => setHover(h => h ?? keys.length - 1)}
                onBlur={() => setHover(null)}
                onKeyDown={e => {
                  if (e.key === 'ArrowLeft') { e.preventDefault(); setHover(h => Math.max(0, (h ?? keys.length) - 1)) }
                  if (e.key === 'ArrowRight') { e.preventDefault(); setHover(h => Math.min(keys.length - 1, (h ?? -1) + 1)) }
                }}
              />
            </svg>

            {hover !== null && (
              <div
                role="status"
                className="pointer-events-none absolute top-2 z-10 min-w-36 rounded-lg border border-slate-200 bg-white/95 px-3 py-2 shadow-lg text-xs"
                style={x(hover) > width / 2 ? { right: width - x(hover) + 12 } : { left: x(hover) + 12 }}
              >
                <p className="font-medium text-slate-500 mb-1">{bucketLabel(keys[hover], grain, true)}</p>
                {hoverRows.map(r => (
                  <p key={r.platform} className="flex items-center gap-2 py-0.5">
                    <span aria-hidden className="w-3 h-[3px] rounded-full" style={{ background: PLATFORM_COLOR[r.platform] }} />
                    <span className="font-semibold text-slate-900 tabular-nums w-8">{r.v ?? '—'}</span>
                    <span className="text-slate-600">{PLATFORM_LABEL[r.platform]}</span>
                  </p>
                ))}
              </div>
            )}
          </div>
        )}
        {metric === 'followers' && firstFollowerDay && (
          <p className="text-[11px] text-slate-400 mt-2">
            Follower counts come from a daily snapshot that began on {fDay.format(parse(firstFollowerDay))}; today shows the live count. A month or year shows its last count. Visits, signups and posts are totals.
          </p>
        )}
      </div>
    </section>
  )
}
