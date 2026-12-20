// Admin dark mode. "auto" (the default) goes dark in the evening by the admin's own clock;
// "light" and "dark" are manual overrides, remembered per browser.

export type AdminThemePref = 'auto' | 'light' | 'dark'

export const ADMIN_THEME_KEY = 'sq-admin-theme'
export const NIGHT_STARTS_HOUR = 19 // 7pm
export const NIGHT_ENDS_HOUR = 7 // 7am

export function isNightHour(hour: number): boolean {
  return hour >= NIGHT_STARTS_HOUR || hour < NIGHT_ENDS_HOUR
}

export function resolveAdminTheme(pref: AdminThemePref, now = new Date()): 'light' | 'dark' {
  if (pref === 'light' || pref === 'dark') return pref
  return isNightHour(now.getHours()) ? 'dark' : 'light'
}

export function readAdminThemePref(): AdminThemePref {
  try {
    const v = localStorage.getItem(ADMIN_THEME_KEY)
    return v === 'light' || v === 'dark' ? v : 'auto'
  } catch {
    return 'auto'
  }
}

/**
 * Runs inline as the first child of .admin-root, before the page paints, so there's no flash of
 * the light theme at night. Mirrors resolveAdminTheme.
 */
export const ADMIN_THEME_SCRIPT = `(function(el){try{var p=localStorage.getItem(${JSON.stringify(ADMIN_THEME_KEY)});var h=new Date().getHours();var d=p==='dark'||(p!=='light'&&(h>=${NIGHT_STARTS_HOUR}||h<${NIGHT_ENDS_HOUR}));el.setAttribute('data-admin-theme',d?'dark':'light')}catch(e){}})(document.currentScript.parentElement)`
