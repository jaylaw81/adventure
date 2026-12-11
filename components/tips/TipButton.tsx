'use client'

import { useEffect, useState } from 'react'
import { Heart, Loader2, X, Check } from 'lucide-react'
import { formatCents } from '@/lib/pricing'

interface Props {
  username: string
  displayName: string
  adventureId?: string
  presets: number[]      // cents
  minCents: number
  maxCents: number
  messageMax: number
  variant?: 'solid' | 'ghost'
}

export default function TipButton({
  username,
  displayName,
  adventureId,
  presets,
  minCents,
  maxCents,
  messageMax,
  variant = 'solid',
}: Props) {
  const [open, setOpen] = useState(false)
  const [amountCents, setAmountCents] = useState<number>(presets[1] ?? presets[0] ?? minCents)
  const [customDollars, setCustomDollars] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [thanks, setThanks] = useState(false)

  // Show a thank-you when Stripe sends the reader back with ?tipped=1, then tidy the URL.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    if (params.get('tipped') === '1') {
      setThanks(true)
      params.delete('tipped')
      const qs = params.toString()
      window.history.replaceState({}, '', window.location.pathname + (qs ? `?${qs}` : ''))
      const t = setTimeout(() => setThanks(false), 6000)
      return () => clearTimeout(t)
    }
    if (params.get('tip') === 'canceled') {
      params.delete('tip')
      const qs = params.toString()
      window.history.replaceState({}, '', window.location.pathname + (qs ? `?${qs}` : ''))
    }
  }, [])

  const label = displayName || `@${username}`

  function selectPreset(cents: number) {
    setAmountCents(cents)
    setCustomDollars('')
    setError(null)
  }

  function onCustomChange(v: string) {
    // allow digits and a single decimal with up to 2 places
    const cleaned = v.replace(/[^0-9.]/g, '')
    setCustomDollars(cleaned)
    const dollars = parseFloat(cleaned)
    if (Number.isFinite(dollars)) setAmountCents(Math.round(dollars * 100))
    setError(null)
  }

  async function submit() {
    setError(null)
    if (!Number.isFinite(amountCents) || amountCents < minCents) {
      setError(`Minimum tip is ${formatCents(minCents)}.`)
      return
    }
    if (amountCents > maxCents) {
      setError(`Maximum tip is ${formatCents(maxCents)}.`)
      return
    }
    setLoading(true)
    try {
      const res = await fetch('/api/tips/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, adventureId, amountCents, message: message.trim() || undefined }),
      })
      const data = await res.json()
      if (res.ok && data.url) {
        window.location.href = data.url
        return
      }
      setError(data.error || 'Something went wrong. Please try again.')
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const triggerClass =
    variant === 'ghost'
      ? 'inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold text-white bg-white/10 border border-white/30 hover:bg-white/20 transition-colors'
      : 'inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-semibold text-white transition-all hover:brightness-110'

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={triggerClass}
        style={variant === 'solid' ? { background: 'linear-gradient(135deg, #7c3aed, #f59e0b)' } : undefined}
        aria-haspopup="dialog"
      >
        <Heart size={variant === 'ghost' ? 12 : 15} className={variant === 'ghost' ? '' : 'fill-white/90'} />
        {variant === 'ghost' ? 'Tip' : 'Leave a tip'}
      </button>

      {thanks && (
        <div
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold text-white shadow-xl"
          style={{ background: 'linear-gradient(135deg, #16b981, #0f9d6b)' }}
          role="status"
        >
          <Check size={16} /> Thank you for supporting {label}!
        </div>
      )}

      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Tip ${label}`}
        >
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !loading && setOpen(false)} />

          <div
            className="relative w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl overflow-hidden shadow-2xl"
            style={{ background: '#ffffff' }}
          >
            {/* Header */}
            <div className="relative px-6 pt-6 pb-5 text-white overflow-hidden"
              style={{ background: 'linear-gradient(135deg, #3d0d7e 0%, #1e1040 55%, #0f172a 100%)' }}>
              <div className="absolute top-0 left-0 right-0 h-px"
                style={{ background: 'linear-gradient(90deg, transparent, #a78bfa88, #f59e0b55, #a78bfa88, transparent)' }} />
              <button
                onClick={() => !loading && setOpen(false)}
                className="absolute top-4 right-4 text-white/60 hover:text-white transition-colors"
                aria-label="Close"
              >
                <X size={18} />
              </button>
              <div className="flex items-center gap-2 mb-1">
                <Heart size={18} className="fill-amber-300 text-amber-300" />
                <h2 className="text-lg font-extrabold">Leave a tip</h2>
              </div>
              <p className="text-sm text-violet-200/80">
                Show {label} some love. 100% goes to them, minus a small platform &amp; processing fee.
              </p>
            </div>

            {/* Body */}
            <div className="px-6 py-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
                {presets.map(cents => {
                  const active = amountCents === cents && customDollars === ''
                  return (
                    <button
                      key={cents}
                      type="button"
                      onClick={() => selectPreset(cents)}
                      className={`py-2.5 rounded-xl text-sm font-bold transition-all border ${
                        active
                          ? 'text-white border-transparent'
                          : 'text-violet-700 border-violet-200 bg-violet-50 hover:bg-violet-100'
                      }`}
                      style={active ? { background: 'linear-gradient(135deg, #7c3aed, #6d28d9)' } : undefined}
                    >
                      {formatCents(cents)}
                    </button>
                  )
                })}
              </div>

              <label className="block text-xs font-semibold text-gray-500 mb-1.5">Or enter an amount</label>
              <div className="relative mb-4">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 font-semibold">$</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={customDollars}
                  onChange={e => onCustomChange(e.target.value)}
                  placeholder="Custom"
                  className="w-full pl-7 pr-3 py-2.5 rounded-xl border border-gray-200 focus:border-violet-400 focus:ring-2 focus:ring-violet-100 outline-none text-sm font-semibold text-gray-800"
                />
              </div>

              <label className="block text-xs font-semibold text-gray-500 mb-1.5">
                Add a note <span className="font-normal text-gray-400">(optional)</span>
              </label>
              <textarea
                value={message}
                onChange={e => setMessage(e.target.value.slice(0, messageMax))}
                rows={2}
                placeholder={`Loved this story…`}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 focus:border-violet-400 focus:ring-2 focus:ring-violet-100 outline-none text-sm text-gray-800 resize-none mb-1"
              />
              <p className="text-[11px] text-gray-400 text-right mb-4">{message.length}/{messageMax}</p>

              {error && <p className="text-sm text-red-600 mb-3">{error}</p>}

              <button
                type="button"
                onClick={submit}
                disabled={loading}
                className="w-full py-3 rounded-xl text-white font-bold transition-all hover:brightness-110 disabled:opacity-60 flex items-center justify-center gap-2"
                style={{ background: 'linear-gradient(135deg, #7c3aed, #f59e0b)' }}
              >
                {loading ? <Loader2 size={18} className="animate-spin" /> : <Heart size={16} className="fill-white" />}
                {loading ? 'Redirecting…' : `Tip ${formatCents(amountCents || 0)}`}
              </button>
              <p className="text-[11px] text-gray-400 text-center mt-3">
                Secure checkout by Stripe. You don&apos;t need a StoryQuestor account to tip.
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
