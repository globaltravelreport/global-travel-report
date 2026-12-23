import { cache } from 'react';
import { notFound } from 'next/navigation';
import { StoryCard } from '@/components/stories/StoryCard';
import { getAllStories } from '@/src/utils/stories';
import { Story } from '@/types/Story';
import { resolveDestination } from '@/src/utils/destinationRoutes';
import type { Metadata } from 'next';
import { toStoryCards } from '@/src/utils/storyCards';

export const revalidate = 3600;

// Define the params type for Next.js 15
type DestinationParams = {
  slug: string;
};

// Resolve once per request so generateMetadata and the page share one lookup.
const getDestination = cache(async (slug: string) => {
  const allStories = await getAllStories();
  return resolveDestination(slug, allStories);
});

export async function generateMetadata({ params }: { params: Promise<DestinationParams> }): Promise<Metadata> {
  const { slug } = await params;
  const destination = await getDestination(slug);

  if (!destination) {
    return {
      title: 'Destination Not Found - Global Travel Report',
      description: 'The requested destination could not be found.',
      robots: { index: false, follow: false },
    };
  }

  const { city, country, cityNamedInStories } = destination;

  return {
    // A known city that no story names yet is a thin page: keep it out of search results.
    ...(cityNamedInStories ? {} : { robots: { index: false, follow: true } }),
    alternates: { canonical: `/destinations/${slug}` },
    title: `${city}, ${country} Travel Stories`,
    description: `Explore travel stories, tips, and inspiration from ${city}, ${country}. Discover the best experiences and destinations in ${city}.`,
    openGraph: {
      title: `${city}, ${country} Travel Stories - Global Travel Report`,
      description: `Explore travel stories, tips, and inspiration from ${city}, ${country}. Discover the best experiences and destinations in ${city}.`,
      type: 'website',
      locale: 'en_AU',
      siteName: 'Global Travel Report',
    },
  };
}

export default async function DestinationPage({ params }: { params: Promise<DestinationParams> }) {
  const { slug } = await params;
  const destination = await getDestination(slug);

  // Unknown destinations return a real 404, never a generated page.
  if (!destination) {
    notFound();
  }

  const { city, country, stories } = destination;

  return (
    <div className="max-w-7xl mx-auto px-4 py-12">
      <h1 className="text-4xl font-bold mb-4">Travel Stories from {city}, {country}</h1>
      <p className="text-xl text-gray-600 mb-8">
        Discover amazing travel experiences and stories from {city}, {country}.
        Find inspiration for your next adventure in this beautiful destination.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {toStoryCards(stories).map((story) => (
          <StoryCard key={story.id} story={story} />
        ))}
      </div>
    </div>
  );
}
