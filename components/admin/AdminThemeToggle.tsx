'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { Moon, Sun, SunMoon } from 'lucide-react'
import { ADMIN_THEME_KEY, readAdminThemePref, resolveAdminTheme, type AdminThemePref } from '@/lib/adminTheme'

const NEXT: Record<AdminThemePref, AdminThemePref> = { auto: 'light', light: 'dark', dark: 'auto' }
const LABEL: Record<AdminThemePref, string> = { auto: 'Theme: auto (dark at night)', light: 'Theme: light', dark: 'Theme: dark' }

// The saved choice lives in localStorage; this tiny store lets React re-render when it changes.
const listeners = new Set<() => void>()
function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => { listeners.delete(cb) }
}

function apply(pref: AdminThemePref) {
  document.querySelector('.admin-root')?.setAttribute('data-admin-theme', resolveAdminTheme(pref))
}

/** Sidebar control: Auto (dark 7pm–7am) → Light → Dark. Re-checks the clock every minute in Auto. */
export default function AdminThemeToggle() {
  const pref = useSyncExternalStore(subscribe, readAdminThemePref, () => 'auto' as AdminThemePref)

  useEffect(() => {
    apply(pref)
    if (pref !== 'auto') return
    const id = setInterval(() => apply('auto'), 60_000)
    const onVisible = () => { if (!document.hidden) apply('auto') }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [pref])

  const cycle = () => {
    const next = NEXT[pref]
    try {
      if (next === 'auto') localStorage.removeItem(ADMIN_THEME_KEY)
      else localStorage.setItem(ADMIN_THEME_KEY, next)
    } catch { /* storage blocked: the theme still changes for this visit */ }
    apply(next)
    listeners.forEach(l => l())
  }

  const Icon = pref === 'dark' ? Moon : pref === 'light' ? Sun : SunMoon
  return (
    <button
      onClick={cycle}
      title="Change theme"
      className="flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-sm text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
    >
      <Icon size={16} aria-hidden />
      {LABEL[pref]}
    </button>
  )
}
