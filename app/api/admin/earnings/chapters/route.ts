import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getAdminChapterSales } from '@/lib/adminChapterSales'

export const dynamic = 'force-dynamic'

// GET /api/admin/earnings/chapters — chapter sales, releases and alerts for the admin Earnings page.
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.isAdmin) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  return NextResponse.json(await getAdminChapterSales())
}
