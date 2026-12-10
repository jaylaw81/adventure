import type { Metadata } from 'next'
import { getServerSession } from 'next-auth'
import { unstable_cache } from 'next/cache'
import { asc, eq, sql } from 'drizzle-orm'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { users, adventures } from '@/lib/schema'
import { getPricingConfig, formatCents } from '@/lib/pricing'
import { logFunnelEvent } from '@/lib/funnel'
import Link from 'next/link'
import { Check, ArrowRight, Sparkles, Music, BookOpen, Globe, Tag, Star, Lock, Sword, Users, BarChart2, Link2, Download, PartyPopper } from 'lucide-react'

const SITE_URL = 'https://www.storyquestor.com'

export const metadata: Metadata = {
  title: 'Story Creator Pricing',
  description: 'Simple, affordable plans for interactive story creators. Start free, upgrade when you\'re ready.',
  alternates: { canonical: `${SITE_URL}/pricing` },
}

const FEATURES: {
  label: string
  icon: React.ComponentType<{ size?: number; className?: string }>
  free: boolean
  weekly: boolean
  monthly: boolean
}[] = [
  { label: 'Visual story canvas',              icon: BookOpen, free: true,  weekly: true,  monthly: true  },
  { label: 'Unlimited scenes & branches',       icon: Sparkles, free: true,  weekly: true,  monthly: true  },
  { label: 'World Builder RPG system',          icon: Sword,    free: false, weekly: true,  monthly: true  },
  { label: 'Characters, items & foe combat',    icon: Users,    free: false, weekly: true,  monthly: true  },
  { label: 'Publish stories publicly',          icon: Globe,    free: true,  weekly: true,  monthly: true  },
  { label: 'Private stories',                   icon: Lock,     free: false, weekly: true,  monthly: true  },
  { label: 'Tags & audience controls',          icon: Tag,      free: false, weekly: true,  monthly: true  },
  { label: 'Story ratings & reviews',           icon: Star,     free: true,  weekly: true,  monthly: true  },
  { label: 'Export to Twine',                   icon: Download, free: false, weekly: true,  monthly: true  },
  { label: 'Scene image generation',            icon: Sparkles,   free: false, weekly: false, monthly: true  },
  { label: 'Character portraits',               icon: Sparkles,   free: false, weekly: false, monthly: true  },
  { label: 'Scene soundscapes',                 icon: Music,      free: false, weekly: false, monthly: true  },
  { label: 'Story analytics & traffic sources', icon: BarChart2,  free: false, weekly: false, monthly: true  },
  { label: 'Custom story URLs',                  icon: Link2,      free: false, weekly: false, monthly: true  },
]

// Index after which the "monthly-only" features start
const PREMIUM_START = 9

const FAQS: { q: string; a: string }[] = [
  { q: 'Can I cancel anytime?', a: 'Yes. Cancel from your profile in a couple of clicks. You keep your plan until the end of the period you paid for, and you won’t be charged again.' },
  { q: 'What happens to my stories if I cancel?', a: 'Nothing is deleted. You move to the free plan, so you can keep editing your first story. Your other stories stay saved and public ones can still be read; you can edit them again whenever you resubscribe.' },
  { q: 'What’s the difference between Weekly and Monthly?', a: 'Weekly is an easy way to try everything for a short project. Monthly costs less over time and adds AI scene images, character portraits, soundscapes, story analytics and custom story URLs. Yearly is Monthly at the lowest price.' },
  { q: 'Do I need a card for the free plan?', a: 'No. Sign up and write your first story for free. You only enter payment details if you choose a paid plan.' },
  { q: 'Can I take my stories elsewhere?', a: 'Yes. Paid plans can export any story as a Twine 2 file and open it in Twine.' },
  { q: 'Is payment secure?', a: 'Checkout is handled by Stripe. StoryQuestor never sees or stores your card details.' },
]

// Social proof numbers — cached so the pricing page doesn't hit the DB on every view.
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
  if (n >= 1000) return `${(Math.floor(n / 100) / 10).toLocaleString('en-US')}k+`
  if (n >= 100) return `${Math.floor(n / 10) * 10}+`
  return String(n)
}

