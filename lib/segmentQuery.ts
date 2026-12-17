// Server-only — imports db. Do not import this in client components.
// For client-safe types/labels use lib/segmentTypes.ts instead.
import { and, eq, exists, gt, inArray, isNotNull, isNull, lt, ne, notExists, or, sql } from 'drizzle-orm'
import { db } from './db'
import { users, adventures, choices, nodes } from './schema'
import type { SegmentCondition, BillingStatus } from './segmentTypes'

export type { SegmentCondition, BillingStatus }
export { FIELD_LABELS, BILLING_STATUS_LABELS } from './segmentTypes'

// ── Correlated sub-selects ────────────────────────────────────────────────────

// A writer's stories: published ('active') and drafts. Not suspended ones.
const ownStory = () => and(eq(adventures.userEmail, users.email), inArray(adventures.status, ['active', 'draft']))

const subAny = () =>
  db.select({ x: adventures.userEmail }).from(adventures).where(ownStory())

const subPublic = () =>
  db.select({ x: adventures.userEmail }).from(adventures)
    .where(and(eq(adventures.userEmail, users.email), eq(adventures.isPublic, true), eq(adventures.status, 'active')))

const subUpdatedAfter = (cutoff: Date) =>
  db.select({ x: adventures.userEmail }).from(adventures)
    .where(and(eq(adventures.userEmail, users.email), gt(adventures.updatedAt, cutoff)))

// Stories with at least one node but zero choices (no branching)
const subLinear = () =>
  db.select({ x: adventures.userEmail }).from(adventures)
    .where(and(
      ownStory(),
      notExists(
        db.select({ y: choices.adventureId }).from(choices)
          .where(eq(choices.adventureId, adventures.id))
      )
    ))

// Stories not touched since a cutoff date (draft or published)
const subAbandonedBefore = (cutoff: Date) =>
  db.select({ x: adventures.userEmail }).from(adventures)
    .where(and(ownStory(), lt(adventures.updatedAt, cutoff)))

// Stories with scenes but no ending, not touched since a cutoff date
const subUnfinishedBefore = (cutoff: Date) =>
  db.select({ x: adventures.userEmail }).from(adventures)
    .where(and(
      ownStory(),
      lt(adventures.updatedAt, cutoff),
      exists(db.select({ y: nodes.adventureId }).from(nodes).where(eq(nodes.adventureId, adventures.id))),
      notExists(db.select({ y: nodes.adventureId }).from(nodes).where(and(eq(nodes.adventureId, adventures.id), eq(nodes.nodeType, 'ending')))),
    ))

// ── Billing clause ────────────────────────────────────────────────────────────

function billingClause(value: BillingStatus, now: Date) {
  switch (value) {
    case 'active':
      return eq(users.subscriptionStatus, 'active')
    case 'trial':
      return or(
        eq(users.subscriptionStatus, 'trialing'),
        and(isNotNull(users.trialEndsAt), gt(users.trialEndsAt, now)),
      )
    case 'grace':
      return and(isNotNull(users.gracePeriodEndsAt), gt(users.gracePeriodEndsAt, now))
    case 'needs_billing':
      return and(
        eq(users.grandfathered, false),
        ne(users.tier, 'organization'),
        or(isNull(users.subscriptionStatus), and(
          ne(users.subscriptionStatus, 'active'),
          ne(users.subscriptionStatus, 'trialing'),
          ne(users.subscriptionStatus, 'past_due'),
          ne(users.subscriptionStatus, 'canceled'),
          ne(users.subscriptionStatus, 'paused'),
        )),
        or(isNull(users.trialEndsAt), lt(users.trialEndsAt, now)),
        or(isNull(users.gracePeriodEndsAt), lt(users.gracePeriodEndsAt, now)),
      )
    case 'issues':
      return or(
        eq(users.subscriptionStatus, 'past_due'),
        eq(users.subscriptionStatus, 'canceled'),
        eq(users.subscriptionStatus, 'paused'),
      )
    case 'org':
      return eq(users.tier, 'organization')
    case 'grandfathered':
      return eq(users.grandfathered, true)
  }
}

// ── Main builder ──────────────────────────────────────────────────────────────

function conditionClause(c: SegmentCondition, now: Date) {
  switch (c.field) {
    case 'billing_status':
      return billingClause(c.value, now)
    case 'has_stories':
      return c.value ? exists(subAny()) : notExists(subAny())
    case 'has_public_stories':
      return c.value ? exists(subPublic()) : notExists(subPublic())
    case 'has_linear_stories':
      return c.value ? exists(subLinear()) : notExists(subLinear())
    case 'has_abandoned_story_days': {
      const cutoff = new Date(now.getTime() - c.value * 86_400_000)
      return exists(subAbandonedBefore(cutoff))
    }
    case 'has_unfinished_story_days': {
      const cutoff = new Date(now.getTime() - c.value * 86_400_000)
      return exists(subUnfinishedBefore(cutoff))
    }
    case 'story_count_min':
      return sql`(select count(*) from ${adventures} where ${adventures.userEmail} = ${users.email} and ${adventures.status} in ('active', 'draft')) >= ${c.value}`
    case 'account_status':
      return eq(users.status, c.value)
    case 'joined_last_days': {
      const cutoff = new Date(now.getTime() - c.value * 86_400_000)
      return gt(users.createdAt, cutoff)
    }
    case 'joined_more_than_days': {
      const cutoff = new Date(now.getTime() - c.value * 86_400_000)
      return lt(users.createdAt, cutoff)
    }
    case 'trial_ends_within_days': {
      const cutoff = new Date(now.getTime() + c.value * 86_400_000)
      return and(isNotNull(users.trialEndsAt), gt(users.trialEndsAt, now), lt(users.trialEndsAt, cutoff))
    }
    case 'inactive_days': {
      const cutoff = new Date(now.getTime() - c.value * 86_400_000)
      return notExists(subUpdatedAfter(cutoff))
    }
    case 'acquisition_source':
      return eq(users.acquisitionSource, c.value)
  }
}

export function buildSegmentWhere(conditions: SegmentCondition[]) {
  if (conditions.length === 0) return undefined
  const now = new Date()
  const clauses = conditions.map(c => conditionClause(c, now)).filter(Boolean)
  if (clauses.length === 0) return undefined
  if (clauses.length === 1) return clauses[0]!
  return and(...(clauses as [NonNullable<ReturnType<typeof conditionClause>>, ...NonNullable<ReturnType<typeof conditionClause>>[]]))
}
