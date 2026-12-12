import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getAdminOverview } from '@/lib/adminOverview'

export const dynamic = 'force-dynamic'

export type AdminOverview = Awaited<ReturnType<typeof getAdminOverview>>

// GET /api/admin/overview — data for the admin landing page (Admin → Overview).
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.isAdmin) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  try {
    return NextResponse.json(await getAdminOverview())
  } catch (e) {
    console.error('[admin/overview] failed:', e)
    return NextResponse.json({ error: 'Failed to load overview' }, { status: 500 })
  }
}
