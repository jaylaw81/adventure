'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ACQUISITION_SOURCE_LABELS } from '@/lib/acquisitionSources'

interface GrowthData {
  writtenWords: number
  activation: Record<string, number>
  depth: { start: string; stories: number; medianScenes: number; medianWords: number; written: number; withChoices: number; published: number }[]
  firstStory: { month: string; signups: number; withStory: number; medianMinutes: number | null }[]
  sources: { source: string; signups: number; withStory: number; paid: number }[]
  traffic: { category: string; last30: number; prior30: number }[]
  usage: { invites: number; invitesJoined: number; invitesRewarded: number; reviews: number; reviewsWithText: number; surveyResponses: number; feedback: number }
  readers: { id: string; title: string; storyType: string | null; starts: number; completions: number; topExit: string | null; topExitCount: number | null }[]
}

export const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '–')

function formatMinutes(m: number | null): string {
  if (m === null) return '–'
  if (m < 60) return `${Math.round(m)} min`
  if (m < 2880) return `${Math.round(m / 60)} hr`
  return `${Math.round(m / 1440)} days`
}

export function Card({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
      <h3 className="text-sm font-semibold text-slate-700">{title}</h3>
      {note && <p className="text-xs text-slate-400 mt-1">{note}</p>}
      <div className="mt-4">{children}</div>
    </div>
  )
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-slate-400">{children}</p>
}

export function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-slate-400 text-right">
            {head.map((h, i) => <th key={h} className={`font-medium pb-2 pl-3 ${i === 0 ? 'text-left pl-0' : ''}`}>{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-50">
          {rows.map((r, ri) => (
            <tr key={ri}>
              {r.map((c, i) => (
                <td key={i} className={`py-1.5 pl-3 tabular-nums ${i === 0 ? 'text-left pl-0 text-slate-700 font-medium' : 'text-right text-slate-500'}`}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function GrowthInsights() {
  const [data, setData] = useState<GrowthData | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    fetch('/api/admin/insights/growth')
      .then(r => { if (!r.ok) throw new Error(); return r.json() })
      .then(setData)
      .catch(() => setError(true))
  }, [])

  const heading = (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Growth &amp; conversion</h2>
      <p className="text-xs text-slate-400">
        The upgrade funnel, subscriptions, cancellations, emails and deleted accounts are on <Link href="/admin" className="text-violet-600 hover:underline">Overview</Link>.
      </p>
    </div>
  )
  if (error) return <section>{heading}<p className="text-sm text-red-600">Couldn&apos;t load growth data.</p></section>
  if (!data) return <section>{heading}<p className="text-sm text-slate-400">Loading…</p></section>

  const a = data.activation
  const funnel = [
    { label: 'Signed up', all: a.signups, recent: a.signups90 },
    { label: 'Created a story', all: a.story, recent: a.story90 },
    { label: 'Story has choices', all: a.choices, recent: a.choices90 },
    { label: `Wrote ${data.writtenWords}+ words`, all: a.written, recent: a.written90 },
    { label: 'Published', all: a.published, recent: a.published90 },
    { label: 'Ever paid (any step)', all: a.paid, recent: a.paid90 },
  ]
  return (
    <section>
      {heading}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title="Activation funnel" note="Self-serve users. Each step includes the one before it, except paid.">
          <div className="space-y-2.5">
            {funnel.map(s => (
              <div key={s.label}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-600 font-medium">{s.label}</span>
                  <span className="text-slate-400 tabular-nums">
                    {s.all} · {pct(s.all, a.signups)} <span className="text-slate-300">|</span> last 90d: {s.recent} · {pct(s.recent, a.signups90)}
                  </span>
                </div>
                <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-violet-500 rounded-full" style={{ width: pct(s.all, a.signups) }} />
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Sign-up to paid by source" note="Self-reported at sign-up. Many users have no source recorded.">
          <Table
            head={['Source', 'Signups', 'Wrote a story', 'Paid', 'Paid %']}
            rows={data.sources.map(s => [ACQUISITION_SOURCE_LABELS[s.source] ?? s.source, s.signups, s.withStory, s.paid, pct(s.paid, s.signups)])}
          />
        </Card>

        <Card title="Story depth by starting point" note={`"Written" = ${data.writtenWords}+ words. Templates begin with placeholder text.`}>
          <Table
            head={['Start', 'Stories', 'Med. scenes', 'Med. words', 'Written', 'Published']}
            rows={data.depth.map(d => [d.start, d.stories, Math.round(d.medianScenes), Math.round(d.medianWords), pct(d.written, d.stories), pct(d.published, d.stories)])}
          />
        </Card>

        <Card title="Time to first story" note="By sign-up month. Very short times suggest quick starts rather than finished stories.">
          <Table
            head={['Month', 'Signups', 'Made a story', 'Median time']}
            rows={data.firstStory.map(m => [m.month, m.signups, pct(m.withStory, m.signups), formatMinutes(m.medianMinutes)])}
          />
        </Card>

        <Card title="Reader traffic by source" note="Reads by referrer category.">
          {data.traffic.length === 0
            ? <Empty>No reads recorded in the last 60 days.</Empty>
            : <Table head={['Category', 'Last 30 days', 'Prior 30 days']} rows={data.traffic.map(t => [t.category, t.last30, t.prior30])} />}
        </Card>

        <Card title="Feature use">
          <Table
            head={['Feature', 'Count']}
            rows={[
              ['Friend invites sent', data.usage.invites],
              ['Invites that signed up', data.usage.invitesJoined],
              ['Invites rewarded', data.usage.invitesRewarded],
              ['Story reviews', data.usage.reviews],
              ['Reviews with text', data.usage.reviewsWithText],
              ['Survey responses', data.usage.surveyResponses],
              ['Site feedback', data.usage.feedback],
            ]}
          />
        </Card>

        <Card title="Reader drop-off by story" note="Approximate: going back or replaying counts as another view.">
          {data.readers.length === 0
            ? <Empty>No reader journeys recorded yet.</Empty>
            : (
              <Table
                head={['Story', 'Starts', 'Completed', 'Most exits']}
                rows={data.readers.map(r => [
                  r.title,
                  r.starts,
                  r.storyType === 'storybook' ? 'n/a' : pct(Math.min(r.completions, r.starts), r.starts),
                  r.topExit ? `${r.topExit} (${r.topExitCount})` : '–',
                ])}
              />
            )}
        </Card>
      </div>
    </section>
  )
}
