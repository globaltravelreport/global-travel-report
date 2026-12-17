import { getServerSideSitemap } from 'next-sitemap';
import type { ISitemapField, IImageEntry } from 'next-sitemap';
import { getAllStories } from '@/src/utils/stories';
import { CATEGORIES, normalizeCategorySlug } from '@/src/config/categories';
import { getCountrySlugsWithStories } from '@/src/utils/countryRoutes';
import { slugify } from '@/src/utils/url';
import type { Story } from '@/types/Story';
import { filterCategoriesWithStories, getCategoriesWithStories } from '@/src/utils/categoryAvailability';

export const revalidate = 86400;

/**
 * Generate a server-side sitemap for the website
 * This is a Next.js App Router API route that generates a sitemap
 * @returns Server-side sitemap
 */
export async function GET() {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.globaltravelreport.com';

  // Get all stories
  const stories = await getAllStories();

  // Get all categories
  const categories = filterCategoriesWithStories(CATEGORIES, await getCategoriesWithStories());

  // Only countries that have published stories have a country page (others 404).
  const countrySlugs = getCountrySlugsWithStories(stories);

  // Story pages
  const storyFields: ISitemapField[] = stories.map(story => {
    // lastmod is the story's own last-modified (or publish) date, never "now".
    let lastmod: string | undefined;
    for (const value of [story.updatedAt, story.publishedAt]) {
      const date = value ? new Date(value) : null;
      if (date && !isNaN(date.getTime())) {
        lastmod = date.toISOString();
        break;
      }
    }

    return {
      loc: `${baseUrl}/stories/${story.slug}`,
      lastmod,
      changefreq: 'weekly',
      priority: story.featured ? 0.9 : (story.editorsPick ? 0.8 : 0.7),
      // Add image data if available
      images: story.imageUrl ? [
        {
          loc: new URL(
            story.imageUrl.startsWith('http')
              ? story.imageUrl
              : `${baseUrl}${story.imageUrl.startsWith('/') ? story.imageUrl : `/${story.imageUrl}`}`,
          ),
          title: story.title,
          caption: story.excerpt?.substring(0, 100) || story.title,
          geoLocation: story.country !== 'Global' ? story.country : undefined,
          license: new URL('https://creativecommons.org/licenses/by/4.0/')
        } as IImageEntry
      ] : undefined,
    };
  });

  // Latest story date per category/country, used as an accurate lastmod.
  const latestByCategory = new Map<string, number>();
  const latestByCountry = new Map<string, number>();
  const remember = (map: Map<string, number>, key: string, story: Story) => {
    for (const value of [story.updatedAt, story.publishedAt]) {
      const time = value ? new Date(value).getTime() : NaN;
      if (!Number.isNaN(time)) {
        map.set(key, Math.max(map.get(key) ?? 0, time));
        return;
      }
    }
  };
  for (const story of stories) {
    if (story.category) remember(latestByCategory, normalizeCategorySlug(story.category), story);
    if (story.country) remember(latestByCountry, slugify(story.country), story);
  }
  const isoOrUndefined = (time: number | undefined) => (time ? new Date(time).toISOString() : undefined);

  // Category pages
  const categoryFields: ISitemapField[] = categories.map(category => ({
    loc: `${baseUrl}/categories/${category.slug}`,
    lastmod: isoOrUndefined(latestByCategory.get(category.slug)),
    changefreq: 'weekly',
    priority: category.featured ? 0.8 : 0.7,
  }));

  // Country pages
  const countryFields: ISitemapField[] = countrySlugs.map(country => ({
    loc: `${baseUrl}/countries/${country}`,
    lastmod: isoOrUndefined(latestByCountry.get(country)),
    changefreq: 'weekly',
    priority: 0.7,
  }));

  // Combine all fields
  const fields: ISitemapField[] = [
    ...storyFields,
    ...categoryFields,
    ...countryFields
  ];

  // Return the sitemap
  return getServerSideSitemap(fields);
}
