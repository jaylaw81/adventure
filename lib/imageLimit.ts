import { and, eq, gt, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { funnelEvents } from '@/lib/schema'
import { ADMIN_EMAIL } from '@/lib/subscription'

// Every AI image is a paid Hugging Face call. 50 a day is far more than writing a story needs,
// but stops one account regenerating the same scene endlessly and using up everyone's allowance.
export const DAILY_IMAGE_LIMIT = 50
const WINDOW_MS = 24 * 60 * 60 * 1000

// Stored as funnel events so no new table is needed; the (event, created_at) index keeps the count quick
const EVENT = 'image_generated'

export type ImageKind = 'scene' | 'storybook_page' | 'cover' | 'avatar'

/** How many more AI images the user can make in the rolling 24 hours, and when the next one frees up. */
export async function imageAllowance(email: string): Promise<{ left: number; resetsAt: Date | null }> {
  if (email === ADMIN_EMAIL) return { left: Infinity, resetsAt: null }
  const since = sql`now() - interval '24 hours'` // the database's clock: created_at has no time zone
  const [row] = await db
    .select({ used: sql<number>`count(*)::int`, oldest: sql<string | null>`min(${funnelEvents.createdAt})::text` })
    .from(funnelEvents)
    .where(and(eq(funnelEvents.event, EVENT), eq(funnelEvents.userEmail, email), gt(funnelEvents.createdAt, since)))
  const used = row?.used ?? 0
  const left = Math.max(0, DAILY_IMAGE_LIMIT - used)
  // created_at is stored in UTC without a zone; read it back as UTC
  const resetsAt = left === 0 && row?.oldest ? new Date(new Date(`${row.oldest.replace(' ', 'T')}Z`).getTime() + WINDOW_MS) : null
  return { left, resetsAt }
}

/** Records one AI image. Only successful generations count, so a failed attempt never uses up the allowance. */
export async function recordImageGenerated(email: string, kind: ImageKind): Promise<void> {
  try {
    await db.insert(funnelEvents).values({ event: EVENT, userEmail: email, detail: kind })
  } catch (err) {
    console.error('Recording image generation failed:', err)
  }
}

/** The message shown in the editor once the day's images are used up. */
export function imageLimitMessage(resetsAt: Date | null): string {
  const minutes = resetsAt ? Math.max(1, Math.ceil((resetsAt.getTime() - Date.now()) / 60_000)) : null
  const when = minutes === null ? 'tomorrow'
    : minutes < 60 ? `in ${minutes} minute${minutes === 1 ? '' : 's'}`
    : `in about ${Math.round(minutes / 60)} hour${Math.round(minutes / 60) === 1 ? '' : 's'}`
  return `You've made ${DAILY_IMAGE_LIMIT} AI images in the last 24 hours, which is the daily limit. You can make more ${when}.`
}
