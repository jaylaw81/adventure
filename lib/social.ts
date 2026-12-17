// Posting to Bluesky, Mastodon, Threads and a Facebook Page over their plain HTTP APIs (no SDKs).
// Each platform is on only when its env vars are set:
//   BLUESKY_HANDLE, BLUESKY_APP_PASSWORD   (an app password, never the account password)
//   MASTODON_INSTANCE, MASTODON_ACCESS_TOKEN (token with the write:statuses scope)
//   THREADS_ACCESS_TOKEN                   (long-lived; refreshed automatically, see refreshThreadsToken)
//   FACEBOOK_PAGE_ID, FACEBOOK_PAGE_ACCESS_TOKEN (a Page token from a long-lived user token never expires)

import sharp from 'sharp'
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { siteSettings } from '@/lib/schema'
import type { Platform } from '@/lib/socialPlatforms'

export type { Platform }

export interface SocialPost {
  text: string        // body copy without the link or hashtags
  url: string         // canonical link; UTM params are added per platform
  title: string       // link card title
  description: string // link card description
  tags: string[]      // without '#'
  mastodonTags?: string[] // Mastodon's longer set (lib/mastodonTags.ts); falls back to tags
}

export function enabledPlatforms(): Platform[] {
  const out: Platform[] = []
  if (process.env.BLUESKY_HANDLE && process.env.BLUESKY_APP_PASSWORD) out.push('bluesky')
  if (process.env.MASTODON_INSTANCE && process.env.MASTODON_ACCESS_TOKEN) out.push('mastodon')
  if (process.env.THREADS_ACCESS_TOKEN) out.push('threads')
  if (process.env.FACEBOOK_PAGE_ID && process.env.FACEBOOK_PAGE_ACCESS_TOKEN) out.push('facebook')
  return out
}

export function withUtm(url: string, platform: Platform, campaign: string): string {
  const u = new URL(url)
  u.searchParams.set('utm_source', platform)
  u.searchParams.set('utm_medium', 'social')
  u.searchParams.set('utm_campaign', campaign)
  return u.toString()
}

const graphemes = (s: string) => [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(s)].length

/** Trim to a grapheme budget on a word boundary, adding an ellipsis when cut. */
export function clip(s: string, max: number): string {
  const clean = s.replace(/\s+/g, ' ').trim()
  if (graphemes(clean) <= max) return clean
  const words = clean.split(' ')
  let out = ''
  for (const w of words) {
    if (graphemes(`${out} ${w}…`) > max) break
    out = out ? `${out} ${w}` : w
  }
  return `${out}…`
}

// ── Bluesky ──────────────────────────────────────────────────────────────

const BSKY = 'https://bsky.social/xrpc'
const BSKY_MAX_GRAPHEMES = 300
const BSKY_MAX_BLOB = 976_560

async function bskyJson(path: string, init: RequestInit) {
  const res = await fetch(`${BSKY}/${path}`, init)
  if (!res.ok) throw new Error(`Bluesky ${path} ${res.status}: ${(await res.text()).slice(0, 300)}`)
  return res.json()
}

/** The text with hashtags appended, plus tag facets (Bluesky indexes by UTF-8 byte offset). */
export function bskyText(post: SocialPost): { text: string; facets: unknown[] } {
  const tagLine = post.tags.map(t => `#${t}`).join(' ')
  const budget = BSKY_MAX_GRAPHEMES - (tagLine ? graphemes(tagLine) + 2 : 0)
  const text = tagLine ? `${clip(post.text, budget)}\n\n${tagLine}` : clip(post.text, BSKY_MAX_GRAPHEMES)

  const enc = new TextEncoder()
  const facets: unknown[] = []
  const tagStart = text.lastIndexOf('\n\n') + 2
  for (const t of post.tags) {
    const at = text.indexOf(`#${t}`, tagStart)
    if (at < 0) continue
    const byteStart = enc.encode(text.slice(0, at)).length
    facets.push({
      index: { byteStart, byteEnd: byteStart + enc.encode(`#${t}`).length },
      features: [{ $type: 'app.bsky.richtext.facet#tag', tag: t }],
    })
  }
  return { text, facets }
}

