'use client'

import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Check, Loader2 } from 'lucide-react'
import {
  formatCents, isOrgPlanId, enabledOrgPlans, enabledOrgIntervals, orgPrice,
  type OrgPlanId, type OrgInterval, type OrgPricingConfig,
} from '@/lib/orgPlans'

const INK = '#1e0a3c'

export default function OrgPlans({ config }: { config: OrgPricingConfig }) {
  const plans = enabledOrgPlans(config)
  const { data: session, status } = useSession()
  const router = useRouter()
  const params = useSearchParams()

  // Each plan's chosen billing period; plans offering only one period just use it
  const [picked, setPicked] = useState<Partial<Record<OrgPlanId, OrgInterval>>>({})
  const [chosen, setChosen] = useState<OrgPlanId | null>(null)
  const [orgName, setOrgName] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  // Back from sign-up with a plan picked, or back from a canceled checkout
  useEffect(() => {
    const p = params.get('plan')
    if (isOrgPlanId(p) && plans.some(pl => pl.id === p)) {
      setChosen(p)
      const iv = params.get('interval')
      if (iv === 'month' || iv === 'year') setPicked(prev => ({ ...prev, [p]: iv }))
    }
    if (params.get('checkout') === 'canceled') setError('Checkout was canceled. Nothing was charged.')
  }, [params]) // eslint-disable-line react-hooks/exhaustive-deps -- read once from the URL

  const intervalFor = (id: OrgPlanId): OrgInterval => {
    const offered = enabledOrgIntervals(config.plans[id])
    const want = picked[id]
    return want && offered.includes(want) ? want : offered[0]
  }

  function choose(id: OrgPlanId) {
    setError('')
    if (status !== 'authenticated') {
      const back = `/organizations?plan=${id}&interval=${intervalFor(id)}#plans`
      router.push(`/sign-up?callbackUrl=${encodeURIComponent(back)}`)
      return
    }
    setChosen(id)
  }

  async function checkout(e: React.FormEvent) {
    e.preventDefault()
    if (!chosen) return
    setSubmitting(true)
    setError('')
    try {
      const res = await fetch('/api/org/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: chosen, interval: intervalFor(chosen), orgName }),
      })
      const data = await res.json()
      if (!res.ok || !data.url) { setError(data.error ?? 'Could not start checkout.'); return }
      window.location.href = data.url
    } catch {
      setError('Could not start checkout. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div>
      <div className={`grid gap-10 border-t border-gray-200 pt-8 ${plans.length > 1 ? 'md:grid-cols-2 md:gap-0 md:divide-x md:divide-gray-200' : ''}`}>
        {plans.map((plan, i) => {
          const id = plan.id
          const interval = intervalFor(id)
          const price = orgPrice(plan, interval)!
          const perStudent = (interval === 'month' ? price * 12 : price) / plan.studentLimit
          const offered = enabledOrgIntervals(plan)
          return (
            <div key={id} className={plans.length === 1 ? '' : i === 0 ? 'md:pr-10' : 'md:pl-10'}>
              <div className="flex items-baseline justify-between gap-4">
                <h3 className="text-2xl font-extrabold" style={{ color: INK }}>{plan.name}</h3>
                {offered.length > 1 && (
                  <div className="flex rounded-full border border-gray-300 p-0.5 text-sm" role="group" aria-label="Billing period">
                    {(['year', 'month'] as const).map(iv => (
                      <button
                        key={iv}
                        type="button"
                        onClick={() => setPicked(prev => ({ ...prev, [id]: iv }))}
                        aria-pressed={interval === iv}
                        className={`rounded-full px-3 py-1 font-semibold transition-colors ${interval === iv ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900'}`}
                      >
                        {iv === 'year' ? 'Yearly' : 'Monthly'}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <p className="mt-1 text-base text-gray-600">{plan.summary}</p>

              <p className="mt-6">
                <span className="text-5xl font-extrabold tracking-tight" style={{ color: INK }}>{formatCents(price)}</span>
                <span className="ml-1 text-base text-gray-600">/ {interval === 'year' ? 'year' : 'month'}</span>
              </p>
              <p className="mt-2 text-sm text-gray-600">
                About {formatCents(Math.round(perStudent))} per student per year
              </p>

              <ul className="mt-6 space-y-2.5 text-base text-gray-700">
                <li className="flex gap-3"><Check size={18} className="mt-0.5 shrink-0 text-violet-700" aria-hidden />
                  {plan.teacherLimit === 1 ? '1 teacher' : `Up to ${plan.teacherLimit} teachers`}
                </li>
                <li className="flex gap-3"><Check size={18} className="mt-0.5 shrink-0 text-violet-700" aria-hidden />
                  Up to {plan.studentLimit} students
                </li>
                <li className="flex gap-3"><Check size={18} className="mt-0.5 shrink-0 text-violet-700" aria-hidden />
                  Everything in the Organization tier below
                </li>
              </ul>

              <button
                type="button"
                onClick={() => choose(id)}
                className="mt-8 w-full rounded-xl px-6 py-3.5 text-base font-bold text-gray-900 transition-opacity hover:opacity-90 sm:w-auto"
                style={{ background: 'linear-gradient(135deg,#f59e0b,#f97316)' }}
              >
                {plan.trialDays ? `Start ${plan.trialDays}-day free trial` : `Get the ${plan.name} plan`}
              </button>
              {plan.trialDays > 0 && (
                <p className="mt-3 text-sm text-gray-600">Card required. Cancel before the trial ends and you won&apos;t be charged.</p>
              )}
            </div>
          )
        })}
      </div>

      {chosen && status === 'authenticated' && (
        <form onSubmit={checkout} className="mt-10 border-t border-gray-200 pt-8">
          <p className="text-lg font-bold" style={{ color: INK }}>
            {config.plans[chosen].name} plan, billed {intervalFor(chosen) === 'year' ? 'yearly' : 'monthly'}
          </p>
          <p className="mt-1 text-sm text-gray-600">Signed in as {session?.user?.email}. You&apos;ll be the organization&apos;s admin.</p>
          <label htmlFor="org-name" className="mt-5 block text-sm font-semibold text-gray-800">School or class name</label>
          <div className="mt-2 flex flex-col gap-3 sm:flex-row">
            <input
              id="org-name"
              value={orgName}
              onChange={e => setOrgName(e.target.value)}
              maxLength={120}
              placeholder="Lincoln Middle School, Room 12"
              className="w-full rounded-xl border border-gray-300 px-4 py-3 text-base text-gray-900 focus:border-violet-600 focus:outline-none focus:ring-2 focus:ring-violet-200 sm:max-w-md"
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-gray-900 px-6 py-3 text-base font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {submitting && <Loader2 size={18} className="animate-spin" aria-hidden />}
              Continue to checkout
            </button>
          </div>
        </form>
      )}

      {error && <p role="alert" className="mt-6 text-sm font-semibold text-red-700">{error}</p>}

      {config.earlyAccessPercentOff > 0 && (
        <p className="mt-10 text-base text-gray-700">
          <strong style={{ color: INK }}>On our waitlist?</strong> {config.earlyAccessPercentOff}% off your first year is applied automatically at checkout when you sign in with the email you joined with.
        </p>
      )}
    </div>
  )
}
