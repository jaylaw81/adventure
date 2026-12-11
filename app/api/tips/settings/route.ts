import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { eq } from 'drizzle-orm'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { users } from '@/lib/schema'

// Creator toggles whether the tip button shows on their stories and profile.
export async function PATCH(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { tipsEnabled } = await req.json()
    if (typeof tipsEnabled !== 'boolean') {
      return NextResponse.json({ error: 'tipsEnabled must be a boolean' }, { status: 400 })
    }

    await db.update(users).set({ tipsEnabled }).where(eq(users.email, session.user.email))
    return NextResponse.json({ tipsEnabled })
  } catch (err) {
    console.error('Tip settings update failed:', err)
    return NextResponse.json({ error: 'Could not update tip settings' }, { status: 500 })
  }
}