/** The og:image a page declares: the same picture other networks show when the page is shared. */
export function ogImageFrom(html: string): string | null {
  const tag = html.match(/<meta\b[^>]*\bproperty="og:image"[^>]*>/i)?.[0]
  return tag?.match(/\bcontent="([^"]+)"/i)?.[1].replace(/&amp;/g, '&') ?? null
}

/** Uploads the page's share image for the link card. Without one the card still posts, just with no picture. */
async function bskyThumb(pageUrl: string, accessJwt: string) {
  try {
    const page = await fetch(pageUrl, { signal: AbortSignal.timeout(15_000) })
    const imageUrl = page.ok ? ogImageFrom(await page.text()) : null
    if (!imageUrl) throw new Error(`no share image found (page ${page.status})`)
    const img = await fetch(imageUrl, { signal: AbortSignal.timeout(15_000) })
    let type = img.headers.get('content-type') ?? ''
    if (!img.ok || !type.startsWith('image/')) throw new Error(`share image returned ${img.status} ${type}`)
    let bytes = new Uint8Array(await img.arrayBuffer())
    if (bytes.length > BSKY_MAX_BLOB) {
      const small = await sharp(bytes).resize({ width: 1200, withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer()
      bytes = new Uint8Array(small)
      type = 'image/jpeg'
    }
    const out = await bskyJson('com.atproto.repo.uploadBlob', {
      method: 'POST',
      headers: { 'Content-Type': type, Authorization: `Bearer ${accessJwt}` },
      body: bytes,
    })
    return out.blob
  } catch (err) {
    console.error(`Bluesky thumbnail skipped for ${pageUrl}:`, err)
    return undefined
  }
}

export async function postToBluesky(post: SocialPost, link: string): Promise<string> {
  const session = await bskyJson('com.atproto.server.createSession', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: process.env.BLUESKY_HANDLE, password: process.env.BLUESKY_APP_PASSWORD }),
  })
  const { text, facets } = bskyText(post)
  const thumb = await bskyThumb(post.url, session.accessJwt)

  const out = await bskyJson('com.atproto.repo.createRecord', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.accessJwt}` },
    body: JSON.stringify({
      repo: session.did,
      collection: 'app.bsky.feed.post',
      record: {
        $type: 'app.bsky.feed.post',
        text,
        facets,
        langs: ['en'],
        createdAt: new Date().toISOString(),
        embed: {
          $type: 'app.bsky.embed.external',
          external: {
            uri: link,
            title: clip(post.title, 120),
            description: clip(post.description, 280),
            ...(thumb ? { thumb } : {}),
          },
        },
      },
    }),
  })
  // at://did/app.bsky.feed.post/rkey -> web URL
  const rkey = String(out.uri).split('/').pop()
  return `https://bsky.app/profile/${session.did}/post/${rkey}`
}

// ── Mastodon ─────────────────────────────────────────────────────────────

const MASTODON_MAX_CHARS = 500
const MASTODON_URL_CHARS = 23 // every link counts as 23 characters

export function mastodonText(post: SocialPost, link: string): string {
  const tagLine = (post.mastodonTags ?? post.tags).map(t => `#${t}`).join(' ')
  const reserved = MASTODON_URL_CHARS + (tagLine ? tagLine.length + 2 : 0) + 2
  return [clip(post.text, MASTODON_MAX_CHARS - reserved), link, tagLine].filter(Boolean).join('\n\n')
}

export async function postToMastodon(
  post: SocialPost, link: string, idempotencyKey: string,
  poll?: { options: string[]; expiresIn: number }, // seconds; a status with a poll can't also carry media
): Promise<string> {
  const instance = process.env.MASTODON_INSTANCE!.replace(/\/+$/, '')
  const base = instance.startsWith('http') ? instance : `https://${instance}`
  const res = await fetch(`${base}/api/v1/statuses`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.MASTODON_ACCESS_TOKEN}`,
      'Idempotency-Key': idempotencyKey, // a retried run can't double-post
    },
    body: JSON.stringify({
      status: mastodonText(post, link), visibility: 'public', language: 'en',
      ...(poll ? { poll: { options: poll.options, expires_in: poll.expiresIn } } : {}),
    }),
  })
  if (!res.ok) throw new Error(`Mastodon ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const out = await res.json()
  return out.url as string
}

