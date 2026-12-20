import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { and, eq } from 'drizzle-orm'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { adventures, chapterPurchases, chapters, users } from '@/lib/schema'
import { stripe, SITE_URL } from '@/lib/stripe'
import { getSellerStatus, isChapterReleased, ownsChapter, ownsStory, saleFeeCents, SALE_MAX_CENTS, SALE_MIN_CENTS } from '@/lib/chapterSales'

// Starts a Stripe Checkout for unlocking a story's paid chapters (scope 'story') or one chapter.
// Same Connect destination charge as tips: StoryQuestor keeps application_fee_amount, the writer's
// Express account gets the rest and pays Stripe's processing fee (on_behalf_of).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const session = await getServerSession(authOptions)
    const buyerEmail = session?.user?.email
    if (!buyerEmail) return NextResponse.json({ error: 'Sign in to unlock chapters', signIn: true }, { status: 401 })

    const { scope, chapterId, returnNodeId } = await req.json().catch(() => ({}))
    if (scope !== 'story' && scope !== 'chapter') return NextResponse.json({ error: 'Invalid purchase' }, { status: 400 })

    const [adventure] = await db.select().from(adventures).where(eq(adventures.id, id)).limit(1)
    if (!adventure || !adventure.isPublic || adventure.status !== 'active' || !adventure.userEmail) {
      return NextResponse.json({ error: 'Story not found' }, { status: 404 })
    }
    if (adventure.userEmail === buyerEmail) {
      return NextResponse.json({ error: "You can't buy your own story" }, { status: 400 })
    }

    const seller = await getSellerStatus(adventure.userEmail)
    if (!seller.canSell || !seller.payoutsReady || !seller.stripeConnectAccountId) {
      return NextResponse.json({ error: "This story's chapters aren't on sale right now" }, { status: 400 })
    }

    let amountCents: number
    let chapter: typeof chapters.$inferSelect | null = null
    if (scope === 'story') {
      if (!adventure.storyPriceCents) return NextResponse.json({ error: 'This story is sold by chapter' }, { status: 400 })
      if (await ownsStory(buyerEmail, id)) return NextResponse.json({ error: 'You already own this story', owned: true }, { status: 409 })
      amountCents = adventure.storyPriceCents
    } else {
      if (typeof chapterId !== 'string') return NextResponse.json({ error: 'Invalid chapter' }, { status: 400 })
      const [row] = await db.select().from(chapters).where(and(eq(chapters.id, chapterId), eq(chapters.adventureId, id))).limit(1)
      if (!row || !row.isPaid || !row.priceCents || !isChapterReleased(row)) {
        return NextResponse.json({ error: "This chapter isn't on sale" }, { status: 400 })
      }
      if (await ownsChapter(buyerEmail, id, row.id)) return NextResponse.json({ error: 'You already own this chapter', owned: true }, { status: 409 })
      chapter = row
      amountCents = row.priceCents
    }

    // Backstop: never charge a stored price outside the allowed range (e.g. one saved before the
    // limits changed, or edited directly in the database). Prices are only ever read from the DB.
    if (!Number.isInteger(amountCents) || amountCents < SALE_MIN_CENTS || amountCents > SALE_MAX_CENTS) {
      return NextResponse.json({ error: "This price isn't available right now" }, { status: 400 })
    }

    const feeCents = saleFeeCents(amountCents)
    const netCents = amountCents - feeCents

    const [purchase] = await db
      .insert(chapterPurchases)
      .values({
        buyerEmail,
        sellerEmail: adventure.userEmail,
        adventureId: id,
        scope,
        chapterId: chapter?.id ?? null,
        amountCents,
        platformFeeCents: feeCents,
        netCents,
        status: 'pending',
      })
      .returning({ id: chapterPurchases.id })

    const [author] = await db.select({ displayName: users.displayName, username: users.username }).from(users).where(eq(users.email, adventure.userEmail))
    const authorLabel = author?.displayName || (author?.username ? `@${author.username}` : 'a StoryQuestor writer')

    // Come back to the scene the reader was on, if it's one of this story's.
    const back = typeof returnNodeId === 'string' && /^[0-9a-f-]{36}$/i.test(returnNodeId)
      ? `${SITE_URL}/play/${id}/${returnNodeId}`
      : `${SITE_URL}/play/${id}`

    const name = scope === 'story' ? `${adventure.title} — all chapters` : `${adventure.title} — ${chapter!.title}`
    const checkoutSession = await stripe.checkout.sessions.create({
      mode: 'payment',
      customer_email: buyerEmail,
      line_items: [{
        price_data: {
          currency: 'usd',
          unit_amount: amountCents,
          product_data: {
            name: name.slice(0, 250),
            description: scope === 'story'
              ? `Unlocks every paid chapter by ${authorLabel}, including chapters released later`
              : `One chapter by ${authorLabel}`,
          },
        },
        quantity: 1,
      }],
      payment_intent_data: {
        application_fee_amount: feeCents,
        transfer_data: { destination: seller.stripeConnectAccountId },
        on_behalf_of: seller.stripeConnectAccountId,
        description: `StoryQuestor: ${name}`.slice(0, 1000),
        metadata: { kind: 'chapter_purchase', purchaseId: purchase.id },
      },
      metadata: { kind: 'chapter_purchase', purchaseId: purchase.id },
      success_url: `${back}?unlocked={CHECKOUT_SESSION_ID}`,
      cancel_url: back,
    })

    await db.update(chapterPurchases).set({ stripeCheckoutSessionId: checkoutSession.id }).where(eq(chapterPurchases.id, purchase.id))
    return NextResponse.json({ url: checkoutSession.url })
  } catch (err) {
    console.error('Chapter checkout failed:', err)
    return NextResponse.json({ error: 'Could not start checkout' }, { status: 500 })
  }
}
