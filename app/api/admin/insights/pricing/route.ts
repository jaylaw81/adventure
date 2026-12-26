import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getPricingInsights } from '@/lib/pricingInsights'

export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.isAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  try {
    return NextResponse.json(await getPricingInsights())
  } catch (err) {
    console.error('[insights/pricing] route error:', err)
    return NextResponse.json({ error: 'Could not load pricing data' }, { status: 500 })
  }
}
