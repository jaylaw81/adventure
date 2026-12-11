import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { eq } from 'drizzle-orm'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { users } from '@/lib/schema'
import { stripe, SITE_URL } from '@/lib/stripe'

// Starts (or resumes) Stripe Connect Express onboarding for the signed-in creator and
// returns a hosted onboarding link. The creator links a bank account there; tips then
// flow straight to them minus StoryQuestor's platform fee.
export async function POST() {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const email = session.user.email

    const [user] = await db
      .select({ stripeConnectAccountId: users.stripeConnectAccountId })
      .from(users)
      .where(eq(users.email, email))
    if (!user) return NextResponse.json({ error: 'Account not found' }, { status: 404 })

    let accountId = user.stripeConnectAccountId
    if (!accountId) {
      const account = await stripe.accounts.create({
        type: 'express',
        email,
        capabilities: {
          transfers: { requested: true },
          card_payments: { requested: true },
        },
        metadata: { email },
      })
      accountId = account.id
      await db.update(users).set({ stripeConnectAccountId: accountId }).where(eq(users.email, email))
    }

    const accountLink = await stripe.accountLinks.create({
      account: accountId,
      refresh_url: `${SITE_URL}/profile?tab=earnings&connect=refresh`,
      return_url: `${SITE_URL}/profile?tab=earnings&connect=done`,
      type: 'account_onboarding',
    })

    return NextResponse.json({ url: accountLink.url })
  } catch (err) {
    console.error('Tip Connect onboarding failed:', err)
    return NextResponse.json({ error: 'Could not start payout setup' }, { status: 500 })
  }
}
