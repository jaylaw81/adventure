import { after, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { eq, and, gte } from 'drizzle-orm'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { users, follows, notifications } from '@/lib/schema'
import { getFollowStatus, isBlocked } from '@/lib/queries'
import { sendFollowRequestEmail } from '@/lib/email'

async function getSession() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.email) return null
  return session
}

async function resolveTarget(username: string) {
  const normalized = username.trim().toLowerCase()
  const [target] = await db
    .select({ email: users.email, username: users.username, displayName: users.displayName, profileVisible: users.profileVisible })
    .from(users)
    .where(eq(users.username, normalized))
  return target ?? null
}

export async function GET(_req: Request, { params }: { params: Promise<{ username: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { username } = await params
  const target = await resolveTarget(username)
  if (!target) return NextResponse.json({ error: 'User not found' }, { status: 404 })

  const status = await getFollowStatus(session.user.email!, target.email)
  return NextResponse.json({ status })
}

export async function POST(_req: Request, { params }: { params: Promise<{ username: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { username } = await params
  const target = await resolveTarget(username)
  if (!target) return NextResponse.json({ error: 'User not found' }, { status: 404 })
  if (target.email === session.user.email) {
    return NextResponse.json({ error: "You can't follow yourself" }, { status: 400 })
  }

  const [blockedByTarget, blockedByMe] = await Promise.all([
    isBlocked(target.email, session.user.email!),
    isBlocked(session.user.email!, target.email),
  ])
  if (blockedByTarget || blockedByMe) {
    return NextResponse.json({ error: 'Unable to follow this user' }, { status: 400 })
  }

  const status: 'pending' | 'accepted' = target.profileVisible ? 'accepted' : 'pending'

  await db
    .insert(follows)
    .values({
      followerEmail: session.user.email!,
      followingEmail: target.email,
      status,
      respondedAt: status === 'accepted' ? new Date() : null,
    })
    .onConflictDoUpdate({
      target: [follows.followerEmail, follows.followingEmail],
      set: {
        status,
        respondedAt: status === 'accepted' ? new Date() : null,
      },
    })

  // One email per person per week, so following and unfollowing can't flood someone's inbox
  const [recentRequest] = status === 'pending'
    ? await db.select({ id: notifications.id }).from(notifications).where(and(
        eq(notifications.userEmail, target.email),
        eq(notifications.actorEmail, session.user.email!),
        eq(notifications.type, 'follow_request'),
        gte(notifications.createdAt, new Date(Date.now() - 7 * 86_400_000)),
      )).limit(1)
    : []

  await db.insert(notifications).values({
    userEmail: target.email,
    actorEmail: session.user.email!,
    type: status === 'pending' ? 'follow_request' : 'new_follower',
  })

  if (status === 'pending' && !recentRequest) {
    after(() => sendFollowRequestEmail({
      to: target.email,
      followerName: session.user.name || session.user.username || 'Someone', // never their email address
      followerUsername: session.user.username ?? null,
    }).catch(err => console.error('sendFollowRequestEmail failed:', err)))
  }

  const finalStatus = await getFollowStatus(session.user.email!, target.email)
  return NextResponse.json({ status: finalStatus })
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ username: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { username } = await params
  const target = await resolveTarget(username)
  if (target) {
    await db
      .delete(follows)
      .where(and(eq(follows.followerEmail, session.user.email!), eq(follows.followingEmail, target.email)))
  }

  return NextResponse.json({ status: 'none' })
}
