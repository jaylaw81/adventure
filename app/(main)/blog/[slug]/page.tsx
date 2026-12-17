import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { eq, desc, ne, and } from 'drizzle-orm'
import { db } from '@/lib/db'
import { blogPosts } from '@/lib/schema'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import type { BlogSection, BlogSectionImage } from '@/lib/blogPosts'
import JsonLd from '@/components/JsonLd'
import { INK_BG, AmberButton, TextLink } from '@/components/marketing/Marketing'
import { isLiveBlogPost } from '@/lib/blogVisibility'

const SITE_URL = 'https://www.storyquestor.com'

export const revalidate = 300

const INLINE_LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g

/** Renders markdown-style [label](href) links in plain-text blog copy. Other text is left as-is. */
function withLinks(text: string): React.ReactNode {
  const parts: React.ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(INLINE_LINK)) {
    const [whole, label, rawHref] = m
    const start = m.index ?? 0
    const href = rawHref.replace(/^https:\/\/www\.storyquestor\.com/, '') || '/'
    const internal = href.startsWith('/') && !href.startsWith('//')
    if (!internal && !/^https?:\/\//.test(href)) continue // ignore javascript:, mailto:, etc.
    parts.push(text.slice(last, start))
    parts.push(internal
      ? <Link key={start} href={href} className="text-violet-700 underline underline-offset-2 font-medium hover:text-violet-900">{label}</Link>
      : <a key={start} href={href} target="_blank" rel="noopener noreferrer" className="text-violet-700 underline underline-offset-2 font-medium hover:text-violet-900">{label}</a>)
    last = start + whole.length
  }
  if (last === 0) return text
  parts.push(text.slice(last))
  return parts
}


