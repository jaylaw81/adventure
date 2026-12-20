import { NextResponse } from 'next/server'
import { withCronLog } from '@/lib/cronJobs'
import { releaseDueChapters } from '@/lib/chapterReleases'

export const maxDuration = 60

// Scheduled chapters are dated for 14:00 UTC (9am Eastern) on their release day. This runs just after,
// marks them released and tells followers and story-alert readers.
async function handler(req: Request) {
  const authHeader = req.headers.get('authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const result = await releaseDueChapters()
  return NextResponse.json(result)
}

export const GET = withCronLog('release-chapters', handler)
