import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { eq } from 'drizzle-orm'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { users, adminMessages } from '@/lib/schema'
import { sendAdminMessage } from '@/lib/email'

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.isAdmin) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { id } = await params
  const { subject, message } = await req.json()

  if (!subject?.trim() || !message?.trim()) {
    return NextResponse.json({ error: 'Subject and message are required' }, { status: 400 })
  }

  const [user] = await db
    .select({ email: users.email, displayName: users.displayName })
    .from(users)
    .where(eq(users.id, id))

  if (!user) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  try {
    await sendAdminMessage({
      to: user.email,
      displayName: user.displayName || null,
      subject: subject.trim(),
      message: message.trim(),
    })
  } catch (err) {
    console.error('Email failed:', err)
    return NextResponse.json({ error: `The email couldn't be sent: ${err instanceof Error ? err.message : 'unknown error'}` }, { status: 502 })
  }

  const [saved] = await db
    .insert(adminMessages)
    .values({
      userId: id,
      sentByEmail: session.user.email!,
      subject: subject.trim(),
      message: message.trim(),
    })
    .returning()

  return NextResponse.json(saved)
}
