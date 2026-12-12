// Shared by server and client code (the visit tracker), so no imports here.
export const SOCIAL_PLATFORMS = ['bluesky', 'mastodon', 'threads', 'facebook'] as const
export type Platform = typeof SOCIAL_PLATFORMS[number]

export const PLATFORM_LABEL: Record<Platform, string> = {
  bluesky: 'Bluesky', mastodon: 'Mastodon', threads: 'Threads', facebook: 'Facebook',
}
