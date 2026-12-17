// Hashtags for Mastodon, where people find posts by searching and following tags rather than
// through a recommendation feed. Other platforms keep the shorter SocialPost.tags.
// Tags were picked for real weekly use on mastodon.social (checked 2026-12-12, re-checked 2026-12-17);
// #CYOA, #TextAdventure and #Gamebook have almost none.
//
// #InteractiveFiction is the closest fit but a small community (about 18 people post in it a week),
// and our daily posts were 7 of its last 20. It now goes only on Monday and Thursday featured stories.

type TagKind = 'story' | 'blog' | 'choose' | 'prompt' | 'tip'

// Core tags always go out, then the genre (if known), then a rotating pick from the pool.
// Pools have 4 or 5 entries on purpose: posts of one kind recur every 3 or 7 days, and a pool
// length that divides evenly by 3 or 7 would give the same tags every time.
const SETS: Record<TagKind, { core: string[]; pool: string[] }> = {
  story:  { core: [], pool: ['Storytelling', 'WritingCommunity', 'Writing', 'AmWriting'] },
  choose: { core: ['Poll'], pool: ['Storytelling', 'WritingCommunity', 'Writing', 'AmWriting'] },
  blog:   { core: ['WritingCommunity', 'Writing'], pool: ['AmWriting', 'CreativeWriting', 'WritersOfMastodon', 'Storytelling', 'Fiction'] },
  prompt: { core: ['WritingPrompt', 'WritingCommunity'], pool: ['CreativeWriting', 'AmWriting', 'WritersOfMastodon', 'Writing', 'Fiction'] },
  tip:    { core: ['WritingTips', 'WritingCommunity'], pool: ['CreativeWriting', 'AmWriting', 'WritersOfMastodon', 'Writing', 'Storytelling'] },
}

/** UTC weekday (0 = Sunday) of a day index counted from 1970-01-01, which was a Thursday. */
const weekdayOf = (dayIndex: number) => (dayIndex + 4) % 7
const INTERACTIVE_FICTION_DAYS = new Set([1, 4]) // Monday and Thursday story posts

// Story tags are user-written, so they only ever select from this list; their own words never reach a post.
const GENRES: [RegExp, string][] = [
  [/^(sci-?fi|science fiction|space exploration|time travel)$/i, 'SciFi'],
  [/^(horror|ghost story)$/i, 'Horror'],
  [/^(mystery|detective)$/i, 'Mystery'],
  [/^fantasy$/i, 'Fantasy'],
  [/^fairy ?tales?$/i, 'Fairytale'],
  [/^(thriller|heist)$/i, 'Thriller'],
  [/^romance$/i, 'Romance'],
  [/^(historical|historical fiction)$/i, 'HistoricalFiction'],
  [/^(humou?r|comedy)$/i, 'Humor'],
  [/^(adventure|survival)$/i, 'Adventure'],
]

/** A story's tags column (a JSON array) as a list; anything malformed counts as no tags. */
export function parseStoryTags(raw: string): string[] {
  try {
    const v: unknown = JSON.parse(raw)
    return Array.isArray(v) ? v.filter((t): t is string => typeof t === 'string') : []
  } catch {
    return []
  }
}

/** `labels`: the story's tags or the prompt's genre; the first one we recognize becomes the genre tag. */
export function mastodonTags(kind: TagKind, dayIndex: number, labels: string[] = []): string[] {
  const { core, pool } = SETS[kind]
  const genre = labels.map(l => GENRES.find(([re]) => re.test(l.trim()))?.[1]).find(Boolean)
  const isStory = kind === 'story' || kind === 'choose'
  const out = [...core]
  if (kind === 'story' && INTERACTIVE_FICTION_DAYS.has(weekdayOf(dayIndex))) out.unshift('InteractiveFiction')
  if (genre) out.push(genre)
  // Public stories include lessons and training scenarios, so only ones with a genre are called fiction
  if (genre && isStory) out.push('Fiction')
  const max = isStory && !genre ? 4 : 5
  for (let i = 0; out.length < max && i < pool.length; i++) out.push(pool[(dayIndex + i) % pool.length])
  return out
}
