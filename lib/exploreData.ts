import { unstable_cache, revalidateTag } from 'next/cache'
import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm'
import { db } from './db'
import { adventures, nodes, storyReviews, users } from './schema'

/** Cache tag for the public Explore listing — see `revalidateExploreStories()`. */
export const EXPLORE_STORIES_TAG = 'explore-stories'

export interface ExploreStory {
  id: string
  title: string
  description: string
  audience: string
  tags: string
  storyType: string | null
  shareToken: string | null
  storySlug: string | null
  readCount: number
  createdAt: Date
  updatedAt: Date
  avgRating: number | null
  reviewCount: number
  coverImageUrl: string | null
  coverImageCredit: string | null
  authorUsername: string | null
  authorDisplayName: string | null
  authorProfileVisible: boolean | null
}

async function fetchExploreStories(): Promise<ExploreStory[]> {
  const [stories, ratingRows] = await Promise.all([
    db
      .select({
        id: adventures.id,
        title: adventures.title,
        description: adventures.description,
        audience: adventures.audience,
        tags: adventures.tags,
        storyType: adventures.storyType,
        shareToken: adventures.shareToken,
        storySlug: adventures.storySlug,
        readCount: adventures.readCount,
        createdAt: adventures.createdAt,
        updatedAt: adventures.updatedAt,
        authorUsername: users.username,
        authorDisplayName: users.displayName,
        authorProfileVisible: users.profileVisible,
      })
      .from(adventures)
      .leftJoin(users, eq(users.email, adventures.userEmail))
      .where(and(eq(adventures.isPublic, true), eq(adventures.status, 'active')))
      // Newest first. Not updatedAt: an edit would jump an old story back to the top
      .orderBy(desc(adventures.createdAt)),
    db
      .select({
        adventureId: storyReviews.adventureId,
        avgRating: sql<number>`round(avg(${storyReviews.rating})::numeric, 1)::float`,
        reviewCount: sql<number>`count(${storyReviews.id})::int`,
      })
      .from(storyReviews)
      .where(eq(storyReviews.hidden, false))
      .groupBy(storyReviews.adventureId),
  ])

  const adventureIds = stories.map(s => s.id)
  const coverImages = adventureIds.length > 0
    ? await db
        .select({ adventureId: nodes.adventureId, imageUrl: nodes.imageUrl, imageCredit: nodes.imageCredit })
        .from(nodes)
        .where(and(
          inArray(nodes.adventureId, adventureIds),
          eq(nodes.nodeType, 'start'),
          isNotNull(nodes.imageUrl),
        ))
    : []

  const coverMap = new Map<string, { url: string; credit: string | null }>()
  for (const row of coverImages) {
    if (!coverMap.has(row.adventureId) && row.imageUrl) {
      coverMap.set(row.adventureId, { url: row.imageUrl, credit: row.imageCredit })
    }
  }

  const ratingMap = new Map(ratingRows.map(r => [r.adventureId, r]))

  return stories.map(s => ({
    ...s,
    avgRating: ratingMap.get(s.id)?.avgRating ?? null,
    reviewCount: ratingMap.get(s.id)?.reviewCount ?? 0,
    coverImageUrl: coverMap.get(s.id)?.url ?? null, coverImageCredit: coverMap.get(s.id)?.credit ?? null,
  }))
}

/**
 * Public Explore listing. This runs 3+ DB queries and is hit by every visitor
 * and crawler, so it's cached — served fresh at most once every few minutes,
 * and invalidated immediately when a story is published, unpublished, edited,
 * or deleted via `revalidateExploreStories()`.
 */
export const getExploreStories = unstable_cache(
  fetchExploreStories,
  ['explore-stories-v2'],
  { revalidate: 300, tags: [EXPLORE_STORIES_TAG] },
)

/** Mark the cached Explore listing stale so the next request rebuilds it. */
export function revalidateExploreStories(): void {
  // Second arg required since Next 16; 'max' = serve stale while revalidating.
  revalidateTag(EXPLORE_STORIES_TAG, 'max')
}
