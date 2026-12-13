import PhotoCredit from '@/components/shared/PhotoCredit'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { Tag, Users, ShieldOff, GitBranch, Flag, Star } from 'lucide-react'
import type { Metadata } from 'next'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getAdventure, getStartNode, getAuthorByEmail, getRelatedStories, getStoryLandingStats } from '@/lib/queries'
import TipButton from '@/components/tips/TipButton'
import {
  getTipRecipientByEmail,
  canReceiveTips,
  TIP_PRESETS_CENTS,
  TIP_MIN_CENTS,
  TIP_MAX_CENTS,
  TIP_MESSAGE_MAX,
} from '@/lib/tips'
import { canViewMemberStory } from '@/lib/orgAccess'
import type { Adventure } from '@/lib/schema'
import StartStoryButton from '@/components/reader/StartStoryButton'
import ReportButton from '@/components/reader/ReportButton'
import ReviewsSection from '@/components/reader/ReviewsSection'
import RelatedStories from '@/components/reader/RelatedStories'
import JsonLd from '@/components/JsonLd'

// Shared by /story/[slug] (the canonical public URL) and /play/[id] (fallback for stories without a slug).

const SITE_URL = 'https://www.storyquestor.com'
const EXCERPT_WORDS = 90

const AUDIENCE_SCHEMA: Record<string, string> = {
  all: 'All Ages',
  teens: 'Teenagers',
  adults: 'Adults',
}

const AUDIENCE_LABEL: Record<string, string> = {
  all: 'All Ages',
  teens: 'Teens',
  adults: 'Adults Only',
}

/** Canonical public URL path for a story's landing page. */
export function storyLandingPath(adventure: Pick<Adventure, 'id' | 'storySlug'>): string {
  return adventure.storySlug ? `/story/${adventure.storySlug}` : `/play/${adventure.id}`
}

function excerpt(text: string): { text: string; truncated: boolean } {
  const words = text.trim().split(/\s+/)
  if (words.length <= EXCERPT_WORDS) return { text: text.trim(), truncated: false }
  return { text: words.slice(0, EXCERPT_WORDS).join(' ').replace(/[,;:—-]+$/, ''), truncated: true }
}

export async function storyLandingMetadata(id: string): Promise<Metadata> {
  const adventure = await getAdventure(id)
  if (!adventure) return { title: 'Story Not Found' }

  const url = `${SITE_URL}${storyLandingPath(adventure)}`
  const title = `${adventure.title} | StoryQuestor`
  const description = adventure.description || `Play "${adventure.title}" — a free branching interactive story on StoryQuestor. Make choices and shape how it ends.`
  const tags: string[] = (() => { try { return JSON.parse(adventure.tags ?? '[]') } catch { return [] } })()
  const ogImage = `${SITE_URL}/play/${id}/opengraph-image`

  return {
    title: { absolute: title },
    description,
    keywords: ['interactive story', 'choose your own adventure', 'branching story', ...tags],
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      type: 'article',
      url,
      images: [{ url: ogImage, width: 1200, height: 630, alt: adventure.title }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImage],
    },
  }
}

