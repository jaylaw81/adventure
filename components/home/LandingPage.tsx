'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { ArrowRight, Check, BookMarked, GitBranch } from 'lucide-react'
import { analytics } from '@/lib/analytics'
import type { PricingConfig } from '@/lib/pricing'
import type { ShowcaseImage } from '@/lib/showcase'
import {
  INK_BG, GradientButton, TextLink, StoryArt, Section, Steps, FeatureList, ClosingCta,
} from '@/components/marketing/Marketing'

type LatestPost = {
  slug: string
  title: string
  description: string
  category: string
  readingMinutes: number
  publishedAt: string
  heroImageUrl: string | null
}

function usePricingText(): { amount: string; interval: string; trialDays: number } {
  const [val, setVal] = useState({ amount: '$2', interval: 'week', trialDays: 0 })
  useEffect(() => {
    fetch('/api/pricing')
      .then(r => r.json())
      .then((c: PricingConfig) => {
        const ic = c.intervals.find(i => i.interval === c.defaultInterval && i.enabled)
          ?? c.intervals.find(i => i.enabled)
        if (!ic) return
        const d = ic.priceCents / 100
        setVal({
          amount: Number.isInteger(d) ? `$${d}` : `$${d.toFixed(2)}`,
          interval: ic.interval,
          trialDays: c.trialDays,
        })
      })
      .catch(() => {})
  }, [])
  return val
}

/* ── UI Mockups ─────────────────────────────────────────────────── */

