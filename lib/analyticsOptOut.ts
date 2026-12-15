// Keeps the site owner's own browsing out of Google Analytics.
// When the admin is signed in, this browser gets a long-lived cookie, so it stays
// excluded after signing out too. GA itself honours window['ga-disable-<ID>'].

const COOKIE = 'sq_no_track'
const GA_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID

export function isAnalyticsOptedOut(): boolean {
  if (typeof document === 'undefined') return false
  return /(?:^|; )sq_no_track=1(?:;|$)/.test(document.cookie)
}

export function optOutOfAnalytics() {
  if (typeof document === 'undefined') return
  if (GA_ID) (window as unknown as Record<string, unknown>)[`ga-disable-${GA_ID}`] = true
  if (isAnalyticsOptedOut()) return
  const secure = location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${COOKIE}=1; Path=/; Max-Age=${60 * 60 * 24 * 365 * 2}; SameSite=Lax${secure}`
}
