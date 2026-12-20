'use client'

import { useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Lock, BookOpen } from 'lucide-react'

interface Props {
  adventureId: string
  chapterId: string
  returnNodeId: string
  chapterPriceCents: number | null
  storyPriceCents: number | null
}

const usd = (c: number) => `$${(c / 100).toFixed(2)}`

/** Buy buttons on a locked chapter: the whole story and/or this chapter alone. */
export default function UnlockButtons({ adventureId, chapterId, returnNodeId, chapterPriceCents, storyPriceCents }: Props) {
  const pathname = usePathname()
  const router = useRouter()
  const [busy, setBusy] = useState<'story' | 'chapter' | null>(null)
  const [error, setError] = useState('')

  const buy = async (scope: 'story' | 'chapter') => {
    setBusy(scope)
    setError('')
    try {
      const res = await fetch(`/api/adventures/${adventureId}/purchase`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope, chapterId, returnNodeId }),
      })
      if (res.status === 401) {
        router.push(`/sign-in?callbackUrl=${encodeURIComponent(pathname)}`)
        return
      }
      const d = await res.json()
      if (d.owned) {
        router.refresh()
        return
      }
      if (!res.ok || !d.url) throw new Error(d.error || 'Could not start checkout')
      window.location.href = d.url
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start checkout')
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col items-center gap-3 w-full max-w-sm mx-auto">
      {storyPriceCents ? (
        <button
          onClick={() => buy('story')}
          disabled={busy !== null}
          className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 bg-violet-600 hover:bg-violet-700 text-white font-semibold rounded-xl shadow-md transition-colors disabled:opacity-60"
        >
          <BookOpen size={16} />
          {busy === 'story' ? 'Opening checkout…' : `Unlock the whole story · ${usd(storyPriceCents)}`}
        </button>
      ) : null}
      {chapterPriceCents ? (
        <button
          onClick={() => buy('chapter')}
          disabled={busy !== null}
          className={`w-full inline-flex items-center justify-center gap-2 px-6 py-3 font-semibold rounded-xl transition-colors disabled:opacity-60 ${
            storyPriceCents
              ? 'bg-white border-2 border-violet-200 hover:border-violet-400 text-violet-800'
              : 'bg-violet-600 hover:bg-violet-700 text-white shadow-md'
          }`}
        >
          <Lock size={15} />
          {busy === 'chapter' ? 'Opening checkout…' : `Unlock this chapter · ${usd(chapterPriceCents)}`}
        </button>
      ) : null}
      {storyPriceCents ? (
        <p className="text-xs text-gray-500 text-center">The whole story includes every paid chapter, and chapters released later.</p>
      ) : null}
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
    </div>
  )
}
