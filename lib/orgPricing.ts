// Admin-editable organization pricing, stored in site_settings like the individual pricing config.
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { siteSettings } from '@/lib/schema'
import {
  DEFAULT_ORG_PRICING, ORG_PLAN_IDS, ORG_INTERVALS,
  type OrgPricingConfig, type OrgPlanConfig, type OrgIntervalConfig,
} from '@/lib/orgPlans'

const KEY = 'org_pricing_config'
const STRIPE_MIN_CENTS = 50

const int = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback

/** Fills anything missing or malformed from the defaults, so a partial or old saved config still works. */
export function normalizeOrgPricing(raw: unknown): OrgPricingConfig {
  const r = (raw ?? {}) as Partial<OrgPricingConfig> & { plans?: Partial<Record<string, Partial<OrgPlanConfig>>> }
  const plans = {} as OrgPricingConfig['plans']
  for (const id of ORG_PLAN_IDS) {
    const def = DEFAULT_ORG_PRICING.plans[id]
    const saved: Partial<OrgPlanConfig> = r.plans?.[id] ?? {}
    plans[id] = {
      id,
      name: typeof saved.name === 'string' && saved.name.trim() ? saved.name.trim().slice(0, 40) : def.name,
      summary: typeof saved.summary === 'string' && saved.summary.trim() ? saved.summary.trim().slice(0, 120) : def.summary,
      enabled: typeof saved.enabled === 'boolean' ? saved.enabled : def.enabled,
      intervals: ORG_INTERVALS.map(interval => {
        const d = def.intervals.find(i => i.interval === interval)!
        const s = (saved.intervals ?? []).find((i: Partial<OrgIntervalConfig>) => i?.interval === interval)
        return {
          interval,
          enabled: typeof s?.enabled === 'boolean' ? s.enabled : d.enabled,
          priceCents: int(s?.priceCents, 0, 10_000_000, d.priceCents),
        }
      }),
      teacherLimit: int(saved.teacherLimit, 1, 10_000, def.teacherLimit),
      studentLimit: int(saved.studentLimit, 1, 100_000, def.studentLimit),
      trialDays: int(saved.trialDays, 0, 90, def.trialDays),
    }
  }
  return { plans, earlyAccessPercentOff: int(r.earlyAccessPercentOff, 0, 100, DEFAULT_ORG_PRICING.earlyAccessPercentOff) }
}

/** Problems that should stop a save, in plain words for the admin. */
export function validateOrgPricing(config: OrgPricingConfig): string | null {
  for (const id of ORG_PLAN_IDS) {
    const plan = config.plans[id]
    if (!plan.enabled) continue
    const on = plan.intervals.filter(i => i.enabled)
    if (on.length === 0) return `${plan.name}: switch on at least one billing period, or turn the plan off`
    for (const ic of on) {
      if (ic.priceCents < STRIPE_MIN_CENTS) return `${plan.name}: the ${ic.interval}ly price must be at least $0.50 (Stripe minimum)`
    }
  }
  if (!ORG_PLAN_IDS.some(id => config.plans[id].enabled)) return 'At least one plan must be on'
  if (config.earlyAccessPercentOff >= 100) return 'The early-access discount must be under 100%'
  return null
}

export async function getOrgPricingConfig(): Promise<OrgPricingConfig> {
  try {
    const [row] = await db.select().from(siteSettings).where(eq(siteSettings.key, KEY)).limit(1)
    if (row?.value) return normalizeOrgPricing(JSON.parse(row.value))
  } catch {}
  return DEFAULT_ORG_PRICING
}

export async function saveOrgPricingConfig(config: OrgPricingConfig): Promise<void> {
  const value = JSON.stringify(config)
  await db.insert(siteSettings).values({ key: KEY, value })
    .onConflictDoUpdate({ target: siteSettings.key, set: { value, updatedAt: new Date() } })
}
