import { and, asc, desc, eq, or, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { adventures, chapterPurchases, chapters, storyAlerts, users } from '@/lib/schema'
import type { Chapter } from '@/lib/schema'
import { isPremiumInterval } from '@/lib/plans'
import { ADMIN_EMAIL } from '@/lib/subscription'
import { stripe } from '@/lib/stripe'

/**
 * Paid chapters and chapter releases.
 *
 * Writers on Monthly or Yearly can put chapters behind a price. Readers unlock either the whole story
 * (every paid chapter, including ones added later) or a single chapter. Payments are Stripe Connect
 * destination charges, exactly like tips (lib/tips.ts): StoryQuestor keeps `application_fee_amount`
 * and the writer's Express account receives the rest, less Stripe's processing fee.
 */

// Platform commission on chapter sales, as a percentage of the gross (0–100). Default 10%, same as tips.
export const CHAPTER_PLATFORM_FEE_PERCENT = (() => {
  const raw = process.env.CHAPTER_PLATFORM_FEE_PERCENT
  const n = Number(raw)
  if (!raw || !Number.isFinite(n)) return 10
  return Math.min(100, Math.max(0, Math.round(n)))
})()

// A $1.99 floor keeps Stripe's fixed ~30¢ fee from eating most of a sale.
export const SALE_MIN_CENTS = 199
export const SALE_MAX_CENTS = 699 // also enforced by DB check constraints in lib/schema.ts

export function saleFeeCents(grossCents: number): number {
  return Math.round((grossCents * CHAPTER_PLATFORM_FEE_PERCENT) / 100)
}

/** Validate a price the writer typed. null/'' clears it; returns undefined when invalid. */
export function normalizePrice(raw: unknown): number | null | undefined {
  if (raw === null || raw === undefined || raw === '') return null
  const cents = typeof raw === 'number' ? Math.round(raw) : parseInt(String(raw), 10)
  if (!Number.isFinite(cents) || cents < SALE_MIN_CENTS || cents > SALE_MAX_CENTS) return undefined
  return cents
}

export function formatUsd(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`
}

/**
 * True if the writer's plan lets them sell chapters: Monthly or Yearly (active or trialing), or
 * grandfathered. School (organization) accounts can't sell to readers.
 */
export async function canSellChapters(email: string): Promise<boolean> {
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
  if (!user || user.tier === 'organization') return false
  if (user.grandfathered) return true
  return (
    (user.subscriptionStatus === 'active' || user.subscriptionStatus === 'trialing') &&
    isPremiumInterval(user.subscriptionInterval)
  )
}

export interface SellerStatus {
  canSell: boolean // plan allows selling
  payoutsReady: boolean // Stripe payouts set up
  stripeConnectAccountId: string | null
}

export async function getSellerStatus(email: string): Promise<SellerStatus> {
  const [[user], canSell] = await Promise.all([
    db
      .select({ stripeConnectAccountId: users.stripeConnectAccountId, payoutsEnabled: users.payoutsEnabled })
      .from(users)
      .where(eq(users.email, email)),
    canSellChapters(email),
  ])
  return {
    canSell,
    payoutsReady: !!user?.payoutsEnabled && !!user?.stripeConnectAccountId,
    stripeConnectAccountId: user?.stripeConnectAccountId ?? null,
  }
}

// ── Release state ──────────────────────────────────────────────────────────

type ReleaseFields = Pick<Chapter, 'releaseStatus' | 'releaseAt'>

/** Released chapters, and scheduled ones whose time has come, are open to readers. */
export function isChapterReleased(ch: ReleaseFields, now = new Date()): boolean {
  if (ch.releaseStatus === 'released') return true
  if (ch.releaseStatus === 'scheduled' && ch.releaseAt && ch.releaseAt.getTime() <= now.getTime()) return true
  return false
}

/** The first chapter (lowest order) is always free and released, so every story can be started. */
export function firstChapterId(list: Pick<Chapter, 'id' | 'orderIndex'>[]): string | null {
  if (list.length === 0) return null
  return [...list].sort((a, b) => a.orderIndex - b.orderIndex)[0].id
}

export type ChapterAccess =
  | { state: 'open' }
  | { state: 'unreleased'; chapter: Chapter; releaseAt: Date | null }
  | {
      state: 'locked'
      chapter: Chapter
      chapterPriceCents: number | null
      storyPriceCents: number | null
      onSale: boolean
    }

/**
 * Whether a reader may see a scene in `chapterId`. Owners and admins should skip this entirely.
 * Unchaptered scenes and the first chapter are always open.
 */
export async function getChapterAccess(opts: {
  adventure: { id: string; userEmail: string | null; storyPriceCents: number | null }
  chapterId: string | null
  viewerEmail: string | null
}): Promise<ChapterAccess> {
  const { adventure, chapterId, viewerEmail } = opts
  if (!chapterId) return { state: 'open' }

  const all = await db.select().from(chapters).where(eq(chapters.adventureId, adventure.id)).orderBy(asc(chapters.orderIndex))
  const chapter = all.find(c => c.id === chapterId)
  if (!chapter || chapter.id === firstChapterId(all)) return { state: 'open' }

  if (!isChapterReleased(chapter)) {
    return { state: 'unreleased', chapter, releaseAt: chapter.releaseStatus === 'scheduled' ? chapter.releaseAt : null }
  }
  if (!chapter.isPaid) return { state: 'open' }

  if (viewerEmail && (await ownsChapter(viewerEmail, adventure.id, chapter.id))) return { state: 'open' }

  const seller = adventure.userEmail ? await getSellerStatus(adventure.userEmail) : null
  return {
    state: 'locked',
    chapter,
    chapterPriceCents: chapter.priceCents,
    storyPriceCents: adventure.storyPriceCents,
    onSale: !!seller?.canSell && !!seller.payoutsReady && (!!chapter.priceCents || !!adventure.storyPriceCents),
  }
}

/** True if the reader has a paid story unlock, or a paid unlock for this chapter. */
export async function ownsChapter(email: string, adventureId: string, chapterId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: chapterPurchases.id })
    .from(chapterPurchases)
    .where(and(
      eq(chapterPurchases.buyerEmail, email),
      eq(chapterPurchases.adventureId, adventureId),
      eq(chapterPurchases.status, 'paid'),
      or(eq(chapterPurchases.scope, 'story'), eq(chapterPurchases.chapterId, chapterId)),
    ))
    .limit(1)
  return !!row
}

export async function ownsStory(email: string, adventureId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: chapterPurchases.id })
    .from(chapterPurchases)
    .where(and(
      eq(chapterPurchases.buyerEmail, email),
      eq(chapterPurchases.adventureId, adventureId),
      eq(chapterPurchases.status, 'paid'),
      eq(chapterPurchases.scope, 'story'),
    ))
    .limit(1)
  return !!row
}

// ── Story alerts ───────────────────────────────────────────────────────────

export async function hasStoryAlert(email: string, adventureId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: storyAlerts.id })
    .from(storyAlerts)
    .where(and(eq(storyAlerts.userEmail, email), eq(storyAlerts.adventureId, adventureId)))
    .limit(1)
  return !!row
}

export async function addStoryAlert(email: string, adventureId: string): Promise<void> {
  await db.insert(storyAlerts).values({ userEmail: email, adventureId }).onConflictDoNothing()
}

// ── Earnings ───────────────────────────────────────────────────────────────

export interface CreatorSalesSummary {
  lifetimeGrossCents: number
  lifetimeNetCents: number
  saleCount: number
  buyerCount: number
}

export async function getCreatorSalesSummary(email: string): Promise<CreatorSalesSummary> {
  const [row] = await db
    .select({
      gross: sql<number>`coalesce(sum(${chapterPurchases.amountCents}), 0)`,
      net: sql<number>`coalesce(sum(${chapterPurchases.netCents}), 0)`,
      count: sql<number>`count(*)`,
      buyers: sql<number>`count(distinct ${chapterPurchases.buyerEmail})`,
    })
    .from(chapterPurchases)
    .where(and(eq(chapterPurchases.sellerEmail, email), eq(chapterPurchases.status, 'paid')))
  return {
    lifetimeGrossCents: Number(row?.gross ?? 0),
    lifetimeNetCents: Number(row?.net ?? 0),
    saleCount: Number(row?.count ?? 0),
    buyerCount: Number(row?.buyers ?? 0),
  }
}

export interface RecentSale {
  id: string
  scope: string
  amountCents: number
  netCents: number
  paidAt: Date | null
  storyTitle: string | null
  chapterTitle: string | null
}

export async function getRecentSalesForCreator(email: string, limit = 20): Promise<RecentSale[]> {
  return db
    .select({
      id: chapterPurchases.id,
      scope: chapterPurchases.scope,
      amountCents: chapterPurchases.amountCents,
      netCents: chapterPurchases.netCents,
      paidAt: chapterPurchases.paidAt,
      storyTitle: adventures.title,
      chapterTitle: chapters.title,
    })
    .from(chapterPurchases)
    .leftJoin(adventures, eq(adventures.id, chapterPurchases.adventureId))
    .leftJoin(chapters, eq(chapters.id, chapterPurchases.chapterId))
    .where(and(eq(chapterPurchases.sellerEmail, email), eq(chapterPurchases.status, 'paid')))
    .orderBy(desc(chapterPurchases.paidAt))
    .limit(limit)
}

/** Paid purchase counts per chapter (and whole-story count) for the writer's pricing panel. */
export async function getSalesCountsForStory(adventureId: string): Promise<{ story: number; byChapter: Record<string, number> }> {
  const rows = await db
    .select({ scope: chapterPurchases.scope, chapterId: chapterPurchases.chapterId, n: sql<number>`count(*)::int` })
    .from(chapterPurchases)
    .where(and(eq(chapterPurchases.adventureId, adventureId), eq(chapterPurchases.status, 'paid')))
    .groupBy(chapterPurchases.scope, chapterPurchases.chapterId)
  let story = 0
  const byChapter: Record<string, number> = {}
  for (const r of rows) {
    if (r.scope === 'story') story += Number(r.n)
    else if (r.chapterId) byChapter[r.chapterId] = (byChapter[r.chapterId] ?? 0) + Number(r.n)
  }
  return { story, byChapter }
}

// ── Payment confirmation ───────────────────────────────────────────────────

/**
 * Marks a pending purchase paid and signs the buyer up for new-chapter alerts. Idempotent: only a
 * still-pending row flips, so webhook retries and the return-from-checkout check can both call it.
 */
export async function markPurchasePaid(purchaseId: string, paymentIntentId: string | null): Promise<void> {
  const [row] = await db
    .update(chapterPurchases)
    .set({ status: 'paid', paidAt: new Date(), stripePaymentIntentId: paymentIntentId })
    .where(and(eq(chapterPurchases.id, purchaseId), eq(chapterPurchases.status, 'pending')))
    .returning({ buyerEmail: chapterPurchases.buyerEmail, adventureId: chapterPurchases.adventureId })
  if (row) await addStoryAlert(row.buyerEmail, row.adventureId).catch(() => {})
}

/**
 * When a reader lands back from Checkout before the webhook has arrived, confirm the payment with
 * Stripe directly so the chapter opens straight away.
 */
export async function confirmCheckoutReturn(sessionId: string, buyerEmail: string): Promise<void> {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return
  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId)
    const purchaseId = session.metadata?.purchaseId
    if (session.metadata?.kind !== 'chapter_purchase' || !purchaseId || session.payment_status !== 'paid') return
    const [row] = await db
      .select({ buyerEmail: chapterPurchases.buyerEmail })
      .from(chapterPurchases)
      .where(eq(chapterPurchases.id, purchaseId))
      .limit(1)
    if (row?.buyerEmail !== buyerEmail) return
    const pi = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null
    await markPurchasePaid(purchaseId, pi)
  } catch (err) {
    console.error('Checkout return confirmation failed:', err)
  }
}
