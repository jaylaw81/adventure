import Link from 'next/link'
import { ArrowRight } from 'lucide-react'

export interface RelatedReadingItem {
  href: string
  title: string
  description: string
  tag?: string
}

/**
 * Reused across /guide and /resources articles to cross-link the content ecosystem.
 * A plain, rule-separated reading list: the titles do the work, so no cards or badges.
 */
export default function RelatedReading({
  items,
  heading = 'Keep reading',
  variant = 'light',
}: {
  items: RelatedReadingItem[]
  heading?: string
  variant?: 'light' | 'dark'
}) {
  const dark = variant === 'dark'
  return (
    <div>
      <h2
        className={`text-2xl font-extrabold ${dark ? 'text-white' : ''}`}
        style={{ letterSpacing: '-0.02em', ...(dark ? {} : { color: '#1e0a3c' }) }}
      >
        {heading}
      </h2>
      <ul className={`mt-6 grid gap-x-10 border-t sm:grid-cols-2 ${dark ? 'border-white/15' : 'border-gray-200'}`}>
        {items.map(item => (
          <li key={item.href} className={`border-b ${dark ? 'border-white/15' : 'border-gray-200'}`}>
            <Link
              href={item.href}
              className="group flex h-full items-start justify-between gap-4 py-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            >
              <span>
                {item.tag && (
                  <span className={`block text-sm ${dark ? 'text-violet-200/70' : 'text-gray-500'}`}>{item.tag}</span>
                )}
                <span className={`mt-0.5 block text-lg font-bold leading-snug ${dark ? 'text-white group-hover:text-amber-200' : 'text-gray-900 group-hover:text-violet-800'}`}>
                  {item.title}
                </span>
                <span className={`mt-1 block text-base leading-relaxed ${dark ? 'text-violet-100/75' : 'text-gray-600'}`}>
                  {item.description}
                </span>
              </span>
              <ArrowRight
                size={18}
                aria-hidden
                className={`mt-7 shrink-0 transition-transform group-hover:translate-x-1 ${dark ? 'text-amber-300' : 'text-violet-700'}`}
              />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
