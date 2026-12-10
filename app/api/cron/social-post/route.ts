import { NextResponse } from 'next/server'
import { and, desc, eq, inArray, like, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { adventures, blogPosts, siteSettings } from '@/lib/schema'
import { isLiveBlogPost } from '@/lib/blogVisibility'
import {
  enabledPlatforms, withUtm, postToBluesky, postToMastodon, bskyText, mastodonText,
  type Platform, type SocialPost,
} from '@/lib/social'

export const maxDuration = 60

const SITE_URL = 'https://www.storyquestor.com'
const STORY_DAYS = [1, 3, 5]  // Mon, Wed, Fri (UTC): a featured community story
const BLOG_DAY = 2            // Tue: blog posts go live on Tuesdays
const MIN_READS = 10          // a little proof that real readers finished the opening
const REPOST_AFTER_DAYS = 120 // a story can come round again after this long
const NEUTRAL_RATING = 3.5   // stands in for stories nobody has reviewed yet
const MIN_RATING = 3

type Item = { kind: 'blog' | 'story'; id: string; post: SocialPost; campaign: string }

const KEY = (platform: Platform, kind: string, id: string) => `social:${platform}:${kind}:${id}`

/** When each (platform, item) was last posted, from the site_settings log. */
async function postedLog(): Promise<Map<string, Date>> {
  const rows = await db.select().from(siteSettings).where(like(siteSettings.key, 'social:%'))
  return new Map(rows.map(r => [r.key, new Date((JSON.parse(r.value) as { at: string }).at)]))
}

async function nextBlogPost(log: Map<string, Date>, platforms: Platform[]): Promise<Item | null> {
  // Today's post, or one from the past week that a failed run never sent
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10)
  const posts = await db
    .select({ slug: blogPosts.slug, title: blogPosts.title, description: blogPosts.description, heroImageUrl: blogPosts.heroImageUrl })
    .from(blogPosts)
    .where(and(isLiveBlogPost(), sql`${blogPosts.publishedAt} >= ${weekAgo}`))
    .orderBy(desc(blogPosts.publishedAt))
  const p = posts.find(p => platforms.some(pl => !log.has(KEY(pl, 'blog', p.slug))))
  if (!p) return null
  return {
    kind: 'blog',
    id: p.slug,
    campaign: 'blog',
    post: {
      text: `New on the blog: ${p.title}. ${p.description}`,
      url: `${SITE_URL}/blog/${p.slug}`,
      title: p.title,
      description: p.description,
      imageUrl: p.heroImageUrl,
      tags: ['WritingCommunity', 'InteractiveFiction'],
    },
  }
}

const STORY_OPENERS = [
  (t: string) => `Story of the day: "${t}".`,
  (t: string) => `Where will your choices take you? "${t}".`,
  (t: string) => `From the StoryQuestor community: "${t}".`,
]

