import { Lock, CalendarClock, EyeOff } from 'lucide-react'
import type { Chapter } from '@/lib/schema'

/** Small badge for a chapter that isn't out yet or that readers pay for. */
export default function ChapterStatusIcons({ chapter }: { chapter: Chapter }) {
  const notOut = chapter.releaseStatus === 'unreleased'
    ? { icon: EyeOff, label: 'Not released' }
    : chapter.releaseStatus === 'scheduled' // the release cron flips this to 'released' on the day
      ? { icon: CalendarClock, label: 'Scheduled' }
      : null
  return (
    <>
      {notOut && (
        <span title={notOut.label} className="shrink-0 text-amber-300">
          <notOut.icon size={11} aria-hidden />
          <span className="sr-only">{notOut.label}</span>
        </span>
      )}
      {chapter.isPaid && (
        <span title="Paid chapter" className="shrink-0 text-emerald-300">
          <Lock size={11} aria-hidden />
          <span className="sr-only">Paid chapter</span>
        </span>
      )}
    </>
  )
}
