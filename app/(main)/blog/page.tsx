import type { Metadata } from 'next'
import Link from 'next/link'
import Image from 'next/image'
import { desc } from 'drizzle-orm'
import { db } from '@/lib/db'
import { blogPosts } from '@/lib/schema'
import { seedBlogPostsIfEmpty } from '@/lib/blogSeed'
import JsonLd from '@/components/JsonLd'
import { isLiveBlogPost } from '@/lib/blogVisibility'
import { INK_BG, ClosingCta } from '@/components/marketing/Marketing'

const SITE_URL = 'https://www.storyquestor.com'

export const revalidate = 300

export const metadata: Metadata = {
  title: { absolute: 'Writing Tips & Interactive Fiction Guides | StoryQuestor' },
  description: 'Tips for writing branching stories, interactive fiction guides, choose-your-own-adventure ideas, and resources for story creators.',
  alternates: { canonical: `${SITE_URL}/blog` },
}

function formatDate(s: string) {
  return new Date(s + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export default async function BlogIndexPage() {
  await seedBlogPostsIfEmpty()

  const posts = await db
    .select()
    .from(blogPosts)
    .where(isLiveBlogPost())
    .orderBy(desc(blogPosts.publishedAt))

  const [featured, ...rest] = posts

  const blogSchema = {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    '@id': `${SITE_URL}/blog`,
    name: 'The StoryQuestor Blog',
    url: `${SITE_URL}/blog`,
    description: 'Writing tips, interactive fiction guides, and story ideas for branching narrative creators.',
    publisher: {
      '@type': 'Organization',
      name: 'StoryQuestor',
      url: SITE_URL,
      logo: { '@type': 'ImageObject', url: `${SITE_URL}/icon.png` },
    },
    inLanguage: 'en',
    blogPost: posts.slice(0, 10).map(p => ({
      '@type': 'BlogPosting',
      headline: p.title,
      description: p.description,
      datePublished: p.publishedAt,
      url: `${SITE_URL}/blog/${p.slug}`,
      author: { '@type': 'Organization', name: 'StoryQuestor', url: SITE_URL },
    })),
  }

  return (
    <div className="bg-white">
      <JsonLd data={blogSchema} />

      {/* ── Header ── */}
      <header className="-mt-16 px-4 sm:px-6 pt-28 sm:pt-32 pb-14 sm:pb-16" style={{ background: INK_BG }}>
        <div className="mx-auto max-w-6xl">
          <h1
            className="font-extrabold text-white leading-[1.05]"
            style={{ fontSize: 'clamp(2.5rem, 5vw, 3.75rem)', letterSpacing: '-0.03em' }}
          >
            The StoryQuestor blog
          </h1>
          <p className="mt-4 max-w-xl text-lg text-violet-100/80 leading-relaxed">
            Craft notes, story ideas and practical guides for people who write interactive fiction.
          </p>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 sm:px-6">

        {/* ── Featured post ── */}
        {featured && (
          <Link
            href={`/blog/${featured.slug}`}
            className="group grid items-center gap-8 border-b border-gray-200 py-12 sm:py-16 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:gap-12 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-400"
          >
            {featured.heroImageUrl && (
              <div className="relative aspect-[16/10] overflow-hidden rounded-2xl bg-violet-50">
                <Image
                  src={featured.heroImageUrl}
                  alt=""
                  fill
                  className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                  unoptimized
                  priority
                />
              </div>
            )}
            <div>
              <p className="text-sm text-gray-500">
                Latest · {featured.category} · {featured.readingMinutes} min read
              </p>
              <h2
                className="mt-3 text-3xl sm:text-4xl font-extrabold leading-[1.1] transition-colors group-hover:text-violet-800"
                style={{ color: '#1e0a3c', letterSpacing: '-0.025em', textWrap: 'balance' } as React.CSSProperties}
              >
                {featured.title}
              </h2>
              <p className="mt-4 text-lg text-gray-600 leading-relaxed line-clamp-3">{featured.description}</p>
              <p className="mt-5 text-sm text-gray-500"><time dateTime={featured.publishedAt}>{formatDate(featured.publishedAt)}</time></p>
            </div>
          </Link>
        )}

        {/* ── All posts ── */}
        {rest.length > 0 && (
          <ul className="grid gap-x-8 gap-y-12 py-12 sm:py-16 sm:grid-cols-2 lg:grid-cols-3">
            {rest.map(post => (
              <li key={post.id}>
                <Link
                  href={`/blog/${post.slug}`}
                  className="group block focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-400"
                >
                  {post.heroImageUrl && (
                    <div className="relative aspect-[3/2] overflow-hidden rounded-xl bg-violet-50">
                      <Image
                        src={post.heroImageUrl}
                        alt=""
                        fill
                        className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                        unoptimized
                      />
                    </div>
                  )}
                  <p className="mt-4 text-sm text-gray-500">{post.category} · {post.readingMinutes} min read</p>
                  <h2
                    className="mt-1.5 text-xl font-bold leading-snug transition-colors group-hover:text-violet-800"
                    style={{ color: '#1e0a3c', letterSpacing: '-0.01em', textWrap: 'balance' } as React.CSSProperties}
                  >
                    {post.title}
                  </h2>
                  <p className="mt-2 text-base text-gray-600 leading-relaxed line-clamp-2">{post.description}</p>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {posts.length === 0 && (
          <p className="py-24 text-center text-gray-500">No posts yet.</p>
        )}
      </div>

      <ClosingCta
        heading="Ready to write your own story?"
        body="StoryQuestor gives you a visual canvas to build branching stories, manage characters and share your work with readers."
      />
    </div>
  )
}
