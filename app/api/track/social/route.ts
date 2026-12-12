import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { socialEvents } from '@/lib/schema'
import { isBotUserAgent } from '@/lib/isBot'
import { isSocialPlatform, cleanCampaign, cleanPath } from '@/lib/socialAttribution'

// POST /api/track/social — one anonymous visit from a Bluesky / Mastodon post link.
// Sent once per browser session by components/SocialAttribution.tsx.
export async function POST(req: Request) {
  if (isBotUserAgent(req.headers.get('user-agent'))) return new NextResponse(null, { status: 204 })
  let body: { platform?: unknown; campaign?: unknown; path?: unknown }
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Invalid body' }, { status: 400 }) }
  if (!isSocialPlatform(body.platform)) return NextResponse.json({ error: 'Unknown platform' }, { status: 400 })

  try {
    await db.insert(socialEvents).values({
      type: 'visit', platform: body.platform, campaign: cleanCampaign(body.campaign), path: cleanPath(body.path),
    })
  } catch (err) {
    console.error('Social visit tracking failed:', err)
  }
  return new NextResponse(null, { status: 204 })
}
