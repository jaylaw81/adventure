import { eq, sql, and, or, ne, inArray, notInArray, isNotNull, desc } from 'drizzle-orm'
import { db } from './db'
import { adventures, nodes, choices, chapters, storyReviews, worldCharacters, worldItems, users, userBlocks, follows, notifications } from './schema'

export type AdventureWithCounts = Awaited<ReturnType<typeof getAdventures>>[number]

/**
 * Counts all distinct paths from the start node that reach an 'ending' node.
 * Only nodes explicitly typed as 'ending' count as outcomes.
 * Cycles and dead-ends that aren't endings are ignored.
 */
function countOutcomes(
  nodeId: string,
  graph: Map<string, string[]>,
  endingIds: Set<string>,
  path = new Set<string>()
): number {
  if (path.has(nodeId)) return 0 // cycle — stop traversal

  if (endingIds.has(nodeId)) return 1 // reached a real ending

  const children = graph.get(nodeId) ?? []
  if (children.length === 0) return 0 // dead-end that isn't an ending — doesn't count

  path.add(nodeId)
  let total = 0
  for (const childId of children) {
    total += countOutcomes(childId, graph, endingIds, new Set(path))
  }
  return total
}

export async function getAdventures(userEmail: string) {
  const allAdventures = await db
    .select()
    .from(adventures)
    .where(eq(adventures.userEmail, userEmail))
    .orderBy(adventures.createdAt)
  if (allAdventures.length === 0) return []

  // Fetch only nodes and choices belonging to this user's adventures
  const adventureIds = allAdventures.map(a => a.id)
  const [allNodes, allChoices] = await Promise.all([
    db.select({ id: nodes.id, adventureId: nodes.adventureId, nodeType: nodes.nodeType })
      .from(nodes)
      .where(inArray(nodes.adventureId, adventureIds)),
    db.select({ adventureId: choices.adventureId, sourceNodeId: choices.sourceNodeId, targetNodeId: choices.targetNodeId })
      .from(choices)
      .where(inArray(choices.adventureId, adventureIds)),
  ])

  // Group by adventureId
  const nodesByAdventure = new Map<string, typeof allNodes>()
  for (const node of allNodes) {
    if (!nodesByAdventure.has(node.adventureId)) nodesByAdventure.set(node.adventureId, [])
    nodesByAdventure.get(node.adventureId)!.push(node)
  }

  const choicesByAdventure = new Map<string, typeof allChoices>()
  for (const choice of allChoices) {
    if (!choicesByAdventure.has(choice.adventureId)) choicesByAdventure.set(choice.adventureId, [])
    choicesByAdventure.get(choice.adventureId)!.push(choice)
  }

  return allAdventures.map(adventure => {
    const adventureNodes = nodesByAdventure.get(adventure.id) ?? []
    const adventureChoices = choicesByAdventure.get(adventure.id) ?? []

    // Build adjacency list: nodeId -> [targetNodeId]
    const graph = new Map<string, string[]>()
    for (const node of adventureNodes) graph.set(node.id, [])
    for (const choice of adventureChoices) {
      graph.get(choice.sourceNodeId)?.push(choice.targetNodeId)
    }

    const endingIds = new Set(adventureNodes.filter(n => n.nodeType === 'ending').map(n => n.id))
    const startNode = adventureNodes.find(n => n.nodeType === 'start') ?? adventureNodes[0]
    const outcomes = startNode ? countOutcomes(startNode.id, graph, endingIds) : 0

    return { ...adventure, outcomes, sceneCount: adventureNodes.length }
  })
}

export async function getPublicAdventures() {
  return db
    .select({
      id: adventures.id,
      title: adventures.title,
      description: adventures.description,
      audience: adventures.audience,
      tags: adventures.tags,
      shareToken: adventures.shareToken,
      storySlug: adventures.storySlug,
      createdAt: adventures.createdAt,
      updatedAt: adventures.updatedAt,
    })
    .from(adventures)
    .where(and(eq(adventures.isPublic, true), eq(adventures.status, 'active')))
    .orderBy(desc(adventures.updatedAt))
}

