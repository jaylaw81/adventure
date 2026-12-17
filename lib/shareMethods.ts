// Shared by server and client code, so no imports here.
// How a writer shared a story from the publish popup. Also the utm_source on the shared link.
export const SHARE_METHODS = ['facebook', 'x', 'bluesky', 'threads', 'link', 'native'] as const
export type ShareMethod = typeof SHARE_METHODS[number]

export const SHARE_METHOD_LABEL: Record<ShareMethod, string> = {
  facebook: 'Facebook', x: 'X', bluesky: 'Bluesky', threads: 'Threads', link: 'Copied link', native: 'Phone share menu',
}

export const SHARE_MEDIUM = 'share'
export const SHARE_CAMPAIGN = 'publish_modal'
export const SHARE_COOKIE = 'sq_share'

export function isShareMethod(v: unknown): v is ShareMethod {
  return typeof v === 'string' && (SHARE_METHODS as readonly string[]).includes(v)
}

/** The story link with tracking tags for one share method. */
export function taggedShareUrl(url: string, method: ShareMethod): string {
  const u = new URL(url)
  u.searchParams.set('utm_source', method)
  u.searchParams.set('utm_medium', SHARE_MEDIUM)
  u.searchParams.set('utm_campaign', SHARE_CAMPAIGN)
  return u.toString()
}
