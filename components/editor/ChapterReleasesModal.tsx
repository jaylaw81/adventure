'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { X, CalendarClock, Lock, AlertCircle } from 'lucide-react'

interface ChapterRow {
  id: string
  title: string
  orderIndex: number
  releaseStatus: 'released' | 'scheduled' | 'unreleased'
  releaseDate: string | null
  isPaid: boolean
  priceCents: number | null
  sales: number
}

interface SellingData {
  chapters: ChapterRow[]
  firstChapterId: string | null
  storyPriceCents: number | null
  storySales: number
  isPublic: boolean
  canSell: boolean
  payoutsReady: boolean
  feePercent: number
  minCents: number
  maxCents: number
}

/** Fields the chapter bar shows as badges, passed back after a save. */
export interface ChapterReleaseState {
  id: string
  releaseStatus: string
  releaseAt: string | null
  isPaid: boolean
  priceCents: number | null
}

interface Props {
  adventureId: string
  onClose: () => void
  onSaved: (chapters: ChapterReleaseState[]) => void
}

const toDollars = (c: number | null) => (c ? (c / 100).toFixed(2) : '')
const toCents = (s: string): number | null => {
  const t = s.trim().replace(/^\$/, '')
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) ? Math.round(n * 100) : NaN
}

function tomorrow(): string {
  const d = new Date(Date.now() + 86_400_000)
  return d.toISOString().slice(0, 10)
}

