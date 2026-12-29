import type { Metadata } from 'next';
import Link from 'next/link';
import { EVERGREEN_GUIDES, SITE_PUBLISHER_SHORT_NOTE } from '@/src/data/guides';

export const revalidate = 86400;

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.globaltravelreport.com';

export const metadata: Metadata = {
  title: { absolute: 'Practical Travel Guides for Australians | Global Travel Report' },
  description:
    'Lasting practical guides for Australian travellers, checked against official sources, covering Australian passport fees and processing times, Bali entry rules and Thailand entry requirements.',
  alternates: {
    canonical: `${baseUrl}/guides`,
  },
  openGraph: {
    title: { absolute: 'Practical Travel Guides for Australians | Global Travel Report' },
    description:
      'Essential passport, visa, arrival card and entry-rule guides for Australian travellers, checked against official government sources.',
    url: `${baseUrl}/guides`,
    siteName: 'Global Travel Report',
    type: 'website',
    locale: 'en_AU',
  },
};

export default function GuidesIndexPage() {
  return (
    <main className="bg-[#F7F4ED]">
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-[#8A6A20]">
            Australian Traveller Guides
          </p>
          <h1 className="text-4xl font-black tracking-tight text-[#19273A] sm:text-5xl">
            Practical travel guides for Australians
          </h1>
          <p className="mt-5 text-lg leading-8 text-gray-700">
            Clear, plain-English planning guides covering Australian passports, visas, digital arrival cards and entry
            rules for popular destinations, checked against official government sources.
          </p>
        </div>
      </section>

      <section className="bg-white">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid gap-8 md:grid-cols-3">
            {EVERGREEN_GUIDES.map((guide) => (
              <Link
                key={guide.slug}
                href={`/guides/${guide.slug}`}
                className="group flex flex-col justify-between rounded-xl border border-gray-200 bg-[#FCFBF8] p-6 shadow-sm transition-all hover:border-[#C9A14A] hover:shadow-md"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wide text-[#8A6A20]">
                    <span>{guide.destination}</span>
                    <span>{guide.readingMinutes} min read</span>
                  </div>
                  <h2 className="mt-3 text-2xl font-bold leading-snug text-[#19273A] group-hover:text-[#8A6A20]">
                    {guide.title}
                  </h2>
                  <p className="mt-3 text-sm leading-6 text-gray-600">{guide.description}</p>
                </div>
                <div className="mt-6 flex items-center justify-between border-t border-gray-200 pt-4 text-xs text-gray-500">
                  <span>Last checked {guide.lastChecked}</span>
                  <span className="font-semibold text-[#19273A] group-hover:text-[#8A6A20]">Read guide →</span>
                </div>
              </Link>
            ))}
          </div>

          <div className="mt-12 rounded-lg border border-[#C9A14A]/40 bg-[#F8F5EC] p-6 text-sm leading-6 text-gray-700">
            <p className="font-semibold text-[#19273A]">About Global Travel Report</p>
            <p className="mt-1">
              {SITE_PUBLISHER_SHORT_NOTE}{' '}
              <Link href="/about" className="font-medium text-[#8A6A20] underline hover:text-[#19273A]">
                Learn more about the publication
              </Link>
              .
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
