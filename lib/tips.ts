import { and, desc, eq, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { tips, users, adventures } from '@/lib/schema'

/**
 * Tipping configuration.
 *
 * Tips are processed as Stripe Connect **destination charges**: the charge is created on the
 * StoryQuestor platform account with `transfer_data.destination` set to the creator's Express
 * account and `on_behalf_of` set to the same account, so Stripe's processing fee is settled
 * against the creator (as on Ko-fi / Buy Me a Coffee) and StoryQuestor cleanly keeps
 * `application_fee_amount` (= platform fee below). The creator receives:
 *     gross − Stripe processing fee − platform fee
 *
 * All values can be overridden with env vars so pricing can be tuned without a deploy.
 */

// Platform commission, as a percentage of the gross tip (0–100). Default 10%.
export const TIP_PLATFORM_FEE_PERCENT = clampPercent(
  Number(process.env.TIP_PLATFORM_FEE_PERCENT ?? '') || 10,
)

// Minimum / maximum a reader can tip in a single transaction, in cents.
// A $2 floor keeps Stripe's fixed ~30¢ fee from eating the whole tip.
export const TIP_MIN_CENTS = Math.max(100, Number(process.env.TIP_MIN_CENTS ?? '') || 200)
export const TIP_MAX_CENTS = Math.max(TIP_MIN_CENTS, Number(process.env.TIP_MAX_CENTS ?? '') || 50000)

// Suggested amounts shown as quick-pick buttons, in cents.
export const TIP_PRESETS_CENTS: number[] = parsePresets(process.env.TIP_PRESETS_CENTS) ?? [
  200, 500, 1000, 2000,
]

// Max length of an optional tip note.
export const TIP_MESSAGE_MAX = 200

function clampPercent(n: number): number {
  if (!Number.isFinite(n)) return 10
  return Math.min(100, Math.max(0, Math.round(n)))
}

function parsePresets(raw: string | undefined): number[] | null {
  if (!raw) return null
  const vals = raw
    .split(',')
    .map(s => parseInt(s.trim(), 10))
    .filter(n => Number.isFinite(n) && n > 0)
  return vals.length ? vals : null
}

/** Platform fee for a gross tip amount, in cents (rounded). */
export function platformFeeCents(grossCents: number): number {
  return Math.round((grossCents * TIP_PLATFORM_FEE_PERCENT) / 100)
}

/** Amount transferred toward the creator (gross − platform fee), before Stripe's processing fee. */
export function netToCreatorCents(grossCents: number): number {
  return grossCents - platformFeeCents(grossCents)
}

/** Validate and normalize a requested tip amount. Returns null when out of range or not an integer. */
export function normalizeTipAmount(raw: unknown): number | null {
  const cents = typeof raw === 'number' ? Math.round(raw) : parseInt(String(raw ?? ''), 10)
  if (!Number.isFinite(cents)) return null
  if (cents < TIP_MIN_CENTS || cents > TIP_MAX_CENTS) return null
  return cents
}

/** Trim and cap an optional tip message. */
export function sanitizeTipMessage(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim().slice(0, TIP_MESSAGE_MAX)
  return trimmed.length ? trimmed : null
}

export interface TipRecipient {
  email: string
  username: string | null
  displayName: string
  stripeConnectAccountId: string | null
  payoutsEnabled: boolean
  tipsEnabled: boolean
}

/** Look up a potential tip recipient by username. */
export async function getTipRecipientByUsername(username: string): Promise<TipRecipient | null> {
  const [row] = await db
    .select({
      email: users.email,
      username: users.username,
      displayName: users.displayName,
      stripeConnectAccountId: users.stripeConnectAccountId,
      payoutsEnabled: users.payoutsEnabled,
      tipsEnabled: users.tipsEnabled,
    })
    .from(users)
    .where(eq(users.username, username.toLowerCase()))
    .limit(1)
  return row ?? null
}

/** Look up a potential tip recipient by email. */
export async function getTipRecipientByEmail(email: string): Promise<TipRecipient | null> {
  const [row] = await db
    .select({
      email: users.email,
      username: users.username,
      displayName: users.displayName,
      stripeConnectAccountId: users.stripeConnectAccountId,
      payoutsEnabled: users.payoutsEnabled,
      tipsEnabled: users.tipsEnabled,
    })
    .from(users)
    .where(eq(users.email, email))
    .limit(1)
  return row ?? null
}

/** True when a creator is set up to receive tips right now (opted in + payouts active). */
export function canReceiveTips(r: Pick<TipRecipient, 'tipsEnabled' | 'payoutsEnabled' | 'stripeConnectAccountId'>): boolean {
  return r.tipsEnabled && r.payoutsEnabled && !!r.stripeConnectAccountId
}

export interface CreatorTipSummary {
  lifetimeGrossCents: number
  lifetimeNetCents: number
  tipCount: number
  supporterCount: number
}

/** Lifetime paid-tip totals for a creator. */
export async function getCreatorTipSummary(email: string): Promise<CreatorTipSummary> {
  const [row] = await db
    .select({
      lifetimeGrossCents: sql<number>`coalesce(sum(${tips.amountCents}), 0)`,
      lifetimeNetCents: sql<number>`coalesce(sum(${tips.netCents}), 0)`,
      tipCount: sql<number>`count(*)`,
      supporterCount: sql<number>`count(distinct coalesce(${tips.fromEmail}, ${tips.id}::text))`,
    })
    .from(tips)
    .where(and(eq(tips.toEmail, email), eq(tips.status, 'paid')))
  return {
    lifetimeGrossCents: Number(row?.lifetimeGrossCents ?? 0),
    lifetimeNetCents: Number(row?.lifetimeNetCents ?? 0),
    tipCount: Number(row?.tipCount ?? 0),
    supporterCount: Number(row?.supporterCount ?? 0),
  }
}

export interface RecentTip {
  id: string
  amountCents: number
  netCents: number
  message: string | null
  createdAt: Date
  paidAt: Date | null
  fromUsername: string | null
  fromDisplayName: string | null
  storyTitle: string | null
  storySlug: string | null
}

/** Most recent paid tips for a creator's earnings view. */
export async function getRecentTipsForCreator(email: string, limit = 20): Promise<RecentTip[]> {
  const fromUser = db.$with('from_user').as(
    db.select({ email: users.email, username: users.username, displayName: users.displayName }).from(users),
  )
  const rows = await db
    .with(fromUser)
    .select({
      id: tips.id,
      amountCents: tips.amountCents,
      netCents: tips.netCents,
      message: tips.message,
      createdAt: tips.createdAt,
      paidAt: tips.paidAt,
      fromUsername: fromUser.username,
      fromDisplayName: fromUser.displayName,
      storyTitle: adventures.title,
      storySlug: adventures.storySlug,
    })
    .from(tips)
    .leftJoin(fromUser, eq(fromUser.email, tips.fromEmail))
    .leftJoin(adventures, eq(adventures.id, tips.adventureId))
    .where(and(eq(tips.toEmail, email), eq(tips.status, 'paid')))
    .orderBy(desc(tips.paidAt), desc(tips.createdAt))
    .limit(limit)
  return rows
}