/** Writer's panel for when each chapter comes out and which chapters readers pay for. */
export default function ChapterReleasesModal({ adventureId, onClose, onSaved }: Props) {
  const [data, setData] = useState<SellingData | null>(null)
  const [rows, setRows] = useState<(ChapterRow & { priceText: string })[]>([])
  const [storyPriceText, setStoryPriceText] = useState('')
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [savedNote, setSavedNote] = useState('')

  const apply = (d: SellingData) => {
    setData(d)
    setRows(d.chapters.map(c => ({ ...c, priceText: toDollars(c.priceCents) })))
    setStoryPriceText(toDollars(d.storyPriceCents))
  }

  useEffect(() => {
    fetch(`/api/adventures/${adventureId}/selling`)
      .then(async r => {
        if (!r.ok) throw new Error('Could not load chapters')
        apply(await r.json())
      })
      .catch(e => setLoadError(e.message))
  }, [adventureId])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  const update = (id: string, patch: Partial<ChapterRow & { priceText: string }>) => {
    setRows(prev => prev.map(r => (r.id === id ? { ...r, ...patch } : r)))
    setSavedNote('')
  }

  const save = async () => {
    if (!data) return
    setError('')
    setSavedNote('')
    const storyPriceCents = toCents(storyPriceText)
    if (Number.isNaN(storyPriceCents)) return setError('Enter the story price as a number, like 4.99.')
    const chapters = []
    for (const r of rows) {
      if (r.id === data.firstChapterId) {
        // The first chapter is always out and free (e.g. after the old first chapter was deleted).
        chapters.push({ id: r.id, isPaid: false, releaseStatus: 'released' as const, releaseDate: null })
        continue
      }
      const priceCents = r.isPaid ? toCents(r.priceText) : null
      if (Number.isNaN(priceCents)) return setError(`Enter the price for "${r.title}" as a number, like 1.99.`)
      chapters.push({
        id: r.id,
        isPaid: r.isPaid,
        priceCents: r.isPaid ? priceCents : r.priceCents, // keep a hidden price if paid is switched off
        releaseStatus: r.releaseStatus,
        releaseDate: r.releaseStatus === 'scheduled' ? r.releaseDate : null,
      })
    }
    const releasing = rows.filter(r => r.releaseStatus === 'released' && data.chapters.find(c => c.id === r.id)?.releaseStatus !== 'released')

    setSaving(true)
    try {
      const res = await fetch(`/api/adventures/${adventureId}/selling`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storyPriceCents, chapters }),
      })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Could not save')
      apply(d)
      onSaved(
        (d as SellingData).chapters.map(c => ({
          id: c.id,
          releaseStatus: c.releaseStatus,
          releaseAt: c.releaseDate,
          isPaid: c.isPaid,
          priceCents: c.priceCents,
        })),
      )
      setSavedNote(
        releasing.length && d.isPublic
          ? `Saved. Your followers and readers with alerts are being told about ${releasing.length === 1 ? `"${releasing[0].title}"` : `${releasing.length} new chapters`}.`
          : 'Saved.',
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setSaving(false)
    }
  }

  const anyPaid = rows.some(r => r.isPaid)
  const inputCls = 'px-2.5 py-1.5 rounded-lg text-sm text-white placeholder-slate-500 border focus:outline-none focus:ring-2 focus:ring-teal-400'
  const inputStyle = { background: 'rgba(255,255,255,0.06)', borderColor: 'rgba(255,255,255,0.12)' }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 backdrop-blur-sm" style={{ backgroundColor: 'rgba(13,12,26,0.75)' }} onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="releases-title"
        className="relative w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl shadow-2xl overflow-hidden"
        style={{ background: 'linear-gradient(160deg, #1e1b3a 0%, #0f172a 100%)' }}
      >
        <div className="flex items-start justify-between px-6 pt-6 pb-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-teal-500/15 text-teal-300">
              <CalendarClock size={16} />
            </div>
            <div>
              <h2 id="releases-title" className="text-base font-bold text-white">Releases &amp; pricing</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Release chapters one at a time and choose which ones readers pay for.
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-500 hover:text-white hover:bg-white/10 transition-colors" aria-label="Close">
            <X size={15} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {loadError && <p className="text-sm text-red-400">{loadError}</p>}
          {!data && !loadError && <p className="text-sm text-slate-400">Loading…</p>}

          {data && (
            <>
              {!data.canSell && (
                <div className="flex gap-3 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
                  <Lock size={16} className="shrink-0 mt-0.5 text-amber-300" />
                  <p>
                    Selling chapters is part of the Monthly and Yearly plans. You can still schedule releases.{' '}
                    <Link href="/pricing" className="font-semibold underline">See plans</Link>
                  </p>
                </div>
              )}
              {data.canSell && !data.payoutsReady && (
                <div className="flex gap-3 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
                  <AlertCircle size={16} className="shrink-0 mt-0.5 text-amber-300" />
                  <p>
                    Set up payouts before you sell, or readers will see paid chapters they can&apos;t buy.{' '}
                    <Link href="/profile?tab=earnings" className="font-semibold underline">Set up payouts</Link>
                  </p>
                </div>
              )}

              {data.canSell && (
                <div className="rounded-xl border border-white/10 px-4 py-4" style={{ background: 'rgba(255,255,255,0.03)' }}>
                  <label htmlFor="story-price" className="block text-xs font-semibold text-slate-300 uppercase tracking-wide mb-1">
                    Whole-story price
                  </label>
                  <p className="text-xs text-slate-400 mb-3">
                    One purchase unlocks every paid chapter, including ones you release later. Leave empty to sell chapters only one at a time.
                  </p>
                  <div className="flex items-center gap-3">
                    <span className="text-slate-400 text-sm">$</span>
                    <input
                      id="story-price"
                      inputMode="decimal"
                      value={storyPriceText}
                      onChange={e => { setStoryPriceText(e.target.value); setSavedNote('') }}
                      placeholder="4.99"
                      className={`${inputCls} w-28`}
                      style={inputStyle}
                    />
                    {data.storySales > 0 && <span className="text-xs text-teal-300">{data.storySales} sold</span>}
                  </div>
                </div>
              )}

              {rows.length === 0 ? (
                <p className="text-sm text-slate-400">Add chapters from the chapter bar first.</p>
              ) : (
                <ol className="space-y-2">
                  {rows.map((r, i) => {
                    const isFirst = r.id === data.firstChapterId
                    return (
                      <li key={r.id} className="rounded-xl border border-white/10 px-4 py-3" style={{ background: 'rgba(255,255,255,0.03)' }}>
                        <div className="flex items-center gap-2 mb-2">
                          <span className="text-xs font-bold text-teal-400">{i + 1}</span>
                          <span className="text-sm font-semibold text-white truncate">{r.title}</span>
                          {r.sales > 0 && <span className="ml-auto text-xs text-teal-300 shrink-0">{r.sales} sold</span>}
                        </div>
                        {isFirst ? (
                          <p className="text-xs text-slate-400">Always released and free, so readers can start your story.</p>
                        ) : (
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                            <label className="flex items-center gap-2 text-xs text-slate-300">
                              <span className="sr-only">Release for {r.title}</span>
                              <select
                                value={r.releaseStatus}
                                onChange={e => update(r.id, {
                                  releaseStatus: e.target.value as ChapterRow['releaseStatus'],
                                  releaseDate: e.target.value === 'scheduled' ? r.releaseDate ?? tomorrow() : r.releaseDate,
                                })}
                                className={inputCls}
                                style={inputStyle}
                              >
                                <option value="released">Released</option>
                                <option value="scheduled">Release on a date</option>
                                <option value="unreleased">Not released</option>
                              </select>
                            </label>
                            {r.releaseStatus === 'scheduled' && (
                              <label className="flex items-center gap-2 text-xs text-slate-300">
                                <span className="sr-only">Release date for {r.title}</span>
                                <input
                                  type="date"
                                  min={new Date().toISOString().slice(0, 10)}
                                  value={r.releaseDate ?? ''}
                                  onChange={e => update(r.id, { releaseDate: e.target.value })}
                                  className={inputCls}
                                  style={{ ...inputStyle, colorScheme: 'dark' }}
                                />
                              </label>
                            )}
                            {(data.canSell || r.isPaid) && (
                              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={r.isPaid}
                                  onChange={e => update(r.id, { isPaid: e.target.checked })}
                                  className="accent-teal-500"
                                />
                                Paid chapter
                              </label>
                            )}
                            {r.isPaid && (
                              <label className="flex items-center gap-1.5 text-xs text-slate-300">
                                <span>Single price $</span>
                                <input
                                  inputMode="decimal"
                                  value={r.priceText}
                                  onChange={e => update(r.id, { priceText: e.target.value })}
                                  placeholder={data.storyPriceCents || storyPriceText ? 'optional' : '1.99'}
                                  aria-label={`Price for ${r.title} on its own`}
                                  className={`${inputCls} w-24`}
                                  style={inputStyle}
                                />
                              </label>
                            )}
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ol>
              )}

              <div className="text-xs text-slate-400 space-y-1.5">
                <p>
                  Scheduled chapters come out at 9am Eastern on their date.{' '}
                  {data.isPublic
                    ? 'When a chapter is released, your followers and readers who asked for alerts get a notification and an email.'
                    : 'Once your story is published, releasing a chapter notifies your followers and readers who asked for alerts.'}
                </p>
                {(data.canSell || anyPaid) && (
                  <p>
                    Prices run from ${(data.minCents / 100).toFixed(2)} to ${(data.maxCents / 100).toFixed(2)}. StoryQuestor keeps {data.feePercent}%,
                    and Stripe&apos;s card fee (about 2.9% + 30¢) comes out of your share. Readers who already bought keep their chapters.
                  </p>
                )}
              </div>
            </>
          )}
        </div>

        <div className="flex items-center gap-3 px-6 py-4 border-t border-white/10">
          <div className="flex-1 min-w-0 text-sm" aria-live="polite">
            {error && <p className="text-red-400">{error}</p>}
            {savedNote && <p className="text-teal-300">{savedNote}</p>}
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl border text-sm text-slate-300 hover:bg-white/5 hover:text-white transition-colors"
            style={{ borderColor: 'rgba(255,255,255,0.12)' }}
          >
            Close
          </button>
          <button
            onClick={save}
            disabled={!data || saving}
            className="px-5 py-2 rounded-xl text-sm font-semibold text-gray-900 bg-teal-400 hover:bg-teal-300 disabled:opacity-40 transition-colors"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  )
}
