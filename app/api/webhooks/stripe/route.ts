import { NextResponse } from 'next/server'
import { and, eq, sql } from 'drizzle-orm'
import Stripe from 'stripe'
import { stripe } from '@/lib/stripe'
import { db } from '@/lib/db'
import { users, friendInvites, subscriptionEvents, organizations, organizationMembers, organizationBilling, tips, chapterPurchases } from '@/lib/schema'
import { markPurchasePaid } from '@/lib/chapterSales'
import { logFunnelEvent } from '@/lib/funnel'
import { sendGaPurchase } from '@/lib/ga4Server'
import { sendCheckoutReminderEmail, sendPaymentFailedEmail, sendCancellationEmail } from '@/lib/email'
import { ORG_ACCESS_STATUSES, isOrgPlanId } from '@/lib/orgPlans'
import { getOrgPricingConfig } from '@/lib/orgPricing'
import { syncMemberTiers } from '@/lib/orgBilling'

const CHECKOUT_REMINDER_COOLDOWN_MS = 30 * 86_400_000

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const body = await req.text()
  const sig = req.headers.get('stripe-signature')

  // Two Stripe endpoints share this URL, each with its own signing secret:
  // the platform endpoint (subscriptions, tips checkout) and the Connected-accounts
  // endpoint (events on creators' Express accounts, e.g. account.updated).
  const secrets = [process.env.STRIPE_WEBHOOK_SECRET, process.env.STRIPE_CONNECT_WEBHOOK_SECRET]
    .filter((s): s is string => !!s)
  if (!sig || secrets.length === 0) {
    return NextResponse.json({ error: 'Missing signature' }, { status: 400 })
  }

  let event: Stripe.Event | null = null
  for (const secret of secrets) {
    try {
      event = stripe.webhooks.constructEvent(body, sig, secret)
      break
    } catch {
      // try the next secret
    }
  }
  if (!event) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 })
  }

  // Events from a connected account only ever update that creator's payout status.
  // Everything else is acknowledged and ignored so it can never touch a user's own plan.
  if (event.account) {
    try {
      if (event.type === 'account.updated') await handleTipEvent(event)
      return NextResponse.json({ ok: true })
    } catch (e) {
      console.error('Stripe Connect webhook failed:', e)
      return NextResponse.json({ error: 'Webhook handler failed' }, { status: 500 })
    }
  }

  try {
    // School subscriptions are handled separately and never touch a person's own plan
    if (await handleOrgEvent(event)) return NextResponse.json({ ok: true })

    // Creator tips (one-off destination charges) and Connect account status
    if (await handleTipEvent(event)) return NextResponse.json({ ok: true })

    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session
        const email = session.metadata?.email
        if (!email || session.mode !== 'subscription') break

        const subscriptionId = session.subscription as string
        const customerId = session.customer as string

        const subscription = await stripe.subscriptions.retrieve(subscriptionId, {
          expand: ['items.data.price'],
        })
        const amountCents = subscription.items.data[0]?.price?.unit_amount ?? null
        const interval = (subscription.items.data[0]?.price?.recurring?.interval ?? null) as 'day' | 'week' | 'month' | 'year' | null

        // Fetch user to check invite state and pending reward weeks
        const [user] = await db
          .select({
            invitedByToken: users.invitedByToken,
            pendingFriendRewardWeeks: users.pendingFriendRewardWeeks,
          })
          .from(users)
          .where(eq(users.email, email))

        // The account may have been deleted since checkout began: don't store its email again
        await logSubscriptionEvent(event.id, user ? email : null, 'subscribed', { interval, amountCents })
        if (user) await logFunnelEvent('checkout_completed', email, interval)

        // Clear pending reward weeks that were applied as trial days in this checkout
        const pendingWeeksUsed = parseInt(session.metadata?.pendingFriendRewardWeeks ?? '0')

        await db.update(users)
          .set({
            stripeCustomerId: customerId,
            stripeSubscriptionId: subscriptionId,
            subscriptionStatus: 'active',
            subscriptionAmountCents: amountCents,
            subscriptionInterval: interval,
            // Paying ends any free trial immediately
            trialEndsAt: new Date(),
            ...(pendingWeeksUsed > 0
              ? { pendingFriendRewardWeeks: sql`GREATEST(0, pending_friend_reward_weeks - ${pendingWeeksUsed})` }
              : {}),
          })
          .where(eq(users.email, email))

        // Banked friend-reward weeks become a balance credit (same value as rewardInviter
        // gives active subscribers) rather than free trial time
        if (pendingWeeksUsed > 0 && amountCents) {
          await stripe.customers.createBalanceTransaction(customerId, {
            amount: -(amountCents * pendingWeeksUsed),
            currency: 'usd',
            description: `Friend invite rewards — ${pendingWeeksUsed} free week${pendingWeeksUsed > 1 ? 's' : ''}`,
          })
        }

        // If this new subscriber came from a friend invite, reward the inviter
        if (user?.invitedByToken) {
          await rewardInviter(user.invitedByToken, email, amountCents)
        }

        break
      }

      case 'customer.subscription.updated': {
        const subscription = event.data.object as Stripe.Subscription
        const customerId = subscription.customer as string

        let status: string = subscription.status
        if (subscription.pause_collection) status = 'paused'

        const amountCents = subscription.items.data[0]?.price?.unit_amount ?? null
        const interval = (subscription.items.data[0]?.price?.recurring?.interval ?? null) as 'day' | 'week' | 'month' | 'year' | null

        await db.update(users)
          .set({
            subscriptionStatus: status,
            subscriptionAmountCents: amountCents,
            subscriptionInterval: interval,
            stripeSubscriptionId: subscription.id,
          })
          .where(eq(users.stripeCustomerId, customerId))

        // History: plan switches and cancellations scheduled or undone
        const prev = (event.data.previous_attributes ?? {}) as Partial<Stripe.Subscription>
        const prevPrice = prev.items?.data?.[0]?.price
        const email = await emailForCustomer(customerId)
        if (prevPrice && (prevPrice.recurring?.interval !== interval || prevPrice.unit_amount !== amountCents)) {
          await logSubscriptionEvent(event.id, email, 'plan_changed', {
            interval,
            amountCents,
            detail: `${prevPrice.recurring?.interval ?? '?'}->${interval ?? '?'}`,
          })
        } else if ('cancel_at_period_end' in prev || 'cancel_at' in prev) {
          const scheduled = subscription.cancel_at_period_end || !!subscription.cancel_at
          const wasScheduled =
            ('cancel_at_period_end' in prev ? !!prev.cancel_at_period_end : subscription.cancel_at_period_end) ||
            !!('cancel_at' in prev ? prev.cancel_at : subscription.cancel_at)
          if (scheduled !== wasScheduled) {
            await logSubscriptionEvent(event.id, email, scheduled ? 'cancel_scheduled' : 'cancel_reverted', {
              interval,
              amountCents,
              detail: subscription.cancellation_details?.feedback ?? null,
              comment: subscription.cancellation_details?.comment ?? null,
            })
          }
        }
        break
      }

      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription
        const customerId = subscription.customer as string

        const [user] = await db
          .select({
            email: users.email,
            displayName: users.displayName,
            subscriptionStatus: users.subscriptionStatus,
            emailSubscribed: users.emailSubscribed,
            unsubscribeToken: users.unsubscribeToken,
          })
          .from(users)
          .where(eq(users.stripeCustomerId, customerId))

        await db.update(users)
          .set({ subscriptionStatus: 'canceled', stripeSubscriptionId: null })
          .where(eq(users.stripeCustomerId, customerId))

        await logSubscriptionEvent(event.id, user?.email ?? null, 'canceled', {
          interval: subscription.items.data[0]?.price?.recurring?.interval ?? null,
          amountCents: subscription.items.data[0]?.price?.unit_amount ?? null,
          detail: subscription.cancellation_details?.feedback ?? null,
          comment: subscription.cancellation_details?.comment ?? null,
        })

        // Skip on webhook retries (already canceled) and for people who opted out of email
        if (user && user.subscriptionStatus !== 'canceled' && user.emailSubscribed) {
          await sendCancellationEmail({
            to: user.email,
            displayName: user.displayName || null,
            unsubscribeToken: user.unsubscribeToken,
          }).catch(err => console.error('Cancellation email failed:', err))
        }
        break
      }

      case 'invoice.paid': {
        // GA4 ecommerce: first payment and each renewal → `purchase` (Drive online sales report)
        const invoice = event.data.object as Stripe.Invoice
        const subDetails = invoice.parent?.subscription_details
        const gaClientId = subDetails?.metadata?.gaClientId
        if (!subDetails || !gaClientId || invoice.amount_paid <= 0) break

        const subscriptionId = typeof subDetails.subscription === 'string'
          ? subDetails.subscription
          : subDetails.subscription.id
        const subscription = await stripe.subscriptions.retrieve(subscriptionId)

        // Earlier paid invoices, not billing_reason, decide whether this lead just converted: a first invoice
        // covered by credit makes the first real payment a renewal, and resubscribing isn't a new conversion
        const earlier = await stripe.invoices.list({
          customer: subscription.customer as string,
          status: 'paid',
          created: { lt: invoice.created },
          limit: 100,
        })
        const isFirstPayment = !earlier.data.some(i => i.amount_paid > 0 && i.parent?.subscription_details)

        await sendGaPurchase({
          clientId: gaClientId,
          sessionId: subDetails.metadata?.gaSessionId ?? null,
          transactionId: invoice.id,
          valueCents: invoice.amount_paid,
          currency: invoice.currency,
          interval: subscription.items.data[0]?.price?.recurring?.interval ?? null,
          billingReason: invoice.billing_reason ?? null,
          paidAt: invoice.status_transitions?.paid_at ?? null,
          isFirstPayment,
        })
        break
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice
        const customerId = invoice.customer as string

        await db.update(users)
          .set({ subscriptionStatus: 'past_due' })
          .where(eq(users.stripeCustomerId, customerId))

        await logSubscriptionEvent(event.id, await emailForCustomer(customerId), 'payment_failed', {
          amountCents: invoice.amount_due ?? null,
          detail: invoice.billing_reason ?? null,
        })

        // Stripe retries failed renewals; only email on the first attempt
        if (invoice.attempt_count === 1 && invoice.billing_reason === 'subscription_cycle') {
          const [user] = await db
            .select({ email: users.email, displayName: users.displayName })
            .from(users)
            .where(eq(users.stripeCustomerId, customerId))
          if (user) {
            await sendPaymentFailedEmail({ to: user.email, displayName: user.displayName || null })
              .catch(err => console.error('Payment failed email failed:', err))
          }
        }
        break
      }

      case 'checkout.session.expired': {
        const session = event.data.object as Stripe.Checkout.Session
        const email = session.metadata?.email
        if (!email || session.mode !== 'subscription') break

        const [user] = await db
          .select({
            displayName: users.displayName,
            subscriptionStatus: users.subscriptionStatus,
            emailSubscribed: users.emailSubscribed,
            unsubscribeToken: users.unsubscribeToken,
            checkoutReminderSentAt: users.checkoutReminderSentAt,
          })
          .from(users)
          .where(eq(users.email, email))

        if (!user) break // account deleted since checkout began: don't store its email again
        await logFunnelEvent('checkout_expired', email, session.metadata?.interval ?? null)

        if (!user.emailSubscribed) break
        if (user.subscriptionStatus === 'active' || user.subscriptionStatus === 'trialing') break
        if (user.checkoutReminderSentAt && Date.now() - user.checkoutReminderSentAt.getTime() < CHECKOUT_REMINDER_COOLDOWN_MS) break

        await sendCheckoutReminderEmail({
          to: email,
          displayName: user.displayName || null,
          interval: session.metadata?.interval ?? null,
          unsubscribeToken: user.unsubscribeToken,
        })
        await db.update(users).set({ checkoutReminderSentAt: new Date() }).where(eq(users.email, email))
        break
      }
    }
  } catch {
    console.error('Webhook handler error for event', event.type)
  }

  return NextResponse.json({ ok: true })
}

