import { isUnsplashUrl } from '@/lib/imageCredit'
import type { Metadata } from 'next'
import { getServerSession } from 'next-auth'
import { unstable_cache } from 'next/cache'
import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { users, adventures, nodes } from '@/lib/schema'
import { getPricingConfig, formatCents } from '@/lib/pricing'
import { logFunnelEvent } from '@/lib/funnel'
import Link from 'next/link'
import { Check, ArrowRight, ImageIcon, Music, BarChart2, UserRound, Link2, Lock, Coins } from 'lucide-react'

const SITE_URL = 'https://www.storyquestor.com'

export const metadata: Metadata = {
  title: 'Story Creator Pricing',
  description: 'Start free with one story. Go Monthly for unlimited stories, AI scene art, soundscapes, reader analytics and paid chapters. Cancel anytime.',
  alternates: { canonical: `${SITE_URL}/pricing` },
}

// Hand-picked scenes from public community stories, shown as proof of what scene art looks like.
// Picked by node id so nothing new appears here without review; a scene drops out if its story goes private.
const SHOWCASE_NODE_IDS = [
  '1385b53c-53b6-472c-b04f-8ec70e73e048', // The Lost Kingdom: The Sleeping Dragon
  '34113471-c1e3-42ef-90fb-76ef2c6f2355', // The Sunstone of Karath-Dur: The Ritual Chamber
  '4a9a3eef-8b1a-4751-99ee-94511e5019ba', // The Lost Kingdom: The Whispering Forest
  '10276fb1-0f43-40a4-b73e-bcdd13657e23', // The Sunstone of Karath-Dur: The Descending Stair
]

const getShowcase = unstable_cache(
  async () => {
    const rows = await db
      .select({
        nodeId: nodes.id,
        scene: nodes.title,
        imageUrl: nodes.imageUrl,
        storyId: adventures.id,
        story: adventures.title,
        storySlug: adventures.storySlug,
      })
      .from(nodes)
      .innerJoin(adventures, eq(adventures.id, nodes.adventureId))
      .where(and(
        inArray(nodes.id, SHOWCASE_NODE_IDS),
        eq(adventures.isPublic, true),
        eq(adventures.status, 'active'),
      ))
    return SHOWCASE_NODE_IDS
      .map(id => rows.find(r => r.nodeId === id))
      .filter((r): r is NonNullable<typeof r> => !!r?.imageUrl && !isUnsplashUrl(r.imageUrl))
  },
  ['pricing-showcase-v1'],
  { revalidate: 3600 },
)

// Social proof numbers, cached so the pricing page doesn't hit the DB on every view
const getSiteStats = unstable_cache(
  async () => {
    const [row] = await db
      .select({
        publicStories: sql<number>`count(*) filter (where ${adventures.isPublic})::int`,
        reads: sql<number>`coalesce(sum(${adventures.readCount}), 0)::int`,
      })
      .from(adventures)
      .where(eq(adventures.status, 'active'))
    return row ?? { publicStories: 0, reads: 0 }
  },
  ['pricing-site-stats-v1'],
  { revalidate: 3600 },
)

function roundDown(n: number): string {
  if (n >= 1000) return `${(Math.floor(n / 100) / 10).toLocaleString('en-US')}k`
  if (n >= 100) return `${Math.floor(n / 10) * 10}`
  return String(n)
}

const storyHref = (s: { storySlug: string | null; storyId: string }) =>
  s.storySlug ? `/story/${s.storySlug}` : `/play/${s.storyId}`

// What Monthly adds on top of Weekly: the reason to choose it
const MONTHLY_ONLY = [
  { icon: ImageIcon, title: 'AI scene art', detail: 'An illustration for any scene, drawn from what you wrote.' },
  { icon: UserRound, title: 'Character portraits', detail: 'A consistent face for every character in your cast.' },
  { icon: Music, title: 'Soundscapes', detail: 'Rain, crowds, wind or music playing under a scene.' },
  { icon: BarChart2, title: 'Reader analytics', detail: 'Reads, 30-day trends and where your readers came from.' },
  { icon: Link2, title: 'Custom story URLs', detail: 'A clean link that’s easy to share anywhere.' },
  { icon: Coins, title: 'Sell your chapters', detail: 'Readers pay to unlock chapters or the whole story; you keep 90%, less Stripe’s card fee.' },
]

