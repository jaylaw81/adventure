import { inArray, like, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { adventures, blogPosts, siteSettings } from '@/lib/schema'
import { SOCIAL_PLATFORMS, type Platform } from '@/lib/socialPlatforms'
import { FACEBOOK_GRAPH, threadsToken } from '@/lib/social'

// Admin → Social: the automated posts (from the site_settings logs the crons write), their
// engagement counts, follower history, and the visits / signups they sent. Bluesky and Mastodon
// numbers come from their public read APIs; Threads and Facebook use the same tokens that post.

const PLATFORMS: Platform[] = [...SOCIAL_PLATFORMS]
const BSKY_API = 'https://public.api.bsky.app/xrpc'
const THREADS_API = 'https://graph.threads.net/v1.0'
const STATS_TTL = 600 // seconds: platform numbers are cached for 10 minutes
const PER_POST_LIMIT = 60 // newest posts whose Mastodon / Threads stats are fetched (one request each)
const ATTRIBUTION_DAYS = 14 // clicks credited to a post: up to this long after it, or until the next post of the same page

export type PostSource = 'story' | 'blog' | 'engage'
export type PostFormat = 'story' | 'blog' | 'choose' | 'prompt' | 'tip'

export interface PlatformStats {
  likes: number; reposts: number; replies: number; quotes: number | null
  views: number | null // only Threads reports views
  poll?: { options: { title: string; votes: number }[]; total: number; expired: boolean } | null
}

export interface PlatformResult {
  url: string | null
  postId: string | null
  error: string | null
  stats: PlatformStats | null
  visits: number
  signups: number
}

export interface SocialPostRow {
  id: string
  source: PostSource
  format: PostFormat
  at: string
  title: string
  text: string | null
  path: string | null
  platforms: Partial<Record<Platform, PlatformResult>>
}

export type FollowerCounts = Record<Platform, number | null>
export type FollowerPoint = { date: string } & FollowerCounts

// ── Followers ──────────────────────────────────────────────────────────────

const FOLLOWER_KEY = (date: string) => `socialstats:followers:${date}`

function mastodonBase(): string | null {
  const instance = process.env.MASTODON_INSTANCE?.replace(/\/+$/, '')
  if (!instance) return null
  return instance.startsWith('http') ? instance : `https://${instance}`
}

async function getJson<T>(url: string, init?: RequestInit & { next?: { revalidate: number } }): Promise<T | null> {
  try {
    const res = await fetch(url, { ...init, headers: { Accept: 'application/json', ...(init?.headers ?? {}) } })
    if (!res.ok) return null
    return await res.json() as T
  } catch {
    return null
  }
}

/** Current follower counts on each configured platform (null when unavailable). */
export async function currentFollowers(revalidate = STATS_TTL): Promise<FollowerCounts> {
  const next = { revalidate }
  const actor = process.env.BLUESKY_HANDLE?.replace(/^@/, '')
  const base = mastodonBase()
  const fbToken = process.env.FACEBOOK_PAGE_ACCESS_TOKEN
  const fbPage = process.env.FACEBOOK_PAGE_ID
  const [bsky, masto, threads, fb] = await Promise.all([
    actor ? getJson<{ followersCount?: number }>(`${BSKY_API}/app.bsky.actor.getProfile?actor=${encodeURIComponent(actor)}`, { next }) : null,
    base ? mastodonAcct().then(acct => acct
      ? getJson<{ followers_count?: number }>(`${base}/api/v1/accounts/lookup?acct=${encodeURIComponent(acct)}`, { next })
      : null) : null,
    process.env.THREADS_ACCESS_TOKEN
      ? threadsToken().then(t => getJson<{ data?: { total_value?: { value?: number } }[] }>(
          `${THREADS_API}/me/threads_insights?metric=followers_count&access_token=${encodeURIComponent(t)}`, { next }))
      : null,
    fbToken && fbPage
      ? getJson<{ followers_count?: number }>(`${FACEBOOK_GRAPH}/${fbPage}?fields=followers_count&access_token=${encodeURIComponent(fbToken)}`, { next })
      : null,
  ])
  return {
    bluesky: bsky?.followersCount ?? null,
    mastodon: masto?.followers_count ?? null,
    threads: threads?.data?.[0]?.total_value?.value ?? null,
    facebook: fb?.followers_count ?? null,
  }
}

/** The Mastodon username, taken from a logged post URL (https://instance/@name/123). */
async function mastodonAcct(): Promise<string | null> {
  if (process.env.MASTODON_HANDLE) return process.env.MASTODON_HANDLE.replace(/^@/, '').split('@')[0]
  const rows = await db.select({ value: siteSettings.value }).from(siteSettings)
    .where(like(siteSettings.key, 'social:mastodon:%')).limit(1)
  const url = rows[0] ? (JSON.parse(rows[0].value) as { url?: string }).url : null
  return url?.match(/\/@([^/]+)\//)?.[1] ?? null
}

/** Saves today's follower counts (called once a day by the engagement cron). */
export async function snapshotFollowers(): Promise<void> {
  const f = await currentFollowers(0)
  if (PLATFORMS.every(p => f[p] === null)) return
  const date = new Date().toISOString().slice(0, 10)
  const value = JSON.stringify({ at: new Date().toISOString(), ...f })
  await db.insert(siteSettings).values({ key: FOLLOWER_KEY(date), value })
    .onConflictDoUpdate({ target: siteSettings.key, set: { value, updatedAt: new Date() } })
}

async function followerHistory(): Promise<FollowerPoint[]> {
  const rows = await db.select().from(siteSettings).where(like(siteSettings.key, 'socialstats:followers:%'))
  return rows
    .map(r => {
      const v = JSON.parse(r.value) as Partial<FollowerCounts>
      const point = { date: r.key.slice('socialstats:followers:'.length) } as FollowerPoint
      for (const p of PLATFORMS) point[p] = v[p] ?? null
      return point
    })
    .sort((a, b) => a.date.localeCompare(b.date))
}

// ── Post log ───────────────────────────────────────────────────────────────

type LoggedResult = { url: string | null; error: string | null }

function parseResult(v: unknown): LoggedResult {
  if (typeof v !== 'string') return { url: null, error: null }
  return v.startsWith('error') ? { url: null, error: v.replace(/^error:\s*/, '') } : { url: v, error: null }
}

/** Every automated post, newest first, merged across platforms. */
async function loggedPosts(): Promise<SocialPostRow[]> {
  const rows = await db.select().from(siteSettings).where(like(siteSettings.key, 'social:%'))

  const posts = new Map<string, SocialPostRow>()
  const blogSlugs = new Set<string>()
  const storyIds = new Set<string>()
  const engageStory = new Map<string, string>() // engage log key → story id (choose posts)

  for (const r of rows) {
    const parts = r.key.split(':')
    let v: Record<string, unknown>
    try { v = JSON.parse(r.value) } catch { continue }

    if (parts[1] === 'engage') {
      const kind = String(v.kind ?? 'prompt') as PostFormat
      const results = (v.results ?? {}) as Record<string, unknown>
      const ids = (v.ids ?? {}) as Record<string, string>
      const platforms: SocialPostRow['platforms'] = {}
      for (const p of PLATFORMS) {
        if (p in results) platforms[p] = { ...parseResult(results[p]), postId: ids[p] ?? null, stats: null, visits: 0, signups: 0 }
      }
      if (typeof v.storyId === 'string') { storyIds.add(v.storyId); engageStory.set(r.key, v.storyId) }
      posts.set(r.key, {
        id: r.key, source: 'engage', format: kind, at: String(v.at),
        title: (kind === 'choose' ? `What would you choose? ${v.storyTitle ?? ''}`.trim() : kind === 'tip' ? 'Craft tip' : 'Writing prompt')
          + (v.test ? ' (test post)' : ''),
        text: typeof v.text === 'string' ? v.text : null,
        path: typeof v.path === 'string' ? v.path : kind === 'prompt' ? '/create' : null,
        platforms,
      })
      continue
    }

    // social:<platform>:<kind>:<id>  →  { at, url }
    const [, platform, kind, ...rest] = parts
    if (!PLATFORMS.includes(platform as Platform) || (kind !== 'blog' && kind !== 'story')) continue
    const itemId = rest.join(':')
    const id = `${kind}:${itemId}`
    if (kind === 'blog') blogSlugs.add(itemId); else storyIds.add(itemId)
    const row = posts.get(id) ?? {
      id, source: kind, format: kind, at: String(v.at), title: itemId, text: null,
      path: kind === 'blog' ? `/blog/${itemId}` : null, platforms: {},
    } as SocialPostRow
    if (String(v.at) < row.at) row.at = String(v.at)
    row.platforms[platform as Platform] = {
      url: typeof v.url === 'string' ? v.url : null, postId: typeof v.id === 'string' ? v.id : null,
      error: null, stats: null, visits: 0, signups: 0,
    }
    posts.set(id, row)
  }

  const [blogs, stories] = await Promise.all([
    blogSlugs.size ? db.select({ slug: blogPosts.slug, title: blogPosts.title }).from(blogPosts).where(inArray(blogPosts.slug, [...blogSlugs])) : [],
    storyIds.size ? db.select({ id: adventures.id, title: adventures.title, storySlug: adventures.storySlug }).from(adventures).where(inArray(adventures.id, [...storyIds])) : [],
  ])
  const blogTitle = new Map(blogs.map(b => [b.slug, b.title]))
  const story = new Map(stories.map(s => [s.id, s]))
  const storyPath = (id: string) => {
    const s = story.get(id)
    return s ? (s.storySlug ? `/story/${s.storySlug}` : `/play/${s.id}`) : null
  }

  for (const row of posts.values()) {
    if (row.source === 'blog') row.title = blogTitle.get(row.id.slice(5)) ?? row.title
    if (row.source === 'story') {
      const sid = row.id.slice(6)
      row.title = story.get(sid)?.title ?? 'Story (deleted)'
      row.path = storyPath(sid)
    }
    const sid = row.source === 'engage' ? engageStory.get(row.id) : undefined
    if (sid && !row.path) row.path = storyPath(sid)
  }

  return [...posts.values()].sort((a, b) => b.at.localeCompare(a.at))
}

// ── Platform engagement ────────────────────────────────────────────────────

/** https://bsky.app/profile/<did>/post/<rkey>  →  at://<did>/app.bsky.feed.post/<rkey> */
function bskyUri(url: string): string | null {
  const m = url.match(/bsky\.app\/profile\/([^/]+)\/post\/([^/?#]+)/)
  return m ? `at://${m[1]}/app.bsky.feed.post/${m[2]}` : null
}

async function bskyStats(urls: string[]): Promise<Map<string, PlatformStats>> {
  const out = new Map<string, PlatformStats>()
  const byUri = new Map<string, string>()
  for (const u of urls) { const uri = bskyUri(u); if (uri) byUri.set(uri, u) }
  const uris = [...byUri.keys()]
  for (let i = 0; i < uris.length; i += 25) {
    const qs = uris.slice(i, i + 25).map(u => `uris=${encodeURIComponent(u)}`).join('&')
    const res = await getJson<{ posts?: { uri: string; likeCount?: number; repostCount?: number; replyCount?: number; quoteCount?: number }[] }>(
      `${BSKY_API}/app.bsky.feed.getPosts?${qs}`, { next: { revalidate: STATS_TTL } })
    for (const p of res?.posts ?? []) {
      const url = byUri.get(p.uri)
      if (url) out.set(url, { likes: p.likeCount ?? 0, reposts: p.repostCount ?? 0, replies: p.replyCount ?? 0, quotes: p.quoteCount ?? 0, views: null })
    }
  }
  return out
}

type MastodonStatus = {
  favourites_count?: number; reblogs_count?: number; replies_count?: number
  poll?: { expired?: boolean; votes_count?: number; options?: { title: string; votes_count: number | null }[] } | null
}

async function mastodonStats(urls: string[]): Promise<Map<string, PlatformStats>> {
  const out = new Map<string, PlatformStats>()
  const base = mastodonBase()
  if (!base) return out
  await Promise.all(urls.map(async url => {
    const id = url.match(/\/(\d+)\/?$/)?.[1]
    if (!id) return
    const s = await getJson<MastodonStatus>(`${base}/api/v1/statuses/${id}`, { next: { revalidate: STATS_TTL } })
    if (!s) return
    out.set(url, {
      likes: s.favourites_count ?? 0, reposts: s.reblogs_count ?? 0, replies: s.replies_count ?? 0, quotes: null, views: null,
      poll: s.poll ? {
        options: (s.poll.options ?? []).map(o => ({ title: o.title, votes: o.votes_count ?? 0 })),
        total: s.poll.votes_count ?? 0,
        expired: !!s.poll.expired,
      } : null,
    })
  }))
  return out
}

type ThreadsInsights = { data?: { name: string; values?: { value: number }[]; total_value?: { value: number } }[] }

async function threadsStats(ids: string[]): Promise<Map<string, PlatformStats>> {
  const out = new Map<string, PlatformStats>()
  if (!process.env.THREADS_ACCESS_TOKEN || ids.length === 0) return out
  const token = await threadsToken()
  await Promise.all(ids.map(async id => {
    const r = await getJson<ThreadsInsights>(
      `${THREADS_API}/${id}/insights?metric=views,likes,replies,reposts,quotes&access_token=${encodeURIComponent(token)}`,
      { next: { revalidate: STATS_TTL } })
    if (!r?.data) return
    const m = (name: string) => {
      const d = r.data!.find(x => x.name === name)
      return d?.values?.[0]?.value ?? d?.total_value?.value ?? 0
    }
    out.set(id, { likes: m('likes'), reposts: m('reposts'), replies: m('replies'), quotes: m('quotes'), views: m('views') })
  }))
  return out
}

type FacebookPost = { shares?: { count?: number }; reactions?: { summary?: { total_count?: number } }; comments?: { summary?: { total_count?: number } } }

async function facebookStats(ids: string[]): Promise<Map<string, PlatformStats>> {
  const out = new Map<string, PlatformStats>()
  const token = process.env.FACEBOOK_PAGE_ACCESS_TOKEN
  if (!token || ids.length === 0) return out
  const fields = 'shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)'
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50)
    const r = await getJson<Record<string, FacebookPost>>(
      `${FACEBOOK_GRAPH}/?ids=${batch.map(encodeURIComponent).join(',')}&fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(token)}`,
      { next: { revalidate: STATS_TTL } })
    for (const [id, p] of Object.entries(r ?? {})) {
      out.set(id, {
        likes: p.reactions?.summary?.total_count ?? 0, reposts: p.shares?.count ?? 0,
        replies: p.comments?.summary?.total_count ?? 0, quotes: null, views: null,
      })
    }
  }
  return out
}

// ── Visits / signups from post links ───────────────────────────────────────

type EventRow = { type: string; platform: string; campaign: string | null; path: string | null; created_at: string }

const CAMPAIGNS: Record<PostFormat, string[]> = {
  story: ['story'], blog: ['blog', 'blog_catalog'],
  choose: ['engage_choose'], prompt: ['engage_prompt'], tip: ['engage_tip'],
}

/** Credits each logged visit / signup to the post that most likely sent it. */
function attribute(posts: SocialPostRow[], events: EventRow[]) {
  const day = 86_400_000
  for (const platform of PLATFORMS) {
    const mine = posts.filter(p => p.platforms[platform]?.url).sort((a, b) => a.at.localeCompare(b.at))
    for (const e of events) {
      if (e.platform !== platform) continue
      const t = new Date(e.created_at).getTime()
      // Latest post on this platform that matches the link's campaign (and page, when known) and came before the click
      let match: SocialPostRow | null = null
      for (const p of mine) {
        const at = new Date(p.at).getTime()
        if (at > t) break
        if (!e.campaign || !CAMPAIGNS[p.format].includes(e.campaign)) continue
        if (p.path && e.path && p.path !== e.path) continue
        if (t - at > ATTRIBUTION_DAYS * day) continue
        match = p
      }
      if (!match) continue
      const r = match.platforms[platform]!
      if (e.type === 'signup') r.signups++; else r.visits++
    }
  }
}

// ── Page data ──────────────────────────────────────────────────────────────

export async function getSocialOverview() {
  const [posts, followers, history, events, totals, dailyEvents] = await Promise.all([
    loggedPosts(),
    currentFollowers(),
    followerHistory(),
    db.execute(sql`select type, platform, campaign, path, created_at from social_events where created_at >= now() - interval '180 days'`)
      .then(r => r.rows as EventRow[]).catch(() => [] as EventRow[]),
    db.execute(sql`
      select platform, type,
        count(*)::int as all_time,
        count(*) filter (where created_at >= now() - interval '30 days')::int as last_30d
      from social_events group by platform, type
    `).then(r => r.rows as { platform: string; type: string; all_time: number; last_30d: number }[])
      .catch(() => null), // null = the social_events table isn't there yet
    // Visits and signups per UTC day, all time, for the trend chart
    db.execute(sql`
      select to_char(created_at at time zone 'UTC', 'YYYY-MM-DD') as date, platform,
        count(*) filter (where type = 'visit')::int as visits,
        count(*) filter (where type = 'signup')::int as signups
      from social_events group by 1, 2
    `).then(r => r.rows as { date: string; platform: string; visits: number; signups: number }[])
      .catch(() => [] as { date: string; platform: string; visits: number; signups: number }[]),
  ])

  const withUrl = (p: Platform) => posts.map(x => x.platforms[p]?.url).filter((u): u is string => !!u)
  const withId = (p: Platform) => posts.map(x => x.platforms[p]?.postId).filter((u): u is string => !!u)
  const [bsky, masto, threads, fb] = await Promise.all([
    bskyStats(withUrl('bluesky')),
    mastodonStats(withUrl('mastodon').slice(0, PER_POST_LIMIT)),
    threadsStats(withId('threads').slice(0, PER_POST_LIMIT)),
    facebookStats(withId('facebook').slice(0, 100)),
  ])
  for (const p of posts) {
    const b = p.platforms.bluesky; if (b?.url) b.stats = bsky.get(b.url) ?? null
    const m = p.platforms.mastodon; if (m?.url) m.stats = masto.get(m.url) ?? null
    const t = p.platforms.threads; if (t?.postId) t.stats = threads.get(t.postId) ?? null
    const f = p.platforms.facebook; if (f?.postId) f.stats = fb.get(f.postId) ?? null
  }
  attribute(posts, events)

  // Average engagement (likes + reposts + replies) per format and platform
  const formats: PostFormat[] = ['story', 'blog', 'choose', 'prompt', 'tip']
  const byFormat = formats.map(format => {
    const rows = posts.filter(p => p.format === format)
    const per = (platform: Platform) => {
      const s = rows.map(p => p.platforms[platform]?.stats).filter((x): x is PlatformStats => !!x)
      const sum = (f: (x: PlatformStats) => number) => s.reduce((n, x) => n + f(x), 0)
      return s.length ? {
        posts: s.length,
        avgLikes: sum(x => x.likes) / s.length,
        avgReposts: sum(x => x.reposts) / s.length,
        avgReplies: sum(x => x.replies) / s.length,
        visits: rows.reduce((n, p) => n + (p.platforms[platform]?.visits ?? 0), 0),
      } : null
    }
    return { format, posts: rows.length, platforms: Object.fromEntries(PLATFORMS.map(p => [p, per(p)])) as Record<Platform, ReturnType<typeof per>> }
  }).filter(f => f.posts > 0)

  const total = (platform: Platform, type: string, field: 'all_time' | 'last_30d') =>
    totals?.find(t => t.platform === platform && t.type === type)?.[field] ?? 0
  const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString()

  // Only platforms that are set up or have posted
  const enabled = PLATFORMS.filter(p => posts.some(x => x.platforms[p]) || isConfigured(p))

  return {
    trackingReady: totals !== null,
    enabled,
    platforms: enabled.map(platform => {
      const hist = history.map(h => ({ date: h.date, count: h[platform] })).filter(h => h.count !== null) as { date: string; count: number }[]
      const now = followers[platform]
      const past = hist.find(h => h.date >= monthAgo.slice(0, 10))
      return {
        platform,
        followers: now,
        followerChange30d: now !== null && past ? now - past.count : null,
        postsLast30d: posts.filter(p => p.at >= monthAgo && p.platforms[platform]?.url).length,
        failuresLast30d: posts.filter(p => p.at >= monthAgo && p.platforms[platform]?.error).length,
        visits30d: total(platform, 'visit', 'last_30d'),
        visitsAllTime: total(platform, 'visit', 'all_time'),
        signups30d: total(platform, 'signup', 'last_30d'),
        signupsAllTime: total(platform, 'signup', 'all_time'),
      }
    }),
    followerHistory: history.slice(-90),
    trend: buildTrend(enabled, history, posts, dailyEvents),
    byFormat,
    posts: posts.slice(0, 100),
    perPostLimit: PER_POST_LIMIT,
  }
}

export type SocialOverview = Awaited<ReturnType<typeof getSocialOverview>>

/** One row per UTC day and platform. followers is that day's snapshot (null when none was taken). */
export type TrendRow = { date: string; platform: Platform; followers: number | null; posts: number; visits: number; signups: number }

function buildTrend(
  enabled: Platform[],
  history: FollowerPoint[],
  posts: SocialPostRow[],
  daily: { date: string; platform: string; visits: number; signups: number }[],
): TrendRow[] {
  const rows = new Map<string, TrendRow>()
  const row = (date: string, platform: Platform) => {
    const k = `${date}|${platform}`
    let r = rows.get(k)
    if (!r) { r = { date, platform, followers: null, posts: 0, visits: 0, signups: 0 }; rows.set(k, r) }
    return r
  }
  for (const h of history) for (const p of enabled) if (h[p] !== null) row(h.date, p).followers = h[p]
  for (const post of posts) for (const p of enabled) if (post.platforms[p]?.url) row(post.at.slice(0, 10), p).posts++
  for (const d of daily) {
    if (!enabled.includes(d.platform as Platform)) continue
    const r = row(d.date, d.platform as Platform)
    r.visits += d.visits; r.signups += d.signups
  }
  return [...rows.values()].sort((a, b) => a.date.localeCompare(b.date))
}

function isConfigured(p: Platform): boolean {
  switch (p) {
    case 'bluesky': return !!process.env.BLUESKY_HANDLE
    case 'mastodon': return !!process.env.MASTODON_INSTANCE
    case 'threads': return !!process.env.THREADS_ACCESS_TOKEN
    case 'facebook': return !!process.env.FACEBOOK_PAGE_ID
  }
}
