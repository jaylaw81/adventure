import type { Metadata } from 'next'
import Link from 'next/link'
import { Heart, Users, DoorClosed, Scale } from 'lucide-react'
import JsonLd from '@/components/JsonLd'
import RelatedReading from '@/components/content/RelatedReading'
import { ArticleHero, ClosingCta } from '@/components/marketing/Marketing'

const SITE_URL = 'https://www.storyquestor.com'
const PAGE_URL = `${SITE_URL}/guide/how-to-create-meaningful-choices`

export const metadata: Metadata = {
  title: { absolute: 'How to Create Meaningful Choices in Interactive Fiction | StoryQuestor' },
  description: 'Why some branching choices feel weighty and others feel fake, and the craft techniques — stakes, character, consequence — that separate the two.',
  keywords: ['meaningful choices', 'branching narrative design', 'interactive fiction writing', 'false choice', 'choice design'],
  alternates: { canonical: PAGE_URL },
  openGraph: {
    title: 'How to Create Meaningful Choices',
    description: 'Why some branching choices feel weighty and others feel fake, and the craft techniques that separate the two.',
    url: PAGE_URL,
    type: 'article',
    siteName: 'StoryQuestor',
    images: [{ url: `${SITE_URL}/storyquestor_share.png`, width: 1200, height: 630, alt: 'StoryQuestor: choose your own adventure. Create free, branching stories.' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'How to Create Meaningful Choices',
    description: 'Why some branching choices feel weighty and others feel fake, and the craft techniques that separate the two.',
    images: [`${SITE_URL}/storyquestor_share.png`],
  },
}

const LEVERS = [
  { icon: Scale, title: 'Stakes', body: 'A meaningful choice costs the reader something no matter which option they pick. If one option is obviously free of consequence, it isn\'t really a choice — it\'s a formality.' },
  { icon: Heart, title: 'Character revelation', body: 'The choice should say something true about who the protagonist is. Readers remember choices that felt like a values test, not just a fork in the road.' },
  { icon: Users, title: 'Relationship & world change', body: 'A choice gains weight when it visibly changes how another character treats the reader, or closes off a piece of the world for good.' },
]

export default function HowToCreateMeaningfulChoicesPage() {
  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: 'How to Create Meaningful Choices in Interactive Fiction',
    description: 'Why some branching choices feel weighty and others feel fake, and the craft techniques that separate the two.',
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
      { '@type': 'ListItem', position: 3, name: 'How to Create Meaningful Choices', item: PAGE_URL },
    ],
  }

  return (
    <div className="flex flex-col">
      <JsonLd data={articleSchema} />
      <JsonLd data={breadcrumbSchema} />

      {/* ── Hero ── */}
      <ArticleHero
        hub={{ href: '/guide', label: 'Writing guide' }}
        title="How to create meaningful choices"
        deck={<>The one skill that decides whether your branching story feels alive or feels like a maze with narration attached.</>}
      />

      {/* ── The false choice problem ── */}
      <section className="px-4 sm:px-6 py-12 sm:py-14 bg-white">
        <div className="max-w-3xl mx-auto">
          <div className="flex items-center gap-3 mb-6">
            <DoorClosed size={20} className="text-red-500 shrink-0" aria-hidden />
            <h2 id="false-choices" className="text-2xl sm:text-3xl font-extrabold" style={{ color: '#1e0a3c' }}>
              The False Choice Problem
            </h2>
          </div>
          <div className="prose prose-slate max-w-none text-gray-600 leading-relaxed space-y-5">
            <p>
              A false choice is any decision point where the options don&apos;t actually diverge in any way the reader cares about — one leads to an immediate dead end, both routes converge one scene later with no acknowledgment of the detour, or the &ldquo;wrong&rdquo; option simply punishes the reader for choosing it.
            </p>
            <p>
              Readers detect false choices fast, usually by the second or third one. Once they do, they stop engaging with your choices as decisions and start treating them as decoration — clicking through without reading, because they&apos;ve learned it doesn&apos;t matter. That&apos;s the single fastest way to lose the thing that makes interactive fiction worth writing in the first place.
            </p>
            <p>
              The fix isn&apos;t &ldquo;never converge paths&rdquo; — convergence is necessary craft, covered in <Link href="/guide/branching-story-structure" className="text-amber-700 underline underline-offset-2 font-medium">branching story structure</Link>. The fix is making sure every choice changes <em>something</em> the reader can perceive, even on a path that later reconverges.
            </p>
          </div>
        </div>
      </section>

      {/* ── Three levers ── */}
      <section className="px-4 sm:px-6 py-12 sm:py-14 bg-white">
        <div className="max-w-5xl mx-auto">
          <h2 id="three-levers" className="text-3xl font-extrabold mb-10" style={{ color: '#1e0a3c' }}>
            Three Levers That Make a Choice Feel Real
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            {LEVERS.map(lever => (
              <div key={lever.title} className="border-t border-gray-200 pt-5 pb-3">
                <lever.icon size={20} className="text-violet-600 mb-3" aria-hidden />
                <h3 className="text-base font-bold mb-2" style={{ color: '#1e0a3c' }}>{lever.title}</h3>
                <p className="text-sm text-gray-600 leading-relaxed">{lever.body}</p>
              </div>
            ))}
          </div>
          <p className="text-sm text-gray-500 mt-8 leading-relaxed">
            A choice doesn&apos;t need all three — even one, applied deliberately, lifts it far above a coin flip. The best choices in interactive fiction usually combine at least two.
          </p>
        </div>
      </section>

      {/* ── Wants vs wants, not good vs evil ── */}
      <section className="px-4 sm:px-6 py-12 sm:py-14 bg-white">
        <div className="max-w-3xl mx-auto">
          <h2 id="want-vs-want" className="text-3xl font-extrabold mb-6" style={{ color: '#1e0a3c' }}>
            Write &ldquo;Want vs. Want,&rdquo; Not &ldquo;Good vs. Evil&rdquo;
          </h2>
          <div className="prose prose-slate max-w-none text-gray-600 leading-relaxed space-y-5">
            <p>
              The weakest branching choices offer a clearly good option and a clearly bad one. Readers pick the good one on reflex, and the &ldquo;choice&rdquo; becomes an exercise in identifying which button is labeled correctly rather than a real decision.
            </p>
            <p>
              The strongest choices put two things the reader genuinely wants — or two things they genuinely fear — directly against each other. &ldquo;Save the hostage, risking your only escape route&rdquo; forces a real trade-off between two legitimate values: safety and loyalty. There&apos;s no obviously correct answer, which is exactly what makes the reader pause and actually think before clicking.
            </p>
            <p>
              A quick test while drafting: if you can predict which option 95% of readers will pick without thinking, the choice needs more tension. Rewrite it so both options cost something real.
            </p>
          </div>
        </div>
      </section>

      {/* ── Mechanics section — StoryQuestor specific ── */}
      <section className="px-4 sm:px-6 py-12 sm:py-14 bg-white" style={{ background: 'linear-gradient(135deg, #1a1025 0%, #0f172a 100%)' }}>
        <div className="max-w-3xl mx-auto">
          <h2 id="stakes-you-can-see" className="text-2xl sm:text-3xl font-extrabold text-white mb-6">
            Give Readers Stakes They Can See
          </h2>
          <div className="text-gray-400 leading-relaxed space-y-5">
            <p>
              Prose alone can carry stakes, but visible stakes — a relationship meter, a resource that runs out, a stat that changes — make consequences legible in a way readers immediately understand, even skimming. This is why so many modern interactive fiction platforms pair branching text with lightweight game mechanics.
            </p>
            <p>
              StoryQuestor&apos;s <Link href="/how-to#world-builder" className="text-amber-300 underline underline-offset-2">World Builder mode</Link> lets you attach <strong className="text-white">stat effects</strong> to any choice — HP, trust, gold, whatever attributes your story tracks — and set <strong className="text-white">conditions</strong> that hide a choice unless the reader&apos;s stats qualify. A choice that visibly costs 10 HP, or that only appears because an earlier choice raised the reader&apos;s Strength, communicates weight instantly, without needing a paragraph of exposition to explain it.
            </p>
            <p>
              You don&apos;t need game mechanics to write meaningful choices — plenty of great interactive fiction uses prose alone. But if your story already leans toward RPG-style stakes, visible stats are one of the fastest ways to make consequences land.
            </p>
          </div>
        </div>
      </section>

      {/* ── Checklist ── */}
      <section className="px-4 sm:px-6 py-12 sm:py-14 bg-white">
        <div className="max-w-3xl mx-auto rounded-2xl border border-gray-100 bg-gray-50 p-8">
          <h2 className="text-lg font-bold mb-5" style={{ color: '#1e0a3c' }}>Quick Test: Is This Choice Meaningful?</h2>
          <ul className="flex flex-col gap-3">
            {[
              'Could a reasonable reader pick either option? (If one is obviously correct, rewrite it.)',
              'Does each option cost the reader something — time, safety, a relationship, information?',
              'Do the resulting scenes actually differ, not just in wording but in content?',
              'If these paths reconverge later, does the story acknowledge which one the reader took?',
              'Does this choice reveal something about the protagonist\'s values?',
            ].map(item => (
              <li key={item} className="flex items-start gap-3 text-sm text-gray-700">
                <div className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-2 shrink-0" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ── Related reading ── */}
      <section className="px-4 sm:px-6 py-12 sm:py-14 bg-white">
        <div className="max-w-5xl mx-auto">
          <RelatedReading
            heading="Continue the Series"
            items={[
              { href: '/guide/how-to-write-branching-stories', title: 'How to Write Branching Stories', description: 'A step-by-step approach to planning and drafting a branching story from premise to first draft.', tag: 'Guide' },
              { href: '/guide/how-to-write-multiple-endings', title: 'How to Write Multiple Endings', description: 'Designing endings that all feel earned, so exploring never feels like a punishment.', tag: 'Guide' },
              { href: '/guide/branching-story-structure', title: 'Branching Story Structure Explained', description: 'Diamonds, hubs, and gauntlets — the structural patterns branching stories are built from.', tag: 'Guide' },
              { href: '/choose-your-own-adventure-maker', title: 'Choose Your Own Adventure Maker', description: 'Put these techniques to work: build and share a branching adventure free.', tag: 'Tool' },
            ]}
          />
        </div>
      </section>

      {/* ── CTA ── */}
      <ClosingCta
        heading="Give your choices real stakes"
        body="StoryQuestor lets you attach stat effects and conditions to any choice — no code required."
        secondary={{ href: '/guide', label: 'More writing guides' }}
      />
    </div>
  )
}
