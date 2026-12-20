import { and, eq, inArray, isNull, lte, ne } from 'drizzle-orm'
import { db } from '@/lib/db'
import { adventures, chapters, follows, notifications, storyAlerts, users } from '@/lib/schema'
import { getChapterStartNode } from '@/lib/queries'
import { sendNewChapterEmails } from '@/lib/email'

const SITE_URL = 'https://www.storyquestor.com'

/**
 * Tells the writer's accepted followers, plus readers with a story alert, that a chapter is out:
 * a bell notification for everyone and an email for those who haven't unsubscribed.
 *
 * Runs at most once per chapter (claimed through releaseNotifiedAt) and only for public, live
 * stories, so releasing a chapter of a draft never notifies anyone.
 */
export async function notifyChapterRelease(chapterId: string): Promise<{ notified: number; emailed: number }> {
  const [row] = await db
    .select({ chapter: chapters, adventure: adventures })
    .from(chapters)
    .innerJoin(adventures, eq(adventures.id, chapters.adventureId))
    .where(eq(chapters.id, chapterId))
    .limit(1)
  if (!row) return { notified: 0, emailed: 0 }
  const { chapter, adventure } = row
  if (!adventure.isPublic || adventure.status !== 'active' || !adventure.userEmail) return { notified: 0, emailed: 0 }
  if (chapter.releaseNotifiedAt) return { notified: 0, emailed: 0 }

  // Claim the chapter so a retry, a second click or the cron can't notify twice.
  const [claimed] = await db
    .update(chapters)
    .set({ releaseNotifiedAt: new Date() })
    .where(and(eq(chapters.id, chapterId), isNull(chapters.releaseNotifiedAt)))
    .returning({ id: chapters.id })
  if (!claimed) return { notified: 0, emailed: 0 }

  const authorEmail = adventure.userEmail
  const [followerRows, alertRows, [author], startNode] = await Promise.all([
    db
      .select({ email: follows.followerEmail })
      .from(follows)
      .where(and(eq(follows.followingEmail, authorEmail), eq(follows.status, 'accepted'))),
    db
      .select({ email: storyAlerts.userEmail })
      .from(storyAlerts)
      .where(and(eq(storyAlerts.adventureId, adventure.id), ne(storyAlerts.userEmail, authorEmail))),
    db.select({ displayName: users.displayName, username: users.username }).from(users).where(eq(users.email, authorEmail)),
    getChapterStartNode(adventure.id, chapter.id),
  ])

  const emails = [...new Set([...followerRows, ...alertRows].map(r => r.email))].filter(e => e !== authorEmail)
  if (emails.length === 0) return { notified: 0, emailed: 0 }

  await db.insert(notifications).values(
    emails.map(userEmail => ({
      userEmail,
      actorEmail: authorEmail,
      type: 'new_chapter',
      adventureId: adventure.id,
      chapterId: chapter.id,
    })),
  )

  const recipients = (await Promise.all(
    // Small groups keep each query's IN list short.
    chunk(emails, 200).map(group =>
      db
        .select({
          email: users.email,
          displayName: users.displayName,
          unsubscribeToken: users.unsubscribeToken,
          emailSubscribed: users.emailSubscribed,
          status: users.status,
        })
        .from(users)
        .where(inArray(users.email, group)),
    ),
  )).flat().filter(u => u.emailSubscribed && u.status === 'active')

  const readUrl = startNode ? `${SITE_URL}/play/${adventure.id}/${startNode.id}` : `${SITE_URL}/play/${adventure.id}`
  let emailed = 0
  try {
    emailed = await sendNewChapterEmails({
      recipients,
      authorName: author?.displayName || (author?.username ? `@${author.username}` : 'A writer you follow'),
      storyTitle: adventure.title,
      chapterTitle: chapter.title,
      readUrl,
    })
  } catch (err) {
    console.error('New chapter emails failed:', err)
  }
  return { notified: emails.length, emailed }
}

/**
 * Cron: scheduled chapters whose time has come become 'released', then followers hear about them.
 * Readers can already open them as soon as releaseAt passes (lib/chapterSales.ts isChapterReleased).
 */
export async function releaseDueChapters(): Promise<{ released: number; notified: number; emailed: number }> {
  const now = new Date()
  const due = await db
    .update(chapters)
    .set({ releaseStatus: 'released', releasedAt: now })
    .where(and(eq(chapters.releaseStatus, 'scheduled'), lte(chapters.releaseAt, now)))
    .returning({ id: chapters.id })

  let notified = 0
  let emailed = 0
  for (const { id } of due) {
    try {
      const r = await notifyChapterRelease(id)
      notified += r.notified
      emailed += r.emailed
    } catch (err) {
      console.error('Chapter release notification failed:', id, err)
    }
  }
  return { released: due.length, notified, emailed }
}

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}