export async function getAdventure(id: string) {
  const [adventure] = await db.select().from(adventures).where(eq(adventures.id, id))
  return adventure ?? null
}

export async function getAdventureByToken(token: string) {
  const [adventure] = await db
    .select()
    .from(adventures)
    .where(eq(adventures.shareToken, token))
  if (!adventure || !adventure.isPublic) return null
  return adventure
}

export async function getAdventureWithData(id: string) {
  const [adventure] = await db.select().from(adventures).where(eq(adventures.id, id))
  if (!adventure) return null
  const [adventureNodes, adventureChoices, adventureChapters, adventureCharacters, adventureItems] = await Promise.all([
    db.select().from(nodes).where(eq(nodes.adventureId, id)),
    db.select().from(choices).where(eq(choices.adventureId, id)),
    db.select().from(chapters).where(eq(chapters.adventureId, id)).orderBy(chapters.orderIndex),
    db.select().from(worldCharacters).where(eq(worldCharacters.adventureId, id)).orderBy(worldCharacters.orderIndex),
    db.select().from(worldItems).where(eq(worldItems.adventureId, id)).orderBy(worldItems.orderIndex),
  ])
  return {
    ...adventure,
    nodes: adventureNodes,
    choices: adventureChoices,
    chapters: adventureChapters,
    characters: adventureCharacters,
    items: adventureItems,
  }
}

export async function getAdventureItems(adventureId: string) {
  return db.select().from(worldItems).where(eq(worldItems.adventureId, adventureId)).orderBy(worldItems.orderIndex)
}

export async function getAdventureCharacters(adventureId: string) {
  return db.select().from(worldCharacters).where(eq(worldCharacters.adventureId, adventureId)).orderBy(worldCharacters.orderIndex)
}

export async function getNode(nodeId: string) {
  const [node] = await db.select().from(nodes).where(eq(nodes.id, nodeId))
  return node ?? null
}

export async function getNodeChoices(nodeId: string) {
  return db.select().from(choices).where(eq(choices.sourceNodeId, nodeId)).orderBy(choices.orderIndex)
}

// Storybook pages have no choices — they simply flow in the same order the
// author arranges blocks in the Block Builder (positionY), regardless of chapter.
export async function getStorybookNextNode(adventureId: string, currentNodeId: string) {
  const ordered = await db
    .select()
    .from(nodes)
    .where(eq(nodes.adventureId, adventureId))
    .orderBy(nodes.positionY, nodes.id)
  const idx = ordered.findIndex(n => n.id === currentNodeId)
  if (idx === -1) return null
  return ordered[idx + 1] ?? null
}

export async function getChapterStartNode(adventureId: string, chapterId: string) {
  const [startNode] = await db
    .select()
    .from(nodes)
    .where(and(eq(nodes.adventureId, adventureId), eq(nodes.chapterId, chapterId), eq(nodes.nodeType, 'start')))
    .limit(1)
  return startNode ?? null
}

export async function getChapter(chapterId: string) {
  const [chapter] = await db.select().from(chapters).where(eq(chapters.id, chapterId))
  return chapter ?? null
}

/** Public story landing page stats: scene and ending counts plus the visible review average. */
export async function getStoryLandingStats(adventureId: string) {
  const [[counts], [reviews]] = await Promise.all([
    db
      .select({
        scenes: sql<number>`count(*)::int`,
        endings: sql<number>`count(*) filter (where ${nodes.nodeType} = 'ending')::int`,
      })
      .from(nodes)
      .where(eq(nodes.adventureId, adventureId)),
    db
      .select({
        count: sql<number>`count(*)::int`,
        average: sql<number | null>`avg(${storyReviews.rating})::float`,
      })
      .from(storyReviews)
      .where(and(eq(storyReviews.adventureId, adventureId), eq(storyReviews.hidden, false))),
  ])
  return {
    scenes: counts?.scenes ?? 0,
    endings: counts?.endings ?? 0,
    reviewCount: reviews?.count ?? 0,
    reviewAverage: reviews?.average ?? null,
  }
}

