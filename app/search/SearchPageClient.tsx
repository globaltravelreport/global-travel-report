'use client';

import React, { useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { searchStories } from '@/src/utils/stories';
import { SearchForm } from '@/components/search/SearchForm';
import { StoryCard } from '@/components/stories/StoryCard';
import { Pagination } from '@/src/components/ui/Pagination';
import type { Story } from '@/types/Story';
import type { StorySearchParams } from '@/types/StorySearchParams';
import type { StoryCardData } from '@/src/utils/storyCards';

const DEFAULT_PAGE_SIZE = 12;

export interface SearchPageClientProps {
  initialStories?: StoryCardData[];
  categories?: string[];
  countries?: string[];
  tags?: string[];
}

function parsePositiveInt(value: string | null, fallback: number, max: number): number {
  const parsed = Number.parseInt(value || '', 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}

function SearchResults({
  initialStories = [],
  categories = [],
  countries = [],
  tags = [],
}: SearchPageClientProps) {
  const searchParams = useSearchParams();

  const hasSearchParams = Array.from(searchParams.entries()).some(
    ([key, value]) => value !== '' && !['page', 'limit'].includes(key)
  );

  const results = useMemo(() => {
    const query = searchParams.get('q') || '';
    const category = searchParams.get('category') || '';
    const country = searchParams.get('country') || '';
    const tag = searchParams.get('tag') || '';
    const author = searchParams.get('author') || '';
    const fromRaw = searchParams.get('from');
    const toRaw = searchParams.get('to');
    const fromDate = fromRaw ? new Date(fromRaw) : undefined;
    const toDate = toRaw ? new Date(toRaw) : undefined;
    const featured = searchParams.get('featured') === 'true' ? true : undefined;
    const editorsPick = searchParams.get('editors_pick') === 'true' ? true : undefined;
    const page = parsePositiveInt(searchParams.get('page'), 1, 1000);
    const limit = parsePositiveInt(searchParams.get('limit'), DEFAULT_PAGE_SIZE, 48);

    const criteria: StorySearchParams = {
      query,
      category,
      country,
      tag,
      author,
      fromDate: fromDate && !Number.isNaN(fromDate.getTime()) ? fromDate : undefined,
      toDate: toDate && !Number.isNaN(toDate.getTime()) ? toDate : undefined,
      featured,
      editorsPick,
    };

    return searchStories(initialStories as unknown as Story[], criteria, { page, limit });
  }, [initialStories, searchParams]);

  return (
    <div className="container mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold mb-6">Search Stories</h1>

      {/* Search form */}
      <div className="mb-8">
        <SearchForm
          categories={categories}
          countries={countries}
          tags={tags}
          baseUrl="/search"
        />
      </div>

      {/* Search results */}
      <div className="mb-8">
        {hasSearchParams ? (
          <>
            <h2 className="text-xl font-semibold mb-4">
              {results.pagination.total} {results.pagination.total === 1 ? 'result' : 'results'} found
              {searchParams.get('q') && ` for "${searchParams.get('q')}"`}
            </h2>

            {results.data.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {results.data.map((story) => (
                  <StoryCard key={story.id} story={story as unknown as StoryCardData} />
                ))}
              </div>
            ) : (
              <div className="text-center py-12">
                <p className="text-lg text-gray-600">No stories found matching your search criteria.</p>
                <p className="mt-2 text-gray-500">Try adjusting your filters or search terms.</p>
              </div>
            )}
          </>
        ) : (
          <div className="text-center py-12">
            <p className="text-lg text-gray-600">Enter search terms or select filters to find stories.</p>
          </div>
        )}
      </div>

      {/* Pagination */}
      {hasSearchParams && results.pagination.totalPages > 1 && (
        <Pagination
          meta={results.pagination}
          baseUrl="/search"
          additionalParams={Object.fromEntries(Array.from(searchParams.entries()).filter(([k]) => k !== 'page'))}
        />
      )}
    </div>
  );
}

export default function SearchPageClient(props: SearchPageClientProps) {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center items-center py-16">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#C9A14A]"></div>
          <span className="ml-3 text-gray-600">Loading search...</span>
          <h1 className="sr-only">Search Stories</h1>
        </div>
      }
    >
      <SearchResults {...props} />
    </Suspense>
  );
}
