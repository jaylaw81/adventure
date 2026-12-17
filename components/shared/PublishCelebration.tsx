'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { Check, Copy, ExternalLink, Share2, Sparkles, X } from 'lucide-react'
import { analytics } from '@/lib/analytics'
import { taggedShareUrl, type ShareMethod } from '@/lib/shareMethods'

export interface PublishedStory {
  id: string
  title: string
  storySlug?: string | null
  shareToken?: string | null
}

/** The public link for a story: its /story/ page, falling back to the share link. */
export function publicStoryUrl(story: PublishedStory): string {
  const origin = typeof window === 'undefined' ? 'https://www.storyquestor.com' : window.location.origin
  if (story.storySlug) return `${origin}/story/${story.storySlug}`
  if (story.shareToken) return `${origin}/s/${story.shareToken}`
  return `${origin}/play/${story.id}`
}

type Network = Extract<ShareMethod, 'facebook' | 'x' | 'bluesky' | 'threads'>

const NETWORKS: { key: Network; label: string; href: (url: string, text: string) => string; icon: React.ReactNode }[] = [
  {
    key: 'facebook',
    label: 'Facebook',
    href: url => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
    icon: <path d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.413c0-3.025 1.792-4.697 4.533-4.697 1.312 0 2.686.235 2.686.235v2.97h-1.514c-1.491 0-1.956.932-1.956 1.887v2.266h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073z" />,
  },
  {
    key: 'x',
    label: 'X',
    href: (url, text) => `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`,
    icon: <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.746l7.73-8.835L1.254 2.25H8.08l4.253 5.622zm-1.161 17.52h1.833L7.084 4.126H5.117z" />,
  },
  {
    key: 'bluesky',
    label: 'Bluesky',
    href: (url, text) => `https://bsky.app/intent/compose?text=${encodeURIComponent(`${text} ${url}`)}`,
    icon: <path d="M5.202 2.857C7.954 4.922 10.913 9.11 12 11.358c1.087-2.247 4.046-6.436 6.798-8.501C20.783 1.366 24 .213 24 3.883c0 .732-.42 6.156-.667 7.037-.856 3.061-3.978 3.842-6.755 3.37 4.854.826 6.089 3.562 3.422 6.299-5.065 5.196-7.28-1.304-7.847-2.97-.104-.305-.152-.448-.153-.327 0-.121-.05.022-.153.327-.568 1.666-2.782 8.166-7.847 2.97-2.667-2.737-1.432-5.473 3.422-6.3-2.777.473-5.899-.308-6.755-3.369C.42 10.04 0 4.615 0 3.883c0-3.67 3.217-2.517 5.202-1.026" />,
  },
  {
    key: 'threads',
    label: 'Threads',
    href: (url, text) => `https://www.threads.net/intent/post?text=${encodeURIComponent(`${text} ${url}`)}`,
    icon: <path d="M17.692 11.123a8.547 8.547 0 0 0-.315-.142c-.185-3.414-2.05-5.368-5.182-5.388h-.042c-1.873 0-3.431.8-4.39 2.255l1.722 1.181c.716-1.087 1.84-1.318 2.669-1.318h.028c1.03.007 1.808.306 2.312.889.367.425.612 1.013.733 1.755a13.2 13.2 0 0 0-2.96-.143c-2.977.172-4.892 1.909-4.763 4.322.065 1.224.675 2.277 1.716 2.964.88.581 2.015.865 3.194.8 1.557-.085 2.778-.679 3.63-1.765.648-.825 1.057-1.893 1.238-3.24.742.448 1.292 1.037 1.596 1.745.516 1.205.546 3.184-1.068 4.797-1.415 1.413-3.115 2.024-5.687 2.043-2.853-.021-5.01-.936-6.412-2.72-1.313-1.67-1.991-4.083-2.016-7.172.025-3.09.703-5.502 2.016-7.172 1.402-1.784 3.56-2.699 6.412-2.72 2.874.021 5.07.94 6.527 2.731.714.879 1.252 1.983 1.607 3.272l2.018-.538c-.43-1.587-1.106-2.954-2.026-4.086C18.163 1.247 15.448.025 11.95 0h-.014C8.444.024 5.758 1.25 3.946 3.554 2.334 5.604 1.503 8.457 1.475 12.033v.017c.028 3.576.859 6.429 2.471 8.479 1.812 2.304 4.498 3.53 7.99 3.554h.014c3.104-.022 5.293-.834 7.096-2.636 2.358-2.356 2.287-5.309 1.51-7.122-.558-1.3-1.621-2.355-3.074-3.051zm-5.36 5.04c-1.297.073-2.645-.509-2.711-1.756-.05-.924.658-1.956 2.79-2.079.245-.014.484-.02.72-.02.775 0 1.5.075 2.158.219-.246 3.064-1.686 3.566-2.957 3.636z" />,
  },
]

