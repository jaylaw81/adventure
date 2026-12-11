import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { eq } from 'drizzle-orm'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { organizations } from '@/lib/schema'
import { stripe, SITE_URL } from '@/lib/stripe'
import { ORG_ACCESS_STATUSES, isOrgPlanId, orgPrice, type OrgInterval } from '@/lib/orgPlans'
import { getOrgPricingConfig } from '@/lib/orgPricing'
import { ensureEarlyAccessCoupon, getOrgBilling, isOnWaitlist } from '@/lib/orgBilling'

// POST /api/org/checkout { plan, interval, orgName } — start a school subscription.
// The organization is created by the Stripe webhook once checkout completes.
export async function POST(req: Request) {
  const session = await getServerSession(authOptions)
  const email = session?.user?.email
  if (!email) return NextResponse.json({ error: 'Sign in to continue' }, { status: 401 })

  let body: { plan?: unknown; interval?: unknown; orgName?: unknown }
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Invalid body' }, { status: 400 }) }

  if (!isOrgPlanId(body.plan)) return NextResponse.json({ error: 'Choose a plan' }, { status: 400 })
  const pricing = await getOrgPricingConfig()
  const plan = pricing.plans[body.plan]
  if (!plan.enabled) return NextResponse.json({ error: `The ${plan.name} plan isn't available right now` }, { status: 400 })
  const interval = (body.interval === 'month' ? 'month' : 'year') as OrgInterval
  const amount = orgPrice(plan, interval)
  if (!amount) return NextResponse.json({ error: `${plan.name} isn't available ${interval === 'month' ? 'monthly' : 'yearly'}` }, { status: 400 })

  // An admin of an existing org (a beta org, or one whose subscription ended) pays for that org
  const [existing] = await db.select({ id: organizations.id, name: organizations.name })
    .from(organizations).where(eq(organizations.adminEmail, email)).limit(1)
  if (existing) {
    const billing = await getOrgBilling(existing.id)
    if (billing && (ORG_ACCESS_STATUSES as readonly string[]).includes(billing.status)) {
      return NextResponse.json({ error: 'Your organization already has an active plan. Manage it from your organization dashboard.' }, { status: 409 })
    }
  }
  const orgName = existing?.name ?? (typeof body.orgName === 'string' ? body.orgName.trim().slice(0, 120) : '')
  if (!orgName) return NextResponse.json({ error: 'Enter your school or class name' }, { status: 400 })

  try {
    const earlyAccess = pricing.earlyAccessPercentOff > 0 && await isOnWaitlist(email)
    // The seat limits sold at checkout travel with the subscription, so later price-page edits don't change them
    const metadata = {
      kind: 'org',
      adminEmail: email,
      orgName,
      plan: plan.id,
      interval,
      teacherLimit: String(plan.teacherLimit),
      studentLimit: String(plan.studentLimit),
      ...(existing ? { orgId: existing.id } : {}),
    }

    const checkout = await stripe.checkout.sessions.create({
      mode: 'subscription',
      // Always a separate Stripe customer from the person's own plan, so the two never mix
      customer_email: email,
      line_items: [{
        price_data: {
          currency: 'usd',
          recurring: { interval },
          unit_amount: amount,
          product_data: { name: `StoryQuestor ${plan.name} plan` },
        },
        quantity: 1,
      }],
      metadata,
      subscription_data: {
        metadata,
        ...(plan.trialDays && !existing ? { trial_period_days: plan.trialDays } : {}),
      },
      ...(earlyAccess
        ? { discounts: [{ coupon: await ensureEarlyAccessCoupon(pricing.earlyAccessPercentOff) }] }
        : { allow_promotion_codes: true }),
      success_url: `${SITE_URL}/org/welcome`,
      cancel_url: `${SITE_URL}/organizations?checkout=canceled#plans`,
    })
    return NextResponse.json({ url: checkout.url })
  } catch (err) {
    console.error('Org checkout failed:', err)
    return NextResponse.json({ error: 'Could not start checkout. Please try again.' }, { status: 500 })
  }
}

// GET /api/org/checkout — has the webhook finished setting up this person's organization?
export async function GET() {
  const session = await getServerSession(authOptions)
  const email = session?.user?.email
  if (!email) return NextResponse.json({ ready: false }, { status: 401 })
  const [org] = await db.select({ id: organizations.id }).from(organizations).where(eq(organizations.adminEmail, email)).limit(1)
  const billing = org ? await getOrgBilling(org.id) : null
  return NextResponse.json({ ready: !!billing && (ORG_ACCESS_STATUSES as readonly string[]).includes(billing.status) })
}