async function nextStory(log: Map<string, Date>, platforms: Platform[], dayIndex: number): Promise<Item | null> {
  // Spelled out in full: in a select list Drizzle renders ${adventures.id} as a bare "id",
  // which inside these subqueries would bind to the inner table's own id column
  const storyId = sql.raw('"adventures"."id"')
  const startImage = sql<string | null>`(select n.image_url from nodes n where n.adventure_id = ${storyId} and n.node_type = 'start' and n.image_url is not null limit 1)`
  // Unreviewed stories count as neutral; poorly reviewed ones are never featured
  const avgRating = sql<number>`coalesce((select avg(r.rating) from story_reviews r where r.adventure_id = ${storyId} and r.hidden = false), ${NEUTRAL_RATING})`
  const stories = await db
    .select({
      id: adventures.id,
      slug: adventures.storySlug,
      title: adventures.title,
      description: adventures.description,
      cover: adventures.coverImageUrl,
      startImage,
    })
    .from(adventures)
    .where(and(
      eq(adventures.isPublic, true),
      eq(adventures.status, 'active'),
      eq(adventures.audience, 'all'),
      inArray(adventures.language, ['en']),
      sql`${adventures.storySlug} is not null`,
      sql`${adventures.readCount} >= ${MIN_READS}`,
      sql`${avgRating} >= ${MIN_RATING}`,
    ))
    // Stories with art first, then the best reviewed, then the most read
    .orderBy(sql`(${adventures.coverImageUrl} is not null or ${startImage} is not null) desc`, desc(avgRating), desc(adventures.readCount))

  const cutoff = Date.now() - REPOST_AFTER_DAYS * 86_400_000
  const due = (id: string) => platforms.some(pl => {
    const at = log.get(KEY(pl, 'story', id))
    return !at || at.getTime() < cutoff
  })
  const s = stories.find(s => due(s.id))
  if (!s?.slug) return null

  const blurb = s.description.trim() || 'A branching story where your choices decide the ending.'
  return {
    kind: 'story',
    id: s.id,
    campaign: 'story',
    post: {
      text: `${STORY_OPENERS[dayIndex % STORY_OPENERS.length](s.title)} ${blurb} Free to read in your browser, no account needed.`,
      url: `${SITE_URL}/story/${s.slug}`,
      title: s.title,
      description: blurb,
      imageUrl: s.cover ?? s.startImage,
      tags: ['InteractiveFiction', 'CYOA'],
    },
  }
}

export async function GET(req: Request) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const params = new URL(req.url).searchParams
  const dryRun = params.get('dryRun') === '1'
  // ?kind=story|blog forces a type for testing; otherwise the weekday decides
  const forced = params.get('kind') as 'story' | 'blog' | null

  const platforms = enabledPlatforms()
  if (platforms.length === 0 && !dryRun) {
    return NextResponse.json({ skipped: 'no platforms configured' })
  }
  const targets: Platform[] = dryRun && platforms.length === 0 ? ['bluesky', 'mastodon'] : platforms

  const now = new Date()
  const weekday = now.getUTCDay()
  const dayIndex = Math.floor(now.getTime() / 86_400_000)
  const log = await postedLog()

  let item: Item | null = null
  if (forced === 'blog' || (!forced && weekday === BLOG_DAY)) item = await nextBlogPost(log, targets)
  else if (forced === 'story' || (!forced && STORY_DAYS.includes(weekday))) item = await nextStory(log, targets, dayIndex)
  if (!item) return NextResponse.json({ skipped: 'nothing to post today', weekday })

  if (dryRun) {
    const link = (p: Platform) => withUtm(item!.post.url, p, item!.campaign)
    return NextResponse.json({
      dryRun: true,
      kind: item.kind,
      id: item.id,
      bluesky: { ...bskyText(item.post), link: link('bluesky'), image: item.post.imageUrl },
      mastodon: { status: mastodonText(item.post, link('mastodon')) },
    })
  }

  const results: Record<string, string> = {}
  for (const platform of targets) {
    const key = KEY(platform, item.kind, item.id)
    const last = log.get(key)
    if (last && item.kind === 'blog') continue // blog posts go out once per platform
    if (last && Date.now() - last.getTime() < REPOST_AFTER_DAYS * 86_400_000) continue
    const link = withUtm(item.post.url, platform, item.campaign)
    try {
      const url = platform === 'bluesky'
        ? await postToBluesky(item.post, link)
        : await postToMastodon(item.post, link, `${key}:${now.toISOString().slice(0, 10)}`)
      const value = JSON.stringify({ at: now.toISOString(), url })
      await db.insert(siteSettings).values({ key, value })
        .onConflictDoUpdate({ target: siteSettings.key, set: { value, updatedAt: now } })
      results[platform] = url
    } catch (err) {
      console.error(`Social post to ${platform} failed:`, err)
      results[platform] = `error: ${err instanceof Error ? err.message : String(err)}`
    }
  }

  return NextResponse.json({ kind: item.kind, id: item.id, results })
}
