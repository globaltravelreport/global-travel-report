import type { Metadata } from 'next';
import Link from 'next/link';
import { getAllStories } from '@/src/utils/stories';
import { capUnsplashImageWidth } from '@/utils/imageUrl';
import { getCountrySlugsWithStories, countryNameFromSlug } from '@/src/utils/countryRoutes';
import { getUniqueStoryImageMap } from '@/src/utils/storyImages';
import type { Story } from '@/types/Story';

export const revalidate = 3600;

export const metadata: Metadata = {
  title: 'Destinations',
  description: 'Explore travel destinations from around the world. Find travel guides, tips, and stories for your next adventure.',
  alternates: {
    canonical: '/destinations',
  },
  openGraph: {
    title: 'Destinations - Global Travel Report',
    description: 'Explore travel destinations from around the world. Find travel guides, tips, and stories for your next adventure.',
    url: 'https://www.globaltravelreport.com/destinations',
    siteName: 'Global Travel Report',
    images: [
      {
        url: '/images/destinations-hero.jpg',
        width: 1200,
        height: 630,
        alt: 'Explore travel destinations around the world',
      },
    ],
    type: 'website',
    locale: 'en_AU',
  },
  twitter: {
    card: 'summary_large_image',
    site: '@globaltravelreport',
    creator: '@globaltravelreport',
    title: 'Destinations - Global Travel Report',
    description: 'Explore travel destinations from around the world. Find travel guides, tips, and stories for your next adventure.',
    images: ['/images/destinations-hero.jpg'],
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
  keywords: ['travel destinations', 'travel guides', 'destination guides', 'travel tips', 'world travel', 'travel planning'],
};

const LATEST_COUNT = 24;

function SimpleStoryCard({ story, imageUrl }: { story: Story; imageUrl: string }) {
  const src = capUnsplashImageWidth(imageUrl);
  const date = new Date(story.publishedAt || '');
  const dateLabel = Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });

  return (
    <article className="group overflow-hidden rounded-xl border border-gray-100 bg-white transition-all duration-300 hover:translate-y-[-4px] hover:shadow-xl">
      <Link href={"/stories/" + story.slug} className="block h-full">
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-gray-100">
          <img
            src={src}
            alt={story.imageAlt || story.title}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            loading="lazy"
          />
          {story.category && (
            <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2 py-1 text-xs font-medium text-gray-800 backdrop-blur-sm">
              {story.category}
            </span>
          )}
        </div>
        <div className="p-5">
          <h3 className="mb-2 line-clamp-2 text-lg font-bold leading-snug text-gray-900 transition-colors group-hover:text-[#8A6A20]">
            {story.title}
          </h3>
          <p className="mb-3 line-clamp-2 text-sm leading-relaxed text-gray-600">{story.excerpt}</p>
          <div className="flex items-center justify-between text-xs text-gray-500">
            {dateLabel ? <time dateTime={date.toISOString()}>{dateLabel}</time> : <span />}
            {story.country && <span>{story.country}</span>}
          </div>
        </div>
      </Link>
    </article>
  );
}

