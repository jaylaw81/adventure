'use client'

import { useId, useState } from 'react'
import { ImagePlus, Loader2, Search, X } from 'lucide-react'
import type { Orientation, UnsplashPhoto } from '@/lib/unsplash'
import { UNSPLASH_HOME } from '@/lib/imageCredit'

interface Props {
  orientation: Orientation
  initialQuery?: string
  disabled?: boolean
  onSelect: (photo: UnsplashPhoto) => void
}

/** A button that opens an inline Unsplash search. Searches only on submit: the site shares one hourly limit. */
export default function UnsplashPicker({ orientation, initialQuery = '', disabled, onSelect }: Props) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [photos, setPhotos] = useState<UnsplashPhoto[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function search() {
    if (!query.trim() || loading) return
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/unsplash/search?${new URLSearchParams({ q: query, orientation })}`)
      const data = await res.json().catch(() => ({})) as { photos?: UnsplashPhoto[]; error?: string }
      if (res.ok) setPhotos(data.photos ?? [])
      else setError(data.error ?? 'Photo search failed. Try again.')
    } catch {
      setError('Photo search failed. Try again.')
    } finally {
      setLoading(false)
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => { setQuery(q => q || initialQuery.slice(0, 80)); setOpen(true) }}
        disabled={disabled}
        className="w-full flex items-center justify-center gap-2 py-2.5 border-2 border-dashed border-gray-200 rounded-lg text-sm text-gray-500 hover:border-sky-400 hover:text-sky-700 hover:bg-sky-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <ImagePlus size={14} />
        Search Unsplash photos
      </button>
    )
  }

  return (
    <div className="rounded-lg border border-gray-200 p-2.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium text-gray-600">Search Unsplash photos</label>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close photo search" className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700">
          <X size={14} />
        </button>
      </div>
      <div className="flex gap-1.5">
        <input
          id={id}
          type="search"
          autoFocus
          value={query}
          maxLength={80}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); search() } }}
          placeholder="e.g. misty forest"
          className="min-w-0 flex-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-sm text-gray-800 outline-none focus:ring-1 focus:ring-amber-500"
        />
        <button
          type="button"
          onClick={search}
          disabled={loading || !query.trim()}
          aria-label="Search"
          className="shrink-0 rounded-lg bg-gray-800 px-3 text-white hover:bg-gray-700 disabled:opacity-50"
        >
          {loading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
        </button>
      </div>

      <div aria-live="polite">
        {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
        {!error && photos?.length === 0 && <p className="mt-2 text-xs text-gray-500">No photos found. Try a simpler search.</p>}
      </div>

      {!error && photos && photos.length > 0 && (
        <>
          <ul className="mt-2 grid max-h-80 grid-cols-2 gap-2 overflow-y-auto">
            {photos.map(p => (
              <li key={p.id} className="min-w-0">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => { onSelect(p); setOpen(false) }}
                  className="block w-full overflow-hidden rounded-md outline-offset-2 hover:opacity-85 focus-visible:outline-2 focus-visible:outline-amber-500 disabled:opacity-50"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={p.thumb}
                    alt={p.alt || `Photo by ${p.authorName}`}
                    loading="lazy"
                    className={`w-full object-cover ${orientation === 'portrait' ? 'aspect-[3/4]' : orientation === 'squarish' ? 'aspect-square' : 'aspect-video'}`}
                  />
                </button>
                <a href={p.authorUrl} target="_blank" rel="noopener noreferrer" className="mt-0.5 block truncate text-[10px] text-gray-500 hover:underline">{p.authorName}</a>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-gray-500">
            Photos from <a href={UNSPLASH_HOME} target="_blank" rel="noopener noreferrer" className="underline">Unsplash</a>. The photographer is credited in your story.
          </p>
        </>
      )}
    </div>
  )
}