export default async function StoryLanding({ id }: { id: string }) {
  const [adventure, startNode, session] = await Promise.all([
    getAdventure(id),
    getStartNode(id),
    getServerSession(authOptions),
  ])

  if (!adventure) notFound()
  if (!startNode) redirect('/')

  const author = adventure.userEmail ? await getAuthorByEmail(adventure.userEmail) : null

  // Block private stories from non-owners
  const isOwner = !!session?.user?.email && session.user.email === adventure.userEmail
  const isAdmin = !!session?.user?.isAdmin
  const isOrgAdmin = session?.user?.tier === 'organization'
  if (!adventure.isPublic && !isOwner && !isAdmin) {
    const orgAccess = session?.user?.email && adventure.userEmail
      ? await canViewMemberStory(session.user.email, adventure.userEmail)
      : false
    if (!orgAccess) notFound()
  }

  // Block suspended stories — org admins can still view
  if (adventure.status === 'suspended' && !isOrgAdmin && !isAdmin) notFound()

  // Block adults-only stories for non-adults and unauthenticated users
  if (adventure.audience === 'adults' && !session?.user?.isAdult) {
    return (
      <div className="max-w-lg mx-auto px-6 py-24 text-center">
        <ShieldOff size={48} className="mx-auto text-gray-300 mb-4" />
        <h1 className="text-2xl font-bold text-gray-800 mb-2">Adults Only Content</h1>
        <p className="text-gray-500 mb-6">
          {session
            ? 'You must be 18 or older to access this story. Update your date of birth in your profile settings.'
            : 'You must be signed in and 18 or older to access this story.'}
        </p>
        <Link
          href={session ? '/profile' : '/sign-in'}
          className="inline-flex items-center gap-2 px-5 py-3 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-medium transition-colors"
        >
          {session ? 'Go to Profile' : 'Sign In'}
        </Link>
      </div>
    )
  }

  const tags: string[] = (() => {
    try { return JSON.parse(adventure.tags ?? '[]') } catch { return [] }
  })()

  const [relatedStories, stats] = await Promise.all([
    getRelatedStories(id, tags, !!session?.user?.isAdult),
    getStoryLandingStats(id),
  ])

  // Tip eligibility for the author (never shown to the story's own owner — no self-tips)
  const tipRecipient = adventure.userEmail && !isOwner
    ? await getTipRecipientByEmail(adventure.userEmail)
    : null
  const showTip = !!tipRecipient?.username && canReceiveTips(tipRecipient)

  const audienceLabel = AUDIENCE_LABEL[adventure.audience ?? 'all'] ?? adventure.audience
  const isStorybook = adventure.storyType === 'storybook'
  const opening = startNode.content?.trim() ? excerpt(startNode.content) : null
  const startHref = `/play/${id}/${startNode.id}`

  const storySchema = {
    '@context': 'https://schema.org',
    // Book is a review-snippet-eligible type, so the rating can show as stars in search results
    '@type': 'Book',
    name: adventure.title,
    ...(adventure.description && { description: adventure.description }),
    url: `${SITE_URL}${storyLandingPath(adventure)}`,
    ...(tags.length > 0 && { genre: tags }),
    bookFormat: 'https://schema.org/EBook',
    interactivityType: 'active',
    isAccessibleForFree: true,
    inLanguage: adventure.language ?? 'en',
    audience: {
      '@type': 'Audience',
      audienceType: AUDIENCE_SCHEMA[adventure.audience ?? 'all'] ?? 'All Ages',
    },
    ...(author?.username && {
      author: { '@type': 'Person', name: author.displayName || author.username, url: `${SITE_URL}/u/${author.username}` },
    }),
    datePublished: new Date(adventure.createdAt).toISOString().split('T')[0],
    ...(startNode.imageUrl && { image: startNode.imageUrl }),
    ...(stats.reviewCount > 0 && stats.reviewAverage && {
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: Math.round(stats.reviewAverage * 10) / 10,
        ratingCount: stats.reviewCount,
        bestRating: 5,
        worstRating: 1,
      },
    }),
    publisher: {
      '@type': 'Organization',
      name: 'StoryQuestor',
      url: SITE_URL,
    },
  }

  return (
    <>
    <div className="-mt-16 pt-8 pb-4 px-6 relative overflow-hidden"
      style={{ background: 'linear-gradient(135deg, #3d0d7e 0%, #1e1040 50%, #0f172a 100%)' }}>
      <div className="absolute inset-0 pointer-events-none"
        style={{ background: 'radial-gradient(ellipse at 20% 80%, rgba(124,58,237,0.2) 0%, transparent 65%)' }} />
      <div className="relative max-w-2xl mx-auto pt-16">
        <Link href="/explore" className="inline-flex items-center gap-1 text-violet-300 hover:text-white text-sm transition-colors">
          ← Back to stories
        </Link>
      </div>
    </div>
    <div className="max-w-2xl mx-auto px-6 py-10">
      <JsonLd data={storySchema} />

      <div className="bg-white rounded-2xl shadow-sm border border-violet-100 overflow-hidden">
        {(() => {
          const coverCredit = isStorybook ? adventure.coverImageCredit : startNode.imageCredit
          const coverUrl = isStorybook ? (adventure as { coverImageUrl?: string | null }).coverImageUrl : startNode.imageUrl
          if (!coverUrl) {
            return (
              <div className="h-2" style={{ background: isStorybook ? 'linear-gradient(90deg, #14b8a6, #5eead4)' : 'linear-gradient(90deg, #7c3aed, #a78bfa)' }} />
            )
          }
          return (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={coverUrl}
                alt={adventure.title}
                className={isStorybook ? 'w-full aspect-[3/4] object-cover' : 'w-full h-56 object-cover'}
              />
              <PhotoCredit credit={coverCredit} className="px-8 pt-2 text-right text-xs text-gray-500" />
            </>
          )
        })()}

        <div className="p-8">
          <div className="flex items-start justify-between gap-4 mb-3">
            <h1 className="text-3xl font-extrabold" style={{ color: '#1e0a3c' }}>{adventure.title}</h1>
            <span className="shrink-0 inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-violet-100 text-violet-700">
              <Users size={11} />
              {audienceLabel}
            </span>
          </div>

          {author && (author.username || author.displayName) && (
            <div className="flex items-center justify-between gap-3 mb-3">
              {author.username ? (
                <Link href={`/u/${author.username}`} className="text-sm text-violet-500 hover:text-violet-700 transition-colors inline-block">
                  by @{author.username}
                </Link>
              ) : (
                <p className="text-sm text-gray-400">by {author.displayName}</p>
              )}
              {showTip && tipRecipient?.username && (
                <TipButton
                  username={tipRecipient.username}
                  displayName={tipRecipient.displayName}
                  adventureId={adventure.id}
                  presets={TIP_PRESETS_CENTS}
                  minCents={TIP_MIN_CENTS}
                  maxCents={TIP_MAX_CENTS}
                  messageMax={TIP_MESSAGE_MAX}
                  variant="solid"
                />
              )}
            </div>
          )}

          {adventure.description && (
            <p className="text-base leading-relaxed mb-5" style={{ color: '#374151' }}>{adventure.description}</p>
          )}

          {/* At-a-glance stats */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-gray-500 mb-5">
            {!isStorybook && stats.scenes > 0 && (
              <span className="inline-flex items-center gap-1.5"><GitBranch size={14} className="text-violet-400" />{stats.scenes} scenes</span>
            )}
            {isStorybook && stats.scenes > 0 && (
              <span className="inline-flex items-center gap-1.5"><GitBranch size={14} className="text-violet-400" />{stats.scenes} pages</span>
            )}
            {stats.endings > 0 && (
              <span className="inline-flex items-center gap-1.5"><Flag size={14} className="text-violet-400" />{stats.endings} {stats.endings === 1 ? 'ending' : 'endings'}</span>
            )}
            {stats.reviewCount > 0 && stats.reviewAverage && (
              <span className="inline-flex items-center gap-1.5">
                <Star size={14} className="text-amber-400 fill-amber-400" />
                {stats.reviewAverage.toFixed(1)} ({stats.reviewCount} {stats.reviewCount === 1 ? 'review' : 'reviews'})
              </span>
            )}
          </div>

          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-6">
              {tags.map(tag => (
                <span key={tag} className="inline-flex items-center gap-1 bg-amber-100 text-amber-700 text-xs px-2.5 py-1 rounded-full">
                  <Tag size={10} />
                  {tag}
                </span>
              ))}
            </div>
          )}

          <StartStoryButton
            href={startHref}
            audience={adventure.audience ?? 'all'}
          />
        </div>
      </div>

      {/* Opening scene excerpt — gives readers (and search engines) a taste of the actual writing */}
      {opening && (
        <section className="mt-8 bg-white rounded-2xl border border-violet-100 p-8">
          <h2 className="text-xs font-bold tracking-widest uppercase text-violet-500 mb-3">How it begins</h2>
          {startNode.title && (
            <p className="text-lg font-bold mb-2" style={{ color: '#1e0a3c' }}>{startNode.title}</p>
          )}
          <p className="text-base leading-relaxed whitespace-pre-line" style={{ color: '#374151' }}>
            {opening.text}{opening.truncated && '…'}
          </p>
          <Link href={startHref} className="inline-block mt-4 text-sm font-semibold text-violet-600 hover:text-violet-800 transition-colors">
            Keep reading and choose what happens next →
          </Link>
        </section>
      )}

      <RelatedStories stories={relatedStories} />

      <ReviewsSection adventureId={id} />

      <div className="flex items-center justify-between mt-8">
        <p className="text-xs text-gray-400">
          Made with{' '}
          <Link href="/" className="hover:text-violet-500 transition-colors">
            StoryQuestor
          </Link>
          {' · '}
          <Link href="/choose-your-own-adventure-maker" className="hover:text-violet-500 transition-colors">
            Make your own interactive story
          </Link>
        </p>
        <ReportButton adventureId={id} />
      </div>
    </div>
    </>
  )
}
