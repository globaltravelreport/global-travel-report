import type { Metadata } from 'next';
import Link from 'next/link';
import { getAllStories } from '@/src/utils/stories';
import { getCountrySlugsWithStories, countryNameFromSlug } from '@/src/utils/countryRoutes';

export const revalidate = 3600;

export const metadata: Metadata = {
  title: 'Countries A–Z',
  description: 'Browse Global Travel Report coverage by country and region, from Australia and Asia to Europe, the Americas and beyond.',
  alternates: { canonical: '/countries' },
  openGraph: {
    title: 'Countries A–Z - Global Travel Report',
    description: 'Browse Global Travel Report coverage by country and region.',
    url: '/countries',
    siteName: 'Global Travel Report',
    type: 'website',
    locale: 'en_AU',
    images: [{ url: '/og/home-1200x630.jpg', width: 1200, height: 630, alt: 'Global Travel Report countries' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Countries A–Z - Global Travel Report',
    description: 'Browse Global Travel Report coverage by country and region.',
    images: ['/og/home-1200x630.jpg'],
  },
};

export default async function CountriesIndexPage() {
  let stories: Awaited<ReturnType<typeof getAllStories>> = [];
  try {
    stories = await getAllStories();
  } catch (_error) {
    console.error(_error);
  }
  if (!Array.isArray(stories)) stories = [];

  const countries = getCountrySlugsWithStories(stories)
    .map((slug) => {
      const name = countryNameFromSlug(slug);
      return { slug, name, count: stories.filter((story) => story.country === name).length };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const byLetter = new Map<string, typeof countries>();
  for (const country of countries) {
    const letter = /^[A-Z]$/.test(country.name.charAt(0).toUpperCase()) ? country.name.charAt(0).toUpperCase() : '#';
    byLetter.set(letter, [...(byLetter.get(letter) || []), country]);
  }
  const letters = Array.from(byLetter.keys()).sort();

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Countries A–Z',
    url: 'https://www.globaltravelreport.com/countries',
    isPartOf: { '@type': 'WebSite', name: 'Global Travel Report', url: 'https://www.globaltravelreport.com' },
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: countries.map((country, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: country.name,
        url: 'https://www.globaltravelreport.com/countries/' + country.slug,
      })),
    },
  };

  return (
    <div className="bg-gradient-to-b from-gray-50 to-white">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <nav aria-label="Breadcrumb" className="mb-8 text-sm text-gray-600">
          <ol className="flex items-center gap-2">
            <li><Link href="/" className="hover:text-[#8A6A20]">Home</Link></li>
            <li aria-hidden="true">/</li>
            <li><Link href="/destinations" className="hover:text-[#8A6A20]">Destinations</Link></li>
            <li aria-hidden="true">/</li>
            <li className="font-medium text-gray-900">Countries</li>
          </ol>
        </nav>

        <header className="mb-10 text-center">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-[#8A6A20]">Destinations</p>
          <h1 className="text-4xl font-bold text-[#19273A] sm:text-5xl">Countries A–Z</h1>
          <p className="mx-auto mt-4 max-w-2xl text-lg leading-8 text-gray-600">
            Browse our reporting by country and region. Each page collects the latest stories, guides and practical context for that destination.
          </p>
          <p className="mt-3 text-sm text-gray-500">
            {countries.length} {countries.length === 1 ? 'country or region' : 'countries and regions'} with published stories
          </p>
        </header>

        {letters.length > 1 && (
          <nav aria-label="Jump to letter" className="mb-10 flex flex-wrap justify-center gap-2">
            {letters.map((letter) => (
              <a
                key={letter}
                href={'#letter-' + letter}
                className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-gray-200 bg-white text-sm font-semibold text-[#19273A] hover:border-[#C9A14A] hover:bg-[#F8F5EC]"
              >
                {letter}
              </a>
            ))}
          </nav>
        )}

        {countries.length > 0 ? (
          <div className="space-y-8">
            {letters.map((letter) => (
              <section key={letter} id={'letter-' + letter} aria-labelledby={'letter-heading-' + letter} className="scroll-mt-28 rounded-xl border border-gray-100 bg-white p-6 shadow-sm">
                <h2 id={'letter-heading-' + letter} className="mb-4 border-b border-gray-100 pb-2 text-3xl font-bold text-[#8A6A20]">
                  {letter}
                </h2>
                <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {(byLetter.get(letter) || []).map((country) => (
                    <li key={country.slug}>
                      <Link
                        href={'/countries/' + country.slug}
                        className="flex items-center justify-between rounded-lg border border-gray-100 bg-gray-50 px-4 py-3 transition-colors hover:border-[#C9A14A] hover:bg-[#F8F5EC]"
                      >
                        <span className="font-medium text-gray-900">{country.name}</span>
                        <span className="text-xs text-gray-500">
                          {country.count} {country.count === 1 ? 'story' : 'stories'}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <p className="py-12 text-center text-gray-600">Country pages are being updated. Please check back soon.</p>
        )}

        <div className="mt-12 flex flex-col justify-center gap-4 sm:flex-row">
          <Link href="/destinations" className="inline-flex items-center justify-center rounded-lg bg-[#19273A] px-6 py-3 font-semibold text-white hover:bg-[#2A3F5F]">
            Explore Destinations
          </Link>
          <Link href="/categories" className="inline-flex items-center justify-center rounded-lg border border-gray-300 px-6 py-3 font-semibold text-gray-700 hover:bg-gray-50">
            Browse Categories
          </Link>
        </div>
      </div>
    </div>
  );
}
