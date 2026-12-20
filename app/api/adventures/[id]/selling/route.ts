import { after, NextResponse } from 'next/server'
import { asc, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { adventures, chapters } from '@/lib/schema'
import type { Chapter } from '@/lib/schema'
import { requireOwner } from '@/lib/requireOwner'
import {
  CHAPTER_PLATFORM_FEE_PERCENT,
  SALE_MAX_CENTS,
  SALE_MIN_CENTS,
  firstChapterId,
  getSalesCountsForStory,
  getSellerStatus,
  isChapterReleased,
  normalizePrice,
} from '@/lib/chapterSales'
import { notifyChapterRelease } from '@/lib/chapterReleases'

export const dynamic = 'force-dynamic'

// Scheduled chapters open at 14:00 UTC (9am Eastern) on the chosen day; the release-chapters cron runs just after.
const RELEASE_HOUR_UTC = 14

const RELEASE_STATUSES = ['released', 'scheduled', 'unreleased'] as const
type ReleaseStatus = (typeof RELEASE_STATUSES)[number]

function toDateString(d: Date | null): string | null {
  return d ? d.toISOString().slice(0, 10) : null
}

async function load(adventureId: string, ownerEmail: string) {
  const [list, seller, sales, [adv]] = await Promise.all([
    db.select().from(chapters).where(eq(chapters.adventureId, adventureId)).orderBy(asc(chapters.orderIndex)),
    getSellerStatus(ownerEmail),
    getSalesCountsForStory(adventureId),
    db.select({ storyPriceCents: adventures.storyPriceCents, isPublic: adventures.isPublic }).from(adventures).where(eq(adventures.id, adventureId)),
  ])
  return {
    chapters: list.map(c => ({
      id: c.id,
      title: c.title,
      orderIndex: c.orderIndex,
      releaseStatus: isChapterReleased(c) ? 'released' : c.releaseStatus,
      releaseDate: c.releaseStatus === 'scheduled' ? toDateString(c.releaseAt) : null,
      releasedAt: c.releasedAt,
      isPaid: c.isPaid,
      priceCents: c.priceCents,
      sales: sales.byChapter[c.id] ?? 0,
    })),
    firstChapterId: firstChapterId(list),
    storyPriceCents: adv?.storyPriceCents ?? null,
    storySales: sales.story,
    isPublic: !!adv?.isPublic,
    canSell: seller.canSell,
    payoutsReady: seller.payoutsReady,
    feePercent: CHAPTER_PLATFORM_FEE_PERCENT,
    minCents: SALE_MIN_CENTS,
    maxCents: SALE_MAX_CENTS,
  }
}

/** The writer's Releases & pricing panel: every chapter's release state and price. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const owned = await requireOwner(id)
  if (owned.error) return owned.error
  return NextResponse.json(await load(id, owned.adventure.userEmail ?? owned.email))
}

interface ChapterInput {
  id: string
  isPaid?: boolean
  priceCents?: number | null
  releaseStatus?: ReleaseStatus
  releaseDate?: string | null // YYYY-MM-DD, for 'scheduled'
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const owned = await requireOwner(id)
  if (owned.error) return owned.error
  const ownerEmail = owned.adventure.userEmail ?? owned.email

  let body: { storyPriceCents?: unknown; chapters?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }

  const [list, seller] = await Promise.all([
    db.select().from(chapters).where(eq(chapters.adventureId, id)).orderBy(asc(chapters.orderIndex)),
    getSellerStatus(ownerEmail),
  ])
  const firstId = firstChapterId(list)
  const byId = new Map(list.map(c => [c.id, c]))
  const priceError = `Prices must be between $${(SALE_MIN_CENTS / 100).toFixed(2)} and $${(SALE_MAX_CENTS / 100).toFixed(2)}.`

  let storyPriceCents = owned.adventure.storyPriceCents
  if (body.storyPriceCents !== undefined) {
    const p = normalizePrice(body.storyPriceCents)
    if (p === undefined) return NextResponse.json({ error: priceError }, { status: 400 })
    if (p !== null && !seller.canSell && p !== owned.adventure.storyPriceCents) {
      return NextResponse.json({ error: 'Selling chapters is part of the Monthly and Yearly plans.', upgrade: true }, { status: 402 })
    }
    storyPriceCents = p
  }

  const now = new Date()
  const updates = new Map<string, Partial<Chapter>>()
  const newlyReleased: string[] = []
  const inputs = Array.isArray(body.chapters) ? (body.chapters as ChapterInput[]) : []

  for (const input of inputs) {
    const current = input && typeof input.id === 'string' ? byId.get(input.id) : undefined
    if (!current) return NextResponse.json({ error: 'Unknown chapter' }, { status: 400 })
    const patch: Partial<Chapter> = {}
    const isFirst = current.id === firstId

    if (input.isPaid !== undefined) {
      const paid = !!input.isPaid
      if (paid && isFirst) return NextResponse.json({ error: 'The first chapter is always free, so readers can start the story.' }, { status: 400 })
      if (paid && !current.isPaid && !seller.canSell) {
        return NextResponse.json({ error: 'Selling chapters is part of the Monthly and Yearly plans.', upgrade: true }, { status: 402 })
      }
      patch.isPaid = paid
    }

    if (input.priceCents !== undefined) {
      const p = normalizePrice(input.priceCents)
      if (p === undefined) return NextResponse.json({ error: priceError }, { status: 400 })
      patch.priceCents = p
    }

    if (input.releaseStatus !== undefined) {
      if (!RELEASE_STATUSES.includes(input.releaseStatus)) return NextResponse.json({ error: 'Invalid release setting' }, { status: 400 })
      let status: ReleaseStatus = input.releaseStatus
      if (isFirst && status !== 'released') {
        return NextResponse.json({ error: 'The first chapter is always released, so readers can start the story.' }, { status: 400 })
      }
      let releaseAt: Date | null = null
      if (status === 'scheduled') {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.releaseDate ?? '')
        if (!m) return NextResponse.json({ error: 'Pick a release date.' }, { status: 400 })
        releaseAt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), RELEASE_HOUR_UTC))
        if (Number.isNaN(releaseAt.getTime())) return NextResponse.json({ error: 'Pick a release date.' }, { status: 400 })
        if (releaseAt.getTime() > now.getTime() + 366 * 86_400_000) {
          return NextResponse.json({ error: 'Release dates can be up to a year away.' }, { status: 400 })
        }
        if (releaseAt.getTime() <= now.getTime()) status = 'released' // a date that has already passed means now
      }
      patch.releaseStatus = status
      patch.releaseAt = status === 'scheduled' ? releaseAt : null
      // Includes a scheduled chapter whose date has passed but the cron hasn't flipped yet, so it still
      // gets its announcement. notifyChapterRelease only ever sends once per chapter.
      if (status === 'released' && current.releaseStatus !== 'released') {
        patch.releasedAt = current.releasedAt ?? now
        newlyReleased.push(current.id)
      }
    }

    if (Object.keys(patch).length) updates.set(current.id, patch)
  }

  // Every paid chapter needs a way to buy it: its own price or the whole-story price.
  for (const c of list) {
    const final = { ...c, ...updates.get(c.id) }
    if (final.isPaid && !final.priceCents && !storyPriceCents) {
      return NextResponse.json({ error: `Give "${c.title}" a price, or set a price for the whole story.` }, { status: 400 })
    }
  }

  for (const [chapterId, patch] of updates) {
    await db.update(chapters).set(patch).where(eq(chapters.id, chapterId))
  }
  if (storyPriceCents !== owned.adventure.storyPriceCents) {
    await db.update(adventures).set({ storyPriceCents }).where(eq(adventures.id, id))
  }

  if (newlyReleased.length) {
    after(async () => {
      for (const chapterId of newlyReleased) {
        try {
          await notifyChapterRelease(chapterId)
        } catch (err) {
          console.error('Chapter release notification failed:', chapterId, err)
        }
      }
    })
  }

  return NextResponse.json(await load(id, ownerEmail))
}
