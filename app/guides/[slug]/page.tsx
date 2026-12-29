import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { StructuredData } from '@/components/seo/StructuredData';
import { EVERGREEN_GUIDES, SITE_PUBLISHER_SHORT_NOTE, getGuideBySlug } from '@/src/data/guides';

export const revalidate = 86400;

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.globaltravelreport.com';

type GuideParams = {
  slug: string;
};

export function generateStaticParams() {
  return EVERGREEN_GUIDES.map((guide) => ({ slug: guide.slug }));
}

export async function generateMetadata({ params }: { params: Promise<GuideParams> }): Promise<Metadata> {
  const { slug } = await params;
  const guide = getGuideBySlug(slug);

  if (!guide) {
    return {
      title: 'Guide Not Found',
      description: 'The requested travel guide could not be found.',
    };
  }

  const guideUrl = `${baseUrl}/guides/${guide.slug}`;

  return {
    title: { absolute: `${guide.title} | Global Travel Report` },
    description: guide.description,
    alternates: {
      canonical: guideUrl,
    },
    openGraph: {
      title: { absolute: guide.title },
      description: guide.description,
      url: guideUrl,
      siteName: 'Global Travel Report',
      type: 'article',
      locale: 'en_AU',
      modifiedTime: guide.lastCheckedIso,
    },
  };
}

export default async function GuideDetailPage({ params }: { params: Promise<GuideParams> }) {
  const { slug } = await params;
  const guide = getGuideBySlug(slug);

  if (!guide) {
    notFound();
  }

  const guideUrl = `${baseUrl}/guides/${guide.slug}`;
  const otherGuides = EVERGREEN_GUIDES.filter((item) => item.slug !== guide.slug);

  return (
    <main className="bg-white">
      <StructuredData
        id="guide-article-schema"
        data={{
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: guide.title,
          description: guide.description,
          dateModified: guide.lastCheckedIso,
          datePublished: guide.lastCheckedIso,
          mainEntityOfPage: guideUrl,
          author: {
            '@type': 'Organization',
            name: guide.author,
          },
          publisher: {
            '@type': 'Organization',
            name: 'Global Travel Report',
            url: baseUrl,
          },
        }}
      />
      <StructuredData
        id="guide-breadcrumb-schema"
        data={{
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: baseUrl },
            { '@type': 'ListItem', position: 2, name: 'Guides', item: `${baseUrl}/guides` },
            { '@type': 'ListItem', position: 3, name: guide.shortTitle, item: guideUrl },
          ],
        }}
      />

      <article className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <div className="mb-6">
          <Breadcrumb
            items={[
              { label: 'Guides', href: '/guides' },
              { label: guide.shortTitle, active: true },
            ]}
            className="text-sm"
          />
        </div>

        <header className="mb-8 border-b border-gray-200 pb-6">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-[#8A6A20]">
            Australian Traveller Guide · {guide.destination}
          </p>
          <h1 className="text-3xl font-bold leading-tight text-[#19273A] sm:text-4xl">{guide.title}</h1>
          <p className="mt-4 text-lg leading-7 text-gray-600">{guide.description}</p>
          <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-600">
            <span className="font-semibold text-[#19273A]">By {guide.author}</span>
            <span aria-hidden="true" className="text-gray-300">|</span>
            <time dateTime={guide.lastCheckedIso} className="font-medium text-[#8A6A20]">
              Last checked {guide.lastChecked}
            </time>
            <span aria-hidden="true" className="text-gray-300">|</span>
            <span>{guide.readingMinutes} min read</span>
          </div>
        </header>

        <section
          aria-labelledby="quick-summary-heading"
          className="mb-10 rounded-xl border border-[#C9A14A]/40 bg-[#F8F5EC] p-6"
        >
          <h2 id="quick-summary-heading" className="text-base font-bold uppercase tracking-wide text-[#19273A]">
            Key takeaways
          </h2>
          <ul className="mt-3 space-y-2.5 text-sm leading-6 text-gray-800">
            {guide.quickSummary.map((item) => (
              <li key={item} className="flex gap-3">
                <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#C9A14A]" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <div className="space-y-10 text-base leading-7 text-gray-800">
          {guide.sections.map((section) => (
            <section key={section.id} id={section.id} aria-labelledby={`heading-${section.id}`}>
              <h2 id={`heading-${section.id}`} className="text-2xl font-bold text-[#19273A]">
                {section.heading}
              </h2>
              <div className="mt-4 space-y-4">
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
              {section.table && (
                <div className="mt-5 overflow-x-auto rounded-lg border border-gray-200">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead className="bg-[#F7F4ED] text-[#19273A]">
                      <tr>
                        {section.table.headers.map((header) => (
                          <th key={header} className="border-b border-gray-200 px-4 py-3 font-semibold">
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200 bg-white">
                      {section.table.rows.map((row) => (
                        <tr key={row[0]}>
                          {row.map((cell, idx) => (
                            <td
                              key={`${row[0]}-${idx}`}
                              className={idx === 0 ? 'px-4 py-3 font-medium text-[#19273A]' : 'px-4 py-3 text-gray-700'}
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {section.bullets && (
                <ul className="mt-4 space-y-2.5 pl-1">
                  {section.bullets.map((bullet) => (
                    <li key={bullet} className="flex gap-3">
                      <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#8A6A20]" aria-hidden="true" />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>

        <aside className="mt-10 rounded-lg border border-gray-200 bg-[#F7F4ED] p-5 text-sm leading-6 text-gray-700">
          <p className="font-semibold text-[#19273A]">About Global Travel Report</p>
          <p className="mt-1">
            {SITE_PUBLISHER_SHORT_NOTE}{' '}
            <Link href="/about" className="font-medium text-[#8A6A20] underline hover:text-[#19273A]">
              About us
            </Link>
            . Entry requirements and government fees can change at short notice; always confirm current rules with
            the relevant government authority or your airline before departure.
          </p>
        </aside>

        {otherGuides.length > 0 && (
          <section className="mt-12 border-t border-gray-200 pt-8" aria-labelledby="more-guides-heading">
            <h2 id="more-guides-heading" className="text-xl font-bold text-[#19273A]">
              More practical guides for Australians
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {otherGuides.map((item) => (
                <Link
                  key={item.slug}
                  href={`/guides/${item.slug}`}
                  className="rounded-lg border border-gray-200 bg-white p-5 transition-colors hover:border-[#C9A14A] hover:bg-[#F8F5EC]"
                >
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#8A6A20]">{item.destination}</p>
                  <h3 className="mt-1 text-base font-bold text-[#19273A]">{item.title}</h3>
                  <p className="mt-2 text-xs text-gray-500">Last checked {item.lastChecked}</p>
                </Link>
              ))}
            </div>
          </section>
        )}
      </article>
    </main>
  );
}