export async function getStartNode(adventureId: string) {
  // Join with chapters so that when multiple start nodes exist (one per chapter),
  // we return the one belonging to the chapter with the lowest orderIndex.
  const [startNode] = await db
    .select({ node: nodes })
    .from(nodes)
    .leftJoin(chapters, eq(nodes.chapterId, chapters.id))
    .where(and(eq(nodes.adventureId, adventureId), eq(nodes.nodeType, 'start')))
    .orderBy(sql`coalesce(${chapters.orderIndex}, 0)`)
    .limit(1)
  if (startNode) return startNode.node
  // Fallback: return the first node for adventures without an explicit start node
  const [first] = await db
    .select()
    .from(nodes)
    .where(eq(nodes.adventureId, adventureId))
    .limit(1)
  return first ?? null
}

export async function getAllPublicTags(): Promise<string[]> {
  const rows = await db
    .select({ tags: adventures.tags })
    .from(adventures)
    .where(and(eq(adventures.isPublic, true), eq(adventures.status, 'active')))

  const tagSet = new Set<string>()
  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.tags ?? '[]')
      if (Array.isArray(parsed)) {
        for (const t of parsed) {
          if (typeof t === 'string' && t.trim()) tagSet.add(t.trim())
        }
      }
    } catch { /* ignore */ }
  }
  return [...tagSet].sort()
}

export async function getPublicAdventuresByTag(tagVariants: string[]) {
  const tagFilter = or(...tagVariants.map(t => sql`${adventures.tags}::jsonb @> ${JSON.stringify([t])}::jsonb`))

  const [stories, ratingRows] = await Promise.all([
    db
      .select({
        id: adventures.id,
        title: adventures.title,
        description: adventures.description,
        audience: adventures.audience,
        tags: adventures.tags,
        shareToken: adventures.shareToken,
        storySlug: adventures.storySlug,
        readCount: adventures.readCount,
        updatedAt: adventures.updatedAt,
        createdAt: adventures.createdAt,
      })
      .from(adventures)
      .where(and(eq(adventures.isPublic, true), eq(adventures.status, 'active'), tagFilter))
      .orderBy(desc(adventures.updatedAt)),
    db
      .select({
        adventureId: storyReviews.adventureId,
        avgRating: sql<number>`round(avg(${storyReviews.rating})::numeric, 1)::float`,
        reviewCount: sql<number>`count(*)::int`,
      })
      .from(storyReviews)
      .where(eq(storyReviews.hidden, false))
      .groupBy(storyReviews.adventureId),
  ])

  const ratingMap = new Map(ratingRows.map(r => [r.adventureId, r]))
  const adventureIds = stories.map(s => s.id)

  const startNodeImages = adventureIds.length > 0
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
  for (const row of startNodeImages) {
    if (!coverMap.has(row.adventureId) && row.imageUrl) {
      coverMap.set(row.adventureId, { url: row.imageUrl, credit: row.imageCredit })
    }
  }

  return stories.map(s => ({
    ...s,
    avgRating: ratingMap.get(s.id)?.avgRating ?? null,
    reviewCount: ratingMap.get(s.id)?.reviewCount ?? 0,
    coverImageUrl: coverMap.get(s.id)?.url ?? null, coverImageCredit: coverMap.get(s.id)?.credit ?? null,
  }))
}

export interface RelatedStory {
  id: string
  title: string
  description: string | null
  audience: string
  storySlug: string | null
  coverImageUrl: string | null
  coverImageCredit: string | null
}

/**
 * Public stories to recommend alongside `excludeId` — prefers stories sharing a tag,
 * then backfills with other popular public stories so a full set is always returned.
 */
