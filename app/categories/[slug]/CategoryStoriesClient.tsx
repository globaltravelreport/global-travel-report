'use client';

import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import type { StoryCardData } from '@/src/utils/storyCards';
import { getUniqueStoryImageMap } from '@/src/utils/storyImages';

const PAGE_SIZE = 24;
const MAX_COUNTRY_PILLS = 12;
const MAX_TOPIC_PILLS = 12;
const FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1488646953014-85cb44e25828?auto=format&q=80&w=800&h=600';

interface CategoryStoriesClientProps {
  stories: StoryCardData[];
  categoryName: string;
}

function formatDate(value: string): string | null {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
}

function countBy<T>(items: T[], key: (item: T) => string[]): Array<[string, number]> {
  const counts = new Map<string, number>();
  for (const item of items) {
    for (const k of new Set(key(item).filter(Boolean))) {
      counts.set(k, (counts.get(k) || 0) + 1);
    }
  }
  return Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

function Pill({
  active,
  onClick,
  children,
  count,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  count?: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A14A] focus-visible:ring-offset-2 ${
        active
          ? 'border-[#19273A] bg-[#19273A] text-white'
          : 'border-gray-300 bg-white text-gray-700 hover:border-[#C9A14A] hover:text-[#19273A]'
      }`}
    >
      <span>{children}</span>
      {typeof count === 'number' && (
        <span className={active ? 'text-white/70' : 'text-gray-400'}>{count}</span>
      )}
    </button>
  );
}

export default function CategoryStoriesClient({ stories, categoryName }: CategoryStoriesClientProps) {
  const [countries, setCountries] = useState<string[]>([]);
  const [topics, setTopics] = useState<string[]>([]);
  const [showAllCountries, setShowAllCountries] = useState(false);
  const [page, setPage] = useState(1);

  const countryOptions = useMemo(() => countBy(stories, (s) => [s.country]), [stories]);
  const topicOptions = useMemo(
    () =>
      countBy(stories, (s) => s.tags.map((t) => t.trim())).filter(
        ([tag]) => tag.toLowerCase() !== categoryName.toLowerCase()
      ),
    [stories, categoryName]
  );

  const filtered = useMemo(() => {
    return stories.filter((story) => {
      if (countries.length > 0 && !countries.includes(story.country)) return false;
      if (topics.length > 0) {
        const storyTags = story.tags.map((t) => t.trim().toLowerCase());
        if (!topics.some((topic) => storyTags.includes(topic.toLowerCase()))) return false;
      }
      return true;
    });
  }, [stories, countries, topics]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * PAGE_SIZE;
  const visible = filtered.slice(start, start + PAGE_SIZE);
  const images = getUniqueStoryImageMap(visible);
  const hasFilters = countries.length > 0 || topics.length > 0;

  const toggle = (list: string[], value: string, setter: (next: string[]) => void) => {
    setter(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
    setPage(1);
  };

  const clearFilters = () => {
    setCountries([]);
    setTopics([]);
    setPage(1);
  };

  const goToPage = (next: number) => {
    setPage(Math.min(Math.max(1, next), totalPages));
    if (typeof document !== 'undefined') {
      document.getElementById('category-stories')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const visibleCountries = showAllCountries ? countryOptions : countryOptions.slice(0, MAX_COUNTRY_PILLS);
  const visibleTopics = topicOptions.slice(0, MAX_TOPIC_PILLS);

  const pageNumbers = (() => {
    const pages: number[] = [];
    const from = Math.max(1, currentPage - 2);
    const to = Math.min(totalPages, from + 4);
    for (let p = Math.max(1, to - 4); p <= to; p += 1) pages.push(p);
    return pages;
  })();

  return (
    <section id="category-stories" className="mb-16 scroll-mt-28" aria-labelledby="category-stories-heading">
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <h2 id="category-stories-heading" className="text-2xl font-bold text-gray-900 md:text-3xl">
          All {categoryName} Stories
        </h2>
        <p className="text-sm text-gray-600" aria-live="polite">
          {filtered.length === 0
            ? 'No stories match these filters'
            : `Showing ${start + 1}–${Math.min(start + PAGE_SIZE, filtered.length)} of ${filtered.length} ${
                filtered.length === 1 ? 'story' : 'stories'
              }${hasFilters ? ` (filtered from ${stories.length})` : ''}`}
        </p>
      </div>

      {(countryOptions.length > 1 || visibleTopics.length > 0) && (
        <div className="mb-8 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-bold uppercase tracking-[0.14em] text-[#8A6A20]">Filter stories</h3>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="text-sm font-semibold text-[#8A6A20] underline-offset-4 hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>

          {countryOptions.length > 1 && (
            <div className="mt-4">
              <p className="mb-2 text-sm font-medium text-gray-700">Country or region</p>
              <div className="flex flex-wrap gap-2">
                {visibleCountries.map(([country, count]) => (
                  <Pill
                    key={country}
                    active={countries.includes(country)}
                    count={count}
                    onClick={() => toggle(countries, country, setCountries)}
                  >
                    {country}
                  </Pill>
                ))}
                {countryOptions.length > MAX_COUNTRY_PILLS && (
                  <button
                    type="button"
                    onClick={() => setShowAllCountries((v) => !v)}
                    className="inline-flex min-h-9 items-center px-2 text-sm font-semibold text-[#8A6A20] hover:underline"
                  >
                    {showAllCountries ? 'Show fewer' : `+${countryOptions.length - MAX_COUNTRY_PILLS} more`}
                  </button>
                )}
              </div>
            </div>
          )}

          {visibleTopics.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-sm font-medium text-gray-700">Topic</p>
              <div className="flex flex-wrap gap-2">
                {visibleTopics.map(([topic, count]) => (
                  <Pill
                    key={topic}
                    active={topics.includes(topic)}
                    count={count}
                    onClick={() => toggle(topics, topic, setTopics)}
                  >
                    <span className="capitalize">{topic}</span>
                  </Pill>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {visible.length > 0 ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 md:gap-6">
          {visible.map((story, index) => {
            const date = formatDate(story.publishedAt);
            return (
              <article
                key={story.id}
                className="group overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm transition-shadow hover:shadow-lg"
              >
                <Link href={`/stories/${story.slug}`} className="block h-full">
                  <div className="relative aspect-[16/10] overflow-hidden bg-gray-100">
                    <Image
                      src={images.get(story.id) || story.imageUrl || FALLBACK_IMAGE}
                      alt={story.title}
                      fill
                      className="object-cover transition-transform duration-300 group-hover:scale-105"
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      priority={index < 3 && currentPage === 1}
                    />
                    {story.category && (
                      <span className="absolute left-3 top-3 inline-flex items-center rounded-full bg-white/90 px-2 py-1 text-xs font-medium text-gray-800 backdrop-blur-sm">
                        {story.category}
                      </span>
                    )}
                  </div>
                  <div className="p-5">
                    <h3 className="mb-2 text-lg font-bold leading-snug text-gray-900 transition-colors group-hover:text-[#8A6A20]">
                      {story.title}
                    </h3>
                    {story.excerpt && (
                      <p className="mb-4 line-clamp-3 text-sm leading-relaxed text-gray-600">{story.excerpt}</p>
                    )}
                    <div className="flex items-center justify-between text-xs text-gray-500">
                      {date ? <time dateTime={story.publishedAt}>{date}</time> : <span />}
                      {story.country && <span>{story.country}</span>}
                    </div>
                  </div>
                </Link>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white p-10 text-center">
          <p className="text-gray-700">No {categoryName} stories match the selected filters.</p>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="mt-4 inline-flex items-center rounded-md bg-[#19273A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#2A3F5F]"
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {totalPages > 1 && (
        <nav aria-label="Category story pages" className="mt-10 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => goToPage(currentPage - 1)}
            disabled={currentPage === 1}
            className="min-h-10 rounded-md border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Previous
          </button>
          {pageNumbers.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => goToPage(p)}
              aria-current={p === currentPage ? 'page' : undefined}
              className={`min-h-10 min-w-10 rounded-md border px-3 text-sm font-medium ${
                p === currentPage
                  ? 'border-[#19273A] bg-[#19273A] text-white'
                  : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
              }`}
            >
              {p}
            </button>
          ))}
          <button
            type="button"
            onClick={() => goToPage(currentPage + 1)}
            disabled={currentPage === totalPages}
            className="min-h-10 rounded-md border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Next
          </button>
        </nav>
      )}
    </section>
  );
}
