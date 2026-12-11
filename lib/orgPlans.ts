// Organization (school) plans: types, defaults and helpers. Client-safe: no DB or Stripe imports.
// The live prices are admin-editable (site_settings 'org_pricing_config', see lib/orgPricing.ts);
// DEFAULT_ORG_PRICING is what applies until an admin saves changes.

export type OrgPlanId = 'classroom' | 'school'
export type OrgInterval = 'month' | 'year'

export const ORG_PLAN_IDS: OrgPlanId[] = ['classroom', 'school']
export const ORG_INTERVALS: OrgInterval[] = ['year', 'month']

export interface OrgIntervalConfig {
  interval: OrgInterval
  enabled: boolean
  priceCents: number
}

export interface OrgPlanConfig {
  id: OrgPlanId
  name: string
  summary: string
  enabled: boolean
  intervals: OrgIntervalConfig[]
  teacherLimit: number // admins, teachers and reviewers
  studentLimit: number // members
  trialDays: number    // 0 = no trial
}

export interface OrgPricingConfig {
  plans: Record<OrgPlanId, OrgPlanConfig>
  earlyAccessPercentOff: number // off the first year for waitlist schools; 0 = off
}

export const DEFAULT_ORG_PRICING: OrgPricingConfig = {
  plans: {
    classroom: {
      id: 'classroom',
      name: 'Classroom',
      summary: 'One teacher and their class',
      enabled: true,
      intervals: [
        { interval: 'year', enabled: true, priceCents: 12900 },
        { interval: 'month', enabled: true, priceCents: 2999 },
      ],
      teacherLimit: 1,
      studentLimit: 40,
      trialDays: 30,
    },
    school: {
      id: 'school',
      name: 'School',
      summary: 'Up to 10 teachers across a school',
      enabled: true,
      intervals: [
        { interval: 'year', enabled: true, priceCents: 99900 },
        { interval: 'month', enabled: false, priceCents: 9999 },
      ],
      teacherLimit: 10,
      studentLimit: 400,
      trialDays: 0,
    },
  },
  earlyAccessPercentOff: 30,
}

export const ORG_ACCESS_STATUSES = ['active', 'trialing', 'past_due'] as const

export function isOrgPlanId(v: unknown): v is OrgPlanId {
  return v === 'classroom' || v === 'school'
}

/** The price for an interval, or undefined when that interval is switched off. */
export function orgPrice(plan: OrgPlanConfig, interval: OrgInterval): number | undefined {
  const ic = plan.intervals.find(i => i.interval === interval)
  return ic?.enabled ? ic.priceCents : undefined
}

export function enabledOrgIntervals(plan: OrgPlanConfig): OrgInterval[] {
  return ORG_INTERVALS.filter(i => orgPrice(plan, i) !== undefined)
}

/** What a year costs: the yearly price, or 12 monthly payments when there's no yearly option. */
export function orgYearCents(plan: OrgPlanConfig): number | undefined {
  const year = orgPrice(plan, 'year')
  if (year !== undefined) return year
  const month = orgPrice(plan, 'month')
  return month !== undefined ? month * 12 : undefined
}

export function enabledOrgPlans(config: OrgPricingConfig): OrgPlanConfig[] {
  return ORG_PLAN_IDS.map(id => config.plans[id]).filter(p => p.enabled && enabledOrgIntervals(p).length > 0)
}

/** Stripe coupons can't be edited, so each discount size gets its own coupon. */
export function earlyAccessCouponId(percentOff: number): string {
  return `ORG_EARLY_ACCESS_${percentOff}`
}

export function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`
}
