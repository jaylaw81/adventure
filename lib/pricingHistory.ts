import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { siteSettings } from '@/lib/schema'
import type { PricingConfig } from '@/lib/pricing'

export interface PricePeriod { from: string; prices: { week: number | null; month: number | null; year: number | null }; displayInterval: string | null }

const KEY = 'pricing_history'
const DAY = 86_400_000

// Prices from before changes were recorded. Upgrade tracking began on 2026-11-03; display interval wasn't kept.
const BEFORE_RECORDING: PricePeriod[] = [
  { from: '2026-11-03T00:00:00.000Z', prices: { week: 199, month: 499, year: null }, displayInterval: null },
  { from: '2026-12-10T14:00:00.000Z', prices: { week: 199, month: 699, year: 6900 }, displayInterval: 'week' },
]

export async function getPriceHistory(): Promise<PricePeriod[]> {
  const [row] = await db.select({ value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, KEY)).limit(1)
  return row ? JSON.parse(row.value) as PricePeriod[] : BEFORE_RECORDING
}

function toPeriod(config: PricingConfig, at: Date): PricePeriod {
  const price = (i: string) => config.intervals.find(x => x.interval === i && x.enabled)?.priceCents ?? null
  return { from: at.toISOString(), prices: { week: price('week'), month: price('month'), year: price('year') }, displayInterval: config.displayInterval }
}

const same = (a: PricePeriod, b: PricePeriod) =>
  a.prices.week === b.prices.week && a.prices.month === b.prices.month && a.prices.year === b.prices.year && a.displayInterval === b.displayInterval

/** Starts a new price period when a save changes what visitors see. Several edits within a day count as one change. */
export async function recordPriceChange(config: PricingConfig): Promise<void> {
  const history = await getPriceHistory()
  const next = toPeriod(config, new Date())
  const last = history[history.length - 1]
  if (last && same(last, next)) return
  const updated = last && Date.now() - Date.parse(last.from) < DAY
    ? [...history.slice(0, -1), { ...next, from: last.from }]
    : [...history, next]
  const value = JSON.stringify(updated)
  await db.insert(siteSettings).values({ key: KEY, value })
    .onConflictDoUpdate({ target: siteSettings.key, set: { value, updatedAt: new Date() } })
}
