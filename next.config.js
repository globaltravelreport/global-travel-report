const withBundleAnalyzer = require('@next/bundle-analyzer')({ enabled: process.env.ANALYZE === 'true' });
const { withSentryConfig } = require('@sentry/nextjs');
const path = require('node:path');

// Inline CSP builder function
function buildCSP({ nonce = '', env = 'production', reportOnly = false } = {}) {
  const isProd = env === 'production';
  // Google reCAPTCHA and Google domains for script-src and frame-src
  const scriptSrc = [
    `'self'`,
    nonce ? `'nonce-${nonce}'` : '',
    'https://www.googletagmanager.com',
    'https://www.google-analytics.com',
    'https://www.google.com',
    'https://www.gstatic.com',
    'https://www.recaptcha.net', // alternate reCAPTCHA CDN
    'https://static.cloudflareinsights.com', // Cloudflare Analytics
    'https://pagead2.googlesyndication.com',
    'https://www.googleadservices.com',
    'https://*.adtrafficquality.google',
    "'unsafe-inline'", // Allow inline scripts for Next.js hydration
  ].filter(Boolean).join(' ');
  const styleSrc = [
    `'self'`,
    nonce ? `'nonce-${nonce}'` : '',
    'https://fonts.googleapis.com',
    'https://www.gstatic.com',
    "'unsafe-inline'", // Allow inline styles
  ].filter(Boolean).join(' ');
  const imgSrc = [
    `'self'`,
    'data:',
    'blob:',
    'https://images.unsplash.com',
    'https://unsplash.com',
    'https://www.google-analytics.com',
    'https://www.googletagmanager.com',
    'https://*.google-analytics.com',
    'https://*.googletagmanager.com',
    'https://i.ytimg.com',
    'https://picsum.photos',
    'https://source.unsplash.com',
    'https://www.google.com',
    'https://www.gstatic.com',
    'https://www.recaptcha.net',
    // Temporarily allow all HTTPS images for debugging
    'https://*'
  ].join(' ');
  const connectSrc = [
    `'self'`,
    'https://www.google-analytics.com',
    'https://www.googletagmanager.com',
    'https://*.google-analytics.com',
    'https://analytics.google.com',
    'https://*.analytics.google.com',
    'https://*.adtrafficquality.google',
    'https://*.googletagmanager.com',
    'https://api.unsplash.com',
    'https://vitals.vercel-insights.com',
    'https://www.google.com',
    'https://www.gstatic.com',
    'https://www.recaptcha.net',
    'https://yybjxcpuvcesoccmgtgj.supabase.co',
    'https://pagead2.googlesyndication.com',
    'https://googleads.g.doubleclick.net',
    'https://www.googleadservices.com',
  ].join(' ');
  const fontSrc = [
    `'self'`,
    'https://fonts.gstatic.com',
    'https://www.gstatic.com'
  ].join(' ');
  const frameSrc = [
    `'self'`,
    'https://www.google.com',
    'https://www.gstatic.com',
    'https://www.recaptcha.net',
    'https://googleads.g.doubleclick.net',
    'https://tpc.googlesyndication.com',
    'https://pagead2.googlesyndication.com'
  ].join(' ');
  const policy = [
    `default-src 'self'`,
    `script-src ${scriptSrc}`,
    `style-src ${styleSrc}`,
    `img-src ${imgSrc}`,
    `connect-src ${connectSrc}`,
    `font-src ${fontSrc}`,
    `frame-src ${frameSrc}`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
    `upgrade-insecure-requests`,
    `report-uri /api/security/csp-violation`
  ].join('; ');
  return {
    key: reportOnly ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy',
    value: policy
  };
}

