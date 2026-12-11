import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { and, eq } from 'drizzle-orm'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { adventures, tips } from '@/lib/schema'
import { stripe, SITE_URL } from '@/lib/stripe'
import {
  canReceiveTips,
  getTipRecipientByUsername,
  normalizeTipAmount,
  platformFeeCents,
  netToCreatorCents,
  sanitizeTipMessage,
} from '@/lib/tips'

// Creates a Stripe Checkout session for a one-off tip to a creator.
//
// Implemented as a Connect **destination charge**: the charge lives on the platform account,
// `application_fee_amount` is StoryQuestor's cut, and `transfer_data.destination` + `on_behalf_of`
// route the remainder to the creator's Express account (which bears Stripe's processing fee).
export async function POST(req: Request) {
  try {
    const { username, adventureId, amountCents: rawAmount, message: rawMessage } = await req.json()

    if (typeof username !== 'string' || !username.trim()) {
      return NextResponse.json({ error: 'Missing creator' }, { status: 400 })
    }

    const amountCents = normalizeTipAmount(rawAmount)
    if (amountCents === null) {
      return NextResponse.json({ error: 'Invalid tip amount' }, { status: 400 })
    }

    const recipient = await getTipRecipientByUsername(username.trim())
    if (!recipient) {
      return NextResponse.json({ error: 'Creator not found' }, { status: 404 })
    }
    if (!canReceiveTips(recipient) || !recipient.stripeConnectAccountId) {
      return NextResponse.json({ error: 'This creator is not accepting tips right now' }, { status: 400 })
    }

    // The tipper may be logged out (anonymous tip is allowed); if logged in, block self-tips.
    const session = await getServerSession(authOptions)
    const fromEmail = session?.user?.email ?? null
    if (fromEmail && fromEmail === recipient.email) {
      return NextResponse.json({ error: "You can't tip yourself" }, { status: 400 })
    }

    // If a story was named, make sure it belongs to this creator; drop it otherwise.
    let adventure: { id: string; slug: string | null } | null = null
    if (typeof adventureId === 'string' && adventureId) {
      const [row] = await db
        .select({ id: adventures.id, slug: adventures.storySlug })
        .from(adventures)
        .where(and(eq(adventures.id, adventureId), eq(adventures.userEmail, recipient.email)))
        .limit(1)
      if (row) adventure = row
    }

    const feeCents = platformFeeCents(amountCents)
    const netCents = netToCreatorCents(amountCents)
    if (netCents <= 0) {
      return NextResponse.json({ error: 'Tip amount too small' }, { status: 400 })
    }

    const message = sanitizeTipMessage(rawMessage)

    // Record the intent first so the webhook can reconcile it by id.
    const [tip] = await db
      .insert(tips)
      .values({
        fromEmail,
        toEmail: recipient.email,
        adventureId: adventure?.id ?? null,
        amountCents,
        platformFeeCents: feeCents,
        netCents,
        message,
        status: 'pending',
      })
      .returning({ id: tips.id })

    const successBase = adventure?.slug
      ? `${SITE_URL}/story/${adventure.slug}`
      : `${SITE_URL}/u/${recipient.username}`
    const cancelUrl = adventure?.slug
      ? `${SITE_URL}/story/${adventure.slug}?tip=canceled`
      : `${SITE_URL}/u/${recipient.username}?tip=canceled`

    const creatorLabel = recipient.displayName || (recipient.username ? `@${recipient.username}` : 'a StoryQuestor creator')

    const checkoutSession = await stripe.checkout.sessions.create({
      mode: 'payment',
      ...(fromEmail ? { customer_email: fromEmail } : {}),
      line_items: [
        {
          price_data: {
            currency: 'usd',
            unit_amount: amountCents,
            product_data: {
              name: `Tip for ${creatorLabel}`,
              ...(adventure ? { description: 'Thanks for supporting this story on StoryQuestor' } : {}),
            },
          },
          quantity: 1,
        },
      ],
      payment_intent_data: {
        application_fee_amount: feeCents,
        transfer_data: { destination: recipient.stripeConnectAccountId },
        on_behalf_of: recipient.stripeConnectAccountId,
        description: `StoryQuestor tip for ${creatorLabel}`,
        metadata: { kind: 'tip', tipId: tip.id },
      },
      metadata: { kind: 'tip', tipId: tip.id },
      success_url: `${successBase}?tipped=1`,
      cancel_url: cancelUrl,
    })

    await db
      .update(tips)
      .set({ stripeCheckoutSessionId: checkoutSession.id })
      .where(eq(tips.id, tip.id))

    return NextResponse.json({ url: checkoutSession.url })
  } catch (err) {
    console.error('Tip checkout failed:', err)
    return NextResponse.json({ error: 'Could not start tip checkout' }, { status: 500 })
  }
}