export async function getRelatedStories(
  excludeId: string,
  tags: string[],
  isAdult: boolean,
  limit = 4
): Promise<RelatedStory[]> {
  const baseFilter = and(
    eq(adventures.isPublic, true),
    eq(adventures.status, 'active'),
    ne(adventures.id, excludeId),
    isAdult ? undefined : ne(adventures.audience, 'adults'),
  )

  const selectCols = {
    id: adventures.id,
    title: adventures.title,
    description: adventures.description,
    audience: adventures.audience,
    storySlug: adventures.storySlug,
  }

  let results: Omit<RelatedStory, 'coverImageUrl' | 'coverImageCredit'>[] = []

  if (tags.length > 0) {
    const tagFilter = or(...tags.map(t => sql`${adventures.tags}::jsonb @> ${JSON.stringify([t])}::jsonb`))
    results = await db
      .select(selectCols)
      .from(adventures)
      .where(and(baseFilter, tagFilter))
      .orderBy(desc(adventures.readCount))
      .limit(limit)
  }

  if (results.length < limit) {
    const excludeIds = [excludeId, ...results.map(r => r.id)]
    const backfill = await db
      .select(selectCols)
      .from(adventures)
      .where(and(baseFilter, notInArray(adventures.id, excludeIds)))
      .orderBy(desc(adventures.readCount))
      .limit(limit - results.length)
    results = [...results, ...backfill]
  }

  if (results.length === 0) return []

  const ids = results.map(r => r.id)
  const coverImages = await db
    .select({ adventureId: nodes.adventureId, imageUrl: nodes.imageUrl, imageCredit: nodes.imageCredit })
    .from(nodes)
    .where(and(inArray(nodes.adventureId, ids), eq(nodes.nodeType, 'start'), isNotNull(nodes.imageUrl)))

  const coverMap = new Map<string, { url: string; credit: string | null }>()
  for (const row of coverImages) {
    if (!coverMap.has(row.adventureId) && row.imageUrl) coverMap.set(row.adventureId, { url: row.imageUrl, credit: row.imageCredit })
  }

  return results.map(r => ({ ...r, coverImageUrl: coverMap.get(r.id)?.url ?? null, coverImageCredit: coverMap.get(r.id)?.credit ?? null }))
}

export async function getAuthorByEmail(email: string) {
  const [row] = await db
    .select({ username: users.username, displayName: users.displayName })
    .from(users)
    .where(eq(users.email, email))
  return row ?? null
}

export async function getPublicProfile(username: string) {
  const [row] = await db
    .select({
      email: users.email,
      username: users.username,
      displayName: users.displayName,
      profileVisible: users.profileVisible,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.username, username))
  return row ?? null
}
export type PublicProfile = Awaited<ReturnType<typeof getPublicProfile>>

export async function getPublicAdventuresByUsername(username: string) {
  const stories = await db
    .select({
      id: adventures.id,
      title: adventures.title,
      description: adventures.description,
      audience: adventures.audience,
      tags: adventures.tags,
      shareToken: adventures.shareToken,
      storySlug: adventures.storySlug,
      createdAt: adventures.createdAt,
      updatedAt: adventures.updatedAt,
    })
    .from(adventures)
    .innerJoin(users, eq(users.email, adventures.userEmail))
    .where(and(
      eq(users.username, username),
      eq(adventures.isPublic, true),
      eq(adventures.status, 'active'),
    ))
    .orderBy(desc(adventures.updatedAt))

  const adventureIds = stories.map(s => s.id)
  const startNodeImages = adventureIds.length > 0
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
  for (const row of startNodeImages) {
    if (!coverMap.has(row.adventureId) && row.imageUrl) {
      coverMap.set(row.adventureId, { url: row.imageUrl, credit: row.imageCredit })
    }
  }

  return stories.map(s => ({ ...s, coverImageUrl: coverMap.get(s.id)?.url ?? null, coverImageCredit: coverMap.get(s.id)?.credit ?? null }))
}
export type PublicProfileAdventure = Awaited<ReturnType<typeof getPublicAdventuresByUsername>>[number]

