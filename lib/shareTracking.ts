import { cookies } from 'next/headers'
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { adventures, shareEvents } from '@/lib/schema'
import { isShareMethod, SHARE_COOKIE } from '@/lib/shareMethods'
import { cleanPath } from '@/lib/socialAttribution'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)

/** The story a shared link lands on: /story/[slug], /s/[token] or /play/[id]. */
export async function storyForPath(path: string): Promise<string | null> {
  const [, kind, key] = path.split('/')
  if (!key) return null
  const where =
    kind === 'story' ? eq(adventures.storySlug, key)
    : kind === 's' ? eq(adventures.shareToken, key)
    : kind === 'play' && isUuid(key) ? eq(adventures.id, key)
    : null
  if (!where) return null
  const [row] = await db.select({ id: adventures.id }).from(adventures).where(where).limit(1)
  return row?.id ?? null
}

/**
 * Records a signup credited to a writer's shared link, if the new user arrived from one
 * (the sq_share cookie holds only "method|path"). Never throws: analytics must not break sign-up.
 */
export async function recordShareSignup(): Promise<void> {
  try {
    const raw = (await cookies()).get(SHARE_COOKIE)?.value
    if (!raw) return
    const [method, rawPath] = decodeURIComponent(raw).split('|')
    const path = cleanPath(rawPath)
    if (!isShareMethod(method) || !path) return
    await db.insert(shareEvents).values({ type: 'signup', method, path, adventureId: await storyForPath(path) })
  } catch (err) {
    console.error('Share signup attribution failed:', err)
  }
}