/** @type {import('next').NextConfig} */
const nextConfig = withBundleAnalyzer({
  outputFileTracingRoot: path.join(__dirname),

  serverExternalPackages: ['rss-parser', 'dotenv'],

  // Enable experimental features
  experimental: {
    optimizeCss: true,
    optimizePackageImports: [
      'date-fns',
      '@radix-ui/react-*',
      'lucide-react',
      'react-icons',
      'framer-motion',
    ],
  },
  modularizeImports: {
    'date-fns': {
      transform: 'date-fns/{{member}}',
    },
    'lodash': {
      transform: 'lodash/{{member}}',
    },
    'react-icons': {
      transform: 'react-icons/{{member}}',
    },
  },

  // Serve images directly from source (skip Vercel image optimization).
  // Needed because the free optimization quota returns HTTP 402
  // (OPTIMIZED_IMAGE_REQUEST_PAYMENT_REQUIRED) and breaks story photos.
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'unsplash.com' },
      { protocol: 'https', hostname: 'source.unsplash.com' },
      { protocol: 'https', hostname: 'picsum.photos' },
      { protocol: 'https', hostname: 'via.placeholder.com' },
      { protocol: 'https', hostname: 'd21buns5ku92am.cloudfront.net' },
      { protocol: 'https', hostname: 'cdn-revamp.airalo.com' },
      { protocol: 'https', hostname: 'surfshark.com' },
      { protocol: 'https', hostname: 'ftcdn.kiwitaxi.com' },
      { protocol: 'https', hostname: 'ektatraveling.com' },
      { protocol: 'https', hostname: 'www.aexp-static.com' },
    ],
    formats: ['image/webp', 'image/avif'],
    qualities: [75, 85, 90],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    minimumCacheTTL: 60 * 60 * 24 * 30, // 30 days
  },

  // Security headers
  async headers() {
    const env = process.env.NODE_ENV === 'production' ? 'production' : 'development';
    const csp = buildCSP({ env });
    return [
      {
        source: '/',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400' },
        ],
      },
      {
        source: '/og/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, s-maxage=86400, stale-while-revalidate=604800' },
        ],
      },
      {
        source: '/api/og/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, s-maxage=86400, stale-while-revalidate=604800' },
        ],
      },
      {
        source: '/stories',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400' },
        ],
      },
      {
        source: '/categories',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400' },
        ],
      },
      {
        source: '/countries',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400' },
        ],
      },
      {
        source: '/rss.xml',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=3600, s-maxage=21600, stale-while-revalidate=86400' },
        ],
      },
      // Prerendered listing pages that had no explicit CDN header (Next default max-age=0, must-revalidate).
      ...['/archive', '/destinations'].map((source) => ({
        source,
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400' },
        ],
      })),
      // Dynamic route families render on demand (no generateStaticParams), so Next.js sends
      // "private, no-store" and every hit reached the origin (Fast Origin Transfer).
      // Vercel-CDN-Cache-Control has top priority at Vercel's CDN and caches these responses
      // there at zero ISR write cost. Deployments start a fresh CDN cache; publish-triggered
      // revalidation does not purge the CDN, so listings refresh within s-maxage.
      {
        source: '/stories/:slug',
        headers: [
          { key: 'Vercel-CDN-Cache-Control', value: 'public, s-maxage=604800, stale-while-revalidate=604800' },
        ],
      },
      // Tier 1 (Amber FOT) CDN caching for the metadata sitemap. Next.js metadata routes
      // send their own Cache-Control, so Vercel-CDN-Cache-Control (top priority at the
      // Vercel CDN) is set as well. Headers only: no ISR write change (revalidate stays 86400).
      {
        source: '/sitemap.xml',
        headers: [
          { key: 'Vercel-CDN-Cache-Control', value: 'public, s-maxage=21600, stale-while-revalidate=86400' },
          { key: 'CDN-Cache-Control', value: 'public, s-maxage=21600, stale-while-revalidate=86400' },
        ],
      },
      ...['/categories/:slug', '/countries/:country', '/destinations/:slug'].map((source) => ({
        source,
        headers: [
          { key: 'Vercel-CDN-Cache-Control', value: 'public, s-maxage=21600, stale-while-revalidate=86400' },
        ],
      })),
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-XSS-Protection', value: '1; mode=block' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
          { key: 'X-DNS-Prefetch-Control', value: 'off' },
          { key: 'X-Download-Options', value: 'noopen' },
          { key: csp.key, value: csp.value },
        ],
      },
      {
        source: '/api/(.*)',
        headers: [
          { key: 'Access-Control-Allow-Origin', value: process.env.NODE_ENV === 'production' ? 'https://www.globaltravelreport.com' : '*' },
          { key: 'Access-Control-Allow-Methods', value: 'GET, POST, PUT, DELETE, OPTIONS' },
          { key: 'Access-Control-Allow-Headers', value: 'Content-Type, Authorization, X-Requested-With' },
          { key: 'Access-Control-Max-Age', value: '86400' },
        ],
      },
    ];
  },

  // Compression and optimization
  compress: true,
  poweredByHeader: false,

  // Build optimization
  compiler: {
    removeConsole: process.env.NODE_ENV === 'production',
  },
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.optimization.splitChunks.cacheGroups = {
        ...config.optimization.splitChunks.cacheGroups,
        recharts: {
          
          test: /[\\/]node_modules[\\/]recharts[\\/]/,
          name: 'recharts',
          chunks: 'all',
          priority: 20,
        },
        leaflet: {
          test: /[\\/]node_modules[\\/]leaflet[\\/]/,
          name: 'leaflet',
          chunks: 'all',
          priority: 20,
        },
        framerMotion: {
          test: /[\\/]node_modules[\\/]framer-motion[\\/]/,
          name: 'framer-motion',
          chunks: 'all',
          priority: 20,
        },
      };
    }
    return config;
  },

  // Environment variables
  env: {
    NEXT_PUBLIC_BASE_URL: process.env.NEXT_PUBLIC_BASE_URL || process.env.NEXT_PUBLIC_SITE_URL || 'https://www.globaltravelreport.com',
    NEXT_PUBLIC_GA_ID: process.env.NEXT_PUBLIC_GA_ID,
  },

  // Redirects for SEO
  async redirects() {
    return [
      // Removed November 2026 mock story URLs redirected to clearly relevant live, non-filler pages.
      // Intentionally excludes any blanket 404 redirect and excludes the archived EgyptAir duplicate.
      { source: '/stories/best-hotels-paris', destination: '/categories/accommodation', permanent: true },
      { source: '/stories/great-barrier-reef', destination: '/countries/australia', permanent: true },
      { source: '/stories/bangkok-street-food', destination: '/guides/thailand-entry-rules-for-australians', permanent: true },
      { source: '/stories/top-airlines-business-class', destination: '/categories/air-travel', permanent: true },
      { source: '/stories/luxury-resorts-maldives', destination: '/categories/accommodation', permanent: true },
      { source: '/stories/norway-fjords-cruise', destination: '/categories/cruise', permanent: true },
      { source: '/stories/best-travel-credit-cards', destination: '/categories/finance-points', permanent: true },
      { source: '/stories/exploring-paris', destination: '/categories/destinations', permanent: true },
      { source: '/stories/tokyo-hidden-gems', destination: '/categories/destinations', permanent: true },
      { source: '/stories/kyoto-temples', destination: '/categories/destinations', permanent: true },
      { source: '/stories/singapore-food-guide', destination: '/categories/food-drink', permanent: true },
      { source: '/stories/vietnam-coffee-culture', destination: '/categories/food-drink', permanent: true },
      {
        source: '/home',
        destination: '/',
        permanent: true,
      },
      {
        // The server sitemap duplicated /sitemap.xml; keep a single sitemap for crawlers.
        source: '/server-sitemap.xml',
        destination: '/sitemap.xml',
        permanent: true,
      },
      {
        source: '/index',
        destination: '/',
        permanent: true,
      },
      {
        source: '/categories-main',
        destination: '/categories',
        permanent: true,
      },
      {
        source: '/category-index',
        destination: '/categories',
        permanent: true,
      },
      {
        source: '/category-index/:path*',
        destination: '/categories/:path*',
        permanent: true,
      },
      {
        source: '/stories-index',
        destination: '/stories',
        permanent: true,
      },
      {
        source: '/deals',
        destination: '/offers',
        permanent: true,
      },
      {
        source: '/offers/enhanced',
        destination: '/offers',
        permanent: true,
      },
      {
        source: '/privacy',
        destination: '/privacy-policy',
        permanent: true,
      },
      {
        source: '/terms',
        destination: '/terms-of-service',
        permanent: true,
      },
      {
        source: '/categories/food-&-drink',
        destination: '/categories/food-drink',
        permanent: true,
      },
      {
        source: '/categories/food-and-drink',
        destination: '/categories/food-drink',
        permanent: true,
      },
    ];
  },

  // Public feed URLs outside the robots-blocked /api/ path
  async rewrites() {
    return [
      { source: '/rss.xml', destination: '/api/feed/rss' },
      { source: '/feed', destination: '/api/feed/rss' },
      { source: '/feed.xml', destination: '/api/feed/rss' },
    ];
  },

  // Output configuration for static export if needed
  output: process.env.BUILD_STANDALONE === 'true' ? 'standalone' : undefined,

  // Logging
  logging: {
    fetches: {
      fullUrl: true,
    },
  },
});

module.exports = withSentryConfig(nextConfig, {
  silent: true,
  webpack: {
    treeshake: {
      removeDebugLogging: true,
    },
  },
  sourcemaps: {
    disable: !process.env.SENTRY_AUTH_TOKEN,
  },
});
