import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { readPhotoToken, reportUnsplashUse, searchUnsplash, UnsplashError } from '@/lib/unsplash'

async function isAdmin() {
  const session = await getServerSession(authOptions)
  return !!session?.user?.isAdmin
}

export async function GET(req: Request) {
  if (!await isAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const query = new URL(req.url).searchParams.get('q')?.trim()
  if (!query) return NextResponse.json({ error: 'Missing q param' }, { status: 400 })
  try {
    return NextResponse.json({ photos: await searchUnsplash(query, 'landscape', 9) })
  } catch (err) {
    if (err instanceof UnsplashError) return NextResponse.json({ error: err.message }, { status: err.status })
    console.error('Unsplash search failed:', err)
    return NextResponse.json({ error: 'Unsplash API error' }, { status: 502 })
  }
}

// POST { token }: a photo was picked for a blog post, which Unsplash requires us to report
export async function POST(req: Request) {
  if (!await isAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { token } = await req.json().catch(() => ({})) as { token?: string }
  const photo = readPhotoToken(token)
  if (!photo) return NextResponse.json({ error: 'Unknown photo' }, { status: 400 })
  await reportUnsplashUse(photo)
  return NextResponse.json({ ok: true })
}
