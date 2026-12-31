import { Metadata } from 'next';
import SearchPageClient from './SearchPageClient';
import { getAllStories } from '@/src/utils/stories';
import { toStoryCards } from '@/src/utils/storyCards';

export const revalidate = 3600;

// Generate metadata for the search page
export const metadata: Metadata = {
  title: 'Search Stories',
  description: 'Search for travel stories, guides, and insights from around the world.',
  alternates: { canonical: '/search' },
  robots: { index: false, follow: true },
};

export default async function SearchPage() {
  const stories = await getAllStories();
  const initialStories = toStoryCards(stories);

  const categories = Array.from(
    new Set(initialStories.map((s) => s.category).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const countries = Array.from(
    new Set(initialStories.map((s) => s.country).filter((c) => Boolean(c) && c !== 'Global'))
  ).sort((a, b) => a.localeCompare(b));

  const tags = Array.from(
    new Set(initialStories.flatMap((s) => s.tags).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  return (
    <SearchPageClient
      initialStories={initialStories}
      categories={categories}
      countries={countries}
      tags={tags}
    />
  );
}
