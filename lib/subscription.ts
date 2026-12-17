import { and, asc, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { users, organizations, organizationMembers, adventures } from '@/lib/schema'
import { isPremiumInterval } from '@/lib/plans'
import { orgHasAccess } from '@/lib/orgBilling'

export const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? 'jaylaw81@gmail.com'

/** True if the user is an org admin or member of an org that still grants access (see orgHasAccess). */
export async function isOrgUser(email: string): Promise<boolean> {
  const [orgAdmin] = await db
    .select({ adminEmail: organizations.adminEmail })
    .from(organizations)
    .where(and(eq(organizations.adminEmail, email), orgHasAccess(organizations.id)))
    .limit(1)
  if (orgAdmin) return true

  const [orgMember] = await db
    .select({ userEmail: organizationMembers.userEmail })
    .from(organizationMembers)
    .where(and(eq(organizationMembers.userEmail, email), orgHasAccess(organizationMembers.organizationId)))
    .limit(1)
  return !!orgMember
}

/** True if the user can use AI image generation and scene sounds (monthly/yearly plan or org/grandfathered). */
export async function canGenerateImages(email: string): Promise<boolean> {
  if (email === ADMIN_EMAIL) return true
  const [user] = await db
    .select({
      tier: users.tier,
      grandfathered: users.grandfathered,
      subscriptionStatus: users.subscriptionStatus,
      subscriptionInterval: users.subscriptionInterval,
    })
    .from(users)
    .where(eq(users.email, email))

  if (!user) return false
  if (user.grandfathered) return true
  if (user.tier === 'organization') return true
  if (await isOrgUser(email)) return true
  return (
    (user.subscriptionStatus === 'active' || user.subscriptionStatus === 'trialing') &&
    isPremiumInterval(user.subscriptionInterval)
  )
}

/**
 * True if the user can make a story private (set isPublic = false).
 * Trial users are explicitly excluded — private stories are a paid-subscriber benefit.
 */
export async function canHavePrivateStories(email: string): Promise<boolean> {
  if (email === ADMIN_EMAIL) return true
  const [user] = await db
    .select({
      tier: users.tier,
      grandfathered: users.grandfathered,
      subscriptionStatus: users.subscriptionStatus,
    })
    .from(users)
    .where(eq(users.email, email))

  if (!user) return false
  if (user.grandfathered) return true
  if (user.tier === 'organization') return true
  if (user.subscriptionStatus === 'active') return true
  if (await isOrgUser(email)) return true
  return false
}

/** True if the user has no active subscription, trial, grace period, or org access. */
export async function isFreeTier(email: string): Promise<boolean> {
  return !(await canCreateStories(email))
}

export async function canCreateStories(email: string): Promise<boolean> {
  if (email === ADMIN_EMAIL) return true
  const [user] = await db
    .select({
      tier: users.tier,
      grandfathered: users.grandfathered,
      subscriptionStatus: users.subscriptionStatus,
      trialEndsAt: users.trialEndsAt,
      gracePeriodEndsAt: users.gracePeriodEndsAt,
    })
    .from(users)
    .where(eq(users.email, email))

  if (!user) return false
  if (user.grandfathered) return true
  if (user.tier === 'organization') return true
  if (user.subscriptionStatus === 'active' || user.subscriptionStatus === 'trialing') return true
  if (user.trialEndsAt && user.trialEndsAt > new Date()) return true
  if (user.gracePeriodEndsAt && user.gracePeriodEndsAt > new Date()) return true
  if (await isOrgUser(email)) return true
  return false
}

/**
 * The story a free-plan user can always edit: their oldest one. Stories made beyond it
 * (e.g. during a trial) stay readable but need a subscription to edit.
 */
export async function getFreeStoryId(email: string): Promise<string | null> {
  const [first] = await db
    .select({ id: adventures.id })
    .from(adventures)
    .where(eq(adventures.userEmail, email))
    .orderBy(asc(adventures.createdAt))
    .limit(1)
  return first?.id ?? null
}