// Weekly and Monthly both include these
const EVERY_PAID_PLAN = [
  'Unlimited stories',
  'World Builder: stats, items and foe combat',
  'Private stories',
  'Tags and audience controls',
  'Export to Twine',
  'Chapter releases that notify your followers',
]

// The full side-by-side. true = included, false = not included, string = included with a detail.
type Cell = boolean | string
const COMPARISON: { group: string; rows: { feature: string; free: Cell; weekly: Cell; monthly: Cell }[] }[] = [
  {
    group: 'Writing',
    rows: [
      { feature: 'Stories', free: '1', weekly: 'Unlimited', monthly: 'Unlimited' },
      { feature: 'Block Builder editor', free: true, weekly: true, monthly: true },
      { feature: 'Node Graph editor and chapters', free: false, weekly: true, monthly: true },
      { feature: 'World Builder: stats, items and combat', free: false, weekly: true, monthly: true },
      { feature: 'Storybook picture books', free: false, weekly: false, monthly: true },
      { feature: 'Export to Twine', free: false, weekly: true, monthly: true },
    ],
  },
  {
    group: 'Art and sound',
    rows: [
      { feature: 'AI scene art and covers', free: false, weekly: false, monthly: '50 images a day' },
      { feature: 'Character portraits', free: false, weekly: false, monthly: true },
      { feature: 'Unsplash photos', free: false, weekly: false, monthly: true },
      { feature: 'Soundscapes', free: false, weekly: false, monthly: true },
    ],
  },
  {
    group: 'Publishing and readers',
    rows: [
      { feature: 'Publish, share and get reviews', free: true, weekly: true, monthly: true },
      { feature: 'Private stories', free: false, weekly: true, monthly: true },
      { feature: 'Chapter releases that notify followers', free: false, weekly: true, monthly: true },
      { feature: 'Reader analytics', free: false, weekly: false, monthly: true },
      { feature: 'Custom story URLs', free: false, weekly: false, monthly: true },
    ],
  },
  {
    group: 'Earning',
    rows: [
      { feature: 'Tips from readers', free: true, weekly: true, monthly: true },
      { feature: 'Sell chapters or whole stories', free: false, weekly: false, monthly: 'You keep 90%' },
    ],
  },
]

function CompareCell({ value }: { value: Cell }) {
  if (value === true) {
    return (
      <>
        <Check size={17} className="mx-auto text-amber-300" aria-hidden />
        <span className="sr-only">Included</span>
      </>
    )
  }
  if (value === false) {
    return (
      <>
        <span aria-hidden className="text-violet-200/30">—</span>
        <span className="sr-only">Not included</span>
      </>
    )
  }
  return <span className="text-sm font-semibold text-white">{value}</span>
}

const FREE_PLAN = [
  'One story, yours to keep editing',
  'The visual story canvas',
  'Publish and share it publicly',
  'Ratings and reviews from readers',
]

const FAQS: { q: string; a: string }[] = [
  { q: 'Can I cancel anytime?', a: 'Yes. Cancel from your profile in a couple of clicks. You keep your plan until the end of the period you paid for, and you won’t be charged again.' },
  { q: 'What happens to my stories if I cancel?', a: 'Nothing is deleted. You move to the free plan, so you can keep editing your first story. Your other stories stay saved and public ones can still be read; you can edit them again whenever you resubscribe.' },
  { q: 'Why choose Monthly over Weekly?', a: 'Monthly costs less over time and is the only plan with AI scene art, character portraits, soundscapes, reader analytics, custom story URLs and paid chapters. Weekly suits a single short project.' },
  { q: 'How do paid chapters work?', a: 'On Monthly or Yearly, set a price for the whole story, for single chapters, or both. The first chapter is always free. Readers pay by card and the money goes to your bank through Stripe; StoryQuestor keeps 10% and Stripe takes its card fee. Readers keep what they bought even if you change plans.' },
  { q: 'Do I need a card to start?', a: 'No. Sign up and write your first story for free. You only enter payment details when you choose a paid plan.' },
  { q: 'Can I take my stories elsewhere?', a: 'Yes. Paid plans can export any story as a Twine 2 file and open it in Twine.' },
  { q: 'Is payment secure?', a: 'Checkout is handled by Stripe. StoryQuestor never sees or stores your card details.' },
]

const PRIMARY_GRADIENT = 'linear-gradient(135deg, #f59e0b, #f97316)'

