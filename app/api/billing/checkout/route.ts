import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { eq } from 'drizzle-orm'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { users } from '@/lib/schema'
import { stripe, SITE_URL } from '@/lib/stripe'
import { getPricingConfig, getIntervalConfig, type BillingInterval } from '@/lib/pricing'
import { logFunnelEvent } from '@/lib/funnel'
import { gaIdsFromRequest } from '@/lib/ga4Server'

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { interval: rawInterval } = await req.json()
    const pricing = await getPricingConfig()

    const interval: BillingInterval = (['day', 'week', 'month', 'year'] as const).includes(rawInterval)
      ? rawInterval as BillingInterval
      : pricing.intervals.find(i => i.interval === pricing.defaultInterval && i.enabled)?.interval
        ?? pricing.intervals.find(i => i.enabled)?.interval
        ?? 'week'

    const ic = getIntervalConfig(pricing, interval)
    if (!ic?.enabled) {
      return NextResponse.json({ error: `${interval} billing is not currently available` }, { status: 400 })
    }

    const amountCents = ic.priceCents

    const email = session.user.email
    const [user] = await db
      .select({
        stripeCustomerId: users.stripeCustomerId,
        pendingFriendRewardWeeks: users.pendingFriendRewardWeeks,
      })
      .from(users)
      .where(eq(users.email, email))

    // Subscribing charges immediately — no Stripe trial. Banked friend-reward weeks
    // are converted to a customer balance credit by the webhook once checkout completes.
    const pendingWeeks = user?.pendingFriendRewardWeeks ?? 0

    // GA identifiers (consented visitors only) ride on the subscription so the webhook can
    // report the first payment and every renewal to GA4 as purchases
    const gaIds = gaIdsFromRequest(req)

    const checkoutSession = await stripe.checkout.sessions.create({
      mode: 'subscription',
      ...(user?.stripeCustomerId
        ? { customer: user.stripeCustomerId }
        : { customer_email: email }),
      line_items: [
        {
          price_data: {
            currency: 'usd',
            recurring: { interval },
            unit_amount: amountCents,
            product_data: { name: 'StoryQuestor Subscription' },
          },
          quantity: 1,
        },
      ],
      metadata: {
        email,
        interval,
        pendingFriendRewardWeeks: String(pendingWeeks),
      },
      ...(gaIds ? { subscription_data: { metadata: { ...gaIds } } } : {}),
      allow_promotion_codes: true,
      success_url: `${SITE_URL}/?subscribed=1`,
      cancel_url: `${SITE_URL}/subscribe?from=checkout_cancel`,
    })

    await logFunnelEvent('checkout_started', email, interval)

    return NextResponse.json({ url: checkoutSession.url })
  } catch {
    return NextResponse.json({ error: 'Failed to create checkout session' }, { status: 500 })
  }
}