/**
 * Handles Stripe events for creator tips and Connect account status.
 * Returns true when the event was one of these (so the main handler stops).
 *
 * `account.updated` arrives through the separate Connected-accounts endpoint
 * (signed with STRIPE_CONNECT_WEBHOOK_SECRET); tip Checkout events come through the platform endpoint.
 */
async function handleTipEvent(event: Stripe.Event): Promise<boolean> {
  if (await handleChapterPurchaseEvent(event)) return true
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session
      if (session.metadata?.kind !== 'tip') return false
      const tipId = session.metadata?.tipId
      if (!tipId) return true

      const paymentIntentId = typeof session.payment_intent === 'string'
        ? session.payment_intent
        : session.payment_intent?.id ?? null

      // Idempotent: only a still-pending tip flips to paid (webhook retries are no-ops).
      await db.update(tips)
        .set({ status: 'paid', paidAt: new Date(), stripePaymentIntentId: paymentIntentId })
        .where(and(eq(tips.id, tipId), eq(tips.status, 'pending')))
      return true
    }

    case 'checkout.session.expired': {
      const session = event.data.object as Stripe.Checkout.Session
      if (session.metadata?.kind !== 'tip') return false
      const tipId = session.metadata?.tipId
      if (tipId) {
        await db.update(tips)
          .set({ status: 'failed' })
          .where(and(eq(tips.id, tipId), eq(tips.status, 'pending')))
      }
      return true
    }

    case 'account.updated': {
      const account = event.data.object as Stripe.Account
      const live = !!account.charges_enabled && !!account.payouts_enabled
      await db.update(users)
        .set({ payoutsEnabled: live })
        .where(eq(users.stripeConnectAccountId, account.id))
      return true
    }

    default:
      return false
  }
}

