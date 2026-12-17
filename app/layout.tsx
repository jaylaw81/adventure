import type { Metadata } from 'next'
import { Geist } from 'next/font/google'
import './globals.css'
import Providers from '@/components/Providers'
import JsonLd from '@/components/JsonLd'

const SITE_URL = 'https://www.storyquestor.com'

const geist = Geist({
  subsets: ['latin'],
  variable: '--font-geist-sans',
  display: 'swap',
})

export const metadata: Metadata = {
  title: {
    default: 'StoryQuestor — Free Choose Your Own Adventure Story Creator',
    template: '%s | StoryQuestor',
  },
  description: 'Create free choose-your-own-adventure stories with a visual canvas. Build branching tales where every reader choice leads somewhere different.',
  openGraph: {
    title: 'StoryQuestor — Free Choose Your Own Adventure Story Creator',
    description: 'Create free choose-your-own-adventure stories. Build non-linear, branching tales where every reader choice leads somewhere different.',
    url: 'https://www.storyquestor.com',
    siteName: 'StoryQuestor',
    type: 'website',
    images: [{ url: `${SITE_URL}/storyquestor_share.png`, width: 1200, height: 630, alt: 'StoryQuestor: choose your own adventure. Create free, branching stories.' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'StoryQuestor — Free Choose Your Own Adventure Story Creator',
    description: 'Create free choose-your-own-adventure stories. Build non-linear, branching tales where every reader choice leads somewhere different.',
    images: [`${SITE_URL}/storyquestor_share.png`],
  },
  other: {
    'google-adsense-account': 'ca-pub-9068413627358148',
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" style={{ colorScheme: 'light' }}>
      <head>
        <meta property="fb:app_id" content="859715873260802" />
        {/* Verifies storyquestor.com on the Mastodon profile (green check next to the profile link) */}
        <link rel="me" href="https://mastodon.social/@storyquestor" />
        {/* DNS prefetch for third-party origins loaded after consent */}
        <link rel="dns-prefetch" href="https://pagead2.googlesyndication.com" />
        <link rel="dns-prefetch" href="https://www.googletagmanager.com" />
        <link rel="dns-prefetch" href="https://www.google-analytics.com" />
        {/* Google Consent Mode v2 defaults — must run before any GA/Ads scripts */}
        <script dangerouslySetInnerHTML={{ __html: `
(function(){
  try {
    var m=document.cookie.match(/(?:^|; )sq_consent=([^;]*)/);
    var c=m?JSON.parse(decodeURIComponent(m[1])):null;
    var a=c&&c.version===1&&c.analytics===true;
    var d=c&&c.version===1&&c.advertising===true;
    window.dataLayer=window.dataLayer||[];
    function gtag(){dataLayer.push(arguments);}
    window.gtag=gtag;
    if(/(?:^|; )sq_no_track=1(?:;|$)/.test(document.cookie)){window['ga-disable-${process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? ''}']=true;}
    gtag('consent','default',{
      analytics_storage:a?'granted':'denied',
      ad_storage:d?'granted':'denied',
      ad_user_data:d?'granted':'denied',
      ad_personalization:d?'granted':'denied',
      wait_for_update:500
    });
  }catch(e){}
})();
        `}} />
        <script defer data-site-id="cmsj632y70001l204gk2ce7q3" src="https://www.marketman.app/track.js"></script>
      </head>
      <body className={`${geist.variable} ${geist.className} antialiased min-h-screen`} style={{ background: '#faf5ff' }}>
        <JsonLd data={{
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'WebSite',
              name: 'StoryQuestor',
              url: SITE_URL,
              description: 'Create branching interactive stories where every choice matters.',
              potentialAction: {
                '@type': 'SearchAction',
                target: {
                  '@type': 'EntryPoint',
                  urlTemplate: `${SITE_URL}/explore?q={search_term_string}`,
                },
                'query-input': 'required name=search_term_string',
              },
            },
            {
              '@type': 'Organization',
              name: 'StoryQuestor',
              url: SITE_URL,
              logo: `${SITE_URL}/icon.png`,
            },
          ],
        }} />
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
