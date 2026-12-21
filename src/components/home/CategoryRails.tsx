import Link from 'next/link';
import Image from 'next/image';
import type { Story } from '../../../types/Story';
import { categoryMatches } from '../../config/categories';
import { getUniqueStoryImageMap } from '../../utils/storyImages';

interface Rail {
  name: string;
  slug: string;
  kicker: string;
}

const RAILS: Rail[] = [
  { name: 'Air Travel', slug: 'air-travel', kicker: 'Airlines & airports' },
  { name: 'Cruise', slug: 'cruise', kicker: 'Cruise lines & ports' },
  { name: 'Destinations', slug: 'destinations', kicker: 'Places to go' },
  { name: 'Travel Deals', slug: 'travel-deals', kicker: 'Fares & offers' },
];

const STORIES_PER_RAIL = 3;

function formatDate(value: Story['publishedAt']): string | null {
  const date = new Date(value || '');
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * Magazine-style category rails for the homepage. Server-rendered, shows at most
 * three cards per section, and skips any section without stories.
 */
export default function CategoryRails({ stories, excludeSlugs = [] }: { stories: Story[]; excludeSlugs?: string[] }) {
  const excluded = new Set(excludeSlugs);
  const sorted = [...stories].sort(
    (a, b) => new Date(b.publishedAt || '').getTime() - new Date(a.publishedAt || '').getTime()
  );

  const rails = RAILS.map((rail) => ({
    ...rail,
    stories: sorted
      .filter((story) => !excluded.has(story.slug))
      .filter((story) => categoryMatches(story.category, rail.slug) || categoryMatches(story.type, rail.slug))
      .slice(0, STORIES_PER_RAIL),
  })).filter((rail) => rail.stories.length > 0);

  if (rails.length === 0) return null;

  const images = getUniqueStoryImageMap(rails.flatMap((rail) => rail.stories));

  return (
    <div className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16 lg:px-8">
      {rails.map((rail) => (
        <section key={rail.slug} aria-labelledby={'rail-' + rail.slug} className="border-t border-gray-200 py-10">
          <div className="mb-6 flex items-end justify-between gap-4">
            <div>
              <p className="mb-1 text-xs font-bold uppercase tracking-[0.18em] text-[#8A6A20]">{rail.kicker}</p>
              <h2 id={'rail-' + rail.slug} className="text-2xl font-semibold text-[#19273A] md:text-3xl">
                {rail.name}
              </h2>
            </div>
            <Link
              href={'/categories/' + rail.slug}
              className="shrink-0 text-sm font-semibold text-[#8A6A20] underline-offset-4 hover:underline"
            >
              View all →
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {rail.stories.map((story) => {
              const date = formatDate(story.publishedAt);
              return (
                <article key={story.id} className="group">
                  <Link href={'/stories/' + story.slug} className="block">
                    <div className="relative aspect-[16/10] overflow-hidden rounded-lg bg-gray-100">
                      <Image
                        src={images.get(story.id) || story.imageUrl || '/images/hero-rewrite.jpg'}
                        alt={story.title}
                        fill
                        className="object-cover transition-transform duration-300 group-hover:scale-105"
                        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      />
                    </div>
                    <h3 className="mt-4 text-xl font-semibold leading-snug text-[#19273A] transition-colors group-hover:text-[#8A6A20]">
                      {story.title}
                    </h3>
                    {story.excerpt && (
                      <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-gray-600">{story.excerpt}</p>
                    )}
                    <div className="mt-3 flex items-center gap-2 text-xs text-gray-500">
                      {date && <time dateTime={new Date(story.publishedAt || '').toISOString()}>{date}</time>}
                      {story.country && <span>· {story.country}</span>}
                    </div>
                  </Link>
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
