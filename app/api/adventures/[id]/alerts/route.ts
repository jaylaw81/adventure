import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { and, eq } from 'drizzle-orm'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { adventures, storyAlerts } from '@/lib/schema'
import { addStoryAlert, hasStoryAlert } from '@/lib/chapterSales'

// "Notify me of new chapters" for one story, separate from following its writer.

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const session = await getServerSession(authOptions)
  if (!session?.user?.email) return NextResponse.json({ subscribed: false, signedIn: false })
  return NextResponse.json({ subscribed: await hasStoryAlert(session.user.email, id), signedIn: true })
}

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const session = await getServerSession(authOptions)
  const email = session?.user?.email
  if (!email) return NextResponse.json({ error: 'Sign in to get chapter alerts', signIn: true }, { status: 401 })

  const [adventure] = await db
    .select({ isPublic: adventures.isPublic, status: adventures.status, userEmail: adventures.userEmail })
    .from(adventures)
    .where(eq(adventures.id, id))
    .limit(1)
  if (!adventure || !adventure.isPublic || adventure.status !== 'active') {
    return NextResponse.json({ error: 'Story not found' }, { status: 404 })
  }
  if (adventure.userEmail === email) return NextResponse.json({ error: "That's your own story" }, { status: 400 })

  await addStoryAlert(email, id)
  return NextResponse.json({ subscribed: true })
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const session = await getServerSession(authOptions)
  const email = session?.user?.email
  if (!email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  await db.delete(storyAlerts).where(and(eq(storyAlerts.userEmail, email), eq(storyAlerts.adventureId, id)))
  return NextResponse.json({ subscribed: false })
}
