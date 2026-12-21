import Hero from '../src/components/home/Hero';
import { getFeaturedStory } from '../src/utils/featuredStory';
import StoriesSection from '../src/components/home/StoriesSection';
import CategoryRails from '../src/components/home/CategoryRails';
import { AdSenseLeaderboard } from '../src/components/ads/AdSense';
import { getAllStories, getHomepageStories, getRecentStoriesForHomepage } from '../src/utils/stories';
import type { Metadata } from 'next';
import type { Story } from '../types/Story';
import { assignUniqueStoryImages } from '../src/utils/storyImages';

// Short ISR cache keeps the homepage fresh while cutting repeat Supabase reads
// (egress was exhausting the quota and taking publishing offline).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: {
    absolute: 'Global Travel Report | Independent Travel News for Australians',
  },
  description: 'Independent travel news for Australian travellers, covering air travel, cruise, accommodation, destinations, deals, safety and travel technology.',
  alternates: {
    canonical: process.env.NEXT_PUBLIC_BASE_URL || 'https://www.globaltravelreport.com',
  },
  openGraph: {
    title: 'Global Travel Report',
    description: 'Air travel, cruise, accommodation, destinations, deals, safety and travel technology in one independent travel newsroom.',
    url: process.env.NEXT_PUBLIC_BASE_URL || 'https://www.globaltravelreport.com',
    siteName: 'Global Travel Report',
    images: [
      {
        url: '/og/facebook-home-20260509',
        width: 1200,
        height: 630,
        alt: 'Global Travel Report social preview',
      },
    ],
    type: 'website',
    locale: 'en_AU',
  },
  twitter: {
    card: 'summary_large_image',
    site: '@globaltravelreport',
    creator: '@globaltravelreport',
    title: 'Global Travel Report',
    description: 'Air travel, cruise, accommodation, destinations, deals, safety and travel technology in one independent travel newsroom.',
    images: ['/og/facebook-home-20260509'],
  },
  // LinkedIn uses Open Graph tags but we can add LinkedIn-specific optimization
  other: {
    'linkedin:owner': 'https://www.linkedin.com/company/globaltravelreport',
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
  category: 'travel',
  keywords: ['travel news', 'air travel', 'cruise', 'accommodation', 'destinations', 'travel deals', 'travel safety', 'travel technology'],
};

function getHomepageStorySet(allStories: Story[]): Story[] {
  const homepageStories = getHomepageStories(allStories, { page: 1, limit: 8 }).data;

  if (homepageStories.length > 0) {
    return homepageStories;
  }

  return [...allStories]
    .sort((a, b) => new Date(b.publishedAt || '').getTime() - new Date(a.publishedAt || '').getTime())
    .slice(0, 8);
}

export default async function Home() {
  const recentStories = getHomepageStorySet(await getRecentStoriesForHomepage());
  // Category rails draw from the full published list (card columns only, no article bodies).
  const allStoriesForRails = await getAllStories();
  // Each story on the page gets its own photo (see storyImages.ts).
  const stories = assignUniqueStoryImages(
    recentStories.length > 0
      ? recentStories
      : getHomepageStorySet(await getAllStories())
  );

  // The lead story is shown once, in the hero. Keep it out of the "Latest Travel Stories"
  // grid below so it is not repeated, and let the next stories fill the grid.
  const leadStory = getFeaturedStory(stories);
  const gridStories = leadStory
    ? stories.filter((story) => story.id !== leadStory.id && story.slug !== leadStory.slug)
    : stories;

  return (
    <div className="min-h-screen">
      {/* Hero Section with Featured Story */}
      {stories.length > 0 ? (
        <Hero stories={stories} />
      ) : (
        <section aria-labelledby="stories-unavailable" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
          <div className="rounded-lg border border-gray-200 bg-[#F8F5EC] px-6 py-12 text-center shadow-sm">
            <p className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-[#8A6A20]">Global Travel Report</p>
            <h1 id="stories-unavailable" className="mb-4 text-3xl font-black tracking-tight text-[#19273A] sm:text-4xl">Stories are currently unavailable</h1>
            <p className="mx-auto max-w-2xl text-base leading-7 text-gray-600">
              We can’t display travel stories right now. Please check back later.
            </p>
          </div>
        </section>
      )}

      {/* Homepage ad unit — loader already in root layout */}
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
        <AdSenseLeaderboard className="w-full" />
      </div>

      {/* Stories Section */}
      {gridStories.length > 0 ? <StoriesSection initialStories={gridStories} /> : null}

      {/* Magazine-style category rails */}
      <CategoryRails stories={allStoriesForRails} excludeSlugs={stories.map((story) => story.slug)} />

      {/* Quick Links Section */}
      <div className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 sm:pb-24 lg:px-8">
        <div className="grid grid-cols-1 overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm sm:grid-cols-3">
          <a href="/categories" className="group border-b border-gray-200 p-6 transition-colors hover:bg-[#F8F5EC] sm:border-b-0 sm:border-r">
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-[#8A6A20]">Browse</p>
            <h3 className="mb-2 text-lg font-bold text-[#19273A] group-hover:text-[#8A6A20]">Explore Categories</h3>
            <p className="text-sm leading-6 text-gray-600">Find travel stories by theme, from air travel and cruise to deals and safety.</p>
          </a>
          <a href="/destinations" className="group border-b border-gray-200 p-6 transition-colors hover:bg-[#F8F5EC] sm:border-b-0 sm:border-r">
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-[#8A6A20]">Plan</p>
            <h3 className="mb-2 text-lg font-bold text-[#19273A] group-hover:text-[#8A6A20]">Destinations</h3>
            <p className="text-sm leading-6 text-gray-600">Scan destination coverage and practical context for Australian travellers.</p>
          </a>
          <a href="/search" className="group p-6 transition-colors hover:bg-[#F8F5EC]">
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-[#8A6A20]">Find</p>
            <h3 className="mb-2 text-lg font-bold text-[#19273A] group-hover:text-[#8A6A20]">Search</h3>
            <p className="text-sm leading-6 text-gray-600">Look up specific airlines, cruise lines, countries, offers, or travel topics.</p>
          </a>
        </div>
      </div>
    </div>
  );
}
