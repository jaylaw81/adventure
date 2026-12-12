import { NextResponse } from 'next/server'
import { and, desc, eq, inArray, like, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { adventures, blogPosts, siteSettings } from '@/lib/schema'
import { isLiveBlogPost } from '@/lib/blogVisibility'
import {
  enabledPlatforms, withUtm, publish, bskyText, mastodonText, threadsText, facebookText,
  type Platform, type SocialPost,
} from '@/lib/social'
import { SOCIAL_PLATFORMS } from '@/lib/socialPlatforms'
import { withCronLog } from '@/lib/cronJobs'
import { mastodonTags, parseStoryTags } from '@/lib/mastodonTags'

export const maxDuration = 60

const SITE_URL = 'https://www.storyquestor.com'
const STORY_DAYS = [1, 3, 4]  // Mon, Wed, Thu (UTC): a featured community story
const BLOG_DAY = 2            // Tue: announce the blog post that went live (they go live on Tuesdays)
const CATALOG_DAY = 5         // Fri: share one older blog post from the back catalog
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

/** Unsplash serves originals at full size; ask for a card-sized JPEG so Bluesky accepts the thumbnail. */
function cardImage(url: string | null): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    if (!u.hostname.endsWith('unsplash.com')) return url
    u.searchParams.set('w', '1200'); u.searchParams.set('q', '75'); u.searchParams.set('fm', 'jpg'); u.searchParams.set('fit', 'crop')
    return u.toString()
  } catch {
    return url
  }
}

/**
 * 'new': the post that went live this week (or one a failed run never sent).
 * 'catalog': an older post that has never been shared, newest first.
 * Both share one log, so no blog post is ever posted twice.
 */
async function nextBlogPost(log: Map<string, Date>, platforms: Platform[], mode: 'new' | 'catalog', dayIndex: number): Promise<Item | null> {
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10)
  const posts = await db
    .select({ slug: blogPosts.slug, title: blogPosts.title, description: blogPosts.description, heroImageUrl: blogPosts.heroImageUrl })
    .from(blogPosts)
    .where(and(isLiveBlogPost(), mode === 'new'
      ? sql`${blogPosts.publishedAt} >= ${weekAgo}`
      : sql`${blogPosts.publishedAt} < ${weekAgo}`))
    .orderBy(desc(blogPosts.publishedAt))
  // Prefer a post no platform has had yet, so a newly added platform catching up on the
  // back catalog doesn't leave the others with nothing to post
  const p = posts.find(p => platforms.every(pl => !log.has(KEY(pl, 'blog', p.slug))))
    ?? posts.find(p => platforms.some(pl => !log.has(KEY(pl, 'blog', p.slug))))
  if (!p) return null
  return {
    kind: 'blog',
    id: p.slug,
    campaign: mode === 'new' ? 'blog' : 'blog_catalog',
    post: {
      text: `${mode === 'new' ? 'New on the blog' : 'From the blog'}: ${p.title}. ${p.description}`,
      url: `${SITE_URL}/blog/${p.slug}`,
      title: p.title,
      description: p.description,
      imageUrl: cardImage(p.heroImageUrl),
      tags: ['WritingCommunity', 'InteractiveFiction'],
      mastodonTags: mastodonTags('blog', dayIndex),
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
      tags: adventures.tags,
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
      mastodonTags: mastodonTags('story', dayIndex, parseStoryTags(s.tags)),
    },
  }
}

async function handler(req: Request) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const params = new URL(req.url).searchParams
  const dryRun = params.get('dryRun') === '1'
  // ?kind=story|blog|catalog forces a type (testing, or a manual post); otherwise the weekday decides
  const forced = params.get('kind') as 'story' | 'blog' | 'catalog' | null

  // ?platforms=threads,facebook limits the run to those networks (Admin → Social test posts)
  const only = params.get('platforms')?.split(',').filter((p): p is Platform => (SOCIAL_PLATFORMS as readonly string[]).includes(p)) ?? null
  const enabled = enabledPlatforms()
  const platforms = only ? enabled.filter(p => only.includes(p)) : enabled
  if (platforms.length === 0 && !dryRun) {
    return NextResponse.json({ skipped: only ? 'none of those platforms are configured' : 'no platforms configured' })
  }
  const targets: Platform[] = dryRun && platforms.length === 0 ? (only ?? ['bluesky', 'mastodon']) : platforms

  const now = new Date()
  const weekday = now.getUTCDay()
  const dayIndex = Math.floor(now.getTime() / 86_400_000)
  const log = await postedLog()

  let item: Item | null = null
  if (forced === 'blog' || (!forced && weekday === BLOG_DAY)) item = await nextBlogPost(log, targets, 'new', dayIndex)
  else if (forced === 'catalog' || (!forced && weekday === CATALOG_DAY)) item = await nextBlogPost(log, targets, 'catalog', dayIndex)
  else if (forced === 'story' || (!forced && STORY_DAYS.includes(weekday))) item = await nextStory(log, targets, dayIndex)
  if (!item) return NextResponse.json({ skipped: 'nothing to post today', weekday })

  if (dryRun) {
    const link = (p: Platform) => withUtm(item!.post.url, p, item!.campaign)
    return NextResponse.json({
      dryRun: true,
      kind: item.kind,
      id: item.id,
      title: item.post.title,
      bluesky: { ...bskyText(item.post), link: link('bluesky'), image: item.post.imageUrl },
      mastodon: { status: mastodonText(item.post, link('mastodon')) },
      threads: { text: threadsText(item.post), link: link('threads') },
      facebook: { message: facebookText(item.post), link: link('facebook') },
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
      const { url, id } = await publish(platform, item.post, link, { idempotencyKey: `${key}:${now.toISOString().slice(0, 10)}` })
      const value = JSON.stringify({ at: now.toISOString(), url, ...(id ? { id } : {}) })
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

export const GET = withCronLog('social-post', handler)