function formatDate(s: string) {
  return new Date(s + 'T00:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
}

function InlineImage({ img }: { img: BlogSectionImage }) {
  return (
    <figure className="my-8">
      <div className="relative w-full rounded-xl overflow-hidden" style={{ aspectRatio: '16/9' }}>
        <Image src={img.url} alt={img.alt ?? ''} fill className="object-cover" unoptimized />
      </div>
      {img.caption && (
        <figcaption className="mt-2.5 text-center text-xs text-gray-400 italic">{img.caption}</figcaption>
      )}
    </figure>
  )
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const [post] = await db.select({ title: blogPosts.title, description: blogPosts.description })
    .from(blogPosts).where(and(eq(blogPosts.slug, slug), isLiveBlogPost()))
  if (!post) return {}
  return {
    title: { absolute: `${post.title} | StoryQuestor Blog` },
    description: post.description,
    alternates: { canonical: `${SITE_URL}/blog/${slug}` },
  }
}

export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params

  const [post] = await db.select().from(blogPosts).where(
    and(eq(blogPosts.slug, slug), isLiveBlogPost())
  )
  if (!post) notFound()

  const related = await db.select({
    id: blogPosts.id, slug: blogPosts.slug, title: blogPosts.title,
    description: blogPosts.description, category: blogPosts.category,
    readingMinutes: blogPosts.readingMinutes, publishedAt: blogPosts.publishedAt,
    heroImageUrl: blogPosts.heroImageUrl,
  })
    .from(blogPosts)
    .where(and(isLiveBlogPost(), ne(blogPosts.id, post.id)))
    .orderBy(desc(blogPosts.publishedAt))
    .limit(3)

  const sections = post.sections as BlogSection[]

  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.description,
    datePublished: post.publishedAt,
    dateModified: post.updatedAt.toISOString().slice(0, 10),
    url: `${SITE_URL}/blog/${post.slug}`,
    mainEntityOfPage: { '@type': 'WebPage', '@id': `${SITE_URL}/blog/${post.slug}` },
    ...(post.heroImageUrl && !post.heroImageUrl.startsWith('data:')
      ? { image: post.heroImageUrl }
      : {}),
    author: { '@type': 'Organization', name: 'StoryQuestor', url: SITE_URL },
    publisher: {
      '@type': 'Organization',
      name: 'StoryQuestor',
      url: SITE_URL,
      logo: { '@type': 'ImageObject', url: `${SITE_URL}/icon.png` },
    },
    inLanguage: 'en',
    isPartOf: { '@type': 'Blog', '@id': `${SITE_URL}/blog`, name: 'The StoryQuestor Blog', url: `${SITE_URL}/blog` },
  }

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: 'Blog', item: `${SITE_URL}/blog` },
      { '@type': 'ListItem', position: 3, name: post.title, item: `${SITE_URL}/blog/${post.slug}` },
    ],
  }

  const heroCredit = post.heroImageCredit
    ? JSON.parse(post.heroImageCredit) as { authorName: string; authorUrl: string }
    : null

  return (
    <div className="min-h-screen bg-white">
      <JsonLd data={articleSchema} />
      <JsonLd data={breadcrumbSchema} />

      {/* ── Article header ── */}
      <header className="px-4 sm:px-6 pt-12 sm:pt-16 pb-14 sm:pb-16" style={{ background: INK_BG }}>
        <div className="mx-auto max-w-3xl">
          <Link
            href="/blog"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-violet-200/80 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            <ArrowLeft size={14} aria-hidden /> All articles
          </Link>
          <h1
            className="mt-6 font-extrabold text-white leading-[1.08]"
            style={{ fontSize: 'clamp(2.5rem, 5vw, 3.75rem)', letterSpacing: '-0.025em', textWrap: 'balance' } as React.CSSProperties}
          >
            {post.title}
          </h1>
          <p className="mt-5 text-lg sm:text-xl text-violet-100/80 leading-relaxed">{post.description}</p>
          <p className="mt-6 text-sm text-violet-200/70">
            {post.category} · {post.readingMinutes} min read · <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
          </p>
        </div>
      </header>

      {/* ── Article body ── */}
      <div className="max-w-3xl mx-auto px-5 py-12">

        {/* Hero image */}
        {post.heroImageUrl && (
          <div className="mb-10 rounded-xl overflow-hidden" style={{ position: 'relative', aspectRatio: '16/7' }}>
            <Image
              src={post.heroImageUrl}
              alt={post.title}
              fill
              className="object-cover"
              unoptimized
              priority
            />
            {heroCredit && (
              <div className="absolute bottom-0 right-0 px-3 py-1.5 text-xs text-white/70"
                style={{ background: 'linear-gradient(to right, transparent, rgba(0,0,0,0.55))' }}>
                Photo by{' '}
                <a href={heroCredit.authorUrl} target="_blank" rel="noopener noreferrer"
                  className="hover:text-white underline underline-offset-2">{heroCredit.authorName}</a>
                {' '}on{' '}
                <a href="https://unsplash.com?utm_source=storyquestor&utm_medium=referral"
                  target="_blank" rel="noopener noreferrer" className="hover:text-white underline underline-offset-2">Unsplash</a>
              </div>
            )}
          </div>
        )}

        <article>

          {/* Intro */}
          <p
            className="text-gray-800 leading-[1.85] mb-8"
            style={{ fontSize: '1.125rem', textWrap: 'pretty' } as React.CSSProperties}
          >
            {withLinks(post.intro)}
          </p>

          <hr className="border-violet-200/60 mb-10" />

          {/* Sections */}
          {sections.map((section, i) => {
            const sectionImages = (section.images ?? []) as BlogSectionImage[]
            const imagesByPosition = sectionImages.reduce<Record<number, BlogSectionImage[]>>((acc, img) => {
              if (!img.url) return acc
              const k = img.afterParagraphIndex
              acc[k] = [...(acc[k] ?? []), img]
              return acc
            }, {})

            return (
              <div key={i} className={i > 0 ? 'mt-14' : ''}>
                {section.heading && (
                  <h2
                    className="text-2xl font-extrabold mb-5 leading-tight"
                    style={{ color: '#1e0a3c', letterSpacing: '-0.02em', textWrap: 'balance' } as React.CSSProperties}
                  >
                    {section.heading}
                  </h2>
                )}

                {/* Images before paragraphs */}
                {(imagesByPosition[-1] ?? []).map((img, k) => (
                  <InlineImage key={`pre-${k}`} img={img} />
                ))}

                {section.paragraphs.map((p, j) => (
                  <div key={j}>
                    <p
                      className="text-gray-700 leading-[1.85] mb-4"
                      style={{ fontSize: '1.0625rem', textWrap: 'pretty' } as React.CSSProperties}
                    >
                      {withLinks(p)}
                    </p>
                    {(imagesByPosition[j] ?? []).map((img, k) => (
                      <InlineImage key={`${j}-${k}`} img={img} />
                    ))}
                  </div>
                ))}

                {section.list && section.list.length > 0 && (
                  <ul className="mt-5 space-y-3.5">
                    {section.list.map((li, k) => (
                      <li key={k} className="flex gap-3.5">
                        <span className="mt-[0.7rem] h-0.5 w-3 shrink-0 bg-amber-500" aria-hidden />
                        <div className="text-[1.0125rem] leading-relaxed">
                          <span className="font-semibold text-gray-900">{li.item}</span>
                          {li.detail && (
                            <span className="text-gray-600"> — {withLinks(li.detail)}</span>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )
          })}

          {/* In-article CTA */}
          <aside className="mt-14 border-y border-gray-200 py-8">
            <p className="text-xl font-extrabold" style={{ color: '#1e0a3c', letterSpacing: '-0.015em' }}>Try this in your own branching story</p>
            <p className="mt-2 text-base text-gray-600 leading-relaxed">
              Start from a free StoryQuestor template: the scenes, choices and endings are already laid out, with a prompt in each one, so you can begin writing straight away.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
              <AmberButton href="/sign-up">Try it free <ArrowRight size={14} aria-hidden /></AmberButton>
              <TextLink href="/choose-your-own-adventure-maker" tone="light">How the story maker works</TextLink>
              <TextLink href="/guide" tone="light">Writing guides</TextLink>
            </div>
          </aside>

        </article>

        {/* ── Related articles ── */}
        {related.length > 0 && (
          <section className="mt-20">
            <h2 className="text-2xl font-extrabold" style={{ color: '#1e0a3c', letterSpacing: '-0.02em' }}>More from the blog</h2>
            <ul className="mt-6 grid gap-8 sm:grid-cols-3">
              {related.map(r => (
                <li key={r.id}>
                  <Link
                    href={`/blog/${r.slug}`}
                    className="group block focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-400"
                  >
                    {r.heroImageUrl && (
                      <div className="relative aspect-[3/2] overflow-hidden rounded-xl bg-violet-50">
                        <Image src={r.heroImageUrl} alt="" fill className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]" unoptimized />
                      </div>
                    )}
                    <p className="mt-3 text-sm text-gray-500">{r.category} · {r.readingMinutes} min read</p>
                    <h3 className="mt-1 text-base font-bold leading-snug text-gray-900 transition-colors group-hover:text-violet-800">{r.title}</h3>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

      </div>

    </div>
  )
}
