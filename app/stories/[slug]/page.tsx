import { notFound } from "next/navigation";
import Image from 'next/image';
import Link from 'next/link';
import { NewsletterSignup } from "@/components/ui/NewsletterSignup";
import { AdSenseInArticle } from '@/components/ads/AdSense';
import type { Metadata } from "next";
import { format } from 'date-fns';
import { getSafeDateString, validateDate } from '@/utils/date-utils';
import { Badge } from "@/components/ui/badge";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { ResponsiveImage } from "@/components/ui/ResponsiveImage";
import { sanitizeStoryHtml } from '@/utils/sanitize';
import { selectInArticleLinks, splitSanitizedHtmlForInArticleLinks } from '@/src/utils/internalLinks';
import { getStoryBySlug } from "@/utils/stories";
import { Toaster } from 'sonner';
import { generateStoryMeta } from "@/utils/meta";
import { StoryShareSection } from "@/components/stories/StoryShareSection";
import { StructuredData } from "@/components/seo/StructuredData";
import { generateAllEnhancedSchemas } from "@/utils/enhancedSchemaGenerator";
import { ContextualAffiliateRecommendations } from "@/components/affiliates/ContextualAffiliateRecommendations";
import { generateFacebookMeta } from "@/utils/facebook-optimizer";
import { getCategoryUrl } from '@/utils/url';

import { SupabaseStoryStore } from '@/src/services/supabaseStoryStore';

// Define the params type for Next.js
type StoryParams = {
  slug: string;
};

// Set revalidation time to ensure content is fresh
export const revalidate = 86400; // Revalidate daily; publishing revalidates on demand

export async function generateMetadata({ params }: { params: Promise<StoryParams> }): Promise<Metadata> {
  const { slug } = await params;
  // Try to get the story by slug. If the database is down we can't say the story is missing,
  // so fall back to generic metadata instead of "Story Not Found".
  let story: Awaited<ReturnType<typeof getStoryBySlug>>;
  try {
    story = await getStoryBySlug(slug, { strict: true });
  } catch {
    return {
      title: 'Global Travel Report',
      description: 'Independent travel news for Australians.',
    };
  }

  if (!story) {
    return {
      title: 'Story Not Found',
      description: 'The requested story could not be found.',
    };
  }

  // Generate optimized meta title and description
  const { title, description } = generateStoryMeta(story);

  // Construct the canonical URL for this story
  const storyUrl = `${process.env.NEXT_PUBLIC_SITE_URL || 'https://www.globaltravelreport.com'}/stories/${story.slug}`;

  // Generate Facebook-optimized metadata
  const facebookMeta = generateFacebookMeta({
    title,
    description,
    imageUrl: story.imageUrl,
    url: storyUrl,
    type: 'article',
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL || 'https://www.globaltravelreport.com'
  });

  const _optimizedImageUrl = story.imageUrl;
  const optimizedAltText = story.title;

  // Get the base site URL
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.globaltravelreport.com';

  const _baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://www.globaltravelreport.com';

  return {
    title: {
      absolute: title,
    },
    description,
    keywords: story.tags.join(', '),
    alternates: {
      canonical: storyUrl,
    },
    openGraph: {
      title: facebookMeta.title,
      description: facebookMeta.optimizedDescription,
      type: "article",
      publishedTime: getSafeDateString(story.publishedAt, false, true),
      modifiedTime: getSafeDateString(story.updatedAt || story.publishedAt, false, true),
      url: storyUrl,
      siteName: 'Global Travel Report',
      images: facebookMeta.image ? [
        {
          url: facebookMeta.image,
          width: 1200,
          height: 630,
          alt: optimizedAltText,
        },
      ] : [],
      tags: story.tags,
      locale: 'en_AU',
      countryName: story.country,
    },
    twitter: {
      card: "summary_large_image",
      title: facebookMeta.title,
      description: facebookMeta.optimizedDescription,
      images: facebookMeta.image ? [facebookMeta.image] : [],
      creator: "@globaltravelreport",
      site: "@globaltravelreport",
    },
    robots: {
      index: true,
      follow: true,
      nocache: false,
      googleBot: {
        index: true,
        follow: true,
        noimageindex: false,
        'max-video-preview': -1,
        'max-image-preview': 'large',
        'max-snippet': -1,
      },
    },
    other: {
      'og:image:width': '1200',
      'og:image:height': '630',
      'article:published_time': getSafeDateString(story.publishedAt, false, true),
      'article:publisher': siteUrl,
      'article:section': story.category || 'General',
      'article:tag': story.tags.join(','),
      ...(story.country && story.country !== 'Global' ? {
        'geo.placename': story.country,
        'geo.region': story.country,
      } : {}),
    },
  };
}

