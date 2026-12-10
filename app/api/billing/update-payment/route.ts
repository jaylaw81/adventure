import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { eq } from 'drizzle-orm'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { users } from '@/lib/schema'
import { stripe, SITE_URL } from '@/lib/stripe'

// Linked from the payment-failed email: one click lands on Stripe's card-update screen
// instead of making the user find "Manage billing" on their profile.
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.email) {
    return NextResponse.redirect(`${SITE_URL}/sign-in?callbackUrl=${encodeURIComponent('/profile')}`, 303)
  }

  const [user] = await db
    .select({ stripeCustomerId: users.stripeCustomerId })
    .from(users)
    .where(eq(users.email, session.user.email))

  if (!user?.stripeCustomerId) return NextResponse.redirect(`${SITE_URL}/profile`, 303)

  try {
    const portal = await stripe.billingPortal.sessions.create({
      customer: user.stripeCustomerId,
      return_url: `${SITE_URL}/profile`,
      flow_data: {
        type: 'payment_method_update',
        after_completion: { type: 'redirect', redirect: { return_url: `${SITE_URL}/profile` } },
      },
    })
    return NextResponse.redirect(portal.url, 303)
  } catch (err) {
    console.error('Update-payment portal failed:', err)
    return NextResponse.redirect(`${SITE_URL}/profile`, 303)
  }
}
