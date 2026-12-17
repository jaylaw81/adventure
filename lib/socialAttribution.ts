import { cookies } from 'next/headers'
import { db } from '@/lib/db'
import { socialEvents } from '@/lib/schema'
import { SOCIAL_PLATFORMS, type Platform as SocialPlatform } from '@/lib/socialPlatforms'

// A visitor who lands from one of our automated social posts gets a short-lived first-party
// cookie holding only "platform|campaign|path" (no identifier), so a signup within 30 days can be
// credited to that post. Set by components/SocialAttribution.tsx.
export const SOCIAL_COOKIE = 'sq_social'

export function isSocialPlatform(v: unknown): v is SocialPlatform {
  return typeof v === 'string' && (SOCIAL_PLATFORMS as readonly string[]).includes(v)
}

/** Keep stored values short and plain. */
export function cleanCampaign(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const c = v.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40)
  return c || null
}

export function cleanPath(v: unknown): string | null {
  if (typeof v !== 'string' || !v.startsWith('/')) return null
  return v.split(/[?#]/)[0].slice(0, 200) || '/'
}

/**
 * Records a signup credited to a social post, if the new user arrived from one.
 * Never throws: analytics must not break sign-up.
 */
export async function recordSocialSignup(): Promise<void> {
  // Writer shares from the publish popup have their own cookie and table
  const { recordShareSignup } = await import('@/lib/shareTracking')
  await recordShareSignup()
  try {
    const raw = (await cookies()).get(SOCIAL_COOKIE)?.value
    if (!raw) return
    const [platform, campaign, path] = decodeURIComponent(raw).split('|')
    if (!isSocialPlatform(platform)) return
    await db.insert(socialEvents).values({
      type: 'signup', platform, campaign: cleanCampaign(campaign), path: cleanPath(path),
    })
  } catch (err) {
    console.error('Social signup attribution failed:', err)
  }
}
