import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import type { Story } from '@/types/Story';
import type { StorySearchParams } from '@/types/StorySearchParams';
import { toStoryCard } from '@/src/utils/storyCards';
import { getAllStories, searchStories } from '@/src/utils/stories';

let mockSearchParams = new URLSearchParams();

jest.mock('next/navigation', () => ({
  useSearchParams: () => mockSearchParams,
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/search',
}));

jest.mock('@/src/utils/stories', () => ({
  ...jest.requireActual('@/src/utils/stories'),
  getAllStories: jest.fn(),
}));

import SearchPageClient from '../../app/search/SearchPageClient';
import SearchPage from '../../app/search/page';

let sequence = 0;

function fullStory(overrides: Record<string, unknown> = {}): Story {
  sequence += 1;
  return {
    id: 'slim-' + sequence,
    slug: 'slim-' + sequence,
    title: 'Unrelated coastal report ' + sequence,
    excerpt: 'A short travel report.',
    content: 'FULL_ARTICLE_BODY_SHOULD_NOT_BE_SERIALIZED',
    publishedAt: '2026-12-01T00:00:00.000Z',
    category: 'Destinations',
    country: 'Turkey',
    tags: ['Travel'],
    featured: false,
    editorsPick: false,
    ...overrides,
  } as unknown as Story;
}

function card(overrides: Record<string, unknown> = {}): Story {
  return toStoryCard(fullStory(overrides)) as unknown as Story;
}

afterEach(cleanup);

describe('search with slim story cards', () => {
  it('renders a match found only in the excerpt', () => {
    mockSearchParams = new URLSearchParams('q=ISTANBUL');
    const unrelated = card();
    const matching = card({
      title: 'New railway connections announced',
      excerpt: 'Passengers can travel from Istanbul on the new line.',
    });

    render(<SearchPageClient initialStories={[unrelated, matching] as any} />);

    expect(screen.getByText(/1 result found/i)).toBeTruthy();
    expect(screen.getAllByText('New railway connections announced').length).toBeGreaterThan(0);
    expect(screen.queryByText(unrelated.title)).toBeNull();
  });

  it('renders a match found only in the tags', () => {
    mockSearchParams = new URLSearchParams('q=istanbul');
    const unrelated = card();
    const matching = card({
      title: 'New railway connections announced',
      tags: ['Istanbul'],
    });

    render(<SearchPageClient initialStories={[unrelated, matching] as any} />);

    expect(screen.getByText(/1 result found/i)).toBeTruthy();
    expect(screen.getAllByText('New railway connections announced').length).toBeGreaterThan(0);
    expect(screen.queryByText(unrelated.title)).toBeNull();
  });

  it('shows no results without crashing for a non-matching story with no content', () => {
    mockSearchParams = new URLSearchParams('q=Istanbul');
    const unmatched = card();
    expect(unmatched).not.toHaveProperty('content');

    render(<SearchPageClient initialStories={[unmatched] as any} />);

    expect(screen.getByText(/0 results found/i)).toBeTruthy();
    expect(screen.getByText('No stories found matching your search criteria.')).toBeTruthy();
  });

  it('handles null, missing and malformed optional fields across search filters', () => {
    const incomplete = {
      id: 'incomplete',
      slug: 'incomplete',
      title: null,
      excerpt: null,
      content: null,
      tags: null,
      country: null,
      category: null,
      type: null,
      publishedAt: null,
    } as unknown as Story;
    const odd = card({ id: 'odd', tags: [null, 42, 'Istanbul'] });

    const filters: StorySearchParams[] = [
      { query: 'Istanbul' },
      { category: 'Destinations' },
      { country: 'Japan' },
      { tag: 'Missing' },
      { fromDate: new Date('2026-01-01') },
      { toDate: new Date('2025-01-01') },
    ];
    for (const filter of filters) {
      const result = searchStories([incomplete, null as unknown as Story], filter);
      expect(result.data).toEqual([]);
    }
    expect(searchStories([incomplete, odd], { query: 'istanbul' }).data).toEqual([odd]);
  });

  it('renders a matching card when display fields are missing', () => {
    mockSearchParams = new URLSearchParams('q=Istanbul');
    const matching = {
      id: 'missing-display-fields',
      slug: 'missing-display-fields',
      title: 'Istanbul travel update',
    } as any;

    render(<SearchPageClient initialStories={[matching]} />);

    expect(screen.getByText(/1 result found/i)).toBeTruthy();
    expect(screen.getAllByText('Istanbul travel update').length).toBeGreaterThan(0);
  });

  it('still searches the full content when it is available', () => {
    const story = fullStory({ content: 'A journey through Cappadocia.' });
    expect(searchStories([story], { query: 'cappadocia' }).data).toEqual([story]);
  });

  it('sends searchable summary fields and filters without the full article body', async () => {
    const story = fullStory({
      title: 'Railway connections',
      excerpt: 'Trains leave from Istanbul.',
      tags: ['Rail'],
      country: 'Turkey',
      category: 'Transport',
      content: 'FULL_ARTICLE_BODY_SHOULD_NOT_BE_SERIALIZED '.repeat(100),
    });
    (getAllStories as jest.Mock).mockResolvedValue([story]);

    const page = await SearchPage();
    const payload = page.props.initialStories as Story[];

    expect(payload).toHaveLength(1);
    expect(payload[0]).toMatchObject({
      title: 'Railway connections',
      excerpt: 'Trains leave from Istanbul.',
      tags: ['Rail'],
      country: 'Turkey',
      category: 'Transport',
    });
    expect(payload[0]).not.toHaveProperty('content');
    expect(JSON.stringify(page.props)).not.toContain('FULL_ARTICLE_BODY_SHOULD_NOT_BE_SERIALIZED');
    expect(
      searchStories(payload, { country: 'turkey', category: 'Transport', tag: 'rail' }).data
    ).toEqual(payload);
  });
});
