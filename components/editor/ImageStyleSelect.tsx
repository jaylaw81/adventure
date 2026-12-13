'use client'

import { useId } from 'react'
import { IMAGE_STYLES, getImageStyle } from '@/lib/imageStyles'

interface Props {
  value: string | null
  onChange: (style: string | null) => void
  disabled?: boolean
  tone?: 'light' | 'dark'
  hint?: string
}

/** Saves the story's art style so later images, and ones made automatically, match. */
export function saveImageStyle(adventureId: string, style: string | null) {
  return fetch(`/api/adventures/${adventureId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageStyle: style }),
  }).catch(() => {}) // each generate request also carries the style, so a failed save only loses the default
}

export default function ImageStyleSelect({ value, onChange, disabled, tone = 'light', hint }: Props) {
  const id = useId()
  const dark = tone === 'dark'
  return (
    <div>
      <div className="flex items-center gap-2">
        <label htmlFor={id} className={`shrink-0 text-xs font-medium ${dark ? 'text-slate-400' : 'text-gray-600'}`}>Art style</label>
        <select
          id={id}
          value={value ?? ''}
          onChange={e => onChange(e.target.value || null)}
          disabled={disabled}
          className={`min-w-0 flex-1 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:ring-1 focus:ring-amber-500 disabled:opacity-50 ${
            dark ? 'bg-slate-800 text-slate-200' : 'border border-gray-200 bg-white text-gray-700'
          }`}
        >
          <option value="">Standard</option>
          {IMAGE_STYLES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </div>
      <p className={`mt-1 text-[11px] ${dark ? 'text-slate-400' : 'text-gray-500'}`}>
        {getImageStyle(value)?.description ?? 'Vivid, detailed illustration'}. {hint ?? 'Used for new AI images in this story.'}
      </p>
    </div>
  )
}
