'use client'

import Script from 'next/script'
import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { isAnalyticsOptedOut, optOutOfAnalytics } from '@/lib/analyticsOptOut'
import { useConsent } from './ConsentProvider'

const GA_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID
const ADSENSE_ID = 'ca-pub-9068413627358148'

export default function ConsentScripts() {
  const pathname = usePathname()
  const { consent, ready } = useConsent()
  const { data: session, status } = useSession()
  const isAdmin = session?.user?.isAdmin === true

  // The admin's own visits shouldn't count in analytics, on any page, now or after signing out
  useEffect(() => { if (isAdmin) optOutOfAnalytics() }, [isAdmin])

  // Wait for the session so the admin's first page view isn't sent before we know who it is
  if (!ready || status === 'loading' || pathname?.startsWith('/admin')) return null
  const noAnalytics = isAdmin || isAnalyticsOptedOut()

  const analyticsGranted = consent?.analytics === true
  const advertisingGranted = consent?.advertising === true

  return (
    <>
      {/* Google Analytics — only when analytics consent given */}
      {analyticsGranted && !noAnalytics && GA_ID && process.env.NODE_ENV !== 'development' && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`}
            strategy="afterInteractive"
          />
          <Script id="ga-init" strategy="afterInteractive">
            {`
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              window.gtag = window.gtag || gtag;
              gtag('consent', 'update', {
                analytics_storage: 'granted',
              });
              gtag('js', new Date());
              gtag('config', '${GA_ID}', { anonymize_ip: true });
            `}
          </Script>
        </>
      )}

      {/* Google AdSense — only when advertising consent given */}
      {advertisingGranted && (
        <Script
          src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_ID}`}
          strategy="afterInteractive"
          crossOrigin="anonymous"
        />
      )}
    </>
  )
}
