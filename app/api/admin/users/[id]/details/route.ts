import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import {
  adventures, chapterPurchases, emailEvents, follows, friendInvites, funnelEvents,
  organizationMembers, organizations, siteFeedback, storyReviews, subscriptionEvents,
  surveyAnswersV2, surveyImpressionsV2, surveyReplies, surveyResponses, tips, users,
} from '@/lib/schema'
import { calcAge } from '@/lib/age'
import { getSurveys } from '@/lib/getSurveys'

const count = sql<number>`count(*)::int`

// GET /api/admin/users/[id]/details — everything the user detail page shows beyond the user list row
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.isAdmin) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { id } = await params
  const [user] = await db.select().from(users).where(eq(users.id, id))
  if (!user) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const email = user.email

  const [
    surveyDefs, impressions, answers, legacyResponses, legacyReplies, feedback,
    [storyStats], [reviewStats], [followerStats], [followingStats],
    [tipsReceived], [tipsSent], [sales], [purchases],
    inviter, inviteStats, orgs, billingEvents, funnel, emails,
  ] = await Promise.all([
    getSurveys(),
    db.select().from(surveyImpressionsV2)
      .where(eq(surveyImpressionsV2.userEmail, email))
      .orderBy(desc(surveyImpressionsV2.shownAt)),
    db.select({
      impressionId: surveyAnswersV2.impressionId,
      questionKey: surveyAnswersV2.questionKey,
      answerValue: surveyAnswersV2.answerValue,
    }).from(surveyAnswersV2)
      .innerJoin(surveyImpressionsV2, eq(surveyAnswersV2.impressionId, surveyImpressionsV2.id))
      .where(eq(surveyImpressionsV2.userEmail, email)),
    db.select().from(surveyResponses)
      .where(eq(surveyResponses.userEmail, email))
      .orderBy(desc(surveyResponses.createdAt)),
    db.select({ surveyResponseId: surveyReplies.surveyResponseId, sentAt: surveyReplies.sentAt })
      .from(surveyReplies)
      .innerJoin(surveyResponses, eq(surveyReplies.surveyResponseId, surveyResponses.id))
      .where(eq(surveyResponses.userEmail, email)),
    db.select().from(siteFeedback)
      .where(eq(siteFeedback.userEmail, email))
      .orderBy(desc(siteFeedback.createdAt)),
    db.select({
      published: sql<number>`count(*) filter (where ${adventures.isPublic})::int`,
      lastEditedAt: sql<string | null>`to_char(max(${adventures.updatedAt}), 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`,
    }).from(adventures).where(eq(adventures.userEmail, email)),
    db.select({ count }).from(storyReviews).where(eq(storyReviews.reviewerEmail, email)),
    db.select({ count }).from(follows).where(and(eq(follows.followingEmail, email), eq(follows.status, 'accepted'))),
    db.select({ count }).from(follows).where(and(eq(follows.followerEmail, email), eq(follows.status, 'accepted'))),
    db.select({ count, cents: sql<number>`coalesce(sum(${tips.amountCents}), 0)::int` })
      .from(tips).where(and(eq(tips.toEmail, email), eq(tips.status, 'paid'))),
    db.select({ count, cents: sql<number>`coalesce(sum(${tips.amountCents}), 0)::int` })
      .from(tips).where(and(eq(tips.fromEmail, email), eq(tips.status, 'paid'))),
    db.select({ count, cents: sql<number>`coalesce(sum(${chapterPurchases.amountCents}), 0)::int` })
      .from(chapterPurchases).where(and(eq(chapterPurchases.sellerEmail, email), eq(chapterPurchases.status, 'paid'))),
    db.select({ count, cents: sql<number>`coalesce(sum(${chapterPurchases.amountCents}), 0)::int` })
      .from(chapterPurchases).where(and(eq(chapterPurchases.buyerEmail, email), eq(chapterPurchases.status, 'paid'))),
    user.invitedByToken
      ? db.select({ id: users.id, email: users.email, displayName: users.displayName })
          .from(friendInvites)
          .innerJoin(users, eq(friendInvites.inviterEmail, users.email))
          .where(eq(friendInvites.token, user.invitedByToken))
          .limit(1)
      : [],
    db.select({ status: friendInvites.status, count }).from(friendInvites)
      .where(eq(friendInvites.inviterEmail, email))
      .groupBy(friendInvites.status),
    db.select({ id: organizations.id, name: organizations.name, role: organizationMembers.role })
      .from(organizationMembers)
      .innerJoin(organizations, eq(organizationMembers.organizationId, organizations.id))
      .where(and(eq(organizationMembers.userEmail, email), eq(organizationMembers.status, 'active'))),
    db.select({
      id: subscriptionEvents.id,
      type: subscriptionEvents.type,
      interval: subscriptionEvents.interval,
      amountCents: subscriptionEvents.amountCents,
      detail: subscriptionEvents.detail,
      comment: subscriptionEvents.comment,
      createdAt: subscriptionEvents.createdAt,
    }).from(subscriptionEvents)
      .where(eq(subscriptionEvents.userEmail, email))
      .orderBy(desc(subscriptionEvents.createdAt)),
    // image_generated rows share this table but aren't an upgrade step
    db.select({ event: funnelEvents.event, count })
      .from(funnelEvents)
      .where(and(eq(funnelEvents.userEmail, email), ne(funnelEvents.event, 'image_generated')))
      .groupBy(funnelEvents.event),
    db.select({ event: emailEvents.event, count })
      .from(emailEvents)
      .where(and(eq(emailEvents.recipient, email), inArray(emailEvents.event, ['sent', 'opened', 'clicked', 'bounced', 'complained'])))
      .groupBy(emailEvents.event),
  ])

  const surveys = impressions.filter(i => i.completedAt).map(i => {
    const def = surveyDefs.find(s => s.slug === i.surveySlug)
    const order = def?.questions.map(q => q.key) ?? []
    // Questions since removed from the survey go last
    const rank = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length)
    return {
      id: i.id,
      title: def?.title ?? i.surveySlug,
      completedAt: i.completedAt,
      answers: answers
        .filter(a => a.impressionId === i.id)
        .sort((a, b) => rank(a.questionKey) - rank(b.questionKey))
        .map(a => {
          const question = def?.questions.find(q => q.key === a.questionKey)
          return { key: a.questionKey, question: question?.text ?? a.questionKey, type: question?.type ?? 'text', value: a.answerValue }
        }),
    }
  })

  const invitesSent = inviteStats.reduce((n, r) => n + r.count, 0)

  return NextResponse.json({
    profile: {
      username: user.username,
      age: user.birthDate ? calcAge(user.birthDate) : null, // the birth date itself isn't needed here
      languagePreference: user.languagePreference,
      acquisitionSource: user.acquisitionSource,
      hasPassword: !!user.passwordHash,
      emailSubscribed: user.emailSubscribed,
      signupIp: user.signupIp,
      lastLoginAt: user.lastLoginAt,
      lastSeenAt: user.lastSeenAt,
      invitedBy: inviter[0] ?? null,
      organizations: orgs,
    },
    billing: {
      grandfathered: user.grandfathered,
      subscriptionStatus: user.subscriptionStatus,
      subscriptionAmountCents: user.subscriptionAmountCents,
      subscriptionInterval: user.subscriptionInterval,
      gracePeriodEndsAt: user.gracePeriodEndsAt,
      stripeCustomerId: user.stripeCustomerId,
      payoutsEnabled: user.payoutsEnabled,
      hasPayoutAccount: !!user.stripeConnectAccountId,
      events: billingEvents,
      funnel,
    },
    activity: {
      publishedStories: storyStats.published,
      lastEditedAt: storyStats.lastEditedAt,
      reviewsWritten: reviewStats.count,
      followers: followerStats.count,
      following: followingStats.count,
      tipsReceived, tipsSent, sales, purchases,
      invitesSent,
      invitesJoined: invitesSent - (inviteStats.find(r => r.status === 'pending')?.count ?? 0),
      emails,
    },
    surveys,
    surveysShown: impressions.length,
    surveysDismissed: impressions.filter(i => i.dismissedAt && !i.completedAt).length,
    legacySurveys: legacyResponses.map(r => ({
      id: r.id, surveyType: r.surveyType, likes: r.likes, dislikes: r.dislikes,
      featureRequests: r.featureRequests, createdAt: r.createdAt,
      replyCount: legacyReplies.filter(x => x.surveyResponseId === r.id).length,
    })),
    feedback: feedback.map(f => ({
      id: f.id, type: f.type, message: f.message, pageUrl: f.pageUrl, status: f.status, createdAt: f.createdAt,
    })),
  })
}