export async function isBlocked(blockerEmail: string, blockedEmail: string): Promise<boolean> {
  const [row] = await db
    .select({ id: userBlocks.id })
    .from(userBlocks)
    .where(and(eq(userBlocks.blockerEmail, blockerEmail), eq(userBlocks.blockedEmail, blockedEmail)))
  return !!row
}

export async function getFollowStatus(followerEmail: string, followingEmail: string): Promise<'none' | 'pending' | 'accepted' | 'denied'> {
  const [row] = await db
    .select({ status: follows.status })
    .from(follows)
    .where(and(eq(follows.followerEmail, followerEmail), eq(follows.followingEmail, followingEmail)))
  return (row?.status as 'pending' | 'accepted' | 'denied') ?? 'none'
}

export async function getFollowerCount(email: string): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(follows)
    .where(and(eq(follows.followingEmail, email), eq(follows.status, 'accepted')))
  return row?.count ?? 0
}

export async function getFollowingCount(email: string): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(follows)
    .where(and(eq(follows.followerEmail, email), eq(follows.status, 'accepted')))
  return row?.count ?? 0
}

export async function getIncomingFollowRequests(email: string) {
  return db
    .select({
      username: users.username,
      displayName: users.displayName,
      requestedAt: follows.createdAt,
    })
    .from(follows)
    .innerJoin(users, eq(users.email, follows.followerEmail))
    .where(and(eq(follows.followingEmail, email), eq(follows.status, 'pending')))
    .orderBy(desc(follows.createdAt))
}

export async function getDeniedFollowRequests(email: string) {
  return db
    .select({
      username: users.username,
      displayName: users.displayName,
      deniedAt: follows.respondedAt,
    })
    .from(follows)
    .innerJoin(users, eq(users.email, follows.followerEmail))
    .where(and(eq(follows.followingEmail, email), eq(follows.status, 'denied')))
    .orderBy(desc(follows.respondedAt))
}

export async function getRecentNotifications(userEmail: string, limit = 20) {
  return db
    .select({
      id: notifications.id,
      type: notifications.type,
      actorUsername: users.username,
      actorDisplayName: users.displayName,
      createdAt: notifications.createdAt,
      // new_chapter: what came out and where it starts
      adventureId: notifications.adventureId,
      storyTitle: adventures.title,
      chapterTitle: chapters.title,
      chapterStartNodeId: sql<string | null>`(select n.id from ${nodes} n where n.chapter_id = ${notifications.chapterId} and n.node_type = 'start' limit 1)`,
    })
    .from(notifications)
    .innerJoin(users, eq(users.email, notifications.actorEmail))
    .leftJoin(adventures, eq(adventures.id, notifications.adventureId))
    .leftJoin(chapters, eq(chapters.id, notifications.chapterId))
    .where(eq(notifications.userEmail, userEmail))
    .orderBy(desc(notifications.createdAt))
    .limit(limit)
}

export async function getUnreadNotificationCount(userEmail: string): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.userEmail, userEmail), eq(notifications.read, false)))
  return row?.count ?? 0
}

export async function markNotificationsRead(userEmail: string): Promise<void> {
  await db
    .update(notifications)
    .set({ read: true })
    .where(and(eq(notifications.userEmail, userEmail), eq(notifications.read, false)))
}

export async function getBlockedUsers(blockerEmail: string) {
  return db
    .select({
      username: users.username,
      displayName: users.displayName,
      blockedAt: userBlocks.createdAt,
    })
    .from(userBlocks)
    .innerJoin(users, eq(users.email, userBlocks.blockedEmail))
    .where(eq(userBlocks.blockerEmail, blockerEmail))
    .orderBy(desc(userBlocks.createdAt))
}
