import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { DAILY_IMAGE_LIMIT, imageAllowance } from '@/lib/imageLimit'

/** AI images the signed-in user has left in the rolling 24 hours. left is null when there's no limit. */
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const { left, resetsAt } = await imageAllowance(session.user.email)
    return NextResponse.json({
      limit: DAILY_IMAGE_LIMIT,
      left: Number.isFinite(left) ? left : null,
      resetsAt: resetsAt?.toISOString() ?? null,
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ error: 'Failed to load image allowance' }, { status: 500 })
  }
}
