'use client'

import { useEffect } from 'react'
import { useConsent } from './gdpr/ConsentProvider'
import { SOCIAL_PLATFORMS } from '@/lib/socialPlatforms'

const PLATFORMS: readonly string[] = SOCIAL_PLATFORMS
const COOKIE = 'sq_social'
const MAX_AGE = 30 * 24 * 60 * 60

/**
 * Counts a visit that arrived from one of our automated social posts (their links carry
 * utm_medium=social) and remembers the source for 30 days so a signup can be credited to it.
 * Nothing identifying is stored. A visitor who has declined analytics cookies gets no cookie.
 */
export default function SocialAttribution() {
  const { ready, consent } = useConsent()

  useEffect(() => {
    if (!ready) return
    const params = new URLSearchParams(window.location.search)
    const platform = params.get('utm_source') ?? ''
    if (params.get('utm_medium') !== 'social' || !PLATFORMS.includes(platform)) return

    const campaign = (params.get('utm_campaign') ?? '').slice(0, 40)
    const path = window.location.pathname
    const seenKey = `sq_social_seen:${platform}:${campaign}:${path}`

    try {
      if (sessionStorage.getItem(seenKey)) return
      sessionStorage.setItem(seenKey, '1')
    } catch { /* private mode: count it anyway */ }

    fetch('/api/track/social', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform, campaign, path }),
      keepalive: true,
    }).catch(() => {})

    if (consent?.analytics !== false) {
      const value = encodeURIComponent(`${platform}|${campaign}|${path}`)
      document.cookie = `${COOKIE}=${value}; Max-Age=${MAX_AGE}; Path=/; SameSite=Lax; Secure`
    }
  }, [ready, consent])

  return null
}
