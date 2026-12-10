import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import type { ShowcaseImage } from '@/lib/showcase'

// Shared building blocks for marketing and content pages. One spatial system:
// a dark, left-aligned opening with real story art, then light editorial sections
// (heading column + content column), rule-separated lists instead of card grids,
// and a dark closing band. The amber gradient appears once per page, on the hero CTA.

export const INK_BG = 'linear-gradient(160deg, #1a1025 0%, #0f172a 60%, #1a1025 100%)'
const PRIMARY_GRADIENT = 'linear-gradient(135deg, #f59e0b, #f97316)'
const HEADING_INK = '#1e0a3c'

type Icon = React.ComponentType<{ size?: number; className?: string; 'aria-hidden'?: boolean }>

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400'

// ── Actions ──────────────────────────────────────────────────────────────

export function GradientButton({ href, children, onClick }: { href: string; children: React.ReactNode; onClick?: () => void }) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-lg px-6 py-3.5 text-base font-bold text-gray-900 shadow-xl transition-transform hover:scale-[1.03] ${focusRing}`}
      style={{ background: PRIMARY_GRADIENT }}
    >
      {children}
    </Link>
  )
}

export function AmberButton({ href, children, onClick }: { href: string; children: React.ReactNode; onClick?: () => void }) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-lg bg-amber-500 px-6 py-3 text-sm font-bold text-gray-900 transition-colors hover:bg-amber-400 ${focusRing}`}
    >
      {children}
    </Link>
  )
}

export function TextLink({ href, children, tone = 'dark' }: { href: string; children: React.ReactNode; tone?: 'dark' | 'light' }) {
  return (
    <Link
      href={href}
      className={`inline-flex items-center gap-1.5 text-sm font-semibold underline underline-offset-4 ${focusRing} ${
        tone === 'dark'
          ? 'text-violet-100/90 decoration-violet-300/40 hover:text-white hover:decoration-white'
          : 'text-violet-800 decoration-violet-300 hover:text-violet-950 hover:decoration-violet-700'
      }`}
    >
      {children}
    </Link>
  )
}

// ── Story art ────────────────────────────────────────────────────────────

function ArtCredit({ images }: { images: ShowcaseImage[] }) {
  const stories = [...new Map(images.map(i => [i.story, i])).values()]
  return (
    <figcaption className="mt-4 text-sm text-violet-200/70 leading-relaxed">
      Scene art from{' '}
      {stories.map((s, i) => (
        <span key={s.story}>
          <Link href={s.href} className="text-violet-100 underline underline-offset-4 decoration-violet-300/40 hover:text-white">{s.story}</Link>
          {i < stories.length - 2 ? ', ' : i === stories.length - 2 ? ' and ' : ''}
        </span>
      ))}
      , {stories.length > 1 ? 'stories' : 'a story'} written on StoryQuestor.
    </figcaption>
  )
}

