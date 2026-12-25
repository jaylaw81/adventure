import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getDemographics } from '@/lib/demographics'

export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.isAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  try {
    return NextResponse.json(await getDemographics())
  } catch (err) {
    console.error('[insights/demographics] route error:', err)
    return NextResponse.json({ error: 'Could not load demographics' }, { status: 500 })
  }
}
