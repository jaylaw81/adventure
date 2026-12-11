// Server-side organization billing: access rules, seat limits, and keeping user tiers in step with billing.
import { and, eq, inArray, ne, sql, type SQL, type Column } from 'drizzle-orm'
import { db } from '@/lib/db'
import { organizationBilling, organizationInvites, organizationMembers, organizationWaitlist, users } from '@/lib/schema'
import { EARLY_ACCESS_COUPON_ID, EARLY_ACCESS_PERCENT_OFF, ORG_ACCESS_STATUSES } from '@/lib/orgPlans'

/**
 * SQL condition: the organization still grants access. Beta orgs (no billing row) always do;
 * paid orgs only while their subscription is trialing, active or past due (Stripe is still retrying).
 */
export function orgHasAccess(orgIdColumn: Column | SQL): SQL {
  return sql`not exists (
    select 1 from organization_billing b
    where b.organization_id = ${orgIdColumn}
      and b.status not in (${sql.join(ORG_ACCESS_STATUSES.map(s => sql`${s}`), sql`, `)})
  )`
}

export async function getOrgBilling(organizationId: string) {
  const [row] = await db.select().from(organizationBilling).where(eq(organizationBilling.organizationId, organizationId)).limit(1)
  return row ?? null
}

const STAFF_ROLES = ['admin', 'teacher', 'reviewer']

/** Whether one more teacher (staff) or student can be invited without going over the plan's limits. */
export async function checkSeat(organizationId: string, role: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const billing = await getOrgBilling(organizationId)
  if (!billing) return { ok: true } // beta org: no limits
  if (!(ORG_ACCESS_STATUSES as readonly string[]).includes(billing.status)) {
    return { ok: false, error: 'Your organization subscription is not active. Renew it to invite people.' }
  }
  const staff = STAFF_ROLES.includes(role)
  const roles = staff ? STAFF_ROLES : ['member']
  const limit = staff ? billing.teacherLimit : billing.studentLimit

  const [{ members }] = await db.select({ members: sql<number>`count(*)::int` })
    .from(organizationMembers)
    .where(and(eq(organizationMembers.organizationId, organizationId), inArray(organizationMembers.role, roles), eq(organizationMembers.status, 'active')))
  const [{ invites }] = await db.select({ invites: sql<number>`count(*)::int` })
    .from(organizationInvites)
    .where(and(
      eq(organizationInvites.organizationId, organizationId),
      eq(organizationInvites.status, 'pending'),
      staff ? inArray(organizationInvites.role, STAFF_ROLES) : eq(organizationInvites.role, 'member'),
    ))

  if (members + invites < limit) return { ok: true }
  const what = staff ? `${limit} teacher${limit === 1 ? '' : 's'}` : `${limit} students`
  return { ok: false, error: `Your plan includes ${what}, counting pending invites. Remove someone or upgrade to add more.` }
}

/** True if this email joined the organization waitlist, which earns the early-access discount. */
export async function isOnWaitlist(email: string): Promise<boolean> {
  const [row] = await db.select({ id: organizationWaitlist.id }).from(organizationWaitlist)
    .where(sql`lower(${organizationWaitlist.email}) = ${email.toLowerCase()}`).limit(1)
  return !!row
}

/** The early-access coupon, created in Stripe the first time it's needed. */
export async function ensureEarlyAccessCoupon(): Promise<string> {
  // Imported here so auth and access checks, which use this module, don't load the Stripe client
  const { stripe } = await import('@/lib/stripe')
  try {
    await stripe.coupons.retrieve(EARLY_ACCESS_COUPON_ID)
  } catch {
    await stripe.coupons.create({
      id: EARLY_ACCESS_COUPON_ID,
      name: `Early access: ${EARLY_ACCESS_PERCENT_OFF}% off the first year`,
      percent_off: EARLY_ACCESS_PERCENT_OFF,
      duration: 'repeating',
      duration_in_months: 12,
    })
  }
  return EARLY_ACCESS_COUPON_ID
}

/**
 * Keeps users.tier in step with the org's billing. When access ends, members and the admin drop to 'free'
 * (anyone who belongs to another org with access is promoted again at their next sign-in);
 * when it's restored, active members go back to 'organization'.
 */
export async function syncMemberTiers(organizationId: string, hasAccess: boolean) {
  const memberEmails = db.select({ email: organizationMembers.userEmail }).from(organizationMembers)
    .where(and(eq(organizationMembers.organizationId, organizationId), eq(organizationMembers.status, 'active')))
  if (hasAccess) {
    await db.update(users).set({ tier: 'organization' })
      .where(and(inArray(users.email, memberEmails), ne(users.tier, 'organization')))
  } else {
    await db.update(users).set({ tier: 'free' })
      .where(and(inArray(users.email, memberEmails), eq(users.tier, 'organization')))
  }
}