function ArtTile({ image, className, priority }: { image: ShowcaseImage; className?: string; priority?: boolean }) {
  return (
    <Link href={image.href} className={`group relative block overflow-hidden rounded-2xl ${focusRing} ${className ?? ''}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={image.imageUrl}
        alt={`${image.scene}, a scene from ${image.story}`}
        className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
        {...(priority ? { fetchPriority: 'high' as const } : { loading: 'lazy' as const })}
      />
    </Link>
  )
}

/** One large scene with two beside it, or a single scene when only one is given. */
export function StoryArt({ images }: { images: ShowcaseImage[] }) {
  if (images.length === 0) return null
  const [lead, ...rest] = images
  return (
    <figure>
      {rest.length >= 2 ? (
        <div className="grid aspect-[4/3] grid-cols-3 grid-rows-2 gap-3">
          <ArtTile image={lead} className="col-span-2 row-span-2" priority />
          <ArtTile image={rest[0]} />
          <ArtTile image={rest[1]} />
        </div>
      ) : (
        <ArtTile image={lead} className="aspect-[4/3]" priority />
      )}
      <ArtCredit images={images.slice(0, 3)} />
    </figure>
  )
}

// ── Opening ──────────────────────────────────────────────────────────────

export function MarketingHero({
  title,
  subtitle,
  actions,
  note,
  art,
}: {
  title: string
  subtitle: React.ReactNode
  actions?: React.ReactNode
  note?: React.ReactNode
  art?: ShowcaseImage[]
}) {
  const hasArt = !!art && art.length > 0
  return (
    <section className="-mt-16 px-4 sm:px-6 pt-28 sm:pt-32 pb-20 sm:pb-24" style={{ background: INK_BG }}>
      <div className={`mx-auto max-w-6xl ${hasArt ? 'grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-16' : ''}`}>
        <div className={hasArt ? '' : 'max-w-3xl'}>
          <h1
            className="font-extrabold text-white leading-[1.05]"
            style={{ fontSize: 'clamp(2.5rem, 5vw, 3.75rem)', letterSpacing: '-0.03em', textWrap: 'balance' } as React.CSSProperties}
          >
            {title}
          </h1>
          <div className="mt-6 max-w-xl text-lg text-violet-100/80 leading-relaxed">{subtitle}</div>
          {actions && <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-4">{actions}</div>}
          {note && <p className="mt-6 text-sm text-violet-200/70">{note}</p>}
        </div>
        {hasArt && <StoryArt images={art} />}
      </div>
    </section>
  )
}

/** Opening for guide and history articles: a way back to the hub, the title, and the deck. */
export function ArticleHero({
  hub,
  title,
  deck,
}: {
  hub?: { href: string; label: string }
  title: string
  deck: React.ReactNode
}) {
  return (
    <header className="-mt-16 px-4 sm:px-6 pt-28 sm:pt-32 pb-16 sm:pb-20" style={{ background: INK_BG }}>
      <div className="mx-auto max-w-3xl">
        {hub && (
          <Link
            href={hub.href}
            className={`mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-violet-200/80 hover:text-white ${focusRing}`}
          >
            <ArrowRight size={14} className="rotate-180" aria-hidden />
            {hub.label}
          </Link>
        )}
        <h1
          className="font-extrabold text-white leading-[1.05]"
          style={{ fontSize: 'clamp(2.5rem, 5vw, 3.75rem)', letterSpacing: '-0.03em', textWrap: 'balance' } as React.CSSProperties}
        >
          {title}
        </h1>
        <p className="mt-6 text-xl text-violet-100/80 leading-relaxed">{deck}</p>
      </div>
    </header>
  )
}

// ── Light editorial sections ─────────────────────────────────────────────

/**
 * Heading in a narrow column, content in a wide one. On small screens they stack.
 * `tint` gives a section a faint parchment ground when two light sections meet.
 */
export function Section({
  heading,
  intro,
  children,
  tint,
  id,
}: {
  heading: string
  intro?: React.ReactNode
  children?: React.ReactNode
  tint?: boolean
  id?: string
}) {
  const headingId = id ? `${id}-heading` : undefined
  return (
    <section id={id} aria-labelledby={headingId} className={`px-4 sm:px-6 py-20 sm:py-28 ${tint ? 'bg-[#f9f7fc]' : 'bg-white'}`}>
      <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <h2
            id={headingId}
            className="text-3xl sm:text-4xl font-extrabold leading-[1.1]"
            style={{ color: HEADING_INK, letterSpacing: '-0.025em', textWrap: 'balance' } as React.CSSProperties}
          >
            {heading}
          </h2>
          {intro && <div className="mt-4 text-base text-gray-600 leading-relaxed">{intro}</div>}
        </div>
        <div>{children}</div>
      </div>
    </section>
  )
}

export function Prose({ children }: { children: React.ReactNode }) {
  return (
    <div className="max-w-[65ch] space-y-5 text-lg text-gray-700 leading-relaxed [&_a]:font-medium [&_a]:text-violet-800 [&_a]:underline [&_a]:decoration-violet-300 [&_a]:underline-offset-4 hover:[&_a]:decoration-violet-700">
      {children}
    </div>
  )
}

/** Features as a two-column list separated by rules, not a grid of boxes. */
export function FeatureList({ items }: { items: { title: string; body: string; icon?: Icon }[] }) {
  return (
    <ul className="grid gap-x-10 sm:grid-cols-2">
      {items.map(f => (
        <li key={f.title} className="border-t border-gray-200 py-6">
          <p className="flex items-center gap-2.5 text-lg font-bold" style={{ color: HEADING_INK }}>
            {f.icon && <f.icon size={18} className="shrink-0 text-amber-600" aria-hidden />}
            {f.title}
          </p>
          <p className="mt-2 text-base text-gray-600 leading-relaxed">{f.body}</p>
        </li>
      ))}
    </ul>
  )
}

/** A sequence the reader follows in order, so the numbers carry meaning. */
export function Steps({ items }: { items: { title: string; body: string }[] }) {
  return (
    <ol className="border-t border-gray-200">
      {items.map((s, i) => (
        <li key={s.title} className="grid grid-cols-[3rem_minmax(0,1fr)] gap-4 border-b border-gray-200 py-6">
          <span className="text-3xl font-extrabold text-amber-600 tabular-nums leading-none" aria-hidden style={{ letterSpacing: '-0.03em' }}>
            {i + 1}
          </span>
          <div>
            <p className="text-lg font-bold" style={{ color: HEADING_INK }}>{s.title}</p>
            <p className="mt-1.5 text-base text-gray-600 leading-relaxed">{s.body}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}

export function FaqList({ faqs }: { faqs: { q: string; a: string }[] }) {
  return (
    <div className="border-t border-gray-200">
      {faqs.map(f => (
        <details key={f.q} className="group border-b border-gray-200">
          <summary className={`flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-lg font-semibold hover:text-violet-800 [&::-webkit-details-marker]:hidden ${focusRing}`} style={{ color: HEADING_INK }}>
            {f.q}
            <span aria-hidden className="text-2xl leading-none text-violet-500 transition-transform duration-200 group-open:rotate-45">+</span>
          </summary>
          <p className="-mt-1 max-w-[65ch] pb-6 text-base text-gray-600 leading-relaxed">{f.a}</p>
        </details>
      ))}
    </div>
  )
}

// ── Closing ──────────────────────────────────────────────────────────────

export function ClosingCta({
  heading,
  body,
  primary = { href: '/sign-up', label: 'Start writing free' },
  secondary = { href: '/explore', label: 'Read stories first' },
  note,
  onPrimaryClick,
}: {
  heading: string
  body?: string
  note?: string
  onPrimaryClick?: () => void
  primary?: { href: string; label: string }
  secondary?: { href: string; label: string } | null
}) {
  return (
    <section className="px-4 sm:px-6 py-20 sm:py-24" style={{ background: INK_BG }}>
      <div className="mx-auto flex max-w-6xl flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <h2 className="text-3xl sm:text-4xl font-extrabold text-white leading-[1.1]" style={{ letterSpacing: '-0.025em', textWrap: 'balance' } as React.CSSProperties}>
            {heading}
          </h2>
          {body && <p className="mt-4 text-lg text-violet-100/80 leading-relaxed">{body}</p>}
          {note && <p className="mt-3 text-sm text-violet-200/70">{note}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <AmberButton href={primary.href} onClick={onPrimaryClick}>{primary.label} <ArrowRight size={15} aria-hidden /></AmberButton>
          {secondary && <TextLink href={secondary.href}>{secondary.label}</TextLink>}
        </div>
      </div>
    </section>
  )
}

// ── Indexes ──────────────────────────────────────────────────────────────

/** A table of contents for a hub page. Entries are numbered because they're a suggested reading order. */
export function IndexList({ items }: { items: { href: string; title: string; description: string }[] }) {
  return (
    <ol className="border-t border-gray-200">
      {items.map((item, i) => (
        <li key={item.href} className="border-b border-gray-200">
          <Link
            href={item.href}
            className={`group grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-baseline gap-4 py-7 sm:grid-cols-[4rem_minmax(0,1fr)_auto] ${focusRing}`}
          >
            <span className="text-base font-bold text-gray-400 tabular-nums" aria-hidden>{String(i + 1).padStart(2, '0')}</span>
            <span>
              <span
                className="block text-2xl font-extrabold leading-tight transition-colors group-hover:text-violet-800"
                style={{ color: HEADING_INK, letterSpacing: '-0.02em' }}
              >
                {item.title}
              </span>
              <span className="mt-2 block max-w-[60ch] text-base text-gray-600 leading-relaxed">{item.description}</span>
            </span>
            <ArrowRight size={20} aria-hidden className="self-center text-violet-700 transition-transform group-hover:translate-x-1" />
          </Link>
        </li>
      ))}
    </ol>
  )
}