export default async function PricingPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const [session, pricing, stats, params] = await Promise.all([
    getServerSession(authOptions),
    getPricingConfig(),
    getSiteStats(),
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

  // Savings shown on the Monthly card: Monthly vs paying weekly, Yearly vs paying monthly
  const monthlySavingsPct = weeklyIC && monthlyIC
    ? Math.round((1 - monthlyIC.priceCents / (weeklyIC.priceCents * 52 / 12)) * 100)
    : 0
  const yearlySavingsPct = monthlyIC && yearlyIC
    ? Math.round((1 - yearlyIC.priceCents / (monthlyIC.priceCents * 12)) * 100)
    : 0

  function ctaHref(interval: 'week' | 'month' | 'year') {
    if (isActive) return '/profile'
    return `/subscribe?from=pricing&interval=${interval}`
  }

  const ctaLabel = isActive ? 'Manage plan' : undefined

  return (
    <div
      className="min-h-screen relative overflow-hidden -mt-16"
      style={{ background: 'linear-gradient(135deg, #1a1025 0%, #0f172a 60%, #1a1025 100%)' }}
    >
      {/* Ambient glows */}
      <div
        className="absolute top-0 right-0 w-[640px] h-[640px] rounded-full pointer-events-none"
        style={{
          background: 'radial-gradient(ellipse, rgba(245,158,11,0.13) 0%, transparent 70%)',
          transform: 'translate(30%, -30%)',
          animation: 'forge-breathe 8s ease-in-out infinite',
        }}
      />
      <div
        className="absolute bottom-0 left-0 w-[640px] h-[640px] rounded-full pointer-events-none"
        style={{
          background: 'radial-gradient(ellipse, rgba(124,58,237,0.12) 0%, transparent 70%)',
          transform: 'translate(-30%, 35%)',
          animation: 'forge-breathe 10s ease-in-out infinite 3s',
        }}
      />

      <div className="relative z-10 max-w-2xl mx-auto px-4 pt-32 pb-20">

        {atFreeLimit && !isActive && (
          <div
            className="mb-10 rounded-xl p-5 flex gap-4 items-start"
            style={{ background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)' }}
          >
            <div className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0" style={{ background: 'rgba(245,158,11,0.18)' }}>
              <PartyPopper size={18} className="text-amber-300" />
            </div>
            <div>
              <p className="text-base font-bold text-amber-200 mb-1">You&apos;ve written your free story</p>
              <p className="text-sm text-amber-100/75 leading-relaxed">
                {freeStoryTitle ? <>&ldquo;{freeStoryTitle}&rdquo; is saved and yours to keep sharing. </> : 'Your story is saved and yours to keep sharing. '}
                To start your next one, pick a plan below. You&apos;ll also unlock World Builder, private stories and Twine export, and you can cancel anytime.
              </p>
            </div>
          </div>
        )}

        {/* Page header */}
        <div className="text-center mb-12">
          <h1
            className="text-4xl sm:text-5xl font-extrabold text-white mb-4"
            style={{ letterSpacing: '-0.03em', textWrap: 'balance' } as React.CSSProperties}
          >
            Simple, honest pricing
          </h1>
          <p className="text-violet-300/70 text-base sm:text-lg leading-relaxed">
            Pick your pace. Reading stories is always free.
          </p>
          {pricing.trialDays > 0 && (
            <div className="inline-flex items-center gap-2 mt-5 px-4 py-2 rounded-full border border-amber-500/30 bg-amber-500/10 text-amber-300 text-sm font-medium">
              <Sparkles size={13} />
              Start with a {pricing.trialDays}-day free trial
            </div>
          )}
        </div>

        {/* ── Plan cards ── */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">

          {/* Free */}
          <div
            className="rounded-xl p-5 flex flex-col"
            style={{
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid rgba(255,255,255,0.08)',
            }}
          >
            <p className="text-sm font-semibold text-white/40 mb-5">Free</p>
            <div className="mb-1">
              <span
                className="text-4xl font-extrabold text-white"
                style={{ letterSpacing: '-0.03em' }}
              >
                $0
              </span>
            </div>
            <p className="text-sm text-white/35 mb-6">forever</p>
            <p className="text-xs text-white/40 mb-6 leading-relaxed flex-1">
              1 public story with Block Builder. No images or sounds.
            </p>
            {isActive ? (
              <Link
                href="/profile"
                className="block w-full py-3 rounded-lg text-sm font-bold text-white/30 border border-white/10 text-center"
              >
                Manage plan
              </Link>
            ) : session ? (
              <div className="block w-full py-3 rounded-lg text-sm font-bold text-white/25 border border-white/8 text-center">
                Your current plan
              </div>
            ) : (
              <Link
                href="/sign-up"
                className="block w-full py-3 rounded-lg text-sm font-bold text-white/50 border border-white/20 hover:bg-white/5 transition-colors text-center"
              >
                Start free
              </Link>
            )}
          </div>

          {/* Weekly */}
          <div
            className="rounded-xl p-5 flex flex-col"
            style={{
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.1)',
            }}
          >
            <p className="text-sm font-semibold text-white/60 mb-5">Weekly</p>
            <div className="mb-1">
              <span
                className="text-4xl font-extrabold text-white"
                style={{ letterSpacing: '-0.03em' }}
              >
                {weeklyPrice}
              </span>
            </div>
            <p className="text-sm text-white/35 mb-6">per week</p>
            <p className="text-xs text-white/40 mb-6 leading-relaxed flex-1">
              Try everything for a short project. Unlimited stories, World Builder, private stories and Twine export.
            </p>
            <Link
              href={ctaHref('week')}
              className="block w-full py-3 rounded-lg text-sm font-bold text-amber-400 border border-amber-500/40 hover:bg-amber-500/10 transition-colors text-center"
            >
              {ctaLabel ?? 'Start Weekly'}
            </Link>
          </div>

          {/* Monthly */}
          <div
            className="rounded-xl p-5 flex flex-col"
            style={{
              background: 'rgba(124,58,237,0.12)',
              border: '1px solid rgba(124,58,237,0.45)',
            }}
          >
            <div className="flex items-center justify-between mb-5">
              <p className="text-sm font-semibold text-white/80">Monthly</p>
              <span className="text-[10px] font-bold text-amber-400 bg-amber-500/15 border border-amber-500/25 px-2.5 py-0.5 rounded-full">
                Best value
              </span>
            </div>
            <div className="mb-1">
              <span
                className="text-4xl font-extrabold text-white"
                style={{ letterSpacing: '-0.03em' }}
              >
                {monthlyPrice}
              </span>
            </div>
            <p className="text-sm text-white/35 mb-6">
              per month{monthlySavingsPct > 0 && <span className="text-amber-400/80"> · save {monthlySavingsPct}% vs weekly</span>}
            </p>
            <p className="text-xs text-white/40 mb-6 leading-relaxed flex-1">
              Everything in Weekly, plus scene images, character portraits, soundscapes, story analytics, and custom story URLs
            </p>
            <Link
              href={ctaHref('month')}
              className="flex w-full items-center justify-center gap-2 py-3 rounded-lg text-sm font-bold text-gray-900 hover:opacity-90 transition-opacity"
              style={{ background: 'linear-gradient(135deg, #f59e0b, #f97316)' }}
            >
              {ctaLabel ?? 'Start Monthly'}
              {!isActive && <ArrowRight size={14} />}
            </Link>
            {yearlyIC && !isActive && (
              <Link
                href={ctaHref('year')}
                className="mt-3 text-center text-xs font-semibold text-violet-200/80 hover:text-white transition-colors"
              >
                Or {formatCents(yearlyIC.priceCents)}/year{yearlySavingsPct > 0 && ` · save ${yearlySavingsPct}%`}
              </Link>
            )}
          </div>
        </div>

        {/* ── Social proof ── */}
        {stats.reads >= 100 && (
          <div className="mb-6 grid grid-cols-2 gap-4 text-center">
            <div className="rounded-xl py-4" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)' }}>
              <p className="text-2xl font-extrabold text-white" style={{ letterSpacing: '-0.02em' }}>{roundDown(stats.reads)}</p>
              <p className="text-xs text-white/45 mt-1">story reads so far</p>
            </div>
            <div className="rounded-xl py-4" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)' }}>
              <p className="text-2xl font-extrabold text-white" style={{ letterSpacing: '-0.02em' }}>{roundDown(stats.publicStories)}</p>
              <p className="text-xs text-white/45 mt-1">published stories to explore</p>
            </div>
          </div>
        )}

        {/* ── Feature comparison table ── */}
        <div
          className="rounded-xl overflow-hidden"
          style={{
            background: 'rgba(255,255,255,0.03)',
            border: '1px solid rgba(255,255,255,0.07)',
          }}
        >
          {/* Column header row */}
          <div
            className="grid text-xs font-semibold"
            style={{ gridTemplateColumns: '1fr 76px 76px 88px' }}
          >
            <div className="px-5 py-3 text-white/30">Features</div>
            <div className="py-3 text-white/25 text-center">Free</div>
            <div className="py-3 text-white/35 text-center">Weekly</div>
            <div className="py-3 text-white/50 text-center">Monthly</div>
          </div>

          {/* Feature rows */}
          {FEATURES.map((f, i) => (
            <div
              key={f.label}
              className="grid border-t"
              style={{
                gridTemplateColumns: '1fr 76px 76px 88px',
                borderColor: 'rgba(255,255,255,0.06)',
                background: i >= PREMIUM_START ? 'rgba(124,58,237,0.04)' : undefined,
              }}
            >
              <div className="px-5 py-3.5 flex items-center gap-2.5">
                <f.icon size={13} className="text-white/25 shrink-0" />
                <span className="text-sm text-white/65">{f.label}</span>
              </div>
              <div className="py-3.5 flex items-center justify-center">
                {f.free
                  ? <Check size={15} className="text-amber-400" strokeWidth={2.5} />
                  : <span className="text-white/20 text-base leading-none select-none">—</span>
                }
              </div>
              <div className="py-3.5 flex items-center justify-center">
                {f.weekly
                  ? <Check size={15} className="text-amber-400" strokeWidth={2.5} />
                  : <span className="text-white/20 text-base leading-none select-none">—</span>
                }
              </div>
              <div className="py-3.5 flex items-center justify-center">
                {f.monthly
                  ? <Check size={15} className="text-amber-400" strokeWidth={2.5} />
                  : <span className="text-white/20 text-base leading-none select-none">—</span>
                }
              </div>
            </div>
          ))}
        </div>

        {/* Trust line */}
        <div className="mt-10 flex flex-col items-center gap-2 text-center">
          <div className="flex items-center gap-1.5 text-xs text-white/22">
            <Lock size={10} />
            Secure checkout via Stripe · Cancel anytime from your profile
          </div>
          <p className="text-xs text-white/18">
            Reading all stories is free — no account needed.
          </p>
        </div>

        {/* ── FAQ ── */}
        <div className="mt-16">
          <h2 className="text-2xl font-extrabold text-white text-center mb-6" style={{ letterSpacing: '-0.02em' }}>
            Questions
          </h2>
          <div className="flex flex-col gap-2">
            {FAQS.map(f => (
              <details
                key={f.q}
                className="group rounded-xl px-5 py-4"
                style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)' }}
              >
                <summary className="cursor-pointer list-none flex items-center justify-between gap-4 text-sm font-semibold text-white/80">
                  {f.q}
                  <span className="text-white/30 transition-transform group-open:rotate-45 text-lg leading-none">+</span>
                </summary>
                <p className="mt-3 text-sm text-white/50 leading-relaxed">{f.a}</p>
              </details>
            ))}
          </div>
        </div>

      </div>
    </div>
  )
}
