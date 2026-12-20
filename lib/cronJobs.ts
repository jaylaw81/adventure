import { db } from '@/lib/db'
import { cronLogs } from '@/lib/schema'

/**
 * Every scheduled job in vercel.json, with how often it should run.
 * Keep in sync with vercel.json; the admin System health panel flags a job as
 * overdue when its last logged run is older than `maxGapHours`.
 */
export const CRON_JOBS = [
  { name: 'send-queued-blasts', label: 'Queued email blasts', schedule: 'Daily 00:05 UTC', maxGapHours: 26 },
  { name: 'trial-reminders', label: 'Trial reminders', schedule: 'Daily 09:00 UTC', maxGapHours: 26 },
  { name: 're-engagement', label: 'Re-engagement email', schedule: 'Mondays 10:00 UTC', maxGapHours: 7 * 24 + 2 },
  { name: 'inactivity-reminder', label: 'Inactivity reminder', schedule: 'Daily 11:00 UTC', maxGapHours: 26 },
  { name: 'upgrade-nudge', label: 'Upgrade nudge', schedule: 'Daily 12:00 UTC', maxGapHours: 26 },
  { name: 'win-back', label: 'Win-back email', schedule: 'Daily 12:30 UTC', maxGapHours: 26 },
  { name: 'weekly-to-monthly', label: 'Weekly → monthly offer', schedule: 'Daily 13:00 UTC', maxGapHours: 26 },
  { name: 'release-chapters', label: 'Scheduled chapter releases', schedule: 'Daily 14:05 UTC', maxGapHours: 26 },
  { name: 'social-engage', label: 'Social engagement post', schedule: 'Daily 14:00 UTC', maxGapHours: 26 },
  { name: 'social-post', label: 'Social story/blog post', schedule: 'Daily 15:00 UTC', maxGapHours: 26 },
] as const

export type CronJobName = (typeof CRON_JOBS)[number]['name']

/** What gets stored in cron_logs.last_run_result (JSON). */
export interface CronRunLog {
  outcome: 'ok' | 'warn' | 'fail'
  status: number
  ms: number
  summary: Record<string, string | number | boolean | null>
  errors: string[]
}

const MAX_ERRORS = 5
const MAX_TEXT = 200
const MAX_WARNING = 800

/** Collects messages under any `error` key, at any depth (e.g. per-platform social failures). */
function collectErrors(value: unknown, out: string[], depth = 0) {
  if (out.length >= MAX_ERRORS || depth > 4 || !value || typeof value !== 'object') return
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k === 'error' && typeof v === 'string') out.push(v.slice(0, MAX_TEXT))
    else collectErrors(v, out, depth + 1)
  }
}

/**
 * Keeps top-level numbers, booleans and short strings; arrays become their length.
 * Never stores arrays' contents, so recipient email lists stay out of the log.
 */
function summarize(body: unknown): CronRunLog['summary'] {
  const out: CronRunLog['summary'] = {}
  if (!body || typeof body !== 'object' || Array.isArray(body)) return out
  for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
    if (k === 'error' || k === 'warning') continue
    if (typeof v === 'number' || typeof v === 'boolean' || v === null) out[k] = v
    else if (typeof v === 'string') out[k] = v.slice(0, MAX_TEXT)
    else if (Array.isArray(v)) out[k] = v.length
    else if (v && typeof v === 'object') {
      // e.g. social results { bluesky: { url }, threads: { error } } → "bluesky ok, threads failed"
      const parts = Object.entries(v as Record<string, unknown>).slice(0, 8).map(([name, inner]) => {
        if (inner && typeof inner === 'object') return `${name} ${'error' in inner ? 'failed' : 'ok'}`
        return typeof inner === 'number' || typeof inner === 'boolean' ? `${name} ${inner}` : null
      }).filter(Boolean)
      if (parts.length) out[k] = parts.join(', ').slice(0, MAX_TEXT)
    }
  }
  return out
}

async function record(job: string, log: CronRunLog) {
  try {
    const now = new Date()
    const result = JSON.stringify(log)
    await db.insert(cronLogs)
      .values({ jobName: job, lastRunAt: now, lastRunResult: result })
      .onConflictDoUpdate({ target: cronLogs.jobName, set: { lastRunAt: now, lastRunResult: result } })
  } catch (e) {
    console.error(`[cron:${job}] failed to write run log`, e)
  }
}

/**
 * Wraps a cron route handler so every scheduled run is logged for Admin → Overview → System health.
 * Unauthorized requests and manual runs (any query string — dry runs, admin test posts) are not logged,
 * so they never overwrite the real scheduled run.
 */
export function withCronLog(job: CronJobName, handler: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    const started = Date.now()
    const manual = new URL(req.url).search.length > 0
    let res: Response
    try {
      res = await handler(req)
    } catch (e) {
      if (!manual) {
        await record(job, {
          outcome: 'fail', status: 500, ms: Date.now() - started, summary: {},
          errors: [(e instanceof Error ? e.message : String(e)).slice(0, MAX_TEXT)],
        })
      }
      throw e
    }
    if (manual || res.status === 401) return res

    let body: unknown = null
    try { body = await res.clone().json() } catch { /* non-JSON response */ }

    const errors: string[] = []
    const topError = body && typeof body === 'object' ? (body as { error?: unknown }).error : undefined
    if (typeof topError === 'string') errors.push(topError.slice(0, MAX_TEXT))
    collectErrors(body && typeof body === 'object' ? { ...(body as object), error: undefined } : null, errors)

    // A job that ran but didn't do its work (e.g. a skipped social post) reports why in `warning`
    const warning = body && typeof body === 'object' ? (body as { warning?: unknown }).warning : undefined
    if (typeof warning === 'string') errors.push(warning.slice(0, MAX_WARNING))

    const summary = summarize(body)
    if (typeof warning === 'string') delete summary.skipped // the warning already says why
    const failedCount = typeof summary.failed === 'number' ? summary.failed : 0
    const outcome: CronRunLog['outcome'] =
      !res.ok || typeof topError === 'string' ? 'fail' : errors.length > 0 || failedCount > 0 ? 'warn' : 'ok'

    await record(job, { outcome, status: res.status, ms: Date.now() - started, summary, errors })
    return res
  }
}

/** Parses a stored run log; older rows (pre-wrapper) were a bare summary object. */
export function parseRunLog(raw: string | null): CronRunLog | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as Partial<CronRunLog> & Record<string, unknown>
    if (v.outcome) return v as CronRunLog
    const failed = typeof v.failed === 'number' ? v.failed : 0
    return { outcome: failed > 0 ? 'warn' : 'ok', status: 200, ms: 0, summary: summarize(v), errors: [] }
  } catch {
    return null
  }
}