function HeroStoryViz() {
  return (
    <div className="relative w-full" aria-hidden="true">
      {/* Ambient glow */}
      <div className="absolute pointer-events-none" style={{
        inset: '-15%',
        background: 'radial-gradient(ellipse at 50% 50%, rgba(124,58,237,0.3) 0%, transparent 65%)',
        filter: 'blur(48px)',
      }} />

      {/* Main reader card */}
      <div className="relative rounded-xl overflow-hidden" style={{
        background: 'linear-gradient(160deg, #14112e 0%, #0d0c1f 100%)',
        border: '1px solid rgba(167,139,250,0.15)',
        boxShadow: '0 28px 72px rgba(0,0,0,0.6)',
      }}>
        {/* Scene image area */}
        <div className="relative h-44 overflow-hidden" style={{
          background: 'linear-gradient(150deg, #200d50 0%, #0c1535 100%)',
        }}>
          <div className="absolute inset-0" style={{
            background: 'radial-gradient(ellipse at 35% 65%, rgba(124,58,237,0.5) 0%, transparent 58%)',
          }} />
          <div className="absolute inset-0" style={{
            background: 'radial-gradient(ellipse at 80% 25%, rgba(245,158,11,0.15) 0%, transparent 50%)',
          }} />
          {/* Subtle star field */}
          <svg className="absolute inset-0 w-full h-full opacity-40" preserveAspectRatio="xMidYMid slice">
            {[
              [20,18],[55,8],[78,22],[88,14],[40,30],[65,40],[12,35],[95,38],
            ].map(([x,y], i) => (
              <circle key={i} cx={`${x}%`} cy={`${y}%`} r="1" fill="white"
                style={{ animation: `twinkle ${3 + (i * 0.4)}s ease-in-out infinite ${i * 0.3}s` }} />
            ))}
          </svg>
          {/* Fade bottom */}
          <div className="absolute bottom-0 left-0 right-0 h-16" style={{
            background: 'linear-gradient(to top, #0d0c1f, transparent)',
          }} />
          {/* Chapter badge */}
          <div className="absolute top-3.5 left-4 flex items-center gap-1.5 px-2.5 py-1 rounded-full" style={{
            background: 'rgba(124,58,237,0.28)',
            border: '1px solid rgba(167,139,250,0.3)',
          }}>
            <BookMarked size={9} className="text-violet-300" />
            <span className="text-[10px] font-semibold text-violet-300">Chapter 2 · The Oracle&apos;s Chamber</span>
          </div>
        </div>

        {/* Story text */}
        <div className="px-5 pt-4 pb-2">
          <p className="text-sm leading-relaxed text-white/75">
            The oracle&apos;s eyes turn silver as she faces you. &ldquo;Three truths I know about your path — but you may only hear one.&rdquo;
          </p>
        </div>

        {/* Choices */}
        <div className="px-5 pb-5 pt-2.5 flex flex-col gap-2">
          <button tabIndex={-1} className="w-full text-left px-4 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between" style={{
            background: 'rgba(124,58,237,0.15)',
            border: '1px solid rgba(167,139,250,0.38)',
            color: '#c4b5fd',
          }}>
            <span>&ldquo;Tell me about the darkness ahead.&rdquo;</span>
            <ArrowRight size={11} className="opacity-60 shrink-0 ml-2" />
          </button>
          <button tabIndex={-1} className="w-full text-left px-4 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between" style={{
            background: 'rgba(245,158,11,0.08)',
            border: '1px solid rgba(245,158,11,0.25)',
            color: '#fbbf24',
          }}>
            <span>&ldquo;Reveal who I was before the curse.&rdquo;</span>
            <ArrowRight size={11} className="opacity-60 shrink-0 ml-2" />
          </button>
          <button tabIndex={-1} className="w-full text-left px-4 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between" style={{
            border: '1px solid rgba(255,255,255,0.07)',
            color: 'rgba(255,255,255,0.32)',
          }}>
            <span>&ldquo;I don&apos;t trust her — walk away.&rdquo;</span>
            <ArrowRight size={11} className="opacity-40 shrink-0 ml-2" />
          </button>
        </div>
      </div>

      {/* Floating: character stats */}
      <div className="absolute -right-4 top-7 rounded-xl p-3 hidden lg:block" style={{
        background: '#13112c',
        border: '1px solid rgba(167,139,250,0.18)',
        boxShadow: '0 8px 32px rgba(0,0,0,0.45)',
        transform: 'rotate(3.5deg)',
      }}>
        <p className="text-[9px] font-bold text-violet-400/50 uppercase tracking-wider mb-2.5">Arwen</p>
        <div className="flex flex-col gap-1.5 w-28">
          {([
            ['HP',    '65%', '#22c55e'],
            ['Mana',  '40%', '#a78bfa'],
            ['Gold',  '80%', '#f59e0b'],
          ] as const).map(([label, pct, color]) => (
            <div key={label} className="flex items-center gap-2">
              <span className="text-[9px] w-8" style={{ color: 'rgba(255,255,255,0.38)' }}>{label}</span>
              <div className="flex-1 h-1 rounded-full" style={{ background: 'rgba(255,255,255,0.08)' }}>
                <div className="h-full rounded-full" style={{ width: pct, background: color }} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Floating: endings count */}
      <div className="absolute -left-4 bottom-12 rounded-xl px-3 py-2 hidden lg:flex items-center gap-2" style={{
        background: '#0d0c1e',
        border: '1px solid rgba(245,158,11,0.24)',
        boxShadow: '0 8px 32px rgba(0,0,0,0.45)',
        transform: 'rotate(-2.5deg)',
      }}>
        <GitBranch size={13} className="text-amber-400 shrink-0" />
        <div>
          <p className="text-[11px] font-bold text-amber-400">12 endings</p>
          <p className="text-[9px]" style={{ color: 'rgba(255,255,255,0.28)' }}>across 4 chapters</p>
        </div>
      </div>
    </div>
  )
}

/* ── Landing Page ────────────────────────────────────────────────── */

const STEPS = [
  { title: 'Map it on the canvas', body: 'Drag scenes onto an infinite canvas and connect them with choices. You can see every branch, and every dead end, at a glance.' },
  { title: 'Write and illustrate', body: 'Write each scene, then generate a cinematic image for it. No design skills needed.' },
  { title: 'Publish, release and earn', body: 'Publish with one click and share the link. Release new chapters as you write them, and readers who follow you hear about each one.' },
]

const FEATURES = [
  { title: 'World Builder', body: 'RPG-style adventures with a cast of heroes and foes. Attributes like HP, Gold and Strength shift with every choice, and foe encounters bring turn-based combat.' },
  { title: 'Chapters on your schedule', body: 'Break long stories into chapters and release them one at a time: now, on a date you pick, or when they are ready. Followers get a notification and an email for each new chapter.' },
  { title: 'Sell your chapters', body: 'On Monthly or Yearly, readers can pay to unlock chapters or the whole story. The first chapter is always free, the money goes to your bank, and you keep 90%.' },
  { title: 'Tips from readers', body: 'Readers who love your story can leave a one-off tip, no account needed.' },
  { title: 'Dead-end checks', body: 'Built-in validation catches scenes with nowhere to go before your readers find them.' },
  { title: 'Audience controls', body: 'Set age ratings and genre tags so the right readers find the right story.' },
  { title: 'Ratings and reviews', body: 'Readers rate and review the endings they reach, so good stories rise on Explore.' },
  { title: 'Free to read', body: 'Reading and browsing are always free, on any device, with no account needed.' },
]

const READER_POINTS = [
  'A clean, distraction-free reading layout',
  'Scene illustrations for every moment',
  'Live character stats in World Builder stories',
  'Turn-based combat with items and abilities',
  'Ratings and reviews at every ending',
  'Works on phone, tablet and desktop',
]

export default function LandingPage({ art = [] }: { art?: ShowcaseImage[] }) {
  const { amount: minPrice, interval: minInterval, trialDays } = usePricingText()
  const [latestPost, setLatestPost] = useState<LatestPost | null>(null)

  useEffect(() => {
    fetch('/api/blog?limit=1')
      .then(r => r.json())
      .then((posts: LatestPost[]) => { if (posts[0]) setLatestPost(posts[0]) })
      .catch(() => {})
  }, [])

  return (
    <div className="flex flex-col">

      {/* ── Hero ── */}
      {/* -mt-16 pulls the hero behind the transparent sticky header (h-16 = 64px) */}
      <section className="-mt-16 px-4 sm:px-6 pt-32 pb-20 sm:pt-40 sm:pb-28" style={{ background: INK_BG }}>
        <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-16">
          <div style={{ animation: 'hero-rise 0.75s cubic-bezier(0.22,1,0.36,1) 0.05s both' }}>
            <h1
              className="font-extrabold text-white leading-[1.02]"
              style={{ fontSize: 'clamp(2.5rem, 5vw, 3.75rem)', letterSpacing: '-0.03em', textWrap: 'balance' } as React.CSSProperties}
            >
              Write stories where every choice matters
            </h1>
            <p className="mt-6 max-w-xl text-lg sm:text-xl text-violet-100/80 leading-relaxed">
              Design branching adventures on a visual canvas, from classic choose your own adventure stories to full RPG worlds with characters and combat.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-4">
              <GradientButton href="/sign-up" onClick={() => analytics.landingSignInClicked('hero')}>
                Start writing free <ArrowRight size={16} aria-hidden />
              </GradientButton>
              <TextLink href="/demo">Try the editor without an account</TextLink>
            </div>
            <p className="mt-6 text-sm text-violet-200/70">
              {trialDays > 0
                ? 'Your first story is free. No card needed.'
                : `Plans start at ${minPrice}/${minInterval}.`}
            </p>
          </div>
          <div className="w-full max-w-lg justify-self-center lg:justify-self-end" style={{ animation: 'hero-rise 0.85s cubic-bezier(0.22,1,0.36,1) 0.18s both' }}>
            <HeroStoryViz />
          </div>
        </div>
      </section>

      {/* ── How it works ── */}
      <Section heading="From idea to adventure in an afternoon" intro={<p>No code and no file juggling. If you can outline a plot, you can build one.</p>}>
        <Steps items={STEPS} />
      </Section>

      {/* ── What readers get, shown with real community stories ── */}
      <section className="px-4 sm:px-6 py-20 sm:py-28" style={{ background: INK_BG }}>
        <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-16">
          <div>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-white leading-[1.1]" style={{ letterSpacing: '-0.025em', textWrap: 'balance' } as React.CSSProperties}>
              Your readers get a story, not a flowchart
            </h2>
            <p className="mt-5 text-lg text-violet-100/80 leading-relaxed">
              Every scene loads fast, choices are a tap away, and illustrations carry the mood from one decision to the next.
            </p>
            <ul className="mt-8 grid gap-x-8 gap-y-3 sm:grid-cols-2">
              {READER_POINTS.map(item => (
                <li key={item} className="flex items-start gap-3 text-base text-violet-50/90">
                  <Check size={16} className="mt-1 shrink-0 text-amber-300" aria-hidden />
                  {item}
                </li>
              ))}
            </ul>
            <div className="mt-9">
              <TextLink href="/explore">Read a community story</TextLink>
            </div>
          </div>
          {art.length > 0 && <StoryArt images={art} />}
        </div>
      </section>

      {/* ── Features ── */}
      <Section heading="Built for the story, not the software">
        <FeatureList items={FEATURES} />
      </Section>

      {/* ── Latest from the blog ── */}
      {latestPost && (
        <section className="bg-[#f9f7fc] px-4 sm:px-6 py-20 sm:py-24">
          <div className="mx-auto max-w-6xl">
            <div className="flex items-baseline justify-between gap-6">
              <h2 className="text-2xl sm:text-3xl font-extrabold" style={{ color: '#1e0a3c', letterSpacing: '-0.02em' }}>
                From the blog
              </h2>
              <Link href="/blog" className="inline-flex items-center gap-1.5 text-sm font-semibold text-violet-800 underline decoration-violet-300 underline-offset-4 hover:decoration-violet-700">
                All articles
              </Link>
            </div>
            <Link
              href={`/blog/${latestPost.slug}`}
              className="group mt-8 grid items-center gap-8 border-t border-gray-200 pt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-12 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-400"
            >
              {latestPost.heroImageUrl ? (
                <div className="relative aspect-[16/10] overflow-hidden rounded-2xl">
                  <Image
                    src={latestPost.heroImageUrl}
                    alt=""
                    fill
                    className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                    unoptimized
                  />
                </div>
              ) : null}
              <div>
                <p className="text-sm text-gray-500">{latestPost.category} · {latestPost.readingMinutes} min read</p>
                <h3
                  className="mt-3 text-2xl lg:text-3xl font-extrabold leading-tight transition-colors group-hover:text-violet-800"
                  style={{ color: '#1e0a3c', letterSpacing: '-0.02em', textWrap: 'balance' } as React.CSSProperties}
                >
                  {latestPost.title}
                </h3>
                <p className="mt-4 text-lg text-gray-600 leading-relaxed line-clamp-3">{latestPost.description}</p>
                <span className="mt-6 inline-flex items-center gap-2 text-base font-semibold text-violet-800">
                  Read the article
                  <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" aria-hidden />
                </span>
              </div>
            </Link>
          </div>
        </section>
      )}

      {/* ── CTA ── */}
      <ClosingCta
        heading="Ready to tell your story?"
        body="Join the writers building branching adventures their readers keep coming back to."
        note={`Plans from ${minPrice}/${minInterval}. Cancel anytime.`}
        secondary={{ href: '/explore', label: 'Browse stories' }}
        onPrimaryClick={() => analytics.landingSignInClicked('cta_bottom')}
      />
    </div>
  )
}
