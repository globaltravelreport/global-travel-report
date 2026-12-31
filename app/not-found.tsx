import Link from 'next/link';
import { NewsletterSignup } from '@/src/components/newsletter/NewsletterSignup';

/**
 * Custom 404 Not Found Page
 *
 * Rendered inside RootLayout (which already provides Header, main, and Footer).
 */
export default function NotFound() {
  return (
    <div className="bg-gray-50 flex items-center justify-center px-4 sm:px-6 lg:px-8 py-16">
      <div className="max-w-2xl mx-auto text-center">
        {/* 404 Illustration */}
        <div className="mb-8">
          <div className="text-8xl font-bold text-[#19273A] mb-4" aria-hidden="true">404</div>
          <div className="w-24 h-24 mx-auto mb-6 bg-[#19273A]/10 rounded-full flex items-center justify-center">
            <svg className="w-12 h-12 text-[#19273A]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
        </div>

        {/* Error Message */}
        <h1 className="text-3xl font-bold text-gray-900 mb-4">
          Oops! This destination doesn&apos;t exist
        </h1>
        <p className="text-lg text-gray-600 mb-8">
          The page you&apos;re looking for seems to have taken a different route.
          Don&apos;t worry, let&apos;s get you back on track with some amazing travel content.
        </p>

        {/* Quick Actions */}
        <div className="flex flex-col sm:flex-row gap-4 justify-center mb-12">
          <Link
            href="/"
            className="inline-flex items-center justify-center px-6 py-3 border border-transparent text-base font-medium rounded-md text-white bg-[#19273A] hover:bg-[#2a3b52] transition-colors"
          >
            Back to Homepage
          </Link>
          <Link
            href="/search"
            className="inline-flex items-center justify-center px-6 py-3 border border-gray-300 text-base font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50 transition-colors"
          >
            Search Stories
          </Link>
        </div>

        {/* Newsletter Signup */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 mb-8">
          <h2 className="text-lg font-semibold text-gray-900 mb-2">
            Stay Updated with Travel Stories
          </h2>
          <p className="text-gray-600 text-sm mb-4">
            Get the latest travel tips and destination guides delivered to your inbox.
          </p>
          <NewsletterSignup variant="inline" />
        </div>

        {/* Popular Categories */}
        <div className="text-left">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">
            Explore Popular Destinations
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {[
              { name: 'Europe', href: '/search?q=Europe', color: 'bg-green-100 text-green-800' },
              { name: 'Asia', href: '/search?q=Asia', color: 'bg-red-100 text-red-800' },
              { name: 'Cruise', href: '/categories/cruise', color: 'bg-blue-100 text-blue-800' },
              { name: 'Accommodation', href: '/categories/accommodation', color: 'bg-purple-100 text-purple-800' },
              { name: 'Air Travel', href: '/categories/air-travel', color: 'bg-orange-100 text-orange-800' },
              { name: 'Destinations', href: '/categories/destinations', color: 'bg-amber-100 text-amber-800' },
            ].map((category) => (
              <Link
                key={category.name}
                href={category.href}
                className={`${category.color} px-4 py-3 rounded-lg text-sm font-medium hover:opacity-80 transition-opacity text-center`}
              >
                {category.name}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
