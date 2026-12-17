// Daily engagement post for Bluesky, Mastodon, Threads and Facebook, written by an LLM on Groq (lib/socialCopy.ts).
// Rotates three formats, each grounded in real site content so the link delivers what the post promises:
//   choose: a community story's real opening and its real first two choices (a poll on Mastodon, and on
//           Threads when the choices fit its 25-character options; numbered in the text elsewhere)
//   prompt: a branching-story writing prompt that links to a related blog post
//   tip:    one craft tip on the topic of a real blog post, linking to that post
// Generated copy must pass mechanical checks and a copy-editing review (lib/socialCopy.ts) within a few tries, or the day is
// skipped and shows as a warning in Admin → Overview.
import { NextResponse } from 'next/server'
import { and, asc, desc, eq, inArray, like, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { adventures, blogPosts, choices, nodes, siteSettings } from '@/lib/schema'
import { isLiveBlogPost } from '@/lib/blogVisibility'
import {
  enabledPlatforms, withUtm, publish, refreshThreadsToken, threadsPollFits,
  bskyText, mastodonText, threadsText, facebookText,
  type Platform, type SocialPost,
} from '@/lib/social'
import { snapshotFollowers } from '@/lib/socialStats'
import { SOCIAL_PLATFORMS } from '@/lib/socialPlatforms'
import { withCronLog } from '@/lib/cronJobs'
import { mastodonTags, parseStoryTags } from '@/lib/mastodonTags'
import { MAX_TEXT_GRAPHEMES, chooseBrief, graphemes, problems, promptBrief, tipBrief, write, type Entry } from '@/lib/socialCopy'
import { ENGAGE_KINDS as KINDS, engageKindFor, promptFor, tipPostFor, utcDayIndex, type EngageKind as Kind } from '@/lib/socialSchedule'

export const maxDuration = 180 // includes up to 45s waiting for Threads

const SITE_URL = 'https://www.storyquestor.com'
const MIN_READS = 10
const MIN_RATING = 3
const NEUTRAL_RATING = 3.5
const STORY_COOLDOWN_DAYS = 60
const HISTORY_DAYS = 45
const BSKY_POST_GRAPHEMES = 300
const MASTODON_POLL_OPTION_MAX = 50
const POLL_HOURS = 24

type Plan = {
  kind: Kind
  storyId?: string
  storyTitle?: string
  pollOptions?: string[]
  url: string
  title: string
  description: string
  tags: string[]
  mastodonTags: string[]
  brief: string
  maxChars?: number // tighter than MAX_TEXT_GRAPHEMES when extra lines are added below the text
}

const stripHtml = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
async function history(): Promise<Entry[]> {
  const rows = await db.select().from(siteSettings).where(like(siteSettings.key, 'social:engage:%'))
  const since = Date.now() - HISTORY_DAYS * 86_400_000
  return rows
    .map(r => JSON.parse(r.value) as Entry)
    .filter(e => new Date(e.at).getTime() >= since)
    .sort((a, b) => b.at.localeCompare(a.at))
}

async function planChoose(recent: Entry[], dayIndex: number): Promise<Plan | null> {
  const storyId = sql.raw('"adventures"."id"')
  const avgRating = sql<number>`coalesce((select avg(r.rating) from story_reviews r where r.adventure_id = ${storyId} and r.hidden = false), ${NEUTRAL_RATING})`
  const stories = await db
    .select({ id: adventures.id, title: adventures.title, description: adventures.description, tags: adventures.tags, slug: adventures.storySlug })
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
    .orderBy(desc(avgRating), desc(adventures.readCount))

  const cutoff = Date.now() - STORY_COOLDOWN_DAYS * 86_400_000
  // By title too: some stories exist as several near-identical copies
  const used = recent.filter(e => e.storyId && new Date(e.at).getTime() >= cutoff)
  const usedIds = new Set(used.map(e => e.storyId))
  const usedTitles = new Set(used.map(e => e.storyTitle?.toLowerCase()))

  for (const s of stories) {
    if (usedIds.has(s.id) || usedTitles.has(s.title.toLowerCase()) || !s.slug) continue
    const [start] = await db.select({ id: nodes.id, content: nodes.content })
      .from(nodes).where(and(eq(nodes.adventureId, s.id), eq(nodes.nodeType, 'start'))).limit(1)
    if (!start) continue
    const opts = await db.select({ label: choices.label })
      .from(choices).where(eq(choices.sourceNodeId, start.id)).orderBy(asc(choices.orderIndex))
    const labels = opts.map(o => o.label.trim()).filter(l => l && l.toLowerCase() !== 'continue')
    const opening = stripHtml(start.content)
    // Needs a real fork at the start that fits in a Mastodon poll
    if (labels.length < 2 || opening.length < 80) continue
    const pollOptions = labels.slice(0, 2)
    if (pollOptions.some(l => l.length > MASTODON_POLL_OPTION_MAX)) continue

    // On Bluesky the choices are listed under the text ("\n\n1. …\n2. …") and the hashtags follow,
    // so the text gets what's left of the 300, keeping the closing invitation from being cut
    const tags = ['InteractiveFiction', 'CYOA']
    const reserved = tags.map(t => `#${t}`).join(' ').length + 2 + 9 + graphemes(pollOptions[0]) + graphemes(pollOptions[1])
    const maxChars = Math.min(MAX_TEXT_GRAPHEMES, BSKY_POST_GRAPHEMES - reserved)
    if (maxChars < 140) continue // not enough room for a real opening plus the invitation

    return {
      kind: 'choose',
      maxChars,
      storyId: s.id,
      storyTitle: s.title,
      pollOptions,
      url: `${SITE_URL}/story/${s.slug}`,
      title: s.title,
      description: s.description.trim() || 'A branching story where your choices decide the ending.',
      tags,
      mastodonTags: mastodonTags('choose', dayIndex, parseStoryTags(s.tags)),
      brief: chooseBrief({ title: s.title, opening, options: [pollOptions[0], pollOptions[1]] }),
    }
  }
  return null
}

/** The related blog post a tip or prompt links to: the first one that's live, else the how-to page. */
async function landingPage(slugs: string[]): Promise<{ url: string; title: string; description: string }> {
  const live = await db.select({ slug: blogPosts.slug, title: blogPosts.title, description: blogPosts.description })
    .from(blogPosts).where(and(inArray(blogPosts.slug, slugs), isLiveBlogPost()))
  const p = slugs.map(s => live.find(l => l.slug === s)).find(Boolean)
  if (p) return { url: `${SITE_URL}/blog/${p.slug}`, title: p.title, description: p.description }
  return {
    url: `${SITE_URL}/how-to`,
    title: 'How to create a branching story on StoryQuestor',
    description: 'A step-by-step look at planning scenes, connecting choices and sharing a choose-your-own-adventure story.',
  }
}

async function planPrompt(dayIndex: number): Promise<Plan> {
  const { genre, slugs } = promptFor(dayIndex)
  const page = await landingPage(slugs)
  return {
    kind: 'prompt',
    ...page,
    tags: ['WritingPrompt', 'InteractiveFiction'],
    mastodonTags: mastodonTags('prompt', dayIndex, [genre]),
    brief: promptBrief(genre, page),
  }
}

async function planTip(dayIndex: number): Promise<Plan> {
  const page = await landingPage(tipPostFor(dayIndex).slugs)
  return {
    kind: 'tip',
    ...page,
    tags: ['WritingTips', 'InteractiveFiction'],
    mastodonTags: mastodonTags('tip', dayIndex),
    brief: tipBrief(page),
  }
}

function withNumberedOptions(text: string, options?: string[]) {
  return options ? `${text}\n\n1. ${options[0]}\n2. ${options[1]}` : text
}

async function handler(req: Request) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const params = new URL(req.url).searchParams
  const dryRun = params.get('dryRun') === '1'
  // Daily follower snapshot for Admin → Social (never blocks the post)
  if (!dryRun) await snapshotFollowers().catch(err => console.error('Follower snapshot failed:', err))
  // Keeps the 60-day Threads token alive (at most one refresh a week)
  if (!dryRun) await refreshThreadsToken().catch(err => console.error('Threads token refresh failed:', err))
  const forced = params.get('kind') as Kind | null
  if (forced && !KINDS.includes(forced)) return NextResponse.json({ error: `kind must be one of ${KINDS.join(', ')}` }, { status: 400 })

  // ?platforms=threads,facebook makes this a test post from Admin → Social: only those networks,
  // logged under its own key so it never replaces or blocks the day's scheduled post
  const only = params.get('platforms')?.split(',').filter((p): p is Platform => (SOCIAL_PLATFORMS as readonly string[]).includes(p)) ?? null
  const enabled = enabledPlatforms()
  const platforms = only ? enabled.filter(p => only.includes(p)) : enabled
  if (platforms.length === 0 && !dryRun) return NextResponse.json({ skipped: only ? 'none of those platforms are configured' : 'no platforms configured' })
  const targets: Platform[] = dryRun && platforms.length === 0 ? (only ?? ['bluesky', 'mastodon']) : platforms
  const isTest = !!only

  const now = new Date()
  const today = now.toISOString().slice(0, 10)
  const logKey = isTest ? `social:engage:${today}:test:${now.getTime()}` : `social:engage:${today}`
  const recent = await history()
  if (!dryRun && !forced && recent.some(e => !e.test && e.at.slice(0, 10) === today)) {
    return NextResponse.json({ skipped: 'already posted today' })
  }

  const dayIndex = utcDayIndex(now)
  const kind: Kind = forced ?? engageKindFor(dayIndex)
  // A day with no story that has a real two-way opening falls back to a writing prompt
  const plan = (kind === 'choose' ? await planChoose(recent, dayIndex) : null)
    ?? await (kind === 'tip' ? planTip(dayIndex) : planPrompt(dayIndex))

  // ?text= posts copy that was already previewed (it still has to pass the same checks)
  const supplied = params.get('text')?.trim()
  const suppliedIssues = supplied ? problems(supplied, recent, plan.maxChars) : []
  if (supplied && suppliedIssues.length) return NextResponse.json({ skipped: `previewed text failed checks (${suppliedIssues.join('; ')})` })
  const written = supplied ? { text: supplied } : await write(plan, recent)
  if ('error' in written) {
    console.error('Engagement post skipped:', written.error)
    return NextResponse.json({ skipped: written.error, warning: `Nothing was posted: ${written.error}`, kind: plan.kind })
  }

  const base: Omit<SocialPost, 'text'> = { url: plan.url, title: plan.title, description: plan.description, tags: plan.tags, mastodonTags: plan.mastodonTags }
  const numbered: SocialPost = { ...base, text: withNumberedOptions(written.text, plan.pollOptions) }
  const plain: SocialPost = { ...base, text: written.text }
  // Platforms with a poll for these choices get the plain text; the rest list the choices in the text
  const hasPoll = (p: Platform) => !!plan.pollOptions && (p === 'mastodon' || (p === 'threads' && threadsPollFits(plan.pollOptions)))
  const postFor = (p: Platform) => (hasPoll(p) ? plain : numbered)
  const campaign = `engage_${plan.kind}`
  const poll = plan.pollOptions ? { options: plan.pollOptions, expiresIn: POLL_HOURS * 3600 } : undefined

  if (dryRun) {
    return NextResponse.json({
      dryRun: true,
      kind: plan.kind,
      text: written.text,
      title: plan.storyTitle ?? plan.title,
      bluesky: { ...bskyText(postFor('bluesky')), link: withUtm(plan.url, 'bluesky', campaign) },
      mastodon: { status: mastodonText(postFor('mastodon'), withUtm(plan.url, 'mastodon', campaign)), poll: poll ?? null },
      threads: { text: threadsText(postFor('threads'), hasPoll('threads') ? withUtm(plan.url, 'threads', campaign) : undefined), link: withUtm(plan.url, 'threads', campaign), poll: hasPoll('threads') ? plan.pollOptions : null },
      facebook: { message: facebookText(postFor('facebook')), link: withUtm(plan.url, 'facebook', campaign) },
    })
  }

  const results: Record<string, string> = {}
  const ids: Record<string, string> = {} // platform post IDs, for Admin → Social stats
  for (const platform of targets) {
    const link = withUtm(plan.url, platform, campaign)
    try {
      const out = await publish(platform, postFor(platform), link, {
        idempotencyKey: `${logKey}:${plan.kind}`,
        pollOptions: hasPoll(platform) ? plan.pollOptions : undefined,
        pollSeconds: POLL_HOURS * 3600,
      })
      results[platform] = out.url
      if (out.id) ids[platform] = out.id
    } catch (err) {
      console.error(`Engagement post to ${platform} failed:`, err)
      results[platform] = `error: ${err instanceof Error ? err.message : String(err)}`
    }
  }

  if (Object.values(results).some(r => !r.startsWith('error'))) {
    const value = JSON.stringify({ at: now.toISOString(), kind: plan.kind, text: written.text, storyId: plan.storyId, storyTitle: plan.storyTitle, path: new URL(plan.url).pathname, ...(isTest ? { test: true } : {}), results, ids } satisfies Entry & { results: unknown; ids: unknown })
    await db.insert(siteSettings).values({ key: logKey, value })
      .onConflictDoUpdate({ target: siteSettings.key, set: { value, updatedAt: now } })
  }
  return NextResponse.json({ kind: plan.kind, text: written.text, results })
}

export const GET = withCronLog('social-engage', handler)
