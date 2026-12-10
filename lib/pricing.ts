import { db } from '@/lib/db'
import { siteSettings } from '@/lib/schema'
import { eq } from 'drizzle-orm'

export type BillingInterval = 'day' | 'week' | 'month' | 'year'

export type IntervalConfig = {
  interval: BillingInterval
  enabled: boolean
  priceCents: number
}

export type PricingConfig = {
  defaultInterval: BillingInterval   // pre-selected tab on the subscribe page
  displayInterval: BillingInterval   // interval shown in site copy (homepage, how-to, emails)
  intervals: IntervalConfig[]
  trialDays: number                  // free trial days for new subscribers (0 = no trial)
}

export const DEFAULT_PRICING: PricingConfig = {
  defaultInterval: 'month',
  displayInterval: 'month',
  intervals: [
    { interval: 'week',  enabled: true,  priceCents: 199 },
    { interval: 'month', enabled: true,  priceCents: 699 },
    { interval: 'year',  enabled: true,  priceCents: 6900 },
  ],
  trialDays: 0,
}

/** Format cents as a dollar string: 200 → "$2", 50 → "$0.50" */
export function formatCents(cents: number): string {
  const d = cents / 100
  return Number.isInteger(d) ? `$${d}` : `$${d.toFixed(2)}`
}

/** "day" → "Daily", "week" → "Weekly", "month" → "Monthly", "year" → "Yearly" */
export function intervalLabel(i: BillingInterval): string {
  return i === 'day' ? 'Daily' : i === 'week' ? 'Weekly' : i === 'month' ? 'Monthly' : 'Yearly'
}

/** Get the interval pre-selected on the subscribe page */
export function getDefaultInterval(config: PricingConfig): IntervalConfig {
  return (
    config.intervals.find(i => i.interval === config.defaultInterval && i.enabled) ??
    config.intervals.find(i => i.enabled) ??
    config.intervals[0]
  )
}

/** Get the interval shown in site copy (homepage, how-to, emails) */
export function getDisplayInterval(config: PricingConfig): IntervalConfig {
  return (
    config.intervals.find(i => i.interval === config.displayInterval && i.enabled) ??
    getDefaultInterval(config)
  )
}

/** Get config for a specific interval */
export function getIntervalConfig(config: PricingConfig, interval: BillingInterval): IntervalConfig | undefined {
  return config.intervals.find(i => i.interval === interval)
}

/** Get only enabled intervals */
export function getEnabledIntervals(config: PricingConfig): IntervalConfig[] {
  return config.intervals.filter(i => i.enabled)
}

/** "$2/week", "$0.50/day", "$8/month" — for site-wide copy */
export function getMinPriceCopy(config: PricingConfig): string {
  const ic = getDisplayInterval(config)
  return `${formatCents(ic.priceCents)}/${ic.interval}`
}

export async function getPricingConfig(): Promise<PricingConfig> {
  try {
    const [row] = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.key, 'pricing_config'))
      .limit(1)
    if (row?.value) {
      const parsed = JSON.parse(row.value)
      // Current format: { defaultInterval, intervals: [{ interval, enabled, priceCents }] }
      if (Array.isArray(parsed?.intervals) && parsed.intervals.length > 0) {
        // Migrate old preset format: intervals may have minimumCents instead of priceCents
        // Also backfill displayInterval from defaultInterval if missing
        return {
          ...DEFAULT_PRICING,
          ...parsed,
          displayInterval: parsed.displayInterval ?? parsed.defaultInterval ?? DEFAULT_PRICING.displayInterval,
          trialDays: typeof parsed.trialDays === 'number' ? Math.max(0, parsed.trialDays) : DEFAULT_PRICING.trialDays,
          intervals: DEFAULT_PRICING.intervals.map(def => {
            const saved = parsed.intervals.find((x: IntervalConfig & { minimumCents?: number }) => x.interval === def.interval)
            // An interval the admin never saved stays off; otherwise a default price
            // (e.g. $80/year, dearer than 12 × a cheaper monthly) would go live unseen
            if (!saved) return { ...def, enabled: false }
            return {
              ...def,
              enabled: saved.enabled ?? def.enabled,
              priceCents: saved.priceCents ?? saved.minimumCents ?? def.priceCents,
            }
          }).filter(ic => ic.interval !== 'day'),
        } as PricingConfig
      }
      // Legacy flat format: { minimumCents, presets }
      const legacy = parsed as { minimumCents?: number }
      if (legacy?.minimumCents) {
        return {
          ...DEFAULT_PRICING,
          intervals: DEFAULT_PRICING.intervals.map(ic =>
            ic.interval === 'week' ? { ...ic, priceCents: legacy.minimumCents! } : ic
          ),
        }
      }
    }
  } catch {}
  return DEFAULT_PRICING
}

export async function savePricingConfig(config: PricingConfig): Promise<void> {
  await db
    .insert(siteSettings)
    .values({ key: 'pricing_config', value: JSON.stringify(config) })
    .onConflictDoUpdate({
      target: siteSettings.key,
      set: { value: JSON.stringify(config), updatedAt: new Date() },
    })
}
