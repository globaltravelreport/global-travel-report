import React from 'react';
import { render, screen } from '@testing-library/react';
import type { StoryCardData } from '@/src/utils/storyCards';

let mockSearchParams = new URLSearchParams('q=Japan');

jest.mock('next/navigation', () => ({
  useSearchParams: () => mockSearchParams,
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/search',
}));

import SearchPageClient from '../../app/search/SearchPageClient';

function makeCard(index: number): StoryCardData {
  return {
    id: `story-${index}`,
    slug: `japan-trip-${index}`,
    title: `Japan Trip Guide ${index}`,
    excerpt: `Exploring Japan destination ${index}`,
    publishedAt: new Date(Date.UTC(2026, 11, 1 + (index % 20))).toISOString(),
    category: 'Destinations',
    country: 'Japan',
    tags: ['Japan', 'Asia'],
    featured: false,
    editorsPick: false,
    imageUrl: '/images/fallback.jpg',
  };
}

describe('SearchPageClient', () => {
  it('renders total matches and pagination from server-provided initialStories', () => {
    mockSearchParams = new URLSearchParams('q=Japan');
    const stories = Array.from({ length: 15 }, (_, i) => makeCard(i + 1));

    render(
      <SearchPageClient
        initialStories={stories}
        categories={['Destinations']}
        countries={['Japan']}
        tags={['Japan', 'Asia']}
      />
    );

    // Must show all 15 total matches, not the 12-item page slice
    expect(screen.getByText(/15 results found/i)).toBeTruthy();
    // Pagination must render because 15 > 12 (page size)
    expect(screen.getByRole('navigation', { name: /pagination/i })).toBeTruthy();
  });
});