export default async function PricingPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const [session, pricing, stats, showcase, params] = await Promise.all([
    getServerSession(authOptions),
    getPricingConfig(),
    getSiteStats(),
    getShowcase(),
    searchParams,
  ])
  const atFreeLimit = params.reason === 'free_tier_limit'

  let subStatus: string | null = null
  let freeStoryTitle: string | null = null
  if (session?.user?.email) {
    const email = session.user.email
    const [[user], [firstStory]] = await Promise.all([
      db
        .select({ subscriptionStatus: users.subscriptionStatus })
        .from(users)
        .where(eq(users.email, email)),
      atFreeLimit
        ? db
            .select({ title: adventures.title })
            .from(adventures)
            .where(eq(adventures.userEmail, email))
            .orderBy(asc(adventures.createdAt))
            .limit(1)
        : Promise.resolve([] as { title: string }[]),
    ])
    subStatus = user?.subscriptionStatus ?? null
    freeStoryTitle = firstStory?.title ?? null
  }

  const isActive = subStatus === 'active' || subStatus === 'trialing'

  if (session?.user?.email && !isActive) {
    await logFunnelEvent(atFreeLimit ? 'free_limit_hit' : 'pricing_viewed', session.user.email, atFreeLimit ? 'create' : null)
  }

  const weeklyIC  = pricing.intervals.find(i => i.interval === 'week'  && i.enabled)
  const monthlyIC = pricing.intervals.find(i => i.interval === 'month' && i.enabled)
  const yearlyIC  = pricing.intervals.find(i => i.interval === 'year'  && i.enabled)

  const weeklyPrice  = weeklyIC  ? formatCents(weeklyIC.priceCents)  : '$2'
  const monthlyPrice = monthlyIC ? formatCents(monthlyIC.priceCents) : '$8'

  const monthlySavingsPct = weeklyIC && monthlyIC
    ? Math.round((1 - monthlyIC.priceCents / (weeklyIC.priceCents * 52 / 12)) * 100)
    : 0
  const yearlySavingsPct = monthlyIC && yearlyIC
    ? Math.round((1 - yearlyIC.priceCents / (monthlyIC.priceCents * 12)) * 100)
    : 0
  // Only offer yearly when it is actually the cheaper way to pay
  const showYearly = !!yearlyIC && yearlySavingsPct > 0 && !isActive

  const ctaHref = (interval: 'week' | 'month' | 'year') =>
    isActive ? '/profile' : `/subscribe?from=pricing&interval=${interval}`

  const showTrialNote = !session && pricing.trialDays > 0
  const [lead, ...rest] = showcase

  return (
    <div
      className="min-h-screen -mt-16"
      style={{ background: 'linear-gradient(160deg, #1a1025 0%, #0f172a 55%, #1a1025 100%)' }}
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-28 sm:pt-32 pb-24">

        {atFreeLimit && !isActive && (
          <div className="mb-12 max-w-3xl rounded-xl px-5 py-4" style={{ background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)' }}>
            <p className="text-base font-bold text-amber-200">You&apos;ve written your free story</p>
            <p className="mt-1 text-sm text-amber-100/80 leading-relaxed">
              {freeStoryTitle ? <>&ldquo;{freeStoryTitle}&rdquo; is saved, and you can keep editing it on the free plan. </> : 'Your story is saved, and you can keep editing it on the free plan. '}
              To start your next one, pick a plan below.
            </p>
          </div>
        )}

        {/* ── Opening: the promise, the offer, the proof ── */}
        <section className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-16 items-center">
          <div>
            <h1
              className="font-extrabold text-white leading-[1.05]"
              style={{ fontSize: 'clamp(2.5rem, 5vw, 3.75rem)', letterSpacing: '-0.03em', textWrap: 'balance' } as React.CSSProperties}
            >
              Give your story pictures, sound and readers.
            </h1>
            <p className="mt-6 max-w-xl text-lg text-violet-100/80 leading-relaxed">
              Monthly turns the story you&apos;re writing into one people want to play: scene art drawn from your words,
              soundscapes under the action, analytics that show who&apos;s reading, and paid chapters so your story can earn. Unlimited stories included.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-4">
              <Link
                href={ctaHref('month')}
                className="inline-flex items-center gap-2 rounded-lg px-6 py-3.5 text-base font-bold text-gray-900 shadow-xl transition-transform hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                style={{ background: PRIMARY_GRADIENT }}
              >
                {isActive ? 'Manage your plan' : <>Start Monthly · {monthlyPrice}/mo <ArrowRight size={16} aria-hidden /></>}
              </Link>
              {!isActive && (
                <Link
                  href={session ? '/create' : '/sign-up'}
                  className="text-sm font-semibold text-violet-100/85 underline decoration-violet-300/40 underline-offset-4 hover:text-white hover:decoration-white"
                >
                  {session ? 'Keep writing for free' : 'Or start free, no card needed'}
                </Link>
              )}
            </div>

            <p className="mt-6 text-sm text-violet-200/70">
              Cancel anytime. Nothing you write is ever deleted.
              {showTrialNote && <> New accounts get {pricing.trialDays} days of unlimited stories to try it out.</>}
            </p>

            {stats.reads >= 100 && (
              <p className="mt-10 border-t border-white/10 pt-6 text-sm text-violet-100/75 leading-relaxed">
                <span className="text-white font-semibold">{roundDown(stats.reads)}+ reads</span> across{' '}
                <span className="text-white font-semibold">{roundDown(stats.publicStories)} published stories</span>{' '}
                and counting. <Link href="/explore" className="text-amber-300 hover:text-amber-200 underline underline-offset-4 decoration-amber-300/40">Play a few</Link>
              </p>
            )}
          </div>

          {lead && (
            <figure>
              <div className="grid grid-cols-3 grid-rows-2 gap-3 aspect-[4/3]">
                <Link href={storyHref(lead)} className="group relative col-span-2 row-span-2 overflow-hidden rounded-2xl">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={lead.imageUrl!} alt={`${lead.scene}, a scene from ${lead.story}`} className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]" fetchPriority="high" />
                </Link>
                {rest.slice(0, 2).map(s => (
                  <Link key={s.nodeId} href={storyHref(s)} className="group relative overflow-hidden rounded-2xl">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={s.imageUrl!} alt={`${s.scene}, a scene from ${s.story}`} className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.06]" loading="lazy" />
                  </Link>
                ))}
              </div>
              <figcaption className="mt-4 text-sm text-violet-200/70 leading-relaxed">
                Scene art from{' '}
                {[...new Map(showcase.map(s => [s.storyId, s])).values()].map((s, i, all) => (
                  <span key={s.storyId}>
                    <Link href={storyHref(s)} className="text-violet-100 hover:text-white underline underline-offset-4 decoration-violet-300/40">{s.story}</Link>
                    {i < all.length - 2 ? ', ' : i === all.length - 2 ? ' and ' : ''}
                  </span>
                ))}
                , stories written on StoryQuestor.
              </figcaption>
            </figure>
          )}
        </section>

        {/* ── Plans ── */}
        <section id="plans" aria-labelledby="plans-heading" className="mt-28 sm:mt-36 scroll-mt-24">
          <h2 id="plans-heading" className="text-3xl sm:text-4xl font-extrabold text-white" style={{ letterSpacing: '-0.025em', textWrap: 'balance' } as React.CSSProperties}>
            Pick how far you want to take it
          </h2>
          <p className="mt-3 max-w-2xl text-base text-violet-100/75 leading-relaxed">
            Every plan includes the visual story canvas and unlimited scenes. Reading stories is always free.
          </p>

          <div className="mt-10 grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">

            {/* Monthly: the plan we recommend */}
            <div className="flex flex-col rounded-2xl p-6 sm:p-9" style={{ background: 'rgba(124,58,237,0.14)', border: '1px solid rgba(167,139,250,0.4)' }}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
                <h3 className="text-xl font-bold text-white">Monthly</h3>
                <p className="text-sm font-semibold text-amber-300">Includes AI art and sound</p>
              </div>
              <p className="mt-5 flex items-baseline gap-2">
                <span className="text-6xl font-extrabold text-white tabular-nums" style={{ letterSpacing: '-0.035em' }}>{monthlyPrice}</span>
                <span className="text-base text-violet-100/75">per month</span>
              </p>
              {monthlySavingsPct > 0 && (
                <p className="mt-2 text-sm text-violet-100/75">That&apos;s {monthlySavingsPct}% less than paying weekly.</p>
              )}

              <ul className="mt-8 grid gap-x-8 gap-y-5 sm:grid-cols-2">
                {MONTHLY_ONLY.map(f => (
                  <li key={f.title} className="flex gap-3">
                    <f.icon size={18} className="mt-0.5 shrink-0 text-amber-300" aria-hidden />
                    <div>
                      <p className="text-base font-semibold text-white">{f.title}</p>
                      <p className="mt-0.5 text-sm text-violet-100/70 leading-relaxed">{f.detail}</p>
                    </div>
                  </li>
                ))}
                <li className="flex gap-3">
                  <Check size={18} className="mt-0.5 shrink-0 text-amber-300" aria-hidden />
                  <div>
                    <p className="text-base font-semibold text-white">Everything in Weekly</p>
                    <p className="mt-0.5 text-sm text-violet-100/70 leading-relaxed">Unlimited stories, World Builder, private stories and more.</p>
                  </div>
                </li>
              </ul>

              <div className="mt-auto flex flex-wrap items-center gap-x-6 gap-y-3 pt-9">
                <Link
                  href={ctaHref('month')}
                  className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-6 py-3 text-sm font-bold text-gray-900 transition-colors hover:bg-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                >
                  {isActive ? 'Manage plan' : 'Start Monthly'}
                </Link>
                {showYearly && (
                  <Link href={ctaHref('year')} className="text-sm font-semibold text-violet-100/85 hover:text-white underline underline-offset-4 decoration-violet-300/40">
                    Or pay yearly: {formatCents(yearlyIC!.priceCents)} and save {yearlySavingsPct}%
                  </Link>
                )}
              </div>
            </div>

            {/* Weekly and Free: the lighter options */}
            <div className="flex flex-col gap-5">
              {weeklyIC && (
                <div className="flex-1 rounded-2xl p-6 sm:p-7" style={{ background: 'rgba(255,255,255,0.045)', border: '1px solid rgba(255,255,255,0.1)' }}>
                  <div className="flex items-baseline justify-between gap-4">
                    <h3 className="text-lg font-bold text-white">Weekly</h3>
                    <p className="text-sm text-violet-100/75"><span className="text-2xl font-extrabold text-white tabular-nums" style={{ letterSpacing: '-0.02em' }}>{weeklyPrice}</span> / week</p>
                  </div>
                  <p className="mt-2 text-sm text-violet-100/70 leading-relaxed">For one short project. No scene art, sound, analytics or paid chapters.</p>
                  <ul className="mt-5 space-y-2">
                    {EVERY_PAID_PLAN.map(f => (
                      <li key={f} className="flex gap-2.5 text-sm text-violet-50/90">
                        <Check size={15} className="mt-0.5 shrink-0 text-violet-300" aria-hidden />{f}
                      </li>
                    ))}
                  </ul>
                  <Link
                    href={ctaHref('week')}
                    className="mt-6 inline-flex rounded-lg border border-white/25 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                  >
                    {isActive ? 'Manage plan' : 'Start Weekly'}
                  </Link>
                </div>
              )}

              <div className="rounded-2xl p-6 sm:p-7" style={{ border: '1px solid rgba(255,255,255,0.1)' }}>
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="text-lg font-bold text-white">Free</h3>
                  <p className="text-2xl font-extrabold text-white tabular-nums" style={{ letterSpacing: '-0.02em' }}>$0</p>
                </div>
                <ul className="mt-4 space-y-2">
                  {FREE_PLAN.map(f => (
                    <li key={f} className="flex gap-2.5 text-sm text-violet-50/90">
                      <Check size={15} className="mt-0.5 shrink-0 text-violet-300/80" aria-hidden />{f}
                    </li>
                  ))}
                </ul>
                {!session && (
                  <Link href="/sign-up" className="mt-5 inline-block text-sm font-semibold text-white underline underline-offset-4 decoration-white/30 hover:decoration-white">
                    Start free
                  </Link>
                )}
              </div>
            </div>
          </div>

          <p className="mt-6 flex items-center gap-2 text-sm text-violet-200/70">
            <Lock size={13} aria-hidden /> Secure checkout with Stripe. Cancel anytime from your profile.
          </p>
        </section>

        {/* ── Full comparison ── */}
        <section aria-labelledby="compare-heading" className="mt-28 sm:mt-36">
          <h2 id="compare-heading" className="text-3xl font-extrabold text-white" style={{ letterSpacing: '-0.025em' }}>
            Compare plans
          </h2>
          <p className="mt-3 max-w-2xl text-base text-violet-100/75 leading-relaxed">
            Everything each plan includes. Yearly has everything in Monthly{showYearly ? `, for ${yearlySavingsPct}% less` : ''}.
          </p>
          <div className="mt-8 overflow-x-auto rounded-2xl" style={{ border: '1px solid rgba(255,255,255,0.1)' }}>
            <table className="w-full min-w-[560px] border-collapse text-left">
              <caption className="sr-only">Features included in the Free, Weekly and Monthly or Yearly plans</caption>
              <thead>
                <tr style={{ background: 'rgba(255,255,255,0.04)' }}>
                  <th scope="col" className="px-5 py-4 text-sm font-semibold text-violet-100/70">Feature</th>
                  <th scope="col" className="w-[17%] px-3 py-4 text-center text-sm font-bold text-white">Free</th>
                  <th scope="col" className="w-[17%] px-3 py-4 text-center text-sm font-bold text-white">
                    Weekly{weeklyIC && <span className="block text-xs font-medium text-violet-100/60">{weeklyPrice}/wk</span>}
                  </th>
                  <th scope="col" className="w-[22%] px-3 py-4 text-center text-sm font-bold text-amber-300" style={{ background: 'rgba(124,58,237,0.16)' }}>
                    Monthly or Yearly
                    <span className="block text-xs font-medium text-violet-100/60">{monthlyPrice}/mo{showYearly ? ` · ${formatCents(yearlyIC!.priceCents)}/yr` : ''}</span>
                  </th>
                </tr>
              </thead>
              {COMPARISON.map(g => (
                <tbody key={g.group}>
                  <tr>
                    <th scope="colgroup" colSpan={4} className="px-5 pt-6 pb-2 text-xs font-bold uppercase tracking-wider text-violet-200/60">
                      {g.group}
                    </th>
                  </tr>
                  {g.rows.map(r => (
                    <tr key={r.feature} className="border-t border-white/5">
                      <th scope="row" className="px-5 py-3 text-sm font-medium text-violet-50/90">{r.feature}</th>
                      <td className="px-3 py-3 text-center"><CompareCell value={r.free} /></td>
                      <td className="px-3 py-3 text-center"><CompareCell value={r.weekly} /></td>
                      <td className="px-3 py-3 text-center" style={{ background: 'rgba(124,58,237,0.08)' }}><CompareCell value={r.monthly} /></td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
          <p className="mt-4 text-sm text-violet-200/60">
            Selling chapters and receiving tips need a Stripe payout account. StoryQuestor keeps 10% of each sale or tip, and Stripe takes its card fee.
          </p>
        </section>

        {/* ── Questions ── */}
        <section aria-labelledby="faq-heading" className="mt-28 sm:mt-36 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-16">
          <div>
            <h2 id="faq-heading" className="text-3xl font-extrabold text-white" style={{ letterSpacing: '-0.025em' }}>
              Before you subscribe
            </h2>
            <p className="mt-3 text-base text-violet-100/75 leading-relaxed">
              Still deciding? <Link href="/demo" className="text-amber-300 hover:text-amber-200 underline underline-offset-4 decoration-amber-300/40">Try the editor</Link> without
              an account, or <Link href="/explore" className="text-amber-300 hover:text-amber-200 underline underline-offset-4 decoration-amber-300/40">play stories</Link> other writers have made.
            </p>
          </div>
          <div className="border-t border-white/10">
            {FAQS.map(f => (
              <details key={f.q} className="group border-b border-white/10">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-base font-semibold text-white hover:text-amber-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span aria-hidden className="text-xl leading-none text-violet-200/70 transition-transform duration-200 group-open:rotate-45">+</span>
                </summary>
                <p className="-mt-1 pb-6 max-w-[62ch] text-base text-violet-100/75 leading-relaxed">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* ── Close ── */}
        {!isActive && (
          <section className="mt-28 sm:mt-36 text-center">
            <h2 className="mx-auto max-w-2xl text-3xl sm:text-4xl font-extrabold text-white" style={{ letterSpacing: '-0.025em', textWrap: 'balance' } as React.CSSProperties}>
              Your readers are waiting for the next scene.
            </h2>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-4">
              <Link
                href={ctaHref('month')}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-6 py-3 text-sm font-bold text-gray-900 transition-colors hover:bg-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
              >
                Start Monthly <ArrowRight size={15} aria-hidden />
              </Link>
              <Link href={session ? '/create' : '/sign-up'} className="text-sm font-semibold text-violet-100/85 underline underline-offset-4 decoration-violet-300/40 hover:text-white">
                {session ? 'Keep writing for free' : 'Start free'}
              </Link>
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
