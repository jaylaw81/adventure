// Photographer credits for Unsplash photos. Shared by server and client code, so no server imports here.

export interface ImageCredit { authorName: string; authorUrl: string }

export const UNSPLASH_UTM = 'utm_source=storyquestor&utm_medium=referral'
export const UNSPLASH_HOME = `https://unsplash.com/?${UNSPLASH_UTM}`

/** Reads a stored credit (JSON in nodes.image_credit / adventures.cover_image_credit). */
export function parseImageCredit(raw: string | null | undefined): ImageCredit | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as Partial<ImageCredit>
    if (typeof v.authorName !== 'string' || typeof v.authorUrl !== 'string') return null
    return v.authorUrl.startsWith('https://unsplash.com/') ? { authorName: v.authorName, authorUrl: v.authorUrl } : null
  } catch {
    return null
  }
}

/**
 * Unsplash photos must be shown from Unsplash's own URLs, so anything that would copy the picture
 * (link-preview images, social thumbnails) has to leave them out.
 */
export function isUnsplashUrl(url: string | null | undefined): boolean {
  try {
    return !!url && new URL(url).hostname.endsWith('.unsplash.com')
  } catch {
    return false
  }
}
