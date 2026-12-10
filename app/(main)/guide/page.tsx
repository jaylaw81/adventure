import type { Metadata } from 'next'
import Link from 'next/link'
import { BookOpen, GitBranch, Split, Flag, Layers, Drama, Download } from 'lucide-react'
import JsonLd from '@/components/JsonLd'
import { getShowcase } from '@/lib/showcase'
import { MarketingHero, Section, IndexList, ClosingCta } from '@/components/marketing/Marketing'

const SITE_URL = 'https://www.storyquestor.com'

export const metadata: Metadata = {
  title: { absolute: 'The Interactive Fiction Writing Guide | StoryQuestor' },
  description: 'Learn how to write branching stories, craft meaningful choices, and structure interactive fiction — a growing library of practical guides for storytellers.',
  alternates: { canonical: `${SITE_URL}/guide` },
}

interface GuideEntry {
  slug: string
  title: string
  description: string
  icon: React.ComponentType<{ size?: number; className?: string }>
  live: boolean
}

const GUIDE_ENTRIES: GuideEntry[] = [
  {
    slug: 'what-is-interactive-fiction',
    title: 'What Is Interactive Fiction?',
    description: 'A complete introduction to the medium — what makes a story "interactive," the major forms it takes, and how it differs from a video game or a novel.',
    icon: BookOpen,
    live: true,
  },
  {
    slug: 'how-to-write-branching-stories',
    title: 'How to Write Branching Stories',
    description: 'A practical, step-by-step approach to planning and drafting a story with multiple paths without losing track of your own plot.',
    icon: GitBranch,
    live: true,
  },
  {
    slug: 'how-to-create-meaningful-choices',
    title: 'How to Create Meaningful Choices',
    description: 'Why some branching choices feel weighty and others feel fake — and the craft techniques that separate the two.',
    icon: Split,
    live: true,
  },
  {
    slug: 'how-to-write-multiple-endings',
    title: 'How to Write Multiple Endings',
    description: 'Designing endings that all feel earned, so readers who explore every path are rewarded rather than punished.',
    icon: Flag,
    live: true,
  },
  {
    slug: 'branching-story-structure',
    title: 'Branching Story Structure Explained',
    description: 'Diamonds, hubs, gauntlets, and time-loops — the handful of structural patterns almost every branching story is built from.',
    icon: Layers,
    live: true,
  },
  {
    slug: 'interactive-fiction-genres',
    title: 'Interactive Fiction Genres',
    description: 'How branching structure interacts with genre conventions — from horror and mystery to romance and epic fantasy.',
    icon: Drama,
    live: true,
  },
  {
    slug: 'export-to-twine',
    title: 'How to Export Your Story to Twine',
    description: 'Download a StoryQuestor story as a Twine 2 file, import it into Twine, and know exactly what carries over.',
    icon: Download,
    live: true,
  },
]

export default async function GuideIndexPage() {
  const art = await getShowcase(["hall", "stair", "garden"])
  const live = GUIDE_ENTRIES.filter(e => e.live)
  const upcoming = GUIDE_ENTRIES.filter(e => !e.live)

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'The Interactive Fiction Writing Guide',
    description: 'A growing library of practical guides for writing branching, interactive stories.',
    url: `${SITE_URL}/guide`,
    hasPart: live.map(e => ({
      '@type': 'Article',
      headline: e.title,
      url: `${SITE_URL}/guide/${e.slug}`,
    })),
  }

  return (
    <div className="flex flex-col">
      <JsonLd data={schema} />

      <MarketingHero
        title="The interactive fiction writing guide"
        subtitle="Craft lessons for writing branching stories, whether you're plotting your first choose your own adventure or refining your tenth. Read them in order or jump to the problem in front of you."
        art={art}
      />

      <Section
        heading="Seven guides, in reading order"
        intro={<p>Looking for the history, not the how-to? <Link href="/resources" className="font-medium text-violet-800 underline decoration-violet-300 underline-offset-4 hover:decoration-violet-700">Browse the resources</Link>.</p>}
      >
        <IndexList items={live.map(e => ({ href: `/guide/${e.slug}`, title: e.title, description: e.description }))} />
        {upcoming.length > 0 && (
          <div className="mt-12">
            <h3 className="text-lg font-bold text-gray-700">Being written now</h3>
            <ul className="mt-3 space-y-2 text-base text-gray-500">
              {upcoming.map(e => <li key={e.slug}>{e.title}</li>)}
            </ul>
          </div>
        )}
      </Section>

      <ClosingCta
        heading="Put the craft into practice"
        body="StoryQuestor gives you a visual canvas for branching stories. No code, just scenes and choices."
        secondary={{ href: '/how-to', label: 'See how StoryQuestor works' }}
      />
    </div>
  )
}
