import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getSocialOverview } from '@/lib/socialStats'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

// GET /api/admin/social — automated Bluesky / Mastodon posts, their engagement, and the visits they sent
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.isAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  try {
    return NextResponse.json(await getSocialOverview())
  } catch (err) {
    console.error('Social overview failed:', err)
    return NextResponse.json({ error: 'Could not load social data' }, { status: 500 })
  }
}
