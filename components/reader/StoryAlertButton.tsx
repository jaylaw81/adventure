'use client'

import { useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Bell, BellRing } from 'lucide-react'

interface Props {
  adventureId: string
  /** Server already knows; skips the initial fetch. */
  initialSubscribed?: boolean
  dark?: boolean
}

/** "Notify me of new chapters" toggle. Signed-out readers are sent to sign in and brought back. */
export default function StoryAlertButton({ adventureId, initialSubscribed, dark }: Props) {
  const pathname = usePathname()
  const router = useRouter()
  const [subscribed, setSubscribed] = useState<boolean | null>(initialSubscribed ?? null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (initialSubscribed !== undefined) return
    fetch(`/api/adventures/${adventureId}/alerts`)
      .then(r => r.json())
      .then(d => setSubscribed(!!d?.subscribed))
      .catch(() => setSubscribed(false))
  }, [adventureId, initialSubscribed])

  const toggle = async () => {
    setBusy(true)
    try {
      const res = await fetch(`/api/adventures/${adventureId}/alerts`, { method: subscribed ? 'DELETE' : 'POST' })
      if (res.status === 401) {
        router.push(`/sign-in?callbackUrl=${encodeURIComponent(pathname)}`)
        return
      }
      const d = await res.json()
      if (res.ok) setSubscribed(!!d.subscribed)
    } finally {
      setBusy(false)
    }
  }

  const base = 'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors disabled:opacity-60'
  const style = subscribed
    ? dark
      ? 'bg-white/10 text-white/80 border border-white/20 hover:bg-white/15'
      : 'bg-violet-50 text-violet-700 border border-violet-200 hover:bg-violet-100'
    : dark
      ? 'bg-violet-600 text-white hover:bg-violet-500'
      : 'bg-violet-600 text-white hover:bg-violet-700'

  return (
    <button onClick={toggle} disabled={busy || subscribed === null} className={`${base} ${style}`} aria-pressed={!!subscribed}>
      {subscribed ? <BellRing size={15} /> : <Bell size={15} />}
      {subscribed ? "You'll hear about new chapters" : 'Notify me of new chapters'}
    </button>
  )
}
