'use client'

import { CheckCircle2, AlertTriangle, ArrowRight, ExternalLink, Trophy, CircleSlash } from 'lucide-react'
import { FORMAT_NAME, MIN_POSTS, SETTLE_HOURS, type Insight, type SocialPerformance as Perf } from '@/lib/socialInsights'
import { PLATFORM_LABEL, type Platform } from '@/lib/socialPlatforms'
import type { PostFormat } from '@/lib/socialStats'

const n1 = (x: number) => (Math.round(x * 10) / 10).toString()

function InsightItem({ i }: { i: Insight }) {
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <p className="text-sm font-semibold text-slate-800">{i.title}</p>
      <p className="text-xs text-slate-500 mt-0.5">{i.evidence}</p>
      <p className="text-sm text-slate-700 mt-2 flex gap-1.5">
        <ArrowRight size={14} className="mt-0.5 shrink-0 text-slate-400" aria-hidden />
        <span><span className="font-medium">Next step:</span> {i.action}</span>
      </p>
      {i.link && (
        <a href={i.link.href} target="_blank" rel="noopener noreferrer" className="ml-5 mt-1 inline-flex items-center gap-1 text-xs font-medium text-violet-700 hover:text-violet-900">
          {i.link.label} <ExternalLink size={11} />
        </a>
      )}
    </li>
  )
}

function Column({ kind, items }: { kind: 'working' | 'not_working'; items: Insight[] }) {
  const working = kind === 'working'
  return (
    <div className={`rounded-lg border p-4 ${working ? 'border-emerald-200 bg-emerald-50/40' : 'border-amber-200 bg-amber-50/40'}`}>
      <h3 className={`flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide mb-3 ${working ? 'text-emerald-800' : 'text-amber-800'}`}>
        {working ? <CheckCircle2 size={14} aria-hidden /> : <AlertTriangle size={14} aria-hidden />}
        {working ? 'Working' : 'Not working'}
        <span className="font-normal normal-case tracking-normal text-slate-400">({items.length})</span>
      </h3>
      {items.length ? (
        <ul className="divide-y divide-slate-200/70">{items.map((i, n) => <InsightItem key={n} i={i} />)}</ul>
      ) : (
        <p className="text-sm text-slate-500">
          {working
            ? `Nothing stands out yet. A format needs ${MIN_POSTS} settled posts on a platform before it can be called.`
            : 'Nothing is clearly failing right now.'}
        </p>
      )}
    </div>
  )
}

export default function SocialPerformance({ perf, platforms }: { perf: Perf; platforms: Platform[] }) {
  const working = perf.insights.filter(i => i.kind === 'working')
  const notWorking = perf.insights.filter(i => i.kind === 'not_working')
  const formats = [...new Set(perf.cells.map(c => c.format))] as PostFormat[]
  const judged = perf.cells.filter(c => c.posts >= MIN_POSTS)
  const best = [...judged].filter(c => c.visitsPerPost >= 0.5).sort((a, b) => b.visitsPerPost - a.visitsPerPost)[0]

  return (
    <section aria-labelledby="perf-heading" className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden mb-6">
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
        <h2 id="perf-heading" className="text-sm font-semibold text-slate-700">What&apos;s working and what isn&apos;t</h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Based on {perf.settledPosts} {perf.settledPosts === 1 ? 'post' : 'posts'} at least {SETTLE_HOURS / 24} days old, so each has had time to collect reactions and clicks. Test posts are left out.
        </p>
      </div>

      <div className="p-5 grid md:grid-cols-2 gap-4 items-start">
        <Column kind="not_working" items={notWorking} />
        <Column kind="working" items={working} />
      </div>

      {perf.early.length > 0 && (
        <details className="px-5 pb-4 -mt-1 text-xs text-slate-500">
          <summary className="cursor-pointer select-none hover:text-slate-700">
            Too early to judge: {perf.early.length} format and platform {perf.early.length === 1 ? 'pairing has' : 'pairings have'} fewer than {MIN_POSTS} settled posts.
          </summary>
          <p className="mt-1.5 leading-relaxed">{perf.early.join(' · ')}</p>
        </details>
      )}

      {formats.length > 0 && (
        <div className="border-t border-slate-100 overflow-x-auto">
          <table className="w-full text-sm min-w-[620px]">
            <caption className="text-left px-5 pt-3 pb-1 text-xs font-semibold text-slate-500">
              Results by format: visits to the site and reactions (likes, reposts, replies), per post
            </caption>
            <thead>
              <tr className="text-xs text-slate-500 border-b border-slate-100">
                <th className="text-left px-5 py-2 font-semibold">Format</th>
                {platforms.map(p => <th key={p} className="text-left px-3 py-2 font-semibold">{PLATFORM_LABEL[p]}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {formats.map(f => (
                <tr key={f}>
                  <td className="px-5 py-2.5 text-slate-700 font-medium">{FORMAT_NAME[f].many}</td>
                  {platforms.map(p => {
                    const c = perf.cells.find(x => x.format === f && x.platform === p)
                    if (!c) return <td key={p} className="px-3 py-2.5 text-xs text-slate-300">not posted</td>
                    const early = c.posts < MIN_POSTS
                    const isBest = best && best.format === f && best.platform === p
                    const dead = !early && c.measured >= MIN_POSTS && c.reactions === 0 && c.visits === 0
                    return (
                      <td key={p} className={`px-3 py-2.5 text-xs tabular-nums ${early ? 'text-slate-400' : 'text-slate-700'} ${isBest ? 'bg-emerald-50' : ''}`}>
                        <span className="block">
                          <span className="font-semibold">{n1(c.visitsPerPost)}</span> visits · {' '}
                          {c.reactionsPerPost === null
                            ? <span title="This platform's reaction counts couldn't be read">— reactions</span>
                            : <><span className="font-semibold">{n1(c.reactionsPerPost)}</span> reactions</>}
                        </span>
                        <span className="flex items-center gap-1 text-[11px] text-slate-400 mt-0.5">
                          {c.posts} {c.posts === 1 ? 'post' : 'posts'}{early && ', too early'}
                          {isBest && <span className="inline-flex items-center gap-0.5 text-emerald-700 font-medium"><Trophy size={11} aria-hidden /> Most visits</span>}
                          {dead && <span className="inline-flex items-center gap-0.5 text-amber-700 font-medium"><CircleSlash size={11} aria-hidden /> No response</span>}
                        </span>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
