'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { Clock } from 'lucide-react'

// Shared by every place that generates AI images, so one generation updates the count everywhere

export interface ImageAllowanceState {
  limit: number
  left: number | null // null: no limit (admin)
  resetsAt: string | null
}

const SHOW_COUNT_AT = 10 // count appears once this few are left, so the limit is never a surprise

let state: ImageAllowanceState | null = null
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()

function emit() { for (const l of listeners) l() }

/** Re-reads the allowance; call after any AI generation attempt. */
export function refreshImageAllowance(): Promise<void> {
  loading = fetch('/api/profile/image-allowance', { cache: 'no-store' })
    .then(r => (r.ok ? r.json() : null))
    .then((d: ImageAllowanceState | null) => { if (d && 'limit' in d) { state = d; emit() } })
    .catch(() => {})
    .finally(() => { loading = null })
  return loading
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => { listeners.delete(cb) }
}

/** The current allowance (null until loaded). Pass false when the user can't generate images at all. */
export function useImageAllowance(enabled = true): ImageAllowanceState | null {
  const current = useSyncExternalStore(subscribe, () => state, () => null)
  useEffect(() => {
    if (enabled && !state && !loading) void refreshImageAllowance()
  }, [enabled])
  return enabled ? current : null
}

export function isAtImageLimit(a: ImageAllowanceState | null): boolean {
  return a?.left === 0
}

/** "in 20 minutes", "in about 5 hours", or "tomorrow" when the time isn't known. */
export function untilReset(resetsAt: string | null): string {
  if (!resetsAt) return 'tomorrow'
  const minutes = Math.max(1, Math.ceil((new Date(resetsAt).getTime() - Date.now()) / 60_000))
  if (minutes < 60) return `in ${minutes} minute${minutes === 1 ? '' : 's'}`
  const hours = Math.round(minutes / 60)
  return `in about ${hours} hour${hours === 1 ? '' : 's'}`
}

/**
 * Under a Generate button: nothing while plenty are left, a quiet count near the end,
 * and a clear notice (not an error) once the day's images are used up.
 */
export function ImageAllowanceNote({ allowance, photosHint = true, tone = 'light' }: {
  allowance: ImageAllowanceState | null
  photosHint?: boolean
  tone?: 'light' | 'dark'
}) {
  const dark = tone === 'dark'
  if (!allowance || allowance.left === null) return null
  if (allowance.left === 0) {
    return (
      <div role="status" className={`mt-2 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs ${
        dark ? 'border-amber-500/30 bg-amber-500/10 text-amber-200' : 'border-amber-200 bg-amber-50 text-amber-900'
      }`}>
        <Clock size={14} className={`mt-px shrink-0 ${dark ? 'text-amber-300' : 'text-amber-600'}`} aria-hidden />
        <p className="leading-relaxed">
          <span className="font-semibold">You&rsquo;ve used today&rsquo;s {allowance.limit} AI images.</span>{' '}
          You can generate more {untilReset(allowance.resetsAt)}.
          {photosHint && ' Photos still work in the meantime.'}
        </p>
      </div>
    )
  }
  if (allowance.left <= SHOW_COUNT_AT) {
    return (
      <p className={`mt-1.5 text-xs ${dark ? 'text-slate-400' : 'text-gray-500'}`}>
        {allowance.left} of {allowance.limit} AI images left today
      </p>
    )
  }
  return null
}
