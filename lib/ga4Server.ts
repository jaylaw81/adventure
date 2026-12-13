/**
 * Server-side GA4 events via the Measurement Protocol: purchases, lead conversion and Google sign-ups.
 *
 * The browser's GA client_id (and session_id, for traffic-source attribution) is captured
 * when a Checkout Session is created and stored in the Stripe subscription's metadata.
 * The Stripe webhook then reports each paid invoice — first payment and every renewal —
 * as a GA4 `purchase`, which populates Reports → Business objectives → Drive online sales.
 * A customer's first ever payment also sends `close_convert_lead`, pairing with the
 * `generate_lead` sent when they registered.
 *
 * Only visitors who granted analytics consent are tracked: without consent the IDs are
 * never captured, and nothing is sent for that subscription.
 */
import { headers } from 'next/headers'
import { CONSENT_COOKIE, CONSENT_VERSION } from '@/lib/cookieConsent'

const MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID
const API_SECRET = process.env.GA_MEASUREMENT_PROTOCOL_SECRET

export type GaIds = { gaClientId: string; gaSessionId?: string }

function readCookie(header: string, name: string): string | null {
  const match = header.match(new RegExp(`(?:^|;\\s*)${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}=([^;]*)`))
  return match ? decodeURIComponent(match[1]) : null
}

function hasAnalyticsConsent(cookieHeader: string): boolean {
  try {
    const raw = readCookie(cookieHeader, CONSENT_COOKIE)
    if (!raw) return false
    const parsed = JSON.parse(raw)
    return parsed?.version === CONSENT_VERSION && parsed.analytics === true
  } catch {
    return false
  }
}

/**
 * Reads the GA client_id and current session_id from the request cookies.
 * Returns null when analytics consent wasn't granted or GA hasn't set its cookies yet.
 */
export function gaIdsFromRequest(req: { headers: Pick<Headers, 'get'> }): GaIds | null {
  const cookieHeader = req.headers.get('cookie') ?? ''
  if (!hasAnalyticsConsent(cookieHeader)) return null

  // _ga = "GA1.1.<random>.<timestamp>" → client_id "<random>.<timestamp>"
  const ga = readCookie(cookieHeader, '_ga')
  const clientMatch = ga?.match(/^GA\d\.\d\.(\d+\.\d+)$/)
  if (!clientMatch) return null
  const ids: GaIds = { gaClientId: clientMatch[1] }

  // _ga_<STREAM> = "GS1.1.<session_id>.…" (legacy) or "GS2.1.s<session_id>$o…" (current)
  if (MEASUREMENT_ID) {
    const streamCookie = readCookie(cookieHeader, `_ga_${MEASUREMENT_ID.replace(/^G-/, '')}`)
    const sessionMatch = streamCookie?.match(/^GS1\.\d\.(\d+)\./) ?? streamCookie?.match(/^GS2\.\d\.s(\d+)/)
    if (sessionMatch) ids.gaSessionId = sessionMatch[1]
  }
  return ids
}

type GaEvent = { name: string; params: Record<string, unknown> }

/** Never throws, and gives up after 3 seconds: analytics must not break or stall billing or sign-in. */
async function sendGaEvents(clientId: string, events: GaEvent[], timestampMicros?: number): Promise<void> {
  if (!MEASUREMENT_ID || !API_SECRET) return
  const names = events.map(e => e.name).join(', ')
  try {
    const res = await fetch(
      `https://www.google-analytics.com/mp/collect?measurement_id=${MEASUREMENT_ID}&api_secret=${API_SECRET}`,
      {
        method: 'POST',
        body: JSON.stringify({ client_id: clientId, ...(timestampMicros ? { timestamp_micros: timestampMicros } : {}), events }),
        signal: AbortSignal.timeout(3000),
      },
    )
    if (!res.ok) console.error(`GA4 ${names} failed:`, res.status)
  } catch (err) {
    console.error(`GA4 ${names} failed:`, err)
  }
}

/**
 * Reports a new account created through Google. Runs in the OAuth callback, the only place that knows
 * whether the account is new; email sign-ups are reported by the browser (analytics.userRegistered).
 */
export async function sendGaGoogleSignup(): Promise<void> {
  try {
    const ids = gaIdsFromRequest({ headers: await headers() })
    if (!ids) return
    const params = { method: 'google', engagement_time_msec: 1, ...(ids.gaSessionId ? { session_id: ids.gaSessionId } : {}) }
    await sendGaEvents(ids.gaClientId, [{ name: 'user_registered', params }, { name: 'generate_lead', params }])
  } catch (err) {
    console.error('GA4 Google sign-up failed:', err)
  }
}

export type GaPurchase = {
  clientId: string
  sessionId?: string | null
  transactionId: string
  valueCents: number
  currency: string
  interval: string | null
  /** 'subscription_create' for the first payment, 'subscription_cycle' for renewals */
  billingReason: string | null
  paidAt?: number | null // unix seconds
  /** The customer has never paid for a subscription before */
  isFirstPayment: boolean
}

const INTERVAL_NAMES: Record<string, string> = { day: 'Daily', week: 'Weekly', month: 'Monthly', year: 'Yearly' }

/** Sends a GA4 `purchase`, plus `close_convert_lead` on a customer's first ever payment. */
export async function sendGaPurchase(p: GaPurchase): Promise<void> {
  const value = p.valueCents / 100
  const currency = p.currency.toUpperCase()
  const planName = `StoryQuestor ${INTERVAL_NAMES[p.interval ?? ''] ?? 'Subscription'}`
  const isRenewal = p.billingReason === 'subscription_cycle'

  // GA4 accepts events backdated up to 72 hours
  const paidAtMs = p.paidAt ? p.paidAt * 1000 : null
  const timestamp = paidAtMs && Date.now() - paidAtMs < 71 * 3600_000 ? paidAtMs * 1000 : undefined

  // Renewals happen with no visitor on the site, so don't tie them to the signup session
  const session = { ...(p.sessionId && !isRenewal ? { session_id: p.sessionId } : {}), engagement_time_msec: 1 }

  await sendGaEvents(p.clientId, [
    {
      name: 'purchase',
      params: {
        transaction_id: p.transactionId,
        value,
        currency,
        ...session,
        purchase_type: isRenewal ? 'renewal' : 'new_subscription',
        items: [{
          item_id: p.interval ?? 'subscription',
          item_name: planName,
          item_category: 'Subscription',
          item_variant: isRenewal ? 'renewal' : 'new',
          price: value,
          quantity: 1,
        }],
      },
    },
    ...(p.isFirstPayment ? [{ name: 'close_convert_lead', params: { value, currency, ...session } }] : []),
  ], timestamp)
}
