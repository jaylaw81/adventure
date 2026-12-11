'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { CheckCircle2, Loader2 } from 'lucide-react'

const POLL_MS = 2000
const GIVE_UP_AFTER = 30 // polls, about a minute

// Landing page after a school checkout. Stripe's webhook creates the organization a few seconds
// after payment, so wait for it, refresh the session's tier, then open the dashboard.
export default function OrgWelcomePage() {
  const router = useRouter()
  const { update } = useSession()
  const [state, setState] = useState<'waiting' | 'ready' | 'slow'>('waiting')

  useEffect(() => {
    let tries = 0
    let stopped = false
    const check = async () => {
      if (stopped) return
      tries++
      try {
        const res = await fetch('/api/org/checkout', { cache: 'no-store' })
        const data = await res.json()
        if (data.ready) {
          setState('ready')
          await update({})
          router.push('/org')
          return
        }
      } catch {}
      if (tries >= GIVE_UP_AFTER) { setState('slow'); return }
      setTimeout(check, POLL_MS)
    }
    check()
    return () => { stopped = true }
  }, [router, update])

  return (
    <div className="mx-auto max-w-md px-6 py-24 text-center">
      {state === 'slow' ? (
        <>
          <h1 className="text-2xl font-bold text-gray-900">Payment received</h1>
          <p className="mt-3 text-base text-gray-600">
            Your organization is taking longer than usual to set up. Refresh this page in a minute, or email{' '}
            <a href="mailto:contact@storyquestor.com" className="font-semibold text-violet-700 underline">contact@storyquestor.com</a>{' '}
            and we&apos;ll sort it out.
          </p>
          <Link href="/org" className="mt-6 inline-block font-semibold text-violet-700 underline">Go to your organization</Link>
        </>
      ) : (
        <>
          {state === 'ready'
            ? <CheckCircle2 size={40} className="mx-auto text-green-600" aria-hidden />
            : <Loader2 size={36} className="mx-auto animate-spin text-violet-600" aria-hidden />}
          <h1 className="mt-5 text-2xl font-bold text-gray-900">
            {state === 'ready' ? 'Your organization is ready' : 'Setting up your organization'}
          </h1>
          <p className="mt-3 text-base text-gray-600" role="status">
            {state === 'ready' ? 'Opening your dashboard…' : 'This usually takes a few seconds.'}
          </p>
        </>
      )}
    </div>
  )
}
