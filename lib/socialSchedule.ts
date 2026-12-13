// What the automated social posts are and when they go out. The two cron routes decide what to post with
// these rules and Admin → Social lists upcoming posts from them, so the page always matches what will run.
// Times come from vercel.json. Vercel cron runs in UTC, and weekdays here are UTC too.
import vercel from '@/vercel.json'

const DAY_MS = 86_400_000

// ── Daily engagement post (social-engage) ────────────────────────────────

export const ENGAGE_KINDS = ['choose', 'prompt', 'tip'] as const
export type EngageKind = (typeof ENGAGE_KINDS)[number]

const GUIDES = [
  { slug: 'branching-story-structure', title: 'Branching story structure explained', about: 'Diamonds, hubs, gauntlets and time caves: the structural patterns branching stories are built from, and when to use each.' },
  { slug: 'how-to-create-meaningful-choices', title: 'How to create meaningful choices', about: 'Why some choices feel weighty and others feel fake, and how stakes, character and consequence separate the two.' },
  { slug: 'how-to-write-branching-stories', title: 'How to write branching stories', about: 'Plan a premise, map the paths, draft one route fully, then branch without losing track of the plot.' },
  { slug: 'how-to-write-multiple-endings', title: 'How to write multiple endings', about: 'Designing endings that all feel earned, so readers who explore every path are rewarded.' },
  { slug: 'interactive-fiction-genres', title: 'Interactive fiction genres', about: 'How branching structure interacts with genre conventions, from horror and mystery to romance, fantasy and sci-fi.' },
]

const PROMPT_GENRES = ['mystery', 'fantasy', 'sci-fi', 'horror', 'historical', 'survival', 'heist', 'fairy tale', 'space exploration', 'detective', 'ghost story', 'time travel']

export const utcDayIndex = (d: Date) => Math.floor(d.getTime() / DAY_MS)
export const engageKindFor = (dayIndex: number): EngageKind => ENGAGE_KINDS[dayIndex % ENGAGE_KINDS.length]
export const promptGenreFor = (dayIndex: number) => PROMPT_GENRES[Math.floor(dayIndex / ENGAGE_KINDS.length) % PROMPT_GENRES.length]
export const guideFor = (dayIndex: number) => GUIDES[Math.floor(dayIndex / ENGAGE_KINDS.length) % GUIDES.length]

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
  if (kind === 'tip') return guideFor(dayIndex).title
  if (kind === 'prompt') return `Genre: ${promptGenreFor(dayIndex)}`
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
