import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { and, eq } from 'drizzle-orm'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { adventures, shareEvents } from '@/lib/schema'
import { isBotUserAgent } from '@/lib/isBot'
import { cleanPath } from '@/lib/socialAttribution'
import { isShareMethod } from '@/lib/shareMethods'
import { isUuid, storyForPath } from '@/lib/shareTracking'

// POST /api/track/share: anonymous counts for writer shares from the publish popup.
//   { type: 'click', method, adventureId }  a share button was used (the story's owner only)
//   { type: 'visit', method, path }         someone opened a shared link (once per browser session)
export async function POST(req: Request) {
  if (isBotUserAgent(req.headers.get('user-agent'))) return new NextResponse(null, { status: 204 })
  let body: { type?: unknown; method?: unknown; adventureId?: unknown; path?: unknown }
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Invalid body' }, { status: 400 }) }
  if (!isShareMethod(body.method)) return NextResponse.json({ error: 'Unknown method' }, { status: 400 })

  try {
    if (body.type === 'click') {
      const session = await getServerSession(authOptions)
      if (!session?.user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      if (!isUuid(body.adventureId)) {
        return NextResponse.json({ error: 'Unknown story' }, { status: 400 })
      }
      const [owned] = await db.select({ id: adventures.id }).from(adventures)
        .where(and(eq(adventures.id, body.adventureId), eq(adventures.userEmail, session.user.email))).limit(1)
      if (!owned) return NextResponse.json({ error: 'Unknown story' }, { status: 404 })
      await db.insert(shareEvents).values({ type: 'click', method: body.method, adventureId: owned.id })
    } else if (body.type === 'visit') {
      const path = cleanPath(body.path)
      if (!path) return NextResponse.json({ error: 'Invalid path' }, { status: 400 })
      await db.insert(shareEvents).values({ type: 'visit', method: body.method, path, adventureId: await storyForPath(path) })
    } else {
      return NextResponse.json({ error: 'Unknown type' }, { status: 400 })
    }
  } catch (err) {
    console.error('Share tracking failed:', err)
  }
  return new NextResponse(null, { status: 204 })
}
