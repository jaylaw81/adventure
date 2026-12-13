import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { canGenerateImages } from '@/lib/subscription'
import { searchUnsplash, UnsplashError, type Orientation } from '@/lib/unsplash'

const ORIENTATIONS: Orientation[] = ['landscape', 'portrait', 'squarish']

// Stops one person using up the site's shared hourly limit. Kept in memory, so it's per server
// instance: a soft limit, with Unsplash's own as the hard one.
const PER_USER_HOURLY = 20
const HOUR_MS = 3_600_000
const recent = new Map<string, number[]>()

function overLimit(email: string): boolean {
  const now = Date.now()
  for (const [key, times] of recent) if (times[times.length - 1] < now - HOUR_MS) recent.delete(key)
  const times = (recent.get(email) ?? []).filter(t => t > now - HOUR_MS)
  if (times.length >= PER_USER_HOURLY) return true
  recent.set(email, [...times, now])
  return false
}

// GET /api/unsplash/search?q=…&orientation=… : photo search for story images (paying members)
export async function GET(req: Request) {
  const session = await getServerSession(authOptions)
  const email = session?.user?.email
  if (!email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!await canGenerateImages(email)) {
    return NextResponse.json({ error: 'Photo search requires a monthly subscription' }, { status: 403 })
  }

  const params = new URL(req.url).searchParams
  const query = params.get('q')?.trim()
  if (!query) return NextResponse.json({ error: 'Type something to search for' }, { status: 400 })
  const orientation = ORIENTATIONS.find(o => o === params.get('orientation')) ?? 'landscape'

  if (overLimit(email)) {
    return NextResponse.json({ error: 'You\'ve reached the search limit for now. Try again in an hour.' }, { status: 429 })
  }
  try {
    return NextResponse.json({ photos: await searchUnsplash(query, orientation, 24) })
  } catch (err) {
    if (err instanceof UnsplashError) return NextResponse.json({ error: err.message }, { status: err.status })
    console.error('Unsplash search failed:', err)
    return NextResponse.json({ error: 'Photo search failed. Try again.' }, { status: 500 })
  }
}
