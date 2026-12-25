'use client'

import { useEffect, useState } from 'react'
import type { Demographics, DemographicGroup, VisitorCount } from '@/lib/demographics'
import { Card, Empty, Table, pct } from './GrowthInsights'

function Bars({ rows, total }: { rows: { label: string; value: number }[]; total: number }) {
  return (
    <div className="space-y-2.5">
      {rows.map(r => (
        <div key={r.label}>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-600 font-medium">{r.label}</span>
            <span className="text-slate-500 tabular-nums">{r.value.toLocaleString()} · {pct(r.value, total)}</span>
          </div>
          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div className="h-full bg-violet-500 rounded-full" style={{ width: total > 0 ? `${(r.value / total) * 100}%` : 0 }} />
          </div>
        </div>
      ))}
    </div>
  )
}

const groupRows = (groups: DemographicGroup[]) => groups.map(g => [
  g.label, g.users, pct(g.withStory, g.users), pct(g.published, g.users), pct(g.paid, g.users),
])

const GROUP_HEAD = ['Users', 'Made a story', 'Published', 'Ever paid']

function Visitors({ rows }: { rows: VisitorCount[] | undefined }) {
  if (!rows) return <Empty>Google Analytics isn&apos;t connected or didn&apos;t respond.</Empty>
  if (rows.length === 0) return <Empty>No visitors recorded in the last 30 days.</Empty>
  return <Table head={['', 'Visitors']} rows={rows.map(r => [r.label.replace(/^./, c => c.toUpperCase()), r.visitors.toLocaleString()])} />
}

export default function DemographicsInsights() {
  const [data, setData] = useState<Demographics | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    fetch('/api/admin/insights/demographics')
      .then(r => { if (!r.ok) throw new Error(); return r.json() })
      .then(setData)
      .catch(() => setError(true))
  }, [])

  const heading = <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Demographics</h2>
  if (error) return <section>{heading}<p className="text-sm text-red-600">Couldn&apos;t load demographics.</p></section>
  if (!data) return <section>{heading}<p className="text-sm text-slate-400">Loading…</p></section>

  const withAge = data.ages.reduce((n, g) => n + g.users, 0)
  const left = [
    data.noBirthDate > 0 && `${data.noBirthDate} gave no birth date`,
    data.implausibleAge > 0 && `${data.implausibleAge} gave one that can't be right`,
  ].filter(Boolean).join(' and ')

  return (
    <section>
      {heading}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card
          title="Age"
          note={`From birth dates on ${withAge} of ${data.totalUsers} accounts.${data.medianAge !== null ? ` Median age ${data.medianAge}.` : ''}${left ? ` Left out: ${left}.` : ''}`}
        >
          <Bars rows={data.ages.map(g => ({ label: g.label, value: g.users }))} total={withAge} />
        </Card>

        <Card title="What each age group does" note="Share of each group. Small groups swing a lot, so check the user count first.">
          <Table head={['Age', ...GROUP_HEAD]} rows={groupRows(data.ages)} />
        </Card>

        <Card title="Visitors by country" note="Top 10, last 30 days, from Google Analytics. Includes visitors without an account.">
          <Visitors rows={data.visitors?.countries} />
        </Card>

        <Card title="Visitors by device" note="Last 30 days, from Google Analytics. Includes visitors without an account.">
          <Visitors rows={data.visitors?.devices} />
        </Card>

        <Card title="Language" note="The reading language on each account. English is the default, so it includes people who never chose one.">
          <Table head={['Language', ...GROUP_HEAD]} rows={groupRows(data.languages)} />
        </Card>
      </div>
    </section>
  )
}