// ── Threads ──────────────────────────────────────────────────────────────

const THREADS = 'https://graph.threads.net/v1.0'
const THREADS_MAX_CHARS = 500
const THREADS_POLL_OPTION_MAX = 25
const THREADS_TOKEN_KEY = 'socialauth:threads' // the latest refreshed token, so it never lapses
const THREADS_REFRESH_DAYS = 7
const THREADS_READY_MS = 45_000 // how long to wait for Threads to finish preparing a post
const THREADS_POLL_MS = 3_000

/** The newest Threads token: a refreshed one saved in site_settings, else the env var. */
export async function threadsToken(): Promise<string> {
  try {
    const [row] = await db.select({ value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, THREADS_TOKEN_KEY))
    const saved = row ? (JSON.parse(row.value) as { token?: string }).token : null
    if (saved) return saved
  } catch { /* fall back to the env var */ }
  return process.env.THREADS_ACCESS_TOKEN!
}

/**
 * Long-lived Threads tokens last 60 days, and each refresh grants another 60. Called daily by the
 * engagement cron; refreshes at most once a week.
 */
export async function refreshThreadsToken(): Promise<void> {
  if (!process.env.THREADS_ACCESS_TOKEN) return
  const [row] = await db.select().from(siteSettings).where(eq(siteSettings.key, THREADS_TOKEN_KEY))
  if (row && Date.now() - row.updatedAt.getTime() < THREADS_REFRESH_DAYS * 86_400_000) return
  const current = await threadsToken()
  const res = await fetch(`${THREADS}/refresh_access_token?grant_type=th_refresh_token&access_token=${encodeURIComponent(current)}`)
  if (!res.ok) throw new Error(`Threads token refresh ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const out = await res.json() as { access_token?: string }
  if (!out.access_token) return
  const value = JSON.stringify({ token: out.access_token })
  await db.insert(siteSettings).values({ key: THREADS_TOKEN_KEY, value })
    .onConflictDoUpdate({ target: siteSettings.key, set: { value, updatedAt: new Date() } })
}

async function threadsCall(path: string, params: Record<string, string>, method: 'GET' | 'POST' = 'POST') {
  const body = new URLSearchParams({ ...params, access_token: await threadsToken() })
  const res = method === 'POST'
    ? await fetch(`${THREADS}/${path}`, { method, body })
    : await fetch(`${THREADS}/${path}?${body}`)
  if (!res.ok) throw new Error(`Threads ${path.split('/').pop()} ${res.status}: ${(await res.text()).slice(0, 300)}`)
  return res.json()
}

/**
 * Threads turns the first hashtag into the post's topic, so only one is used.
 * `inlineLink` puts the link in the text, for posts that can't carry a link card (polls).
 */
export function threadsText(post: SocialPost, inlineLink?: string): string {
  const tag = post.tags[0] ? `#${post.tags[0]}` : ''
  const budget = THREADS_MAX_CHARS - (tag ? tag.length + 2 : 0) - (inlineLink ? inlineLink.length + 2 : 0)
  return [clip(post.text, budget), inlineLink, tag].filter(Boolean).join('\n\n')
}

/** Whether these options fit a Threads poll (2–4 options, 25 characters each). */
export function threadsPollFits(options?: string[]): boolean {
  return !!options && options.length >= 2 && options.length <= 4 && options.every(o => o.length <= THREADS_POLL_OPTION_MAX)
}

/**
 * Threads prepares a new post in the background, and publishing too early fails with "Media Not Found".
 * Waits until it's ready, then publishes. Only that error is retried: it means nothing was published.
 */
async function publishThreadsContainer(containerId: string): Promise<string> {
  const deadline = Date.now() + THREADS_READY_MS
  const pause = () => new Promise(done => setTimeout(done, THREADS_POLL_MS))
  for (;;) {
    const info = await threadsCall(containerId, { fields: 'status,error_message' }, 'GET').catch(() => null) as
      { status?: string; error_message?: string } | null
    if (info?.status === 'ERROR' || info?.status === 'EXPIRED') {
      throw new Error(`Threads couldn't prepare the post: ${info.error_message ?? info.status}`)
    }
    const timeUp = Date.now() + THREADS_POLL_MS > deadline
    if (info?.status === 'FINISHED' || timeUp) {
      try {
        return String((await threadsCall('me/threads_publish', { creation_id: containerId })).id)
      } catch (err) {
        if (timeUp || !String(err).includes('4279009')) throw err // 4279009: Media Not Found
      }
    }
    await pause()
  }
}

export async function postToThreads(post: SocialPost, link: string, pollOptions?: string[]): Promise<{ url: string; id: string }> {
  // Threads rejects a link card and a poll on the same post, so a poll carries its link in the text
  const poll = threadsPollFits(pollOptions)
  const params: Record<string, string> = poll
    ? { media_type: 'TEXT', text: threadsText(post, link) }
    : { media_type: 'TEXT', text: threadsText(post), link_attachment: link }
  if (poll) {
    const keys = ['option_a', 'option_b', 'option_c', 'option_d']
    params.poll_attachment = JSON.stringify(Object.fromEntries(pollOptions!.map((o, i) => [keys[i], o])))
  }
  const container = await threadsCall('me/threads', params)
  const id = await publishThreadsContainer(String(container.id))
  const info = await threadsCall(id, { fields: 'permalink' }, 'GET').catch(() => null)
  return { url: info?.permalink ?? `https://www.threads.net/`, id }
}

// ── Facebook Page ────────────────────────────────────────────────────────

export const FACEBOOK_GRAPH = `https://graph.facebook.com/${process.env.FACEBOOK_GRAPH_VERSION || 'v23.0'}`

export function facebookText(post: SocialPost): string {
  const tagLine = post.tags.map(t => `#${t}`).join(' ')
  return [post.text.trim(), tagLine].filter(Boolean).join('\n\n')
}

export async function postToFacebook(post: SocialPost, link: string): Promise<{ url: string; id: string }> {
  const token = process.env.FACEBOOK_PAGE_ACCESS_TOKEN!
  const res = await fetch(`${FACEBOOK_GRAPH}/${process.env.FACEBOOK_PAGE_ID}/feed`, {
    method: 'POST',
    body: new URLSearchParams({ message: facebookText(post), link, access_token: token }),
  })
  if (!res.ok) throw new Error(`Facebook ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const id = String((await res.json()).id)
  const info = await fetch(`${FACEBOOK_GRAPH}/${id}?fields=permalink_url&access_token=${encodeURIComponent(token)}`)
    .then(r => (r.ok ? r.json() : null)).catch(() => null) as { permalink_url?: string } | null
  return { url: info?.permalink_url ?? `https://www.facebook.com/${id}`, id }
}

// ── One entry point ──────────────────────────────────────────────────────

export interface PublishOptions {
  idempotencyKey: string                    // Mastodon only: a retried run can't double-post
  pollOptions?: string[]                    // Mastodon and Threads polls; other platforms get no poll
  pollSeconds?: number
}

/** Posts to one platform and returns the live post's URL and (where the platform has one) its ID. */
export async function publish(platform: Platform, post: SocialPost, link: string, opts: PublishOptions): Promise<{ url: string; id?: string }> {
  // Social traffic is mostly signed out, so a post must never land on a page that asks people to sign in
  const { pathname } = new URL(post.url)
  if (!/^\/($|how-to$|blog\/|story\/)/.test(pathname)) throw new Error(`Social posts can't link to ${pathname}`)
  switch (platform) {
    case 'bluesky': return { url: await postToBluesky(post, link) }
    case 'mastodon': {
      const poll = opts.pollOptions ? { options: opts.pollOptions, expiresIn: opts.pollSeconds ?? 86_400 } : undefined
      return { url: await postToMastodon(post, link, opts.idempotencyKey, poll) }
    }
    case 'threads': return postToThreads(post, link, opts.pollOptions)
    case 'facebook': return postToFacebook(post, link)
  }
}
