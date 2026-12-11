import { NextResponse } from 'next/server'
import { getOrgAdminContext, unauthorized } from '@/lib/orgAuth'
import { stripe, SITE_URL } from '@/lib/stripe'
import { getOrgBilling } from '@/lib/orgBilling'
import { ORG_PLANS, isOrgPlanId } from '@/lib/orgPlans'

// GET /api/org/billing — the organization's plan, for the admin dashboard
export async function GET() {
  const ctx = await getOrgAdminContext()
  if (!ctx) return unauthorized()
  const billing = await getOrgBilling(ctx.org.id)
  if (!billing) return NextResponse.json({ billing: null })
  return NextResponse.json({
    billing: {
      plan: billing.plan,
      planName: isOrgPlanId(billing.plan) ? ORG_PLANS[billing.plan].name : billing.plan,
      interval: billing.interval,
      status: billing.status,
      teacherLimit: billing.teacherLimit,
      studentLimit: billing.studentLimit,
    },
  })
}

// POST /api/org/billing — open the Stripe billing portal for the organization's subscription
export async function POST() {
  const ctx = await getOrgAdminContext()
  if (!ctx) return unauthorized()
  const billing = await getOrgBilling(ctx.org.id)
  if (!billing) return NextResponse.json({ error: 'No billing account for this organization' }, { status: 400 })
  try {
    const portal = await stripe.billingPortal.sessions.create({
      customer: billing.stripeCustomerId,
      return_url: `${SITE_URL}/org`,
    })
    return NextResponse.json({ url: portal.url })
  } catch {
    return NextResponse.json({ error: 'Failed to open billing portal' }, { status: 500 })
  }
}
