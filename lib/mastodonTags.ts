// Hashtags for Mastodon, where people find posts by searching and following tags rather than
// through a recommendation feed. Other platforms keep the shorter SocialPost.tags.
// Tags were picked for real weekly use on mastodon.social (checked 2026-12-12); #CYOA had almost none.

type TagKind = 'story' | 'blog' | 'choose' | 'prompt' | 'tip'

// Core tags always go out, then the genre (if known), then a rotating pick from the pool.
// Pools have 4 or 5 entries on purpose: posts of one kind recur every 3 or 7 days, and a pool
// length that divides evenly by 3 or 7 would give the same tags every time.
const SETS: Record<TagKind, { core: string[]; pool: string[] }> = {
  story:  { core: ['InteractiveFiction'], pool: ['Storytelling', 'WritingCommunity', 'Writing', 'AmWriting'] },
  choose: { core: ['InteractiveFiction', 'Poll'], pool: ['Storytelling', 'WritingCommunity', 'Writing', 'AmWriting'] },
  blog:   { core: ['WritingCommunity', 'Writing'], pool: ['InteractiveFiction', 'AmWriting', 'WritersOfMastodon', 'Storytelling', 'Fiction'] },
  prompt: { core: ['WritingPrompt', 'WritingCommunity'], pool: ['AmWriting', 'WritersOfMastodon', 'Writing', 'InteractiveFiction', 'Fiction'] },
  tip:    { core: ['WritingTips', 'WritingCommunity'], pool: ['AmWriting', 'WritersOfMastodon', 'Writing', 'InteractiveFiction', 'Storytelling'] },
}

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
  if (genre) out.push(genre)
  // Public stories include lessons and training scenarios, so only ones with a genre are called fiction
  if (genre && isStory) out.push('Fiction')
  const max = isStory && !genre ? 4 : 5
  for (let i = 0; out.length < max && i < pool.length; i++) out.push(pool[(dayIndex + i) % pool.length])
  return out
}
