import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { eq } from 'drizzle-orm'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { users } from '@/lib/schema'
import { stripe } from '@/lib/stripe'
import {
  getCreatorTipSummary,
  getRecentTipsForCreator,
  TIP_PLATFORM_FEE_PERCENT,
} from '@/lib/tips'
import { CHAPTER_PLATFORM_FEE_PERCENT, getCreatorSalesSummary, getRecentSalesForCreator } from '@/lib/chapterSales'

export const dynamic = 'force-dynamic'

// One call that backs the creator's Earnings tab: Connect account state (refreshed live
// from Stripe), the opt-in toggle, lifetime totals, and recent tips.
export async function GET() {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const email = session.user.email

    const [user] = await db
      .select({
        stripeConnectAccountId: users.stripeConnectAccountId,
        payoutsEnabled: users.payoutsEnabled,
        tipsEnabled: users.tipsEnabled,
      })
      .from(users)
      .where(eq(users.email, email))
    if (!user) return NextResponse.json({ error: 'Account not found' }, { status: 404 })

    let payoutsEnabled = user.payoutsEnabled
    let detailsSubmitted = false
    let dashboardUrl: string | null = null

    // Refresh live from Stripe so the card reflects onboarding completed in another tab.
    if (user.stripeConnectAccountId) {
      try {
        const account = await stripe.accounts.retrieve(user.stripeConnectAccountId)
        detailsSubmitted = !!account.details_submitted
        const live = !!account.charges_enabled && !!account.payouts_enabled
        if (live !== payoutsEnabled) {
          payoutsEnabled = live
          await db.update(users).set({ payoutsEnabled: live }).where(eq(users.email, email))
        }
        if (live) {
          const loginLink = await stripe.accounts.createLoginLink(user.stripeConnectAccountId)
          dashboardUrl = loginLink.url
        }
      } catch (err) {
        console.error('Connect account retrieve failed:', err)
      }
    }

    const [summary, recentTips, salesSummary, recentSales] = await Promise.all([
      getCreatorTipSummary(email),
      getRecentTipsForCreator(email, 20),
      getCreatorSalesSummary(email),
      getRecentSalesForCreator(email, 20),
    ])

    return NextResponse.json({
      connected: !!user.stripeConnectAccountId,
      detailsSubmitted,
      payoutsEnabled,
      tipsEnabled: user.tipsEnabled,
      platformFeePercent: TIP_PLATFORM_FEE_PERCENT,
      dashboardUrl,
      summary,
      recentTips,
      salesFeePercent: CHAPTER_PLATFORM_FEE_PERCENT,
      salesSummary,
      recentSales,
    })
  } catch (err) {
    console.error('Tip status failed:', err)
    return NextResponse.json({ error: 'Could not load earnings' }, { status: 500 })
  }
}