// Little marks that fly out from behind the share card once, like sparks off a forge
const SPARKS = Array.from({ length: 22 }, (_, i) => {
  const angle = (i / 22) * Math.PI * 2 + (i % 2 ? 0.2 : -0.1)
  const dist = 150 + (i % 3) * 40
  return {
    x: Math.round(Math.cos(angle) * dist * 1.5),
    y: Math.round(Math.sin(angle) * dist),
    size: 6 + (i % 4) * 2,
    color: ['#f59e0b', '#c4b5fd', '#fcd34d', '#a78bfa'][i % 4],
    delay: (i % 5) * 45,
    round: i % 3 !== 0,
  }
})

export default function PublishCelebration({ story, onClose }: { story: PublishedStory; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const primaryRef = useRef<HTMLButtonElement>(null)
  const [copied, setCopied] = useState(false)
  const [imageState, setImageState] = useState<'loading' | 'ready' | 'failed'>('loading')
  // The sparks fire as the share card appears, or after a moment if it's slow to generate
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 1200)
    return () => clearTimeout(t)
  }, [])
  const burst = slow || imageState !== 'loading'
  const { data: session } = useSession()
  const user = session?.user
  const isFreePlan = !!user && !user.isAdmin && user.tier !== 'organization' && !user.grandfathered &&
    !['active', 'trialing'].includes(user.subscriptionStatus ?? '')
  const [canNativeShare] = useState(() => typeof navigator !== 'undefined' && typeof navigator.share === 'function')
  const url = publicStoryUrl(story)
  const shareText = `I just published "${story.title}", a choose-your-own-adventure story where your choices decide what happens. Read it free on StoryQuestor:`

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    const opener = document.activeElement as HTMLElement | null
    dialog.showModal()
    // showModal focuses the first control (Close); start on the main action instead
    primaryRef.current?.focus({ focusVisible: false } as FocusOptions)
    return () => { opener?.focus?.() }
  }, [])

  // Counted in our own table (Admin > Social) as well as GA, which only sees people who accepted cookies
  function track(method: ShareMethod) {
    analytics.publishedStoryShared(story.id, method)
    fetch('/api/track/share', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'click', method, adventureId: story.id }),
      keepalive: true,
    }).catch(() => {})
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(taggedShareUrl(url, 'link'))
      setCopied(true)
      track('link')
      setTimeout(() => setCopied(false), 2000)
    } catch { /* clipboard blocked: the link is still visible to select */ }
  }

  async function nativeShare() {
    try {
      await navigator.share({ title: story.title, text: shareText, url: taggedShareUrl(url, 'native') })
      track('native')
    } catch { /* cancelled */ }
  }

  return createPortal(
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={onClose}
      // Clicking the backdrop (the dialog element itself, outside the panel) closes it
      onClick={e => { if (e.target === ref.current) ref.current?.close() }}
      aria-labelledby="publish-celebration-title"
      className="publish-celebration m-auto w-[min(32rem,calc(100vw_-_1.5rem))] max-w-none max-h-[calc(100dvh_-_1.5rem)] overflow-y-auto bg-transparent p-0 text-white backdrop:bg-[#0f0820]/75"
    >
      <div
        className="pub-panel relative overflow-hidden rounded-2xl border border-violet-400/20 shadow-2xl"
        style={{ background: 'radial-gradient(120% 70% at 50% 0%, #3b1675 0%, #1a1025 62%)' }}
      >
        <button
          onClick={() => ref.current?.close()}
          aria-label="Close"
          className="absolute right-3 top-3 z-20 grid h-8 w-8 place-items-center rounded-lg text-violet-200/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
        >
          <X size={16} />
        </button>

        {/* The share card readers will see, rising out of a burst of sparks */}
        <div className="relative px-6 pt-9 sm:px-8">
          <div aria-hidden className="pointer-events-none absolute left-1/2 top-[55%] z-20">
            {burst && SPARKS.map((s, i) => (
              <span
                key={i}
                className="pub-spark absolute block shadow-[0_0_10px_rgba(252,211,77,0.55)]"
                style={{
                  width: s.size, height: s.size, background: s.color,
                  borderRadius: s.round ? 9999 : 1,
                  rotate: s.round ? undefined : '45deg',
                  ['--sx' as string]: `${s.x}px`, ['--sy' as string]: `${s.y}px`,
                  animationDelay: `${s.delay}ms`,
                }}
              />
            ))}
          </div>
          <figure className="pub-card relative z-10 mx-auto aspect-[1200/630] w-full overflow-hidden rounded-xl bg-[#0f172a] ring-1 ring-white/15 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.6)]">
            {imageState !== 'ready' && (
              <div className="absolute inset-0 flex flex-col justify-end gap-2 p-5">
                {imageState === 'loading' && <div className="pub-shimmer absolute inset-0" />}
                <p className="relative text-lg font-bold leading-snug text-white line-clamp-2">{story.title}</p>
                <p className="relative text-xs font-semibold text-violet-300">StoryQuestor</p>
              </div>
            )}
            {imageState !== 'failed' && (
              // eslint-disable-next-line @next/next/no-img-element -- generated per story, not a static asset
              <img
                src={`/play/${story.id}/opengraph-image`}
                alt={`Share card for ${story.title}`}
                onLoad={() => setImageState('ready')}
                onError={() => setImageState('failed')}
                className={`h-full w-full object-cover transition-[opacity,transform,filter] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${imageState === 'ready' ? 'opacity-100 scale-100 blur-0' : 'opacity-0 scale-[1.04] blur-sm'}`}
              />
            )}
          </figure>
        </div>

        <div className="pub-copy relative z-10 px-6 pb-6 pt-6 text-center sm:px-8 sm:pb-7">
          <h2 id="publish-celebration-title" className="text-[1.6rem] font-extrabold leading-tight tracking-[-0.02em] text-balance">
            Congrats on publishing your story!
          </h2>
          <p className="mx-auto mt-2 max-w-[34ch] text-sm leading-relaxed text-violet-200/85 text-pretty">
            <span className="font-semibold text-white">{story.title}</span> is live. Anyone with the link can read it, and readers can find it on Explore.
          </p>

          <p className="mt-6 text-xs font-semibold text-violet-200/80">Tell people where to find it</p>
          <div className="mt-2.5 grid grid-cols-4 gap-2">
            {NETWORKS.map(n => (
              <a
                key={n.key}
                href={n.href(taggedShareUrl(url, n.key), shareText)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => track(n.key)}
                className="group flex flex-col items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-1 py-3 text-[11px] font-medium text-violet-100 transition-colors hover:border-violet-300/50 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden className="text-white/85 transition-transform group-hover:-translate-y-0.5">
                  {n.icon}
                </svg>
                <span><span className="sr-only">Share on </span>{n.label}</span>
              </a>
            ))}
          </div>

          <div className="mt-3 flex items-center gap-2 rounded-xl border border-white/10 bg-[#0f0820]/60 p-1.5 pl-3">
            <input
              readOnly
              value={url}
              aria-label="Link to your story"
              onFocus={e => e.currentTarget.select()}
              className="min-w-0 flex-1 bg-transparent text-xs text-violet-100 outline-none selection:bg-violet-500/50"
            />
            <button
              onClick={copy}
              className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
                copied ? 'bg-emerald-500/20 text-emerald-200' : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              {copied ? <Check size={13} strokeWidth={2.5} /> : <Copy size={13} />}
              {copied ? 'Copied' : 'Copy link'}
            </button>
          </div>

          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold text-violet-100 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
            >
              <ExternalLink size={14} />
              View your story
            </a>
            {canNativeShare ? (
              <button
                ref={primaryRef}
                onClick={nativeShare}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition-all hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                style={{ background: 'linear-gradient(135deg, #7c3aed, #6d28d9)' }}
              >
                <Share2 size={14} />
                Share…
              </button>
            ) : (
              <button
                ref={primaryRef}
                onClick={() => ref.current?.close()}
                className="flex flex-1 items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition-all hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                style={{ background: 'linear-gradient(135deg, #7c3aed, #6d28d9)' }}
              >
                Done
              </button>
            )}
          </div>

          {isFreePlan && (
            // Free writers get one story; right after it goes live is when the next one is most wanted
            <div className="mt-5 rounded-xl border border-amber-300/25 bg-amber-300/[0.07] p-4 text-left">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-amber-100">
                <Sparkles size={14} className="text-amber-300" aria-hidden />
                Ready for your next story?
              </p>
              <p className="mt-1 text-xs leading-relaxed text-violet-200/85">
                The free plan includes one story. Subscribe to write as many as you like, plus the Node Graph, World Builder and scene images.
              </p>
              <Link
                href="/subscribe?from=first_publish"
                className="mt-3 inline-flex items-center justify-center rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-bold text-[#1e0a3c] transition-colors hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"
              >
                See plans
              </Link>
            </div>
          )}
        </div>
      </div>
    </dialog>,
    document.body,
  )
}
