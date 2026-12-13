import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getSocialOverview, type SocialOverview } from '@/lib/socialStats'
import { upcomingSocialPosts, type UpcomingPost } from '@/lib/socialSchedule'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

export type AdminSocial = SocialOverview & { upcoming: UpcomingPost[] }

// GET /api/admin/social — automated Bluesky / Mastodon posts, their engagement, the visits they sent, and what's due next
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.isAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  try {
    return NextResponse.json({ ...await getSocialOverview(), upcoming: upcomingSocialPosts(new Date()) } satisfies AdminSocial)
  } catch (err) {
    console.error('Social overview failed:', err)
    return NextResponse.json({ error: 'Could not load social data' }, { status: 500 })
  }
}
