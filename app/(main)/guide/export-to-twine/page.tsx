import type { Metadata } from 'next'
import Link from 'next/link'
import { FileText, Link2, Tag, Image as ImageIcon, Map as MapIcon } from 'lucide-react'
import JsonLd from '@/components/JsonLd'
import RelatedReading from '@/components/content/RelatedReading'
import { ArticleHero, ClosingCta } from '@/components/marketing/Marketing'

const SITE_URL = 'https://www.storyquestor.com'
const PAGE_URL = `${SITE_URL}/guide/export-to-twine`

export const metadata: Metadata = {
  title: { absolute: 'How to Export Your Story to Twine | StoryQuestor' },
  description: 'Download a StoryQuestor story as a Twine 2 file, import it into Twine with Library → Import, and see exactly what carries over.',
  keywords: ['export to twine', 'twine 2 import', 'twine story file', 'harlowe', 'interactive fiction export'],
  alternates: { canonical: PAGE_URL },
  openGraph: {
    title: 'How to Export Your Story to Twine',
    description: 'Download a StoryQuestor story as a Twine 2 file and open it in Twine.',
    url: PAGE_URL,
    type: 'article',
    siteName: 'StoryQuestor',
    images: [{ url: `${SITE_URL}/storyquestor_share.png`, width: 1200, height: 630, alt: 'StoryQuestor: choose your own adventure. Create free, branching stories.' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'How to Export Your Story to Twine',
    description: 'Download a StoryQuestor story as a Twine 2 file and open it in Twine.',
    images: [`${SITE_URL}/storyquestor_share.png`],
  },
}

const STEPS = [
  { title: 'Open your story in the editor', body: 'From your dashboard, open the story you want to export.' },
  { title: 'Open Story Settings', body: 'Click Settings in the editor toolbar.' },
  { title: 'Download the Twine file', body: 'Under "Export to Twine", click Download Twine file. You\'ll get a single .html file named after your story.' },
  { title: 'Import it into Twine', body: 'In Twine 2 (desktop or twinery.org), choose Library → Import, pick the downloaded file, and your story appears in your library.' },
]

const CARRIES_OVER = [
  { icon: FileText, title: 'Scenes become passages', body: 'Each scene\'s title becomes the passage name and its text becomes the passage body. Your start scene is set as Twine\'s starting passage.' },
  { icon: Link2, title: 'Choices become links', body: 'Every choice is written as a Harlowe link to the scene it leads to, in the same order readers see them. Chapter endings link on to the next chapter.' },
  { icon: Tag, title: 'Chapters become tags', body: 'Scenes inside a chapter are tagged with the chapter name, so you can filter and highlight them in Twine.' },
  { icon: ImageIcon, title: 'Scene images come along', body: 'Scene images are included as image links pointing at their StoryQuestor URLs. They\'re linked, not embedded, so they need an internet connection to show.' },
  { icon: MapIcon, title: 'Your map layout is kept', body: 'Node Graph stories keep their canvas arrangement in Twine\'s story map. Block Builder and Storybook stories are laid out in a tidy grid.' },
]

export default function ExportToTwinePage() {
  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: 'How to Export Your Story to Twine',
    description: 'Download a StoryQuestor story as a Twine 2 file, import it into Twine, and see exactly what carries over.',
    url: PAGE_URL,
    datePublished: '2026-10-30',
    dateModified: '2026-10-30',
    author: { '@type': 'Organization', name: 'StoryQuestor', url: SITE_URL },
    publisher: { '@type': 'Organization', name: 'StoryQuestor', url: SITE_URL, logo: { '@type': 'ImageObject', url: `${SITE_URL}/icon.png` } },
    mainEntityOfPage: { '@type': 'WebPage', '@id': PAGE_URL },
  }
  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: 'Guide', item: `${SITE_URL}/guide` },
      { '@type': 'ListItem', position: 3, name: 'How to Export Your Story to Twine', item: PAGE_URL },
    ],
  }

  return (
    <div className="flex flex-col">
      <JsonLd data={articleSchema} />
      <JsonLd data={breadcrumbSchema} />

      {/* ── Hero ── */}
      <ArticleHero
        hub={{ href: '/guide', label: 'Writing guide' }}
        title="How to export your story to Twine"
        deck={<>Take any story you&apos;ve written on StoryQuestor into Twine 2, the open-source tool for interactive fiction, in a few clicks.</>}
      />

      {/* ── Why ── */}
      <section className="px-4 sm:px-6 py-12 sm:py-14 bg-white">
        <div className="max-w-3xl mx-auto">
          <h2 id="why-export" className="text-3xl font-extrabold mb-6" style={{ color: '#1e0a3c' }}>
            Your Story, in a Format You Can Take Anywhere
          </h2>
          <div className="prose prose-slate max-w-none text-gray-600 leading-relaxed space-y-5">
            <p>
              Twine is one of the most widely used tools for interactive fiction, and its files are a common format for branching stories. Exporting gives you a copy of your story you can keep, edit in Twine, add Twine-specific code to, or publish on sites that accept Twine games, such as itch.io.
            </p>
            <p>
              Exporting doesn&apos;t change anything on StoryQuestor. Your story stays exactly where it is, and you can export again whenever you make changes.
            </p>
            <p>
              Twine export is included with the Weekly and Monthly plans. <Link href="/pricing" className="text-amber-700 underline underline-offset-2 font-medium">See plans</Link>.
            </p>
          </div>
        </div>
      </section>

      {/* ── Steps ── */}
      <section className="px-4 sm:px-6 py-12 sm:py-14 bg-white">
        <div className="max-w-3xl mx-auto">
          <h2 id="how-to-export" className="text-3xl font-extrabold mb-10" style={{ color: '#1e0a3c' }}>
            Exporting and Importing
          </h2>
          <ol className="flex flex-col gap-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-4 border-t border-gray-200 py-5">
                <div className="w-9 h-9 rounded-full bg-violet-100 border border-violet-200 flex items-center justify-center shrink-0 text-sm font-bold text-violet-700">
                  {i + 1}
                </div>
                <div>
                  <h3 className="text-base font-bold mb-1" style={{ color: '#1e0a3c' }}>{s.title}</h3>
                  <p className="text-sm text-gray-600 leading-relaxed">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ── What carries over ── */}
      <section className="px-4 sm:px-6 py-12 sm:py-14 bg-white">
        <div className="max-w-5xl mx-auto">
          <h2 id="what-carries-over" className="text-3xl font-extrabold mb-10" style={{ color: '#1e0a3c' }}>
            How Your Story Maps to Twine
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-10 gap-y-4">
            {CARRIES_OVER.map(c => (
              <div key={c.title} className="border-t border-gray-200 pt-5 pb-3">
                <c.icon size={20} className="text-amber-600 mb-3" aria-hidden />
                <h3 className="text-base font-bold mb-2" style={{ color: '#1e0a3c' }}>{c.title}</h3>
                <p className="text-sm text-gray-600 leading-relaxed">{c.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Limits ── */}
      <section className="px-4 sm:px-6 py-12 sm:py-14 bg-white" style={{ background: 'linear-gradient(135deg, #1a1025 0%, #0f172a 100%)' }}>
        <div className="max-w-3xl mx-auto">
          <h2 id="not-included" className="text-2xl sm:text-3xl font-extrabold text-white mb-6">
            What Isn&apos;t Included
          </h2>
          <div className="text-gray-400 leading-relaxed space-y-5">
            <p>
              The export covers your story&apos;s text and structure. World Builder features such as character stats, choice effects and conditions, items, foes and combat aren&apos;t included, and neither are scene soundscapes. In Twine, choices that depended on a condition show up as ordinary links.
            </p>
            <p>
              Passages use Harlowe, Twine&apos;s default story format. If two scenes share a title, the second gets a number added, like &ldquo;The Cave (2)&rdquo;, because Twine needs every passage name to be unique. Brackets and arrows in titles are swapped for similar characters so they don&apos;t break Twine&apos;s link syntax.
            </p>
            <p>
              Storybook stories export as a run of pages, each with a &ldquo;Next page&rdquo; link to the next.
            </p>
          </div>
        </div>
      </section>

      {/* ── Related reading ── */}
      <section className="px-4 sm:px-6 py-12 sm:py-14 bg-white">
        <div className="max-w-5xl mx-auto">
          <RelatedReading
            heading="Continue the Series"
            items={[
              { href: '/guide/what-is-interactive-fiction', title: 'What Is Interactive Fiction?', description: 'An introduction to the medium, including where Twine fits in.', tag: 'Guide' },
              { href: '/guide/branching-story-structure', title: 'Branching Story Structure Explained', description: 'The structural patterns almost every branching story is built from.', tag: 'Guide' },
              { href: '/guide/how-to-write-branching-stories', title: 'How to Write Branching Stories', description: 'A step-by-step approach to planning and drafting a branching story.', tag: 'Guide' },
              { href: '/resources/interactive-fiction-history', title: 'Interactive Fiction History', description: 'From text adventures to Twine and beyond.', tag: 'Resources' },
            ]}
          />
        </div>
      </section>

      {/* ── CTA ── */}
      <ClosingCta
        heading="Write it visually, take it anywhere"
        body="Build your branching story on StoryQuestor&apos;s canvas, then export it to Twine whenever you like."
        secondary={{ href: '/guide', label: 'More writing guides' }}
      />
    </div>
  )
}
