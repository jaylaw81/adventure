// Unsplash photo search (server only; needs UNSPLASH_ACCESS_KEY). Their API rules, which this follows:
//  - photos load from Unsplash's URLs and are never copied to our storage
//  - the photographer and Unsplash are credited wherever a photo appears (components/shared/PhotoCredit)
//  - each time someone picks a photo, its download_location is called (reportUnsplashUse)
// Every search and every pick counts against one hourly limit shared by the whole site:
// 50 in demo mode, 1,000 once Unsplash approves the app for production.
import crypto from 'crypto'
import { UNSPLASH_UTM, type ImageCredit } from '@/lib/imageCredit'

const API = 'https://api.unsplash.com'
const MAX_QUERY = 80

export interface UnsplashPhoto {
  id: string
  thumb: string      // small preview URL
  regular: string    // full-size URL to store
  alt: string
  authorName: string
  authorUrl: string
  photoUrl: string   // Unsplash page URL for attribution link
  token: string      // signed reference the browser sends back when this photo is picked
}

export type Orientation = 'landscape' | 'portrait' | 'squarish'

export class UnsplashError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

interface PickedPhoto { url: string; credit: ImageCredit; downloadLocation: string }

const sign = (payload: string) =>
  crypto.createHmac('sha256', process.env.NEXTAUTH_SECRET!).update(`unsplash:${payload}`).digest('base64url')

function makeToken(photo: PickedPhoto): string {
  const payload = Buffer.from(JSON.stringify(photo)).toString('base64url')
  return `${payload}.${sign(payload)}`
}

/** The photo behind a token from our own search results, or null if it wasn't issued by us. */
export function readPhotoToken(token: unknown): PickedPhoto | null {
  if (typeof token !== 'string') return null
  const [payload, signature] = token.split('.')
  if (!payload || !signature) return null
  const expected = Buffer.from(sign(payload))
  const given = Buffer.from(signature)
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString()) as PickedPhoto
  } catch {
    return null
  }
}

const authHeaders = () => ({ Authorization: `Client-ID ${process.env.UNSPLASH_ACCESS_KEY}`, 'Accept-Version': 'v1' })

interface ApiPhoto {
  id: string
  alt_description: string | null
  urls: { small: string; regular: string }
  user: { name: string; links: { html: string } }
  links: { html: string; download_location: string }
}

/** Results are cached for an hour, so repeat searches don't use up the hourly limit. */
export async function searchUnsplash(query: string, orientation: Orientation, perPage: number): Promise<UnsplashPhoto[]> {
  if (!process.env.UNSPLASH_ACCESS_KEY) throw new UnsplashError('Photo search isn\'t set up yet.', 503)
  const params = new URLSearchParams({
    query: query.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, MAX_QUERY),
    per_page: String(perPage),
    orientation,
    content_filter: 'high',
  })
  const res = await fetch(`${API}/search/photos?${params}`, { headers: authHeaders(), next: { revalidate: 3600 } })
  if (!res.ok) {
    console.error('Unsplash search failed:', res.status, (await res.text()).slice(0, 200))
    // Unsplash answers 403 "Rate Limit Exceeded" once the hour's requests are used up
    if (res.status === 403 || res.status === 429) throw new UnsplashError('Photo search is busy right now. Try again in a little while.', 429)
    throw new UnsplashError('Photo search failed. Try again.', 502)
  }
  const data = await res.json() as { results?: ApiPhoto[] }
  return (data.results ?? []).map(p => {
    const authorUrl = `${p.user.links.html}?${UNSPLASH_UTM}`
    return {
      id: p.id,
      thumb: p.urls.small,
      regular: p.urls.regular,
      alt: p.alt_description ?? '',
      authorName: p.user.name,
      authorUrl,
      photoUrl: `${p.links.html}?${UNSPLASH_UTM}`,
      token: makeToken({ url: p.urls.regular, credit: { authorName: p.user.name, authorUrl }, downloadLocation: p.links.download_location }),
    }
  })
}

/** Tells Unsplash a photo was used. Never throws: a missed report shouldn't cost the user their pick. */
export async function reportUnsplashUse(photo: PickedPhoto): Promise<void> {
  try {
    const res = await fetch(photo.downloadLocation, { headers: authHeaders(), cache: 'no-store', signal: AbortSignal.timeout(4000) })
    if (!res.ok) console.error('Unsplash use report failed:', res.status)
  } catch (err) {
    console.error('Unsplash use report failed:', err)
  }
}