async function DestinationsPageContent() {
  let allStories: Story[] = [];
  try {
    allStories = await getAllStories();
  } catch (_error) {
    console.error(_error);
    allStories = [];
  }
  if (!Array.isArray(allStories)) allStories = [];

  // Only link to country pages that actually exist (others return 404).
  const countrySlugs = getCountrySlugsWithStories(allStories);
  const countries = countrySlugs
    .map((slug) => {
      const name = countryNameFromSlug(slug);
      const count = allStories.filter((story) => story.country === name).length;
      return { slug, name, count };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const byLetter = new Map<string, typeof countries>();
  for (const country of countries) {
    const letter = country.name.charAt(0).toUpperCase();
    byLetter.set(letter, [...(byLetter.get(letter) || []), country]);
  }

  const latest = [...allStories]
    .sort((a, b) => new Date(b.publishedAt || '').getTime() - new Date(a.publishedAt || '').getTime())
    .slice(0, LATEST_COUNT);
  const images = getUniqueStoryImageMap(latest);

  return (
    <div className="mx-auto max-w-7xl px-4 py-12">
      {/* Hero Section */}
      <div className="relative mb-12 h-[300px] overflow-hidden rounded-lg">
        <img
          src="/images/destinations-hero.jpg"
          alt="Explore travel destinations around the world"
          className="h-full w-full object-cover"
          loading="eager"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/60 to-black/40" />
        <div className="absolute inset-0 flex items-center justify-center">
          <h1 className="text-center text-5xl font-bold text-white">Destinations</h1>
        </div>
        <div className="absolute bottom-2 right-2 rounded bg-black/50 px-2 py-1 text-xs text-white">
          Photo by{' '}
          <a href="https://unsplash.com/@jeremybishop" target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-200">
            Jeremy Bishop
          </a>{' '}
          on{' '}
          <a href="https://unsplash.com" target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-200">
            Unsplash
          </a>
        </div>
      </div>

      <div className="mb-10 text-center">
        <p className="mx-auto max-w-3xl text-xl text-gray-600">
          Explore our collection of travel stories, guides, and insights from destinations around the world.
          Find inspiration for your next adventure.
        </p>
        <p className="mt-3 text-sm text-gray-500">
          <Link href="/countries" className="font-semibold text-[#8A6A20] hover:underline">
            Browse the A–Z country directory →
          </Link>
        </p>
      </div>

      {countries.length > 0 && (
        <section aria-labelledby="destinations-directory" className="mb-16 rounded-xl border border-gray-100 bg-white p-6 shadow-sm sm:p-8">
          <h2 id="destinations-directory" className="mb-6 text-center text-2xl font-bold text-gray-900">
            Browse by Country or Region
          </h2>
          <div className="space-y-5">
            {Array.from(byLetter.entries()).map(([letter, list]) => (
              <div key={letter} className="flex flex-col gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:gap-6">
                <span className="w-8 shrink-0 font-serif text-2xl font-bold text-[#8A6A20]" aria-hidden="true">
                  {letter}
                </span>
                <ul className="flex flex-wrap gap-2">
                  {list.map((country) => (
                    <li key={country.slug}>
                      <Link
                        href={"/countries/" + country.slug}
                        className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-gray-50 px-3 py-1.5 text-sm font-medium text-gray-800 transition-colors hover:border-[#C9A14A] hover:bg-[#F8F5EC]"
                      >
                        {country.name}
                        <span className="text-xs text-gray-500">{country.count}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {latest.length > 0 ? (
        <section aria-labelledby="latest-destination-stories" className="mb-16">
          <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <h2 id="latest-destination-stories" className="text-3xl font-bold text-gray-900">
              Latest Destination Stories
            </h2>
            <Link href="/stories" className="text-sm font-semibold text-[#8A6A20] hover:underline">
              View all stories →
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {latest.map((story) => (
              <SimpleStoryCard
                key={story.id}
                story={story}
                imageUrl={images.get(story.id) || story.imageUrl || 'https://images.unsplash.com/photo-1488646953014-85cb44e25828?auto=format&q=80&w=1080'}
              />
            ))}
          </div>
        </section>
      ) : (
        <div className="py-12 text-center">
          <h2 className="mb-4 text-2xl font-semibold text-gray-700">No destinations found</h2>
          <p className="text-gray-600">We&apos;re working on adding more travel destinations. Check back soon!</p>
        </div>
      )}

      {/* FAQ Section */}
      <div className="mt-16">
        <h2 className="mb-8 text-center text-3xl font-bold text-gray-900">Frequently Asked Travel Questions</h2>
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
          <div className="rounded-lg bg-white p-6 shadow-sm">
            <h3 className="mb-2 text-lg font-semibold text-gray-900">What are the most popular travel destinations?</h3>
            <p className="text-gray-600">Popular destinations shift with the seasons, airline routes and exchange rates. Browse the country directory above to see where our latest reporting is focused.</p>
          </div>
          <div className="rounded-lg bg-white p-6 shadow-sm">
            <h3 className="mb-2 text-lg font-semibold text-gray-900">When is the best time to book international flights?</h3>
            <p className="text-gray-600">For many international routes, booking around 2-3 months ahead can offer good value, though peak travel seasons and sales can change this.</p>
          </div>
          <div className="rounded-lg bg-white p-6 shadow-sm">
            <h3 className="mb-2 text-lg font-semibold text-gray-900">Do I need travel insurance for international trips?</h3>
            <p className="text-gray-600">Yes, travel insurance is highly recommended for international trips to cover medical emergencies, trip cancellations and lost luggage.</p>
          </div>
          <div className="rounded-lg bg-white p-6 shadow-sm">
            <h3 className="mb-2 text-lg font-semibold text-gray-900">How can I find authentic local experiences?</h3>
            <p className="text-gray-600">Try staying in residential neighbourhoods, eating at local restaurants, using public transport and learning a few local phrases.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function DestinationsPage() {
  return <DestinationsPageContent />;
}
