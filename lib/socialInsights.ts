// Client-safe: turns the post log into "what's working / what isn't" with a next step for each.
// Pure function over SocialPostRow, so it can be checked against real data without the page.
import type { PlatformStats, PostFormat, SocialPostRow } from './socialStats'
import { PLATFORM_LABEL, type Platform } from './socialPlatforms'

/** A pairing needs this many settled posts before it gets a verdict. */
export const MIN_POSTS = 3
/** Posts younger than this are still collecting reactions and clicks, so they're left out. */
export const SETTLE_HOURS = 48

export const FORMAT_NAME: Record<PostFormat, { one: string; many: string }> = {
  story:  { one: 'Featured story',        many: 'Featured stories' },
  blog:   { one: 'Blog post',             many: 'Blog posts' },
  choose: { one: '"What would you choose?" poll', many: '"What would you choose?" polls' },
  prompt: { one: 'Writing prompt',        many: 'Writing prompts' },
  tip:    { one: 'Craft tip',             many: 'Craft tips' },
}
const FORMATS = Object.keys(FORMAT_NAME) as PostFormat[]

export interface Cell {
  format: PostFormat
  platform: Platform
  posts: number          // settled posts that went out
  measured: number       // of those, posts whose reactions we could read
  reactions: number      // likes + reposts + replies, total over measured posts
  visits: number
  signups: number
  reactionsPerPost: number | null
  visitsPerPost: number
}

export interface PlatformSummary {
  platform: Platform
  posts: number; measured: number; reactions: number; visits: number; signups: number
  failures30d: number; sent30d: number; lastError: string | null
}

export type InsightKind = 'working' | 'not_working'
export interface Insight {
  kind: InsightKind
  title: string
  evidence: string
  action: string
  link?: { href: string; label: string }
}

export interface SocialPerformance {
  cells: Cell[]
  platforms: PlatformSummary[]
  insights: Insight[]
  early: string[]   // pairings that don't have MIN_POSTS settled posts yet
  settledPosts: number
}

/** Lower-cases a format name for mid-sentence use, leaving quoted names ("What would you choose?") alone. */
const lower = (name: string) => /^[A-Z][a-z]/.test(name) ? name.charAt(0).toLowerCase() + name.slice(1) : name
const capital = (text: string) => text.replace(/^([a-z])/, m => m.toUpperCase())
/** The readable part of a platform API error, e.g. its "message" field. */
const readableError = (e: string) => (e.match(/"message":"([^"]+)"/)?.[1] ?? e).slice(0, 160)

const reactionsOf = (s: PlatformStats) => s.likes + s.reposts + s.replies
const n1 = (x: number) => (Math.round(x * 10) / 10).toString()
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

// What to try when a format gets no response. Written for the schedule and copy this app controls.
const FIX_FORMAT: Record<PostFormat, string> = {
  story:  'Lead with the story\'s hook or opening dilemma instead of its title, and favour stories that have a cover image so the link card stands out.',
  blog:   'Post the most practical takeaway as the text (one tip or one surprising line from the article) rather than the headline and summary.',
  choose: 'Keep the dilemma to one short line and make both options equally tempting. Polls that are easy to answer at a glance get the votes.',
  prompt: 'Make the premise more specific and odd: one character, one place, one hard choice. Generic prompts scroll past.',
  tip:    'Lead with the result ("Readers will replay your story if…") rather than the instruction, and keep it to one idea.',
}
// What to do when a whole platform is silent.
const FIX_PLATFORM: Record<Platform, { action: string; link?: { href: string; label: string } }> = {
  mastodon: {
    action: 'On Mastodon the profile does the selling: add a name, picture, header, bio and the verified storyquestor.com link, pin an #Introduction, and spend a few minutes a week replying in #WritingCommunity.',
    link: { href: 'https://mastodon.social/settings/profile', label: 'Edit the Mastodon profile' },
  },
  bluesky: {
    action: 'Bluesky grows through replies and custom feeds: reply to a few writers each week and get posts into writing feeds by using the tags those feeds watch.',
  },
  threads: {
    action: 'Threads favours accounts that reply and post natively: answer every comment, and try a text-only prompt without a link to see if reach improves.',
  },
  facebook: {
    action: 'Facebook Page posts reach few people organically: invite page likers, share posts into relevant groups by hand, and reply to every comment.',
  },
}

