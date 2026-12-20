'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  Wallet, Heart, ExternalLink, Loader2, Check, Clock, AlertCircle, Users, Coins, Lock,
} from 'lucide-react'
import { formatCents } from '@/lib/pricing'

interface RecentTip {
  id: string
  amountCents: number
  netCents: number
  message: string | null
  createdAt: string
  paidAt: string | null
  fromUsername: string | null
  fromDisplayName: string | null
  storyTitle: string | null
  storySlug: string | null
}

interface StatusData {
  connected: boolean
  detailsSubmitted: boolean
  payoutsEnabled: boolean
  tipsEnabled: boolean
  platformFeePercent: number
  dashboardUrl: string | null
  summary: {
    lifetimeGrossCents: number
    lifetimeNetCents: number
    tipCount: number
    supporterCount: number
  }
  recentTips: RecentTip[]
  salesFeePercent: number
  salesSummary: { lifetimeGrossCents: number; lifetimeNetCents: number; saleCount: number; buyerCount: number }
  recentSales: {
    id: string
    scope: string
    amountCents: number
    netCents: number
    paidAt: string | null
    storyTitle: string | null
    chapterTitle: string | null
  }[]
}

export default function CreatorPayoutCard() {
  const [data, setData] = useState<StatusData | null>(null)
  const [loading, setLoading] = useState(true)
  const [starting, setStarting] = useState(false)
  const [savingToggle, setSavingToggle] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/tips/connect/status')
      if (!res.ok) throw new Error()
      setData(await res.json())
    } catch {
      setError('Could not load your earnings. Please refresh.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  async function startOnboarding() {
    setStarting(true)
    setError(null)
    try {
      const res = await fetch('/api/tips/connect', { method: 'POST' })
      const d = await res.json()
      if (res.ok && d.url) { window.location.href = d.url; return }
      setError(d.error || 'Could not start payout setup.')
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setStarting(false)
    }
  }

  async function toggleTips(next: boolean) {
    if (!data) return
    setSavingToggle(true)
    setData({ ...data, tipsEnabled: next })
    try {
      const res = await fetch('/api/tips/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipsEnabled: next }),
      })
      if (!res.ok) throw new Error()
    } catch {
      setData({ ...data, tipsEnabled: !next }) // revert
      setError('Could not update tip settings.')
    } finally {
      setSavingToggle(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-gray-500 py-8 justify-center">
        <Loader2 size={18} className="animate-spin" /> Loading your earnings…
      </div>
    )
  }

  if (!data) {
    return <p className="text-sm text-red-600 py-6">{error || 'Could not load your earnings.'}</p>
  }

  const { summary } = data

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
          <Heart size={18} className="text-violet-500 fill-violet-500" /> Tips &amp; earnings
        </h2>
        <p className="text-sm text-gray-500 mt-1">
          Readers can tip you and buy your paid chapters. Payouts go straight to your bank through Stripe.
          StoryQuestor keeps a {data.platformFeePercent}% fee on tips and {data.salesFeePercent}% on chapter sales.
        </p>
      </div>

      {error && (
        <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
          <AlertCircle size={15} /> {error}
        </div>
      )}

      {/* Payout status */}
      {!data.payoutsEnabled ? (
        <div className="rounded-xl border border-violet-100 bg-violet-50/60 p-5">
          <div className="flex items-start gap-3">
            <div className="shrink-0 w-10 h-10 rounded-full flex items-center justify-center text-white"
              style={{ background: 'linear-gradient(135deg, #7c3aed, #f59e0b)' }}>
              <Wallet size={18} />
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-gray-800">
                {data.connected && data.detailsSubmitted ? 'Verification in progress' : 'Set up payouts to receive tips'}
              </p>
              <p className="text-sm text-gray-500 mt-0.5">
                {data.connected && data.detailsSubmitted
                  ? 'Stripe is reviewing your details. This usually takes just a few minutes — check back shortly.'
                  : 'Connect a bank account with Stripe so readers can tip you and buy your paid chapters. It only takes a minute.'}
              </p>
              <button
                onClick={startOnboarding}
                disabled={starting}
                className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-semibold transition-all hover:brightness-110 disabled:opacity-60"
                style={{ background: 'linear-gradient(135deg, #7c3aed, #6d28d9)' }}
              >
                {starting ? <Loader2 size={15} className="animate-spin" /> : <Wallet size={15} />}
                {data.connected ? 'Continue payout setup' : 'Set up payouts'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-green-100 bg-green-50/60 p-4 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 text-green-700 font-semibold text-sm">
            <span className="w-6 h-6 rounded-full bg-green-500 text-white flex items-center justify-center"><Check size={14} /></span>
            Payouts active
          </div>
          {data.dashboardUrl && (
            <a href={data.dashboardUrl} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-violet-600 hover:text-violet-800">
              Stripe payout dashboard <ExternalLink size={13} />
            </a>
          )}
        </div>
      )}

      {/* Totals */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Stat icon={Coins} label="Earned (net)" value={formatCents(summary.lifetimeNetCents)} />
        <Stat icon={Heart} label="Tips" value={summary.tipCount.toLocaleString()} />
        <Stat icon={Users} label="Supporters" value={summary.supporterCount.toLocaleString()} />
        <Stat icon={Wallet} label="Gross" value={formatCents(summary.lifetimeGrossCents)} />
      </div>

      {/* Visibility toggle */}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-gray-100 p-4">
        <div>
          <p className="font-semibold text-gray-800 text-sm">Show the tip button</p>
          <p className="text-xs text-gray-500 mt-0.5">
            When on, a “Leave a tip” button appears on your profile and public stories{data.payoutsEnabled ? '' : ' (once payouts are active)'}.
          </p>
        </div>
        <button
          role="switch"
          aria-checked={data.tipsEnabled}
          disabled={savingToggle}
          onClick={() => toggleTips(!data.tipsEnabled)}
          className={`relative shrink-0 w-11 h-6 rounded-full transition-colors disabled:opacity-60 ${data.tipsEnabled ? 'bg-violet-600' : 'bg-gray-300'}`}
        >
          <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${data.tipsEnabled ? 'translate-x-5' : ''}`} />
        </button>
      </div>

      {/* Chapter sales */}
      <div>
        <h3 className="text-sm font-semibold text-gray-700 mb-2 flex items-center gap-1.5">
          <Lock size={13} className="text-violet-500" /> Chapter sales
        </h3>
        {data.salesSummary.saleCount === 0 ? (
          <p className="text-sm text-gray-400 py-6 px-4 text-center border border-dashed border-gray-200 rounded-xl">
            No chapter sales yet. On Monthly or Yearly, open a story&apos;s chapter bar in the editor and choose
            Releases &amp; pricing to sell chapters.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-3 mb-3">
              <Stat icon={Coins} label="Earned (net)" value={formatCents(data.salesSummary.lifetimeNetCents)} />
              <Stat icon={Lock} label="Sales" value={data.salesSummary.saleCount.toLocaleString()} />
              <Stat icon={Users} label="Readers" value={data.salesSummary.buyerCount.toLocaleString()} />
            </div>
            <ul className="divide-y divide-gray-100 border border-gray-100 rounded-xl overflow-hidden">
              {data.recentSales.map(sale => (
                <li key={sale.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-gray-800 truncate">
                      <span className="font-semibold">{sale.storyTitle ?? 'Deleted story'}</span>
                      <span className="text-gray-500"> · {sale.scope === 'story' ? 'Whole story' : sale.chapterTitle ?? 'Chapter'}</span>
                    </p>
                    {sale.paidAt && (
                      <p className="text-xs text-gray-400 mt-0.5 flex items-center gap-1">
                        <Clock size={11} /> {formatDate(sale.paidAt)}
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-bold text-gray-800">{formatCents(sale.netCents)}</p>
                    <p className="text-[11px] text-gray-400">of {formatCents(sale.amountCents)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {/* Recent tips */}
      <div>
        <h3 className="text-sm font-semibold text-gray-700 mb-2">Recent tips</h3>
        {data.recentTips.length === 0 ? (
          <p className="text-sm text-gray-400 py-6 text-center border border-dashed border-gray-200 rounded-xl">
            No tips yet. Share your stories to start earning.
          </p>
        ) : (
          <ul className="divide-y divide-gray-100 border border-gray-100 rounded-xl overflow-hidden">
            {data.recentTips.map(t => (
              <li key={t.id} className="flex items-start gap-3 px-4 py-3">
                <div className="shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-violet-600 bg-violet-50 mt-0.5">
                  <Heart size={14} className="fill-violet-500 text-violet-500" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-gray-800">
                    <span className="font-semibold">
                      {t.fromDisplayName || (t.fromUsername ? `@${t.fromUsername}` : 'A reader')}
                    </span>
                    {t.storyTitle && <span className="text-gray-500"> · {t.storyTitle}</span>}
                  </p>
                  {t.message && <p className="text-sm text-gray-500 mt-0.5 break-words">“{t.message}”</p>}
                  <p className="text-xs text-gray-400 mt-0.5 flex items-center gap-1">
                    <Clock size={11} /> {formatDate(t.paidAt || t.createdAt)}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-bold text-gray-800">{formatCents(t.netCents)}</p>
                  <p className="text-[11px] text-gray-400">of {formatCents(t.amountCents)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function Stat({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-gray-100 p-3">
      <div className="flex items-center gap-1.5 text-gray-400 mb-1">
        <Icon size={13} />
        <span className="text-[11px] font-semibold uppercase tracking-wide">{label}</span>
      </div>
      <p className="text-lg font-extrabold text-gray-800 tabular-nums">{value}</p>
    </div>
  )
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}
