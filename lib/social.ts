// Posting to Bluesky and Mastodon over their plain HTTP APIs (no SDKs).
// Each platform is on only when its env vars are set:
//   BLUESKY_HANDLE, BLUESKY_APP_PASSWORD   (an app password, never the account password)
//   MASTODON_INSTANCE, MASTODON_ACCESS_TOKEN (token with the write:statuses scope)

export type Platform = 'bluesky' | 'mastodon'

export interface SocialPost {
  text: string        // body copy without the link or hashtags
  url: string         // canonical link; UTM params are added per platform
  title: string       // link card title
  description: string // link card description
  imageUrl?: string | null
  tags: string[]      // without '#'
}

export function enabledPlatforms(): Platform[] {
  const out: Platform[] = []
  if (process.env.BLUESKY_HANDLE && process.env.BLUESKY_APP_PASSWORD) out.push('bluesky')
  if (process.env.MASTODON_INSTANCE && process.env.MASTODON_ACCESS_TOKEN) out.push('mastodon')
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

async function bskyThumb(imageUrl: string, accessJwt: string) {
  try {
    const img = await fetch(imageUrl)
    if (!img.ok) return undefined
    const type = img.headers.get('content-type') ?? 'image/jpeg'
    const bytes = new Uint8Array(await img.arrayBuffer())
    if (bytes.length > BSKY_MAX_BLOB || !type.startsWith('image/')) return undefined // card still posts, just without art
    const out = await bskyJson('com.atproto.repo.uploadBlob', {
      method: 'POST',
      headers: { 'Content-Type': type, Authorization: `Bearer ${accessJwt}` },
      body: bytes,
    })
    return out.blob
  } catch {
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
  const thumb = post.imageUrl ? await bskyThumb(post.imageUrl, session.accessJwt) : undefined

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
  const tagLine = post.tags.map(t => `#${t}`).join(' ')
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
