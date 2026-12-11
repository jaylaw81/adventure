// Organization (school) plans. Client-safe: no DB or Stripe imports.

export type OrgPlanId = 'classroom' | 'school'
export type OrgInterval = 'month' | 'year'

export interface OrgPlan {
  id: OrgPlanId
  name: string
  summary: string
  prices: Partial<Record<OrgInterval, number>> // cents
  teacherLimit: number // admins, teachers and reviewers
  studentLimit: number // members
  trialDays: number
}

export const ORG_PLANS: Record<OrgPlanId, OrgPlan> = {
  classroom: {
    id: 'classroom',
    name: 'Classroom',
    summary: 'One teacher and their class',
    prices: { year: 12900, month: 1499 },
    teacherLimit: 1,
    studentLimit: 40,
    trialDays: 30,
  },
  school: {
    id: 'school',
    name: 'School',
    summary: 'Up to 10 teachers across a school',
    prices: { year: 99900 },
    teacherLimit: 10,
    studentLimit: 400,
    trialDays: 0,
  },
}

/** Schools on the organization waitlist get this much off their first year. */
export const EARLY_ACCESS_PERCENT_OFF = 30
export const EARLY_ACCESS_COUPON_ID = 'ORG_EARLY_ACCESS_30'

export const ORG_ACCESS_STATUSES = ['active', 'trialing', 'past_due'] as const

export function isOrgPlanId(v: unknown): v is OrgPlanId {
  return v === 'classroom' || v === 'school'
}

export function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`
}
