import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Inter, Newsreader } from 'next/font/google';
import { Analytics } from '@vercel/analytics/next';
import './globals.css';
import { Toaster } from '../src/components/ui/toaster';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import Header from '../src/components/layout/Header';
import SponsorBanner from '../src/components/layout/SponsorBanner';
import Footer from '../src/components/layout/Footer';
import AffiliatePartners from '../src/components/affiliates/AffiliatePartners';
import { cn } from '../src/utils/cn';
import { AccessibilityProvider, SkipToContent } from '../src/components/accessibility/AccessibilityProvider';
import { WebVitalsTracker } from '../src/components/analytics/WebVitalsTracker';
import AITravelAssistantLoader from './AITravelAssistantLoader';
import { ClientLayoutWrapper } from './ClientLayoutWrapper';
import { Suspense } from 'react';
import SWMount from './SWMount';
import Script from 'next/script';

const inter = Inter({ subsets: ['latin'], display: 'swap', preload: false });
// Editorial serif for headlines and the masthead.
const newsreader = Newsreader({
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-newsreader',
  style: ['normal', 'italic'],
});
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_BASE_URL || 'https://www.globaltravelreport.com';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  themeColor: '#19273A',
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: 'Global Travel Report',
    template: '%s | Global Travel Report',
  },
  description: 'Independent travel news for Australian travellers, covering air travel, cruise, accommodation, destinations, deals, safety and travel technology.',
  keywords: ['travel news', 'air travel', 'cruise', 'accommodation', 'destinations', 'travel deals', 'travel safety', 'Australian travellers', 'tourism'],
  authors: [{ name: 'Global Travel Report Team' }],
  creator: 'Global Travel Report',
  publisher: 'Global Travel Report',
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  openGraph: {
    type: 'website',
    locale: 'en_AU',
    url: siteUrl,
    siteName: 'Global Travel Report',
    title: 'Global Travel Report',
    description: 'Independent travel news for Australian travellers, covering air travel, cruise, accommodation, destinations, deals, safety and travel technology.',
    images: [
      {
        url: '/og/facebook-home-20260509',
        width: 1200,
        height: 630,
        alt: 'Global Travel Report social preview',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    site: '@globaltravelreport',
    creator: '@globaltravelreport',
    title: 'Global Travel Report',
    description: 'Independent travel news for Australian travellers, covering air travel, cruise, accommodation, destinations, deals, safety and travel technology.',
    images: ['/og/facebook-home-20260509'],
  },
  facebook: {
    appId: '173706196043626',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION,
    yandex: process.env.YANDEX_VERIFICATION,
    yahoo: process.env.YAHOO_VERIFICATION,
  },
  alternates: {
    languages: {
      'en-AU': siteUrl,
    },
  },
  category: 'travel',
};

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const baseUrl = siteUrl;
  const gaId = process.env.NEXT_PUBLIC_GA_ID || 'G-K8BJQ43XFT';

  return (
    <html lang="en-AU" className={"scroll-smooth " + newsreader.variable}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://images.unsplash.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://images.unsplash.com" />

        
        <link rel="icon" type="image/x-icon" href="/favicon.ico" />
        <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
        <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
        <link rel="manifest" href="/site.webmanifest" />
        <link rel="alternate" type="application/rss+xml" title="Global Travel Report" href="/rss.xml" />
        
        <meta name="msapplication-TileColor" content="#19273A" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="Global Travel Report" />
        
        {/* Google Analytics */}
        <Script
          src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`}
          strategy="lazyOnload"
        />
        <Script id="google-analytics" strategy="lazyOnload">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', '${gaId}', {
              anonymize_ip: true,
              allow_ad_features: false,
              allow_google_signals: false,
              allow_ad_personalization_signals: false
            });
          `}
        </Script>
        <Script
          id="adsense"
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4005772594728149"
          strategy="lazyOnload"
          crossOrigin="anonymous"
        />

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'Organization',
              name: 'Global Travel Report',
              url: baseUrl,
              logo: `${baseUrl}/images/logo.webp`,
              description: 'Your ultimate travel companion for discovering amazing destinations, insider tips, and inspiring stories from around the world.',
              foundingDate: '2024',
              knowsAbout: [
                'Travel',
                'Tourism',
                'Travel News',
                'Destinations',
                'Travel Guides',
                'Air Travel',
                'Tours',
                'Sustainable Travel',
                'Cruise Travel',
                'Accommodation',
                'Finance and Points'
              ],
              areaServed: 'Worldwide',
              sameAs: [
                'https://twitter.com/globaltravelreport',
                'https://facebook.com/globaltravelreport',
                'https://instagram.com/globaltravelreport',
                'https://linkedin.com/company/globaltravelreport'
              ],
              contactPoint: {
                '@type': 'ContactPoint',
                telephone: undefined,
                contactType: 'customer service',
                availableLanguage: 'English',
                email: 'contact@globaltravelreport.com'
              }
            } as const)
          }}
        />

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'WebSite',
              name: 'Global Travel Report',
              url: baseUrl,
              description: 'Discover amazing travel destinations, insider tips, and inspiring stories from around the world. Your ultimate guide to unforgettable adventures.',
              potentialAction: {
                '@type': 'SearchAction',
                target: `${baseUrl}/search?q={search_term_string}`,
                'query-input': 'required name=search_term_string'
              }
            } as const)
          }}
        />
      </head>
      <body className={cn(inter.className, 'antialiased')}>
        <SWMount />
        <AccessibilityProvider>
          <ErrorBoundary>
            <SkipToContent />
            <div className="min-h-screen flex flex-col">
              {/*
                The page itself is deliberately NOT inside a Suspense boundary. If it were,
                the server would send "200 OK" before the page could say "this story/category
                doesn't exist", and missing pages would be soft-404s. Only the site chrome
                (header, footer, etc.) gets its own boundaries.
              */}
              <Suspense fallback={null}>
                <Header />
              </Suspense>
              <Suspense fallback={null}>
                <SponsorBanner />
              </Suspense>
              <main id="main-content" className="flex-1">
                {children}
              </main>
              <Suspense fallback={null}>
                <AffiliatePartners />
              </Suspense>
              <Suspense fallback={null}>
                <Footer />
              </Suspense>
            </div>
            <Toaster />
          </ErrorBoundary>
          {process.env.NEXT_PUBLIC_ENABLE_AI_ASSISTANT === 'true' ? <AITravelAssistantLoader /> : null}
          <Suspense fallback={null}>
            <WebVitalsTracker />
          </Suspense>
          <ClientLayoutWrapper />
          <Analytics />
        </AccessibilityProvider>
      </body>
    </html>
  );
}
