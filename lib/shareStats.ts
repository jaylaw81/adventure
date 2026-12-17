import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { SHARE_METHODS, type ShareMethod } from '@/lib/shareMethods'

export interface ShareCounts { clicks: number; visits: number; signups: number }
export interface WriterShares {
  last30d: ShareCounts & { storiesShared: number }
  allTime: ShareCounts
  byMethod: ({ method: ShareMethod } & ShareCounts)[] // last 30 days
  topStories: ({ id: string; title: string; slug: string | null } & ShareCounts)[] // last 30 days
}

const n = (v: unknown) => Number(v ?? 0)

/** Writer shares from the publish popup, for Admin > Social. Null if the table isn't there yet. */
export async function getWriterShares(): Promise<WriterShares | null> {
  try {
    const [methods, stories, totals] = await Promise.all([
      db.execute(sql`
        select method,
          count(*) filter (where type = 'click') as clicks,
          count(*) filter (where type = 'visit') as visits,
          count(*) filter (where type = 'signup') as signups
        from share_events where created_at >= now() - interval '30 days'
        group by method`),
      db.execute(sql`
        select a.id, a.title, a.story_slug as slug,
          count(*) filter (where e.type = 'click') as clicks,
          count(*) filter (where e.type = 'visit') as visits,
          count(*) filter (where e.type = 'signup') as signups
        from share_events e join adventures a on a.id = e.adventure_id
        where e.created_at >= now() - interval '30 days'
        group by a.id, a.title, a.story_slug
        order by visits desc, clicks desc
        limit 10`),
      db.execute(sql`
        select
          count(*) filter (where type = 'click') as clicks,
          count(*) filter (where type = 'visit') as visits,
          count(*) filter (where type = 'signup') as signups,
          count(*) filter (where type = 'click' and created_at >= now() - interval '30 days') as clicks30,
          count(*) filter (where type = 'visit' and created_at >= now() - interval '30 days') as visits30,
          count(*) filter (where type = 'signup' and created_at >= now() - interval '30 days') as signups30,
          count(distinct adventure_id) filter (where type = 'click' and created_at >= now() - interval '30 days') as stories30
        from share_events`),
    ])
    const rows = methods.rows as Record<string, unknown>[]
    const t = totals.rows[0] as Record<string, unknown>
    return {
      last30d: { clicks: n(t.clicks30), visits: n(t.visits30), signups: n(t.signups30), storiesShared: n(t.stories30) },
      allTime: { clicks: n(t.clicks), visits: n(t.visits), signups: n(t.signups) },
      byMethod: SHARE_METHODS.map(method => {
        const r = rows.find(x => x.method === method)
        return { method, clicks: n(r?.clicks), visits: n(r?.visits), signups: n(r?.signups) }
      }),
      topStories: (stories.rows as Record<string, unknown>[]).map(r => ({
        id: String(r.id), title: String(r.title), slug: (r.slug as string | null) ?? null,
        clicks: n(r.clicks), visits: n(r.visits), signups: n(r.signups),
      })),
    }
  } catch (err) {
    console.error('Writer share stats failed:', err)
    return null
  }
}
