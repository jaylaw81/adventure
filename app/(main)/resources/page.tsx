import type { Metadata } from 'next'
import Link from 'next/link'
import { Library, Scroll, Terminal, Film } from 'lucide-react'
import JsonLd from '@/components/JsonLd'
import { getShowcase } from '@/lib/showcase'
import { MarketingHero, Section, IndexList, ClosingCta } from '@/components/marketing/Marketing'

const SITE_URL = 'https://www.storyquestor.com'

export const metadata: Metadata = {
  title: { absolute: 'Interactive Fiction Resources — History & Reference | StoryQuestor' },
  description: 'The history of interactive fiction, text adventures, visual novels, and the Choose Your Own Adventure book series — a reference library for fans of branching stories.',
  alternates: { canonical: `${SITE_URL}/resources` },
}

interface ResourceEntry {
  slug: string
  title: string
  description: string
  icon: React.ComponentType<{ size?: number; className?: string }>
  live: boolean
}

const RESOURCE_ENTRIES: ResourceEntry[] = [
  {
    slug: 'choose-your-own-adventure-history',
    title: 'Choose Your Own Adventure — History, Books & Series Guide',
    description: '184 books, 250 million copies sold — the complete story of the series that made branching books a household name.',
    icon: Scroll,
    live: true,
  },
  {
    slug: 'interactive-fiction-history',
    title: 'The History of Interactive Fiction',
    description: 'From 1970s gamebooks and mainframe text adventures to hypertext, visual novels, and modern branching apps.',
    icon: Library,
    live: true,
  },
  {
    slug: 'text-adventure-history',
    title: 'Text Adventure History',
    description: 'How Colossal Cave Adventure and Zork invented parser fiction — and why typing commands was once the whole genre.',
    icon: Terminal,
    live: true,
  },
  {
    slug: 'visual-novels-guide',
    title: 'The Visual Novel Guide',
    description: 'What a visual novel is, where the format came from, and the titles that defined it.',
    icon: Film,
    live: true,
  },
]

export default async function ResourcesIndexPage() {
  const art = await getShowcase(["archway", "vault", "ritual"])
  const live = RESOURCE_ENTRIES.filter(e => e.live)
  const upcoming = RESOURCE_ENTRIES.filter(e => !e.live)

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Interactive Fiction Resources',
    description: 'A reference library covering the history of interactive fiction, gamebooks, text adventures, and visual novels.',
    url: `${SITE_URL}/resources`,
    hasPart: live.map(e => ({
      '@type': 'Article',
      headline: e.title,
      url: `${SITE_URL}/resources/${e.slug}`,
    })),
  }

  return (
    <div className="flex flex-col">
      <JsonLd data={schema} />

      <MarketingHero
        title="Interactive fiction, from 1975 to now"
        subtitle="The history behind the medium: the gamebooks, text adventures and visual novels that taught readers to expect a say in the story, and the people who made them."
        art={art}
      />

      <Section
        heading="Histories and deep dives"
        intro={<p>Looking for craft advice, not history? <Link href="/guide" className="font-medium text-violet-800 underline decoration-violet-300 underline-offset-4 hover:decoration-violet-700">Read the writing guide</Link>.</p>}
      >
        <IndexList items={live.map(e => ({ href: `/resources/${e.slug}`, title: e.title, description: e.description }))} />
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
        heading="Inspired by the history? Write the next chapter."
        body="StoryQuestor gives you a free visual canvas to build branching stories of your own."
        secondary={{ href: '/explore', label: 'Browse stories' }}
      />
    </div>
  )
}
