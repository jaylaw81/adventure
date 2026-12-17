import type { Metadata } from 'next'
import Link from 'next/link'
import { Sparkles, Skull, HelpCircle, Lock } from 'lucide-react'
import JsonLd from '@/components/JsonLd'
import RelatedReading from '@/components/content/RelatedReading'
import { ArticleHero, ClosingCta } from '@/components/marketing/Marketing'

const SITE_URL = 'https://www.storyquestor.com'
const PAGE_URL = `${SITE_URL}/guide/how-to-write-multiple-endings`

export const metadata: Metadata = {
  title: { absolute: 'How to Write Multiple Endings | StoryQuestor' },
  description: 'Designing endings that all feel earned in a branching story, so readers who explore every path are rewarded rather than punished.',
  keywords: ['how to write multiple endings', 'branching story endings', 'interactive fiction endings', 'good ending bad ending'],
  alternates: { canonical: PAGE_URL },
  openGraph: {
    title: 'How to Write Multiple Endings',
    description: 'Designing endings that all feel earned, so readers who explore every path are rewarded rather than punished.',
    url: PAGE_URL,
    type: 'article',
    siteName: 'StoryQuestor',
    images: [{ url: `${SITE_URL}/storyquestor_share.png`, width: 1200, height: 630, alt: 'StoryQuestor: choose your own adventure. Create free, branching stories.' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'How to Write Multiple Endings',
    description: 'Designing endings that all feel earned, so readers who explore every path are rewarded rather than punished.',
    images: [`${SITE_URL}/storyquestor_share.png`],
  },
}

const ENDING_TYPES = [
  { icon: Sparkles, title: 'Triumphant', body: 'The clear victory. Even here, avoid making it feel like the only ending that "counts" — that trains readers to treat every other ending as a loss.' },
  { icon: Skull, title: 'Bittersweet', body: 'The reader survives, but at a cost — a friend lost, a goal abandoned. Often the most memorable ending because it reflects the messiness of the choices that led there.' },
  { icon: HelpCircle, title: 'Twist', body: 'Recontextualizes a choice the reader made earlier. Powerful, but only fair if the twist was foreshadowed — a twist with no clues feels like a trick, not a payoff.' },
  { icon: Lock, title: 'Secret / hidden', body: 'Reachable only through a very specific, often counter-intuitive path. Rewards close readers and re-players, and — done right — becomes the story\'s most talked-about ending.' },
]

export default function HowToWriteMultipleEndingsPage() {
  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: 'How to Write Multiple Endings',
    description: 'Designing endings that all feel earned, so readers who explore every path are rewarded rather than punished.',
    url: PAGE_URL,
    datePublished: '2026-08-22',
    dateModified: '2026-08-22',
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
      { '@type': 'ListItem', position: 3, name: 'How to Write Multiple Endings', item: PAGE_URL },
    ],
  }

  return (
    <div className="flex flex-col">
      <JsonLd data={articleSchema} />
      <JsonLd data={breadcrumbSchema} />

      {/* ── Hero ── */}
      <ArticleHero
        hub={{ href: '/guide', label: 'Writing guide' }}
        title="How to write multiple endings"
        deck={<>In linear fiction there&apos;s one ending to get right. In branching fiction there might be a dozen — and every one has to be earned.</>}
      />

      {/* ── The one true ending trap ── */}
      <section className="px-4 sm:px-6 py-12 sm:py-14 bg-white">
        <div className="max-w-3xl mx-auto">
          <h2 id="one-true-ending" className="text-3xl font-extrabold mb-6" style={{ color: '#1e0a3c' }}>
            Avoid the &ldquo;One True Ending&rdquo; Trap
          </h2>
          <div className="prose prose-slate max-w-none text-gray-600 leading-relaxed space-y-5">
            <p>
              The most common mistake in multi-ending stories is writing one polished, satisfying &ldquo;real&rdquo; ending and treating every other ending as a failure state — a short paragraph of consequence, or worse, just &ldquo;You Died. The End.&rdquo;
            </p>
            <p>
              This punishes exactly the readers who engaged with your story the most: the ones who explored, took risks, and made choices that didn&apos;t obviously lead toward victory. If exploring is punished, readers learn not to explore — they&apos;ll consult a walkthrough or simply stop replaying, and you lose the replayability that makes branching fiction worth writing in the first place.
            </p>
            <p>
              Every ending doesn&apos;t need equal narrative real estate — your triumphant ending can be the longest and most detailed. But every ending needs to feel like <em>a real place the story could have gone</em>, not a punishment screen.
            </p>
          </div>
        </div>
      </section>

      {/* ── Types ── */}
      <section className="px-4 sm:px-6 py-12 sm:py-14 bg-white">
        <div className="max-w-5xl mx-auto">
          <h2 id="ending-types" className="text-3xl font-extrabold mb-10" style={{ color: '#1e0a3c' }}>
            Four Kinds of Endings Worth Writing
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-10 gap-y-4">
            {ENDING_TYPES.map(e => (
              <div key={e.title} className="border-t border-gray-200 pt-5 pb-3">
                <e.icon size={20} className="text-violet-600 mb-3" aria-hidden />
                <h3 className="text-base font-bold mb-2" style={{ color: '#1e0a3c' }}>{e.title}</h3>
                <p className="text-sm text-gray-600 leading-relaxed">{e.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── The secret ending phenomenon ── */}
      <section className="px-4 sm:px-6 py-12 sm:py-14 bg-white">
        <div className="max-w-3xl mx-auto">
          <h2 id="secret-ending" className="text-3xl font-extrabold mb-6" style={{ color: '#1e0a3c' }}>
            What a Great Secret Ending Can Do
          </h2>
          <div className="prose prose-slate max-w-none text-gray-600 leading-relaxed space-y-5">
            <p>
              One of the best-documented examples of a secret ending&apos;s power comes from the Choose Your Own Adventure series. <em>Inside UFO 54-40</em> included an ending — reaching the utopian planet Ultima — that legend said could <em>never</em> be found by making choices in the normal way, only by accident. It sparked years of playground debate among readers comparing notes, becoming one of the most talked-about entries in the entire series. Read the full story in our <Link href="/resources/choose-your-own-adventure-history" className="text-amber-700 underline underline-offset-2 font-medium">Choose Your Own Adventure history</Link>.
            </p>
            <p>
              What made it work wasn&apos;t obscurity for its own sake — it was that finding it felt like discovering something the story hadn&apos;t explicitly told you existed. That instinct — reward curiosity with content nobody else has seen — is exactly what makes secret endings worth the extra writing effort today, whether in a gamebook or a modern branching app.
            </p>
          </div>
        </div>
      </section>

      {/* ── Practical structure ── */}
      <section className="px-4 sm:px-6 py-12 sm:py-14 bg-white" style={{ background: 'linear-gradient(135deg, #1a1025 0%, #0f172a 100%)' }}>
        <div className="max-w-3xl mx-auto">
          <h2 id="how-many-endings" className="text-2xl sm:text-3xl font-extrabold text-white mb-6">
            How Many Endings Do You Actually Need?
          </h2>
          <div className="text-gray-400 leading-relaxed space-y-5">
            <p>
              There&apos;s no universal number — but a useful rule of thumb for a first branching story is three to five distinct endings, each reachable from a meaningfully different set of major choices. Fewer than that and the branches stop feeling consequential; many more and you risk spreading your writing time so thin that no single ending lands well.
            </p>
            <p>
              Endings don&apos;t all need unique final scenes from scratch — many strong branching stories use a small number of &ldquo;ending frames&rdquo; (triumphant, bittersweet, twist) and vary the specific details based on which choices the reader made along the way. This keeps the writing workload manageable while still making every path feel distinct. It pairs naturally with the convergence patterns covered in <Link href="/guide/branching-story-structure" className="text-amber-300 underline underline-offset-2">branching story structure explained</Link>.
            </p>
            <p>
              On StoryQuestor, each Ending node is its own scene — build a handful of them, then route your Choice paths so different combinations of decisions lead to the ending that actually fits what the reader did.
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
              { href: '/guide/how-to-create-meaningful-choices', title: 'How to Create Meaningful Choices', description: 'Why some branches feel weighty and others feel fake — the levers that make a choice land.', tag: 'Guide' },
              { href: '/guide/branching-story-structure', title: 'Branching Story Structure Explained', description: 'The structural patterns that make multiple endings manageable to write.', tag: 'Guide' },
              { href: '/resources/choose-your-own-adventure-history', title: 'Choose Your Own Adventure History', description: 'The full story behind the "secret ending" phenomenon and the series that popularized it.', tag: 'Resources' },
              { href: '/guide/how-to-write-branching-stories', title: 'How to Write Branching Stories', description: 'A step-by-step approach to planning and drafting a branching story.', tag: 'Guide' },
            ]}
          />
        </div>
      </section>

      {/* ── CTA ── */}
      <ClosingCta
        heading="Build every ending on one canvas"
        body="StoryQuestor shows your reachable ending count right on the home page — a quick way to gauge story depth as you write."
        secondary={{ href: '/guide', label: 'More writing guides' }}
      />
    </div>
  )
}
