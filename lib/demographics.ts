// Who uses StoryQuestor, for Admin > Insights. Totals only: no individual is identified.
import { ne, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { users } from '@/lib/schema'
import { calcAge } from '@/lib/age'
import { getGAClient, gaProperty } from '@/lib/ga-data'
import { getLanguageName } from '@/lib/languages'

const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? 'jaylaw81@gmail.com'

const AGE_GROUPS: { label: string; max: number }[] = [
  { label: 'Under 13', max: 12 },
  { label: '13–17', max: 17 },
  { label: '18–24', max: 24 },
  { label: '25–34', max: 34 },
  { label: '35–44', max: 44 },
  { label: '45–54', max: 54 },
  { label: '55 and over', max: 99 },
]

export interface DemographicGroup {
  label: string
  users: number
  withStory: number
  published: number
  paid: number
}

export interface Demographics {
  totalUsers: number
  ages: DemographicGroup[]
  medianAge: number | null
  noBirthDate: number
  implausibleAge: number // typos such as year 0016, or 100 and over
  languages: DemographicGroup[]
  /** Site visitors from Google Analytics, last 30 days; null when it isn't connected or fails */
  visitors: { countries: VisitorCount[]; devices: VisitorCount[] } | null
}

export interface VisitorCount { label: string; visitors: number }

async function getVisitors(): Promise<Demographics['visitors']> {
  const client = getGAClient()
  if (!client) return null
  const report = async (dimension: string, limit: number): Promise<VisitorCount[]> => {
    const [res] = await client.runReport({
      property: gaProperty(),
      dateRanges: [{ startDate: '30daysAgo', endDate: 'today' }],
      dimensions: [{ name: dimension }],
      metrics: [{ name: 'activeUsers' }],
      orderBys: [{ metric: { metricName: 'activeUsers' }, desc: true }],
      limit,
    })
    return (res.rows ?? []).map(r => ({
      label: r.dimensionValues?.[0]?.value || '(not set)',
      visitors: parseInt(r.metricValues?.[0]?.value ?? '0', 10),
    }))
  }
  try {
    const [countries, devices] = await Promise.all([report('country', 10), report('deviceCategory', 5)])
    return { countries, devices }
  } catch (err) {
    console.error('[insights/demographics] Google Analytics error:', err)
    return null
  }
}

export async function getDemographics(): Promise<Demographics> {
  const [people, visitors] = await Promise.all([
    db.select({
      birthDate: users.birthDate,
      language: users.languagePreference,
      paid: sql<boolean>`coalesce(${users.subscriptionStatus} in ('active', 'trialing', 'past_due', 'paused', 'canceled'), false)`,
      withStory: sql<boolean>`exists (select 1 from adventures a where a.user_email = "users"."email")`,
      published: sql<boolean>`exists (select 1 from adventures a where a.user_email = "users"."email" and a.is_public and a.status = 'active')`,
    }).from(users).where(ne(users.email, ADMIN_EMAIL)),
    getVisitors(),
  ])

  const group = (label: string, members: typeof people): DemographicGroup => ({
    label,
    users: members.length,
    withStory: members.filter(p => p.withStory).length,
    published: members.filter(p => p.published).length,
    paid: members.filter(p => p.paid).length,
  })

  // Ages are worked out here, not in SQL, because birth dates are free text and a bad one would fail the query
  const byAge = new Map<string, typeof people>(AGE_GROUPS.map(g => [g.label, []]))
  const ages: number[] = []
  let noBirthDate = 0
  let implausibleAge = 0
  for (const p of people) {
    if (!p.birthDate) { noBirthDate++; continue }
    const age = calcAge(p.birthDate)
    const ageGroup = age >= 0 ? AGE_GROUPS.find(g => age <= g.max) : undefined
    if (!ageGroup) { implausibleAge++; continue }
    ages.push(age)
    byAge.get(ageGroup.label)!.push(p)
  }
  ages.sort((a, b) => a - b)

  const byLanguage = new Map<string, typeof people>()
  for (const p of people) {
    const list = byLanguage.get(p.language)
    if (list) list.push(p)
    else byLanguage.set(p.language, [p])
  }

  return {
    totalUsers: people.length,
    ages: [...byAge].map(([label, members]) => group(label, members)),
    medianAge: ages.length ? ages[Math.floor(ages.length / 2)] : null,
    noBirthDate,
    implausibleAge,
    languages: [...byLanguage]
      .map(([code, members]) => group(getLanguageName(code), members))
      .sort((a, b) => b.users - a.users),
    visitors,
  }
}