/** Reader purchases of paid chapters (one-off destination charges, like tips). */
async function handleChapterPurchaseEvent(event: Stripe.Event): Promise<boolean> {
  if (event.type !== 'checkout.session.completed' && event.type !== 'checkout.session.expired' && event.type !== 'checkout.session.async_payment_succeeded') return false
  const session = event.data.object as Stripe.Checkout.Session
  if (session.metadata?.kind !== 'chapter_purchase') return false
  const purchaseId = session.metadata?.purchaseId
  if (!purchaseId) return true

  if (event.type === 'checkout.session.expired') {
    await db.update(chapterPurchases)
      .set({ status: 'failed' })
      .where(and(eq(chapterPurchases.id, purchaseId), eq(chapterPurchases.status, 'pending')))
    return true
  }
  if (session.payment_status !== 'paid') return true // delayed methods finish in async_payment_succeeded
  const paymentIntentId = typeof session.payment_intent === 'string'
    ? session.payment_intent
    : session.payment_intent?.id ?? null
  await markPurchasePaid(purchaseId, paymentIntentId)
  return true
}

const orgAccess = (status: string) => (ORG_ACCESS_STATUSES as readonly string[]).includes(status)

/** Handles Stripe events for organization (school) subscriptions. Returns true when the event was one. */
async function handleOrgEvent(event: Stripe.Event): Promise<boolean> {
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session
      const m = session.metadata ?? {}
      if (m.kind !== 'org') return false
      if (session.mode !== 'subscription' || !m.adminEmail || !isOrgPlanId(m.plan)) return true

      const subscriptionId = session.subscription as string
      const [already] = await db.select({ id: organizationBilling.id }).from(organizationBilling)
        .where(eq(organizationBilling.stripeSubscriptionId, subscriptionId)).limit(1)
      if (already) return true // webhook retry

      const subscription = await stripe.subscriptions.retrieve(subscriptionId)
      const plan = (await getOrgPricingConfig()).plans[m.plan]
      const limit = (v: string | undefined, fallback: number) => (Number(v) > 0 ? Math.floor(Number(v)) : fallback)

      // Reuse the admin's organization (a beta org, or one whose plan lapsed); otherwise create it
      let orgId = m.orgId
      if (!orgId) {
        const [existing] = await db.select({ id: organizations.id }).from(organizations)
          .where(eq(organizations.adminEmail, m.adminEmail)).limit(1)
        orgId = existing?.id
      }
      if (!orgId) {
        const [org] = await db.insert(organizations)
          .values({ name: m.orgName || 'My school', adminEmail: m.adminEmail })
          .returning({ id: organizations.id })
        orgId = org.id
        await db.insert(organizationMembers)
          .values({ organizationId: orgId, userEmail: m.adminEmail, role: 'admin' })
          .onConflictDoNothing()
      }

      const values = {
        plan: plan.id,
        interval: m.interval === 'month' ? 'month' : 'year',
        status: subscription.status,
        stripeCustomerId: session.customer as string,
        stripeSubscriptionId: subscriptionId,
        teacherLimit: limit(m.teacherLimit, plan.teacherLimit),
        studentLimit: limit(m.studentLimit, plan.studentLimit),
        updatedAt: new Date(),
      }
      await db.insert(organizationBilling).values({ organizationId: orgId, ...values })
        .onConflictDoUpdate({ target: organizationBilling.organizationId, set: values })
      await db.update(organizations).set({ status: 'active', updatedAt: new Date() }).where(eq(organizations.id, orgId))
      await db.update(users).set({ tier: 'organization' }).where(eq(users.email, m.adminEmail))
      await syncMemberTiers(orgId, orgAccess(subscription.status))

      await logSubscriptionEvent(event.id, m.adminEmail, 'org_subscribed', {
        interval: values.interval,
        amountCents: subscription.items.data[0]?.price?.unit_amount ?? null,
        detail: plan.id,
      })
      return true
    }

    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const subscription = event.data.object as Stripe.Subscription
      if (subscription.metadata?.kind !== 'org') return false
      const status = event.type === 'customer.subscription.deleted' ? 'canceled' : subscription.status
      const [row] = await db.update(organizationBilling)
        .set({ status, updatedAt: new Date() })
        .where(eq(organizationBilling.stripeSubscriptionId, subscription.id))
        .returning({ organizationId: organizationBilling.organizationId })
      if (row) await syncMemberTiers(row.organizationId, orgAccess(status))
      if (event.type === 'customer.subscription.deleted') {
        await logSubscriptionEvent(event.id, subscription.metadata?.adminEmail ?? null, 'org_canceled', {
          detail: subscription.metadata?.plan ?? null,
          comment: subscription.cancellation_details?.comment ?? null,
        })
      }
      return true
    }

    case 'invoice.payment_failed':
    case 'invoice.paid': {
      // Status changes arrive through customer.subscription.updated; just keep these away from personal plans
      const invoice = event.data.object as Stripe.Invoice
      return invoice.parent?.subscription_details?.metadata?.kind === 'org'
    }

    default:
      return false
  }
}

