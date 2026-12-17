'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Check, Globe, Loader2, PenLine, X } from 'lucide-react'
import PublishCelebration, { type PublishedStory } from '@/components/shared/PublishCelebration'
import type { FirstStoryProgress, FirstStoryStepKey } from '@/lib/firstStory'

const DISMISS_KEY = 'first_story_checklist_dismissed_v1' // holds the story id it was dismissed for

const COPY: Record<FirstStoryStepKey, { title: string; hint: (p: FirstStoryProgress) => string }> = {
  opening: {
    title: 'Write your opening scene',
    hint: () => 'A few lines that set the scene and give readers a reason to keep going.',
  },
  choice: {
    title: 'Give the reader a choice',
    hint: () => 'Connect a scene to the next ones. Each connection is a choice readers can pick.',
  },
  ending: {
    title: 'Write an ending',
    hint: () => 'Readers want to reach somewhere. One finished ending is enough to start.',
  },
  prompts: {
    title: 'Replace the template prompts',
    hint: p => p.promptsLeft === 1
      ? '1 scene still has the template’s prompt text in it.'
      : `${p.promptsLeft} scenes still have the template’s prompt text in them.`,
  },
  publish: {
    title: 'Publish it',
    hint: () => 'Readers can find it on Explore, and you get a link to share. You can move it back to draft at any time.',
  },
}

/**
 * Shown on the dashboard until a writer publishes something: what's left in their latest story,
 * ending in a publish button so a finished draft doesn't sit private forever.
 */
export default function FirstStoryChecklist({ onPublished, onVisibleChange }: {
  onPublished: (storyId: string) => void
  onVisibleChange?: (visible: boolean) => void
}) {
  const [progress, setProgress] = useState<FirstStoryProgress | null>(null)
  const [dismissed, setDismissed] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [error, setError] = useState('')
  const [celebrate, setCelebrate] = useState<PublishedStory | null>(null)

  useEffect(() => {
    fetch('/api/profile/first-story')
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        const p: FirstStoryProgress | null = data?.progress ?? null
        let hidden = false
        try { hidden = !!p && localStorage.getItem(DISMISS_KEY) === p.story.id } catch {}
        setDismissed(hidden)
        setProgress(p)
      })
      .catch(() => {})
  }, [])

  const visible = !!progress && !dismissed
  useEffect(() => { onVisibleChange?.(visible) }, [visible, onVisibleChange])

  function dismiss() {
    // Per story: starting a different story brings the checklist back for that one
    try { if (progress) localStorage.setItem(DISMISS_KEY, progress.story.id) } catch {}
    setDismissed(true)
  }

  async function publish() {
    if (!progress) return
    setPublishing(true)
    setError('')
    try {
      const res = await fetch(`/api/adventures/${progress.story.id}/share`, { method: 'POST' })
      const data = await res.json()
      if (!res.ok) { setError(data.error ?? 'Could not publish. Try again from the editor.'); return }
      setCelebrate({ id: progress.story.id, title: data.title, storySlug: data.storySlug, shareToken: data.shareToken })
      setProgress(null)
      onPublished(progress.story.id)
    } catch {
      setError('Could not publish. Try again from the editor.')
    } finally {
      setPublishing(false)
    }
  }

  const celebration = celebrate && <PublishCelebration story={celebrate} onClose={() => setCelebrate(null)} />
  if (!visible || !progress) return celebration || null

  const { steps, story } = progress
  const doneCount = steps.filter(s => s.done).length
  const writingLeft = steps.some(s => s.key !== 'publish' && !s.done)
  const nextKey = steps.find(s => !s.done)?.key

  return (
    <section aria-labelledby="first-story-heading" className="mb-6 rounded-2xl border border-violet-200 bg-white p-5 sm:p-6 shadow-sm">
      {celebration}
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 id="first-story-heading" className="text-base font-bold" style={{ color: '#1e0a3c' }}>
            Finish your first story
          </h2>
          <p className="mt-0.5 text-sm text-gray-500 truncate">
            <span className="font-medium text-gray-700">{story.title}</span> · {doneCount} of {steps.length} done
          </p>
        </div>
        <button
          onClick={dismiss}
          aria-label="Hide this checklist"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
        >
          <X size={16} />
        </button>
      </div>

      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-violet-100" aria-hidden>
        <div className="h-full rounded-full bg-violet-600 transition-[width] duration-500" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>

      <ol className="mt-4 space-y-1">
        {steps.map(step => {
          const isNext = step.key === nextKey
          const copy = COPY[step.key]
          return (
            <li
              key={step.key}
              className={`flex flex-wrap items-start gap-x-3 gap-y-2 rounded-xl px-3 py-2.5 ${isNext ? 'bg-violet-50' : ''}`}
            >
              <span
                className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border ${
                  step.done ? 'border-emerald-500 bg-emerald-500 text-white' : isNext ? 'border-violet-500 bg-white' : 'border-gray-300 bg-white'
                }`}
              >
                {step.done && <Check size={12} strokeWidth={3} aria-hidden />}
                <span className="sr-only">{step.done ? 'Done:' : 'To do:'}</span>
              </span>
              <div className="min-w-0 flex-1 basis-[calc(100%-2rem)] sm:basis-0">
                <p className={`text-sm font-semibold ${step.done ? 'text-gray-400 line-through decoration-gray-300' : 'text-gray-900'}`}>
                  {copy.title}
                </p>
                {!step.done && <p className="mt-0.5 text-sm text-gray-500 leading-relaxed">{copy.hint(progress)}</p>}
                {step.key === 'publish' && error && <p className="mt-1 text-sm text-red-600" role="alert">{error}</p>}
              </div>
              {isNext && step.key !== 'publish' && (
                <Link
                  href={`/edit/${story.id}`}
                  className="ml-8 sm:ml-0 flex shrink-0 items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-violet-700"
                >
                  <PenLine size={14} aria-hidden />
                  Keep writing
                </Link>
              )}
              {step.key === 'publish' && (
                <button
                  onClick={publish}
                  disabled={publishing}
                  // Still available with writing left: publishing a short story beats never publishing
                  className={`ml-8 sm:ml-0 flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors disabled:opacity-60 ${
                    writingLeft
                      ? 'border border-gray-200 text-gray-600 hover:bg-gray-50'
                      : 'bg-emerald-500 text-white hover:bg-emerald-600'
                  }`}
                >
                  {publishing ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Globe size={14} aria-hidden />}
                  {publishing ? 'Publishing…' : 'Publish'}
                </button>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
