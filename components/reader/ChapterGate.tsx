import Link from 'next/link'
import { Compass, Lock, CalendarClock } from 'lucide-react'
import BackButton from '@/components/reader/BackButton'
import UnlockButtons from '@/components/reader/UnlockButtons'
import StoryAlertButton from '@/components/reader/StoryAlertButton'
import type { ChapterAccess } from '@/lib/chapterSales'

interface Props {
  adventureId: string
  adventureTitle: string
  authorName: string | null
  nodeId: string
  access: Exclude<ChapterAccess, { state: 'open' }>
  alertSubscribed: boolean | undefined
}

function formatReleaseDate(d: Date): string {
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/New_York' })
}

/** Shown instead of a scene when its chapter is paid and not yet unlocked, or not released yet. */
export default function ChapterGate({ adventureId, adventureTitle, authorName, nodeId, access, alertSubscribed }: Props) {
  const locked = access.state === 'locked'
  return (
    <>
      <div className="-mt-16 h-16 w-full" style={{ background: 'linear-gradient(135deg, #3d0d7e 0%, #1e1040 60%, #0f172a 100%)' }} />
      <div className="max-w-2xl mx-auto px-6 py-10">
        <div className="flex items-center gap-3 mb-10">
          <BackButton />
          <Link
            href="/explore"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-700 hover:text-violet-900 px-3 py-1.5 rounded-lg border border-violet-200 hover:border-violet-400 hover:bg-violet-50 transition-all"
          >
            <Compass size={13} />
            Back to Explore
          </Link>
        </div>

        <div className="text-center rounded-2xl border border-violet-100 bg-gradient-to-b from-violet-50/80 to-white px-6 py-12">
          <div className="mx-auto mb-5 w-12 h-12 rounded-full bg-violet-100 text-violet-700 flex items-center justify-center">
            {locked ? <Lock size={20} /> : <CalendarClock size={20} />}
          </div>
          <p className="text-xs font-semibold uppercase tracking-wider text-violet-500 mb-2">{adventureTitle}</p>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">{access.chapter.title}</h1>

          {access.state === 'locked' ? (
            access.onSale ? (
              <>
                <p className="text-gray-600 mb-8 max-w-md mx-auto">
                  {authorName ? `${authorName} sells` : 'The writer sells'} this chapter. Unlocking it supports them directly
                  and it stays unlocked on your account.
                </p>
                <UnlockButtons
                  adventureId={adventureId}
                  chapterId={access.chapter.id}
                  returnNodeId={nodeId}
                  chapterPriceCents={access.chapterPriceCents}
                  storyPriceCents={access.storyPriceCents}
                />
              </>
            ) : (
              <p className="text-gray-600 max-w-md mx-auto">
                This is a paid chapter, and it isn&apos;t available to buy right now. Check back later.
              </p>
            )
          ) : (
            <>
              <p className="text-gray-600 mb-8 max-w-md mx-auto">
                {access.releaseAt
                  ? `This chapter comes out ${formatReleaseDate(access.releaseAt)}.`
                  : "This chapter isn't out yet."}{' '}
                Get a notification and an email when it&apos;s released.
              </p>
              <StoryAlertButton adventureId={adventureId} initialSubscribed={alertSubscribed} />
            </>
          )}
        </div>

        {locked && (
          <div className="mt-6 flex justify-center">
            <StoryAlertButton adventureId={adventureId} initialSubscribed={alertSubscribed} />
          </div>
        )}
      </div>
    </>
  )
}
