import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getSocialOverview, type SocialOverview } from '@/lib/socialStats'
import { upcomingSocialPosts, type UpcomingPost } from '@/lib/socialSchedule'
import { getWriterShares, type WriterShares } from '@/lib/shareStats'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

export type AdminSocial = SocialOverview & { upcoming: UpcomingPost[]; writerShares: WriterShares | null }

// GET /api/admin/social — automated Bluesky / Mastodon posts, their engagement, the visits they sent, and what's due next
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.isAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  try {
    const [overview, writerShares] = await Promise.all([getSocialOverview(), getWriterShares()])
    return NextResponse.json({ ...overview, upcoming: upcomingSocialPosts(new Date()), writerShares } satisfies AdminSocial)
  } catch (err) {
    console.error('Social overview failed:', err)
    return NextResponse.json({ error: 'Could not load social data' }, { status: 500 })
  }
}