export default async function StoryPage({ params }: { params: Promise<StoryParams> }) {
  try {
    const { slug } = await params;
    // Try to get the story by slug. strict: a database outage throws here (error page,
    // and the last good cached copy keeps being served) rather than becoming a 404.
    // Only a confirmed "no such story" reaches notFound().
    const story = await getStoryBySlug(slug, { strict: true });

    if (!story) {
      notFound();
    }

        // Fetch related stories for 'Recommended for You' section
        let relatedStories: Awaited<ReturnType<typeof SupabaseStoryStore.getRelatedStories>> = [];
        try {
          if (SupabaseStoryStore.isConfigured()) {
            relatedStories = await SupabaseStoryStore.getRelatedStories({
              slug: story.slug,
              category: story.category,
              country: story.country,
            }, 6);
          }
        } catch (error) {
          // Related content is optional; never turn a readable article into an error shell.
          console.error('Related stories unavailable:', error);
        }

    const plainText = (story.content || '').replace(/<[^>]+>/g, ' ');
    const wordTotal = story.wordCount && story.wordCount > 0
      ? story.wordCount
      : plainText.split(/\s+/).filter(Boolean).length;
    const readingMinutes = Math.max(1, Math.round(wordTotal / 220));

    const cleanedStoryHtml = sanitizeStoryHtml(
      story.content
        .replace(/^\s*\|-\s*\n/m, '')
        .replace(/^Content:\s*/i, '')
        .replace(/Metadata in JSON format:[\s\S]*$/, '')
        .replace(/\s*JSON\s*$/i, '')
        .replace(/\n---\n[\s\S]*$/, '')
    );
    const { before: htmlBeforeLinks, after: htmlAfterLinks } = splitSanitizedHtmlForInArticleLinks(cleanedStoryHtml);
    const inArticleLinks = selectInArticleLinks(
      {
        slug: story.slug,
        title: story.title,
        category: story.category,
        country: story.country,
        tags: story.tags,
      },
      relatedStories,
      { maxStories: 3, maxGuides: 2 }
    );
    const hasInArticleLinks = inArticleLinks.guides.length > 0 || inArticleLinks.stories.length > 0;

    // Construct the canonical URL for this story
    const storyUrl = `${process.env.NEXT_PUBLIC_SITE_URL || 'https://www.globaltravelreport.com'}/stories/${story.slug}`;

    return (
      <div>

        {/* Add structured data for SEO */}
        <StructuredData
          data={generateAllEnhancedSchemas(story, process.env.NEXT_PUBLIC_SITE_URL || 'https://www.globaltravelreport.com')}
          id="story-structured-data"
        />

        {/* Add BreadcrumbList structured data */}
        <StructuredData
          data={{
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            "itemListElement": [
              {
                "@type": "ListItem",
                "position": 1,
                "name": "Home",
                "item": process.env.NEXT_PUBLIC_SITE_URL || 'https://www.globaltravelreport.com'
              },
              {
                "@type": "ListItem",
                "position": 2,
                "name": "Stories",
                "item": `${process.env.NEXT_PUBLIC_SITE_URL || 'https://www.globaltravelreport.com'}/stories`
              },
              {
                "@type": "ListItem",
                "position": 3,
                "name": story.category,
                "item": getCategoryUrl(story.category, true)
              },
              {
                "@type": "ListItem",
                "position": 4,
                "name": story.title,
                "item": storyUrl
              }
            ]
          }}
          id="breadcrumb-structured-data"
        />

        <article className="max-w-3xl mx-auto px-4 py-8 sm:px-6">
          <Toaster position="top-right" />

          {/* Add visual breadcrumb navigation */}
          <div className="mb-6">
            <Breadcrumb
              items={[
                { label: 'Stories', href: '/stories' },
                { label: story.category, href: getCategoryUrl(story.category) },
                { label: story.title, active: true }
              ]}
              className="text-sm"
            />
          </div>

          <header className="mb-8">
            <div className="flex flex-wrap gap-2 mb-4">
              {story.featured && (
                <Badge variant="default">Featured</Badge>
              )}
              {story.editorsPick && (
                <Badge variant="secondary">Editor's Pick</Badge>
              )}
              <Badge variant="outline">{story.category}</Badge>
              <Badge variant="outline">{story.country}</Badge>
            </div>

            <h1 className="mb-5 text-4xl font-semibold leading-tight text-[#19273A] md:text-5xl">{story.title}</h1>

            <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 border-y border-gray-200 py-3 text-sm text-gray-600">
              <span className="font-semibold text-[#19273A]">By {story.author || 'Global Travel Report Editorial Desk'}</span>
              <span aria-hidden="true" className="text-gray-300">|</span>
              <time dateTime={new Date(story.publishedAt || story.date || '').toISOString()}>
                {format(validateDate(story.date || story.publishedAt, true), 'd MMMM yyyy')}
              </time>
              {story.updatedAt && story.publishedAt && new Date(story.updatedAt).getTime() - new Date(story.publishedAt).getTime() > 24 * 60 * 60 * 1000 && (
                <>
                  <span aria-hidden="true" className="text-gray-300">|</span>
                  <span>Updated {format(validateDate(story.updatedAt, true), 'd MMMM yyyy')}</span>
                </>
              )}
              <span aria-hidden="true" className="text-gray-300">|</span>
              <span>{readingMinutes} min read</span>
            </div>

            {story.imageUrl && (
              <div className="relative w-full mb-8">
                <ResponsiveImage
                  src={story.imageUrl}
                  alt={story.title}
                  priority={true}
                  className="rounded-lg"
                  aspectRatio="21/9"
                  sizes={{
                    sm: '100vw',
                    md: '100vw',
                    lg: '1200px'
                  }}
                  quality={75}
                  objectFit="cover"
                  lazyLoad={false}
                />
                {(story.photographer || story.imageCredit) && (
                  <div className="absolute bottom-2 right-2 bg-black/70 text-white text-xs p-2 rounded-md z-10">
                    Photo by{" "}
                    {story.photographer?.url || story.imageCreditUrl ? (
                      <a
                        href={(story.photographer?.url || story.imageCreditUrl || 'https://unsplash.com').replace(/^'(.*)'$/, '$1')}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-bold underline hover:text-gray-200"
                      >
                        {story.photographer?.name || (story.imageCredit ? story.imageCredit.replace('Photo by ', '').replace(' on Unsplash', '') : 'Photographer')}
                      </a>
                    ) : (
                      <span className="font-bold">
                        {story.photographer?.name || (story.imageCredit ? story.imageCredit.replace('Photo by ', '').replace(' on Unsplash', '') : 'Photographer')}
                      </span>
                    )}
                    {" "}on{" "}
                    <a
                      href="https://unsplash.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold underline hover:text-gray-200"
                    >
                      Unsplash
                    </a>
                  </div>
                )}
              </div>
            )}
          </header>

          <div className="story-prose max-w-none">
            <p className="mb-8 font-editorial text-xl italic leading-relaxed text-gray-600 md:text-2xl">{story.excerpt}</p>

            <div dangerouslySetInnerHTML={{ __html: htmlBeforeLinks }} />

            {hasInArticleLinks && (
              <aside
                aria-label="Related reading and practical guides"
                className="not-prose my-8 rounded-xl border border-[#C9A14A]/40 bg-[#F8F5EC] p-5"
              >
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#8A6A20]">
                  Related on Global Travel Report
                </p>
                <ul className="mt-3 space-y-2 text-sm leading-6">
                  {inArticleLinks.guides.map((guide) => (
                    <li key={guide.slug} className="flex items-baseline gap-2">
                      <span className="shrink-0 rounded bg-[#19273A] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                        Guide
                      </span>
                      <Link
                        href={`/guides/${guide.slug}`}
                        className="font-semibold text-[#19273A] underline decoration-[#C9A14A]/70 underline-offset-2 hover:text-[#8A6A20]"
                      >
                        {guide.title}
                      </Link>
                    </li>
                  ))}
                  {inArticleLinks.stories.map((item) => (
                    <li key={item.slug} className="flex items-baseline gap-2">
                      <span className="shrink-0 text-[#8A6A20]" aria-hidden="true">→</span>
                      <Link
                        href={`/stories/${item.slug}`}
                        className="font-medium text-[#19273A] underline decoration-gray-300 underline-offset-2 hover:text-[#8A6A20]"
                      >
                        {item.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </aside>
            )}

            {htmlAfterLinks && <div dangerouslySetInnerHTML={{ __html: htmlAfterLinks }} />}

            <AdSenseInArticle />
          </div>

          <footer className="mt-8 pt-8 border-t">
            <div className="flex flex-wrap gap-2 mb-6">
              {story.tags.map((tag) => (
                <Badge key={tag} variant="outline">
                  {tag}
                </Badge>
              ))}
            </div>

            <StoryShareSection
              story={story}
              className="mb-8"
              showRssFeed={true}
              showCopyLink={true}
              showFloatingButton={true}
            />
          </footer>

          {/* One contextual partner recommendation at the end of the article */}
          <div className="my-8 not-prose">
            {story.category === 'Cruise' ? (
              <ContextualAffiliateRecommendations
                story={story}
                variant="banner"
                title="Recommended Cruise Deals"
              />
            ) : (
              <ContextualAffiliateRecommendations
                story={story}
                variant="inline"
                title="Travel Recommendations"
              />
            )}
          </div>

          {/* Related stories: one curated grid */}
          {relatedStories.length > 0 && (
            <section className="mt-12 border-t border-gray-200 pt-10" aria-labelledby="related-stories-heading">
              <h2 id="related-stories-heading" className="mb-6 text-2xl font-semibold text-[#19273A] md:text-3xl">Related Stories</h2>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {relatedStories.slice(0, 6).map((rec) => (
                  <a
                    key={rec.slug}
                    href={'/stories/' + rec.slug}
                    className="group block overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm transition-shadow hover:shadow-md"
                  >
                    {rec.imageUrl && (
                      <div className="relative aspect-[16/10] w-full overflow-hidden bg-gray-100">
                        <Image
                          src={rec.imageUrl}
                          alt={rec.imageAlt || rec.title}
                          fill
                          className="object-cover transition-transform duration-300 group-hover:scale-105"
                          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                        />
                      </div>
                    )}
                    <div className="p-4">
                      <span className="text-xs font-semibold uppercase tracking-wide text-[#8A6A20]">
                        {rec.category}
                      </span>
                      <h3 className="mt-1 line-clamp-2 text-lg font-semibold leading-snug text-gray-900 group-hover:text-[#8A6A20]">
                        {rec.title}
                      </h3>
                    </div>
                  </a>
                ))}
              </div>
            </section>
          )}

          {/* Newsletter signup */}
          <div className="mt-12">
            <NewsletterSignup
              title="Get the Global Travel Report briefing"
              description="Travel news, practical planning context and selected sponsor offers delivered to your inbox."
            />
          </div>
        </article>
      </div>
    );
  } catch (_error) {
    console.error(_error);
    throw _error;
  }
}