async function emailForCustomer(customerId: string): Promise<string | null> {
  const [user] = await db.select({ email: users.email }).from(users).where(eq(users.stripeCustomerId, customerId))
  return user?.email ?? null
}

/** Permanent subscription history. Never throws, so a logging failure can't lose the billing update. */
async function logSubscriptionEvent(
  stripeEventId: string,
  userEmail: string | null,
  type: string,
  fields: { interval?: string | null; amountCents?: number | null; detail?: string | null; comment?: string | null },
) {
  await db.insert(subscriptionEvents)
    .values({ stripeEventId, userEmail, type, ...fields })
    .onConflictDoNothing()
    .catch(err => console.error('Subscription event failed:', type, err))
}

async function rewardInviter(inviteToken: string, inviteeEmail: string, inviteeAmountCents: number | null) {
  const [invite] = await db
    .select()
    .from(friendInvites)
    .where(eq(friendInvites.token, inviteToken))

  if (!invite || invite.status === 'rewarded') return

  const [inviter] = await db
    .select({
      stripeCustomerId: users.stripeCustomerId,
      stripeSubscriptionId: users.stripeSubscriptionId,
      subscriptionStatus: users.subscriptionStatus,
      subscriptionAmountCents: users.subscriptionAmountCents,
    })
    .from(users)
    .where(eq(users.email, invite.inviterEmail))

  if (!inviter) return

  const now = new Date()

  if (inviter.stripeCustomerId && inviter.stripeSubscriptionId && inviter.subscriptionStatus === 'active') {
    // Apply a Stripe customer balance credit equal to one week's subscription amount
    const creditAmount = inviter.subscriptionAmountCents ?? inviteeAmountCents ?? 200
    await stripe.customers.createBalanceTransaction(inviter.stripeCustomerId, {
      amount: -creditAmount, // negative = credit to customer
      currency: 'usd',
      description: `Friend invite reward — 1 free week (${inviteeEmail} subscribed)`,
    })
  } else {
    // Inviter not yet subscribed — bank the reward week for when they subscribe
    await db.update(users)
      .set({ pendingFriendRewardWeeks: sql`pending_friend_reward_weeks + 1` })
      .where(eq(users.email, invite.inviterEmail))
  }

  await db.update(friendInvites)
    .set({ status: 'rewarded', subscribedAt: now, rewardedAt: now })
    .where(eq(friendInvites.token, inviteToken))
}
