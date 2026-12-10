import { ArrowRight, Check, X } from 'lucide-react'
import JsonLd from '@/components/JsonLd'
import RelatedReading from '@/components/content/RelatedReading'
import { getShowcase, type ShowcaseKey } from '@/lib/showcase'
import {
  MarketingHero, GradientButton, TextLink, Section, Prose, FeatureList, Steps, FaqList, ClosingCta,
} from '@/components/marketing/Marketing'

// Shared layout for search-focused product pages (/choose-your-own-adventure-maker, /twine-alternative, …).
// Each page supplies its own copy and its own scene art, so no two pages open the same way.

const SITE_URL = 'https://www.storyquestor.com'

type Icon = React.ComponentType<{ size?: number; className?: string }>

export interface ProductLandingProps {
  path: string
  title: string
  schemaName: string
  subtitle: string
  art: ShowcaseKey[]
  intro: { heading: string; paragraphs: React.ReactNode[] }
  steps?: { heading: string; items: { title: string; body: string }[] }
  features: { heading: string; items: { icon: Icon; title: string; body: string }[] }
  comparison?: {
    heading: string
    intro: string
    columns: [string, string]
    rows: { label: string; a: string | boolean; b: string | boolean }[]
  }
  faqs: { q: string; a: string }[]
  related: { href: string; title: string; description: string; tag: string }[]
  cta: { heading: string; body: string }
}

function Cell({ value }: { value: string | boolean }) {
  if (value === true) return <Check size={18} className="text-violet-700" strokeWidth={2.5} aria-label="Yes" />
  if (value === false) return <X size={18} className="text-gray-400" aria-label="No" />
  return <span className="text-base text-gray-700">{value}</span>
}

export default async function ProductLanding(props: ProductLandingProps) {
  const { path, title, schemaName, subtitle, art, intro, steps, features, comparison, faqs, related, cta } = props
  const url = `${SITE_URL}${path}`
  const images = await getShowcase(art)
  // Light sections alternate white and parchment, whichever optional ones are present
  let n = 0
  const tint = () => n++ % 2 === 1

  const appSchema = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'StoryQuestor',
    applicationCategory: 'DesignApplication',
    operatingSystem: 'Web browser',
    url,
    description: subtitle,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD', description: 'Free plan available' },
  }
  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  }
  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: schemaName, item: url },
    ],
  }

  return (
    <div className="flex flex-col">
      <JsonLd data={appSchema} />
      <JsonLd data={faqSchema} />
      <JsonLd data={breadcrumbSchema} />

      <MarketingHero
        title={title}
        subtitle={subtitle}
        art={images}
        actions={<>
          <GradientButton href="/sign-up">Start writing free <ArrowRight size={16} aria-hidden /></GradientButton>
          <TextLink href="/demo">Try the editor without an account</TextLink>
        </>}
        note="Your first story is free. No card needed."
      />

      <Section heading={intro.heading} tint={tint()}>
        <Prose>{intro.paragraphs.map((p, i) => <p key={i}>{p}</p>)}</Prose>
      </Section>

      {steps && (
        <Section heading={steps.heading} tint={tint()}>
          <Steps items={steps.items} />
        </Section>
      )}

      <Section heading={features.heading} tint={tint()}>
        <FeatureList items={features.items} />
      </Section>

      {comparison && (
        <Section heading={comparison.heading} intro={comparison.intro} tint={tint()}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-left">
              <thead>
                <tr className="border-b-2 border-gray-900/80">
                  <th className="py-3 pr-4"><span className="sr-only">Feature</span></th>
                  <th className="px-4 py-3 text-base font-bold" style={{ color: '#1e0a3c' }}>{comparison.columns[0]}</th>
                  <th className="px-4 py-3 text-base font-bold text-gray-600">{comparison.columns[1]}</th>
                </tr>
              </thead>
              <tbody>
                {comparison.rows.map(r => (
                  <tr key={r.label} className="border-b border-gray-200">
                    <th scope="row" className="py-4 pr-4 text-base font-medium text-gray-800">{r.label}</th>
                    <td className="px-4 py-4"><Cell value={r.a} /></td>
                    <td className="px-4 py-4"><Cell value={r.b} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      <Section heading="Questions writers ask" tint={tint()}>
        <FaqList faqs={faqs} />
      </Section>

      <section className="bg-white px-4 sm:px-6 py-20 sm:py-24">
        <div className="mx-auto max-w-6xl">
          <RelatedReading heading="Keep exploring" items={related} />
        </div>
      </section>

      <ClosingCta heading={cta.heading} body={cta.body} />
    </div>
  )
}
