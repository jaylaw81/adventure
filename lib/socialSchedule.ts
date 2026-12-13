// What the automated social posts are and when they go out. The two cron routes decide what to post with
// these rules and Admin → Social lists upcoming posts from them, so the page always matches what will run.
// Times come from vercel.json. Vercel cron runs in UTC, and weekdays here are UTC too.
import vercel from '@/vercel.json'

const DAY_MS = 86_400_000

// ── Daily engagement post (social-engage) ────────────────────────────────

export const ENGAGE_KINDS = ['choose', 'prompt', 'tip'] as const
export type EngageKind = (typeof ENGAGE_KINDS)[number]

// Social posts never link to /create or any other page behind sign-in. Tips and prompts link to a related
// blog post: the first of `slugs` that is live (some are scheduled for later), or /how-to if none is.
const TIP_POSTS = [
  { slugs: ['avoid-branching-explosion', 'how-to-write-branching-story'], title: 'Keeping a branching story under control' },
  { slugs: ['how-to-write-compelling-choices'], title: 'Writing decision points that matter' },
  { slugs: ['how-to-outline-a-choose-your-own-adventure-story', 'how-to-write-branching-story'], title: 'Planning a branching story' },
  { slugs: ['writing-multiple-endings'], title: 'Writing multiple endings that feel earned' },
  { slugs: ['story-pacing-branching-narratives'], title: 'Pacing branching stories' },
]

const PROMPTS = [
  { genre: 'mystery', slugs: ['how-to-write-an-interactive-mystery', 'choose-your-own-adventure-story-ideas'] },
  { genre: 'fantasy', slugs: ['fantasy-adventure-story-prompts-with-choices', 'choose-your-own-adventure-story-ideas'] },
  { genre: 'sci-fi', slugs: ['science-fiction-story-prompts-with-choices', 'choose-your-own-adventure-story-ideas'] },
  { genre: 'horror', slugs: ['horror-and-mystery-story-prompts', 'choose-your-own-adventure-story-ideas'] },
  { genre: 'historical', slugs: ['world-building-interactive-stories'] },
  { genre: 'survival', slugs: ['choose-your-own-adventure-story-ideas'] },
  { genre: 'heist', slugs: ['choose-your-own-adventure-story-ideas'] },
  { genre: 'fairy tale', slugs: ['fantasy-adventure-story-prompts-with-choices', 'choose-your-own-adventure-story-ideas'] },
  { genre: 'space exploration', slugs: ['science-fiction-story-prompts-with-choices', 'choose-your-own-adventure-story-ideas'] },
  { genre: 'detective', slugs: ['how-to-write-an-interactive-mystery', 'choose-your-own-adventure-story-ideas'] },
  { genre: 'ghost story', slugs: ['horror-and-mystery-story-prompts', 'choose-your-own-adventure-story-ideas'] },
  { genre: 'time travel', slugs: ['science-fiction-story-prompts-with-choices', 'choose-your-own-adventure-story-ideas'] },
]

export const utcDayIndex = (d: Date) => Math.floor(d.getTime() / DAY_MS)
export const engageKindFor = (dayIndex: number): EngageKind => ENGAGE_KINDS[dayIndex % ENGAGE_KINDS.length]
export const promptFor = (dayIndex: number) => PROMPTS[Math.floor(dayIndex / ENGAGE_KINDS.length) % PROMPTS.length]
export const tipPostFor = (dayIndex: number) => TIP_POSTS[Math.floor(dayIndex / ENGAGE_KINDS.length) % TIP_POSTS.length]

// ── Story and blog posts (social-post) ───────────────────────────────────

export type PostKind = 'story' | 'blog' | 'catalog'

// By UTC weekday, 0 = Sunday. Nothing goes out at the weekend.
const POST_DAYS: Record<number, PostKind | undefined> = {
  1: 'story',   // a featured community story
  2: 'blog',    // the blog post that just went live (they go live on Tuesdays)
  3: 'story',
  4: 'story',
  5: 'catalog', // one older blog post from the back catalog
}
export const postKindFor = (d: Date): PostKind | null => POST_DAYS[d.getUTCDay()] ?? null

// ── Upcoming posts ───────────────────────────────────────────────────────

export interface UpcomingPost {
  at: string // ISO
  format: 'story' | 'blog' | EngageKind
  detail: string
}

const POST_DETAIL: Record<PostKind, string> = {
  story: 'The best-rated community story not shared recently',
  blog: 'The newest blog post. Skipped if there isn\'t a new one this week',
  catalog: 'An older blog post that hasn\'t been shared yet',
}

function engageDetail(dayIndex: number): string {
  const kind = engageKindFor(dayIndex)
  if (kind === 'tip') return tipPostFor(dayIndex).title
  if (kind === 'prompt') return `Genre: ${promptFor(dayIndex).genre}`
  return 'A reader poll on a community story\'s first choice. Becomes a writing prompt if no story fits'
}

/** Minutes after 00:00 UTC for a job that runs daily; null if vercel.json has no such daily schedule. */
function dailyMinutes(job: string): number | null {
  const m = vercel.crons.find(c => c.path === `/api/cron/${job}`)?.schedule.match(/^(\d+) (\d+) \* \* \*$/)
  return m ? Number(m[2]) * 60 + Number(m[1]) : null
}

/** Every automated post due in the next `days` days, soonest first. */
export function upcomingSocialPosts(now: Date, days = 7): UpcomingPost[] {
  const engageAt = dailyMinutes('social-engage')
  const postAt = dailyMinutes('social-post')
  const out: UpcomingPost[] = []
  const end = now.getTime() + days * DAY_MS
  const add = (dayIndex: number, minutes: number, post: Omit<UpcomingPost, 'at'>) => {
    const t = dayIndex * DAY_MS + minutes * 60_000
    if (t > now.getTime() && t <= end) out.push({ at: new Date(t).toISOString(), ...post })
  }
  for (let d = utcDayIndex(now), last = d + days; d <= last; d++) {
    if (engageAt !== null) add(d, engageAt, { format: engageKindFor(d), detail: engageDetail(d) })
    const kind = postKindFor(new Date(d * DAY_MS))
    if (postAt !== null && kind) add(d, postAt, { format: kind === 'catalog' ? 'blog' : kind, detail: POST_DETAIL[kind] })
  }
  return out.sort((a, b) => a.at.localeCompare(b.at))
}
