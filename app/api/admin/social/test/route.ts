import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { SOCIAL_PLATFORMS, type Platform } from '@/lib/socialPlatforms'
import { enabledPlatforms } from '@/lib/social'

export const maxDuration = 120

const GENERATED = ['choose', 'prompt', 'tip']
const KINDS = ['story', 'catalog', ...GENERATED]

// GET  /api/admin/social/test — which platforms are configured
// POST /api/admin/social/test { platforms, kind, preview, text } — preview or publish one post to only
// the chosen platforms, by running the regular cron with a platform filter:
//   kind 'story' | 'catalog'          → the featured-story / blog cron
//   kind 'choose' | 'prompt' | 'tip'  → the generated engagement cron. `text` posts the previewed copy
//                                        as-is, so what was shown is what goes out.
// It's a real, public post, logged like any other, so that item won't be re-posted there soon after.
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.isAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  return NextResponse.json({ configured: enabledPlatforms() })
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.isAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  let body: { platforms?: unknown; kind?: unknown; preview?: unknown; text?: unknown }
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Invalid body' }, { status: 400 }) }
  const platforms = Array.isArray(body.platforms)
    ? body.platforms.filter((p): p is Platform => (SOCIAL_PLATFORMS as readonly string[]).includes(p as string))
    : []
  if (platforms.length === 0) return NextResponse.json({ error: 'Pick at least one platform' }, { status: 400 })
  const kind = typeof body.kind === 'string' && KINDS.includes(body.kind) ? body.kind : 'story'
  const generated = GENERATED.includes(kind)

  const url = new URL(generated ? '/api/cron/social-engage' : '/api/cron/social-post', req.url)
  url.searchParams.set('kind', kind)
  url.searchParams.set('platforms', platforms.join(','))
  if (body.preview) url.searchParams.set('dryRun', '1')
  else if (generated && typeof body.text === 'string' && body.text.trim()) url.searchParams.set('text', body.text.trim().slice(0, 600))

  const res = await fetch(url, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` }, cache: 'no-store' })
  const out = await res.json().catch(() => ({ error: `Post job returned ${res.status}` }))
  return NextResponse.json(out, { status: res.ok ? 200 : 502 })
}
