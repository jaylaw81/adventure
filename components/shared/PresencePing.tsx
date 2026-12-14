'use client'

import { useEffect } from 'react'

const PING_MS = 120_000

/**
 * Keeps "last seen" current on pages without the header (its notification check does this elsewhere).
 * Only pings if the person did something since the last ping, so an idle open tab lets the database sleep.
 */
export default function PresencePing() {
  useEffect(() => {
    let active = false
    const ping = () => {
      active = false
      fetch('/api/presence', { method: 'POST' }).catch(() => {})
    }
    const onActivity = () => { active = true }

    ping()
    const interval = setInterval(() => { if (active && !document.hidden) ping() }, PING_MS)
    // Capture phase: the canvas stops some of these events from bubbling
    window.addEventListener('pointerdown', onActivity, true)
    window.addEventListener('keydown', onActivity, true)
    return () => {
      clearInterval(interval)
      window.removeEventListener('pointerdown', onActivity, true)
      window.removeEventListener('keydown', onActivity, true)
    }
  }, [])
  return null
}