export function analyzeSocial(posts: SocialPostRow[], platforms: Platform[], now = Date.now()): SocialPerformance {
  const settledBefore = new Date(now - SETTLE_HOURS * 3_600_000).toISOString()
  const monthAgo = new Date(now - 30 * 86_400_000).toISOString()
  const real = posts.filter(p => !p.test)
  const settled = real.filter(p => p.at <= settledBefore)

  const cells: Cell[] = []
  for (const format of FORMATS) {
    for (const platform of platforms) {
      const sent = settled.filter(p => p.format === format && p.platforms[platform]?.url)
      if (sent.length === 0) continue
      const stats = sent.map(p => p.platforms[platform]!.stats).filter((s): s is PlatformStats => !!s)
      const reactions = stats.reduce((n, s) => n + reactionsOf(s), 0)
      const visits = sent.reduce((n, p) => n + p.platforms[platform]!.visits, 0)
      cells.push({
        format, platform, posts: sent.length, measured: stats.length, reactions, visits,
        signups: sent.reduce((n, p) => n + p.platforms[platform]!.signups, 0),
        reactionsPerPost: stats.length ? reactions / stats.length : null,
        visitsPerPost: visits / sent.length,
      })
    }
  }

  const summaries: PlatformSummary[] = platforms.map(platform => {
    const mine = cells.filter(c => c.platform === platform)
    const recent = real.filter(p => p.at >= monthAgo && p.platforms[platform])
    const failed = recent.filter(p => p.platforms[platform]!.error)
    return {
      platform,
      posts: mine.reduce((n, c) => n + c.posts, 0),
      measured: mine.reduce((n, c) => n + c.measured, 0),
      reactions: mine.reduce((n, c) => n + c.reactions, 0),
      visits: mine.reduce((n, c) => n + c.visits, 0),
      signups: mine.reduce((n, c) => n + c.signups, 0),
      failures30d: failed.length,
      sent30d: recent.length,
      lastError: failed[0]?.platforms[platform]!.error ?? null, // posts are newest first
    }
  })

  const insights: Insight[] = []
  const judged = cells.filter(c => c.posts >= MIN_POSTS)
  const silentPlatforms = new Set<Platform>()

  // ── Not working ──────────────────────────────────────────────────────────

  for (const s of summaries) {
    // Formats whose latest attempt on this platform failed: still broken, unlike a one-off that has since worked
    const broken = FORMATS.filter(f => {
      const latest = real.find(p => p.format === f && p.platforms[s.platform]) // newest first
      return !!latest?.platforms[s.platform]!.error
    })
    const highRate = s.sent30d >= 4 && s.failures30d / s.sent30d >= 0.25
    if (broken.length === 0 && !highRate) continue
    // How many of a broken format's latest attempts failed in a row
    const streak = (f: PostFormat) => {
      let n = 0
      for (const p of real) { if (p.format !== f || !p.platforms[s.platform]) continue; if (!p.platforms[s.platform]!.error) break; n++ }
      return n
    }
    const what = broken.length && broken.length < FORMATS.length
      ? `${broken.map(f => lower(FORMAT_NAME[f].many)).join(' and ')} to ${PLATFORM_LABEL[s.platform]} are failing`
      : `Posts to ${PLATFORM_LABEL[s.platform]} are failing`
    insights.push({
      kind: 'not_working',
      title: capital(what),
      evidence: (broken.length
        ? broken.map(f => { const n = streak(f); return n === 1 ? `The latest ${lower(FORMAT_NAME[f].one)} failed` : `The last ${n} ${lower(FORMAT_NAME[f].many)} failed` }).join('; ') + '.'
        : `${s.failures30d} of ${plural(s.sent30d, 'post')} in the last 30 days didn't go out.`) + `${s.lastError ? ` Latest error: "${readableError(s.lastError)}".` : ''}`,
      action: `A failed post reaches nobody, so fix this first. Errors about logins, tokens or permissions mean the ${PLATFORM_LABEL[s.platform]} credentials in Vercel need replacing; other errors usually need a code fix. Send a test post to ${PLATFORM_LABEL[s.platform]} afterwards to confirm.`,
    })
  }

  for (const s of summaries) {
    // A whole platform with real volume and no response at all
    if (s.posts >= MIN_POSTS * 2 && s.measured >= MIN_POSTS && s.reactions === 0 && s.visits === 0) {
      silentPlatforms.add(s.platform)
      insights.push({
        kind: 'not_working',
        title: `${PLATFORM_LABEL[s.platform]} isn't getting any response`,
        evidence: `${plural(s.posts, 'post')} with no likes, reposts, replies or visits to the site.`,
        ...FIX_PLATFORM[s.platform],
      })
    }
  }

  for (const format of FORMATS) {
    const mine = judged.filter(c => c.format === format && !silentPlatforms.has(c.platform))
    const dead = mine.filter(c => c.measured >= MIN_POSTS && c.reactions === 0 && c.visits === 0)
    if (dead.length === 0) continue
    const everywhere = dead.length === mine.length && mine.length > 1
    const where = everywhere ? 'anywhere' : `on ${dead.map(c => PLATFORM_LABEL[c.platform]).join(' or ')}`
    insights.push({
      kind: 'not_working',
      title: `${FORMAT_NAME[format].many} get no response ${where}`,
      evidence: dead.map(c => `${PLATFORM_LABEL[c.platform]}: ${plural(c.posts, 'post')}, nothing back`).join(' · ') + '.',
      action: FIX_FORMAT[format] + (everywhere ? ' If two more weeks bring nothing, give its days to a format that is working.' : ''),
    })
  }

  for (const c of judged) {
    if (silentPlatforms.has(c.platform)) continue
    if ((c.reactionsPerPost ?? 0) >= 1 && c.visits === 0) {
      insights.push({
        kind: 'not_working',
        title: `People react to ${lower(FORMAT_NAME[c.format].many)} on ${PLATFORM_LABEL[c.platform]} but don't click`,
        evidence: `${n1(c.reactionsPerPost!)} reactions per post across ${plural(c.posts, 'post')}, but no visits to the site.`,
        action: 'The post is doing the job on its own. End it with a concrete reason to open the link ("the full guide has 5 more examples", "see where each choice leads") rather than a general invitation.',
      })
    }
  }

  const noSignups = summaries.filter(s => s.visits >= 15 && s.signups === 0)
  if (noSignups.length) {
    insights.push({
      kind: 'not_working',
      title: `Visitors from ${noSignups.map(s => PLATFORM_LABEL[s.platform]).join(' and ')} aren't signing up`,
      evidence: noSignups.map(s => `${PLATFORM_LABEL[s.platform]}: ${s.visits} visits, no signups`).join(' · ') + '.',
      action: 'They\'re arriving on stories and articles. Check that those pages end with a clear invitation to make a story of their own, and that it shows on mobile.',
    })
  }

  // ── Working ──────────────────────────────────────────────────────────────

  const byVisits = [...judged].filter(c => c.visitsPerPost >= 0.5).sort((a, b) => b.visitsPerPost - a.visitsPerPost)
  const best = byVisits[0]
  if (best) {
    const others = byVisits.slice(1, 3)
    insights.push({
      kind: 'working',
      title: `${FORMAT_NAME[best.format].many} on ${PLATFORM_LABEL[best.platform]} send the most visitors`,
      evidence: `${n1(best.visitsPerPost)} visits per post across ${plural(best.posts, 'post')}${best.signups ? `, and ${plural(best.signups, 'signup')}` : ''}.`
        + (others.length ? ` Next best: ${others.map(o => `${lower(FORMAT_NAME[o.format].many)} on ${PLATFORM_LABEL[o.platform]} (${n1(o.visitsPerPost)})`).join(', ')}.` : ''),
      action: `Keep this in the schedule. It's the best candidate for an extra posting day, and its wording is the one to copy when rewriting formats that aren't landing.`,
    })
  }

  const totalVisits = summaries.reduce((n, s) => n + s.visits, 0)
  const top = [...summaries].sort((a, b) => b.visits - a.visits)[0]
  if (top && top.posts >= MIN_POSTS && totalVisits >= 5 && top.visits / totalVisits >= 0.4) {
    insights.push({
      kind: 'working',
      title: `${PLATFORM_LABEL[top.platform]} sends most of your social traffic`,
      evidence: `${top.visits} of ${totalVisits} visits (${Math.round((top.visits / totalVisits) * 100)}%)${top.signups ? ` and ${plural(top.signups, 'signup')}` : ''} from ${plural(top.posts, 'post')}.`,
      action: `Put your manual time here first: reply to every comment on ${PLATFORM_LABEL[top.platform]}, and try new post ideas here before the other platforms.`,
    })
  }

  const byReactions = [...judged]
    .filter(c => c.measured >= MIN_POSTS && (c.reactionsPerPost ?? 0) >= 1 && !(best && c.format === best.format && c.platform === best.platform))
    .sort((a, b) => (b.reactionsPerPost ?? 0) - (a.reactionsPerPost ?? 0))
  const liked = byReactions[0]
  if (liked) {
    insights.push({
      kind: 'working',
      title: `${FORMAT_NAME[liked.format].many} get the most reactions on ${PLATFORM_LABEL[liked.platform]}`,
      evidence: `${n1(liked.reactionsPerPost!)} likes, reposts and replies per post across ${plural(liked.measured, 'post')}.`,
      action: 'Reactions grow reach. Reply to the people who respond, since a conversation under the post shows it to more of their followers.',
    })
  }

  const early = cells
    .filter(c => c.posts < MIN_POSTS)
    .map(c => `${FORMAT_NAME[c.format].many} on ${PLATFORM_LABEL[c.platform]} (${c.posts})`)

  return { cells, platforms: summaries, insights, early, settledPosts: settled.length }
}
