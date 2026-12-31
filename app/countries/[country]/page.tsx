import { cache } from 'react';
import { notFound } from 'next/navigation';
import { StoryCard } from '@/components/stories/StoryCard';
import { getStoriesByCountry, getAllStories } from '@/src/utils/stories';
import type { Metadata } from 'next';
import { slugify } from '@/src/utils/url';
import { toStoryCards } from '@/src/utils/storyCards';

export const revalidate = 3600;

type CountryParams = {
  country: string;
};

function decodeCountryParam(raw: string): string {
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }
  return decoded
    .replace(/[-_]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

const getCountryStories = cache(async (countryParam: string) => {
  const country = decodeCountryParam(countryParam);
  const allStories = await getAllStories();
  const storiesResult = getStoriesByCountry(allStories, country, { page: 1, limit: 500 });
  return { country, stories: storiesResult.data };
});

export async function generateMetadata({ params }: { params: Promise<CountryParams> }): Promise<Metadata> {
  const { country: countryParam } = await params;
  const { country, stories } = await getCountryStories(countryParam);

  if (stories.length === 0) {
    return {
      title: 'Country Not Found - Global Travel Report',
      description: 'The requested country page could not be found.',
      robots: { index: false, follow: false },
    };
  }

  return {
    title: `${country} Travel Stories`,
    description: `Explore travel stories, tips, and inspiration from ${country}. Discover the best experiences and destinations in ${country}.`,
    openGraph: {
      title: `${country} Travel Stories - Global Travel Report`,
      description: `Explore travel stories, tips, and inspiration from ${country}. Discover the best experiences and destinations in ${country}.`,
      type: 'website',
      locale: 'en_AU',
      siteName: 'Global Travel Report',
    },
    alternates: { canonical: `/countries/${slugify(country)}` },
  };
}

export default async function CountryPage({ params }: { params: Promise<CountryParams> }) {
  const { country: countryParam } = await params;
  const { country, stories } = await getCountryStories(countryParam);

  if (stories.length === 0) {
    notFound();
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-12">
      <h1 className="text-4xl font-bold mb-8">Travel Stories from {country}</h1>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {toStoryCards(stories).map((story) => (
          <StoryCard key={story.id} story={story} />
        ))}
      </div>
    </div>
  );
}
