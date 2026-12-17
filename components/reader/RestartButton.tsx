'use client'

import Link from 'next/link'
import { RotateCcw } from 'lucide-react'
import { analytics } from '@/lib/analytics'

interface Props {
  href: string
  adventureId: string
  /** 'link' is the small mid-story "Start over" beside Back; the default is the big end-of-story button */
  variant?: 'button' | 'link'
}

export default function RestartButton({ href, adventureId, variant = 'button' }: Props) {
  if (variant === 'link') {
    return (
      <Link
        href={href}
        onClick={() => analytics.storyRestart(adventureId)}
        className="flex items-center gap-1 text-gray-500 hover:text-gray-700 text-sm transition-colors"
      >
        <RotateCcw size={14} />
        Start over
      </Link>
    )
  }
  return (
    <Link
      href={href}
      onClick={() => analytics.storyRestart(adventureId)}
      className="inline-flex items-center gap-2 px-5 py-3 bg-amber-500 text-white rounded-xl font-medium hover:bg-amber-600 transition-colors"
    >
      <RotateCcw size={16} />
      Play Again
    </Link>
  )
}
