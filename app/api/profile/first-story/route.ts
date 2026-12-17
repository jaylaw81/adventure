import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getFirstStoryProgress } from '@/lib/firstStory'

/** The "finish your first story" checklist for the signed-in writer; null once they've published. */
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    return NextResponse.json({ progress: await getFirstStoryProgress(session.user.email) })
  } catch {
    return NextResponse.json({ error: 'Failed to load progress' }, { status: 500 })
  }
}
