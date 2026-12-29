import { MetadataRoute } from 'next';
import { getAllStories } from '@/src/utils/stories';
import { enhanceStoryForSEO } from '@/utils/seoEnhancer';
import { CATEGORIES } from '@/src/config/categories';
import { EVERGREEN_GUIDES } from '@/src/data/guides';
import { getCountrySlugsWithStories } from '@/src/utils/countryRoutes';
import { filterCategoriesWithStories, getCategoriesWithStories } from '@/src/utils/categoryAvailability';

export const revalidate = 86400;

const XML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

// Next.js writes sitemap URLs into XML without escaping them.
// Preserve existing valid XML entities so already-escaped URLs stay unchanged.
function escapeSitemapXml(value: string): string {
  return value.replace(/&(?:amp|lt|gt|quot|apos|#[0-9]+|#x[0-9a-fA-F]+);|[&<>"']/g, (match) => {
    if (match.length === 1) return XML_ESCAPES[match];
    if (match.startsWith('&#')) {
      const code = match.startsWith('&#x')
        ? parseInt(match.slice(3, -1), 16)
        : parseInt(match.slice(2, -1), 10);
      const valid = code === 0x9 || code === 0xa || code === 0xd ||
        (code >= 0x20 && code <= 0xd7ff) ||
        (code >= 0xe000 && code <= 0xfffd) ||
        (code >= 0x10000 && code <= 0x10ffff);
      if (!valid) return '&amp;' + match.slice(1);
    }
    return match;
  });
}

/**
 * Generate a dynamic sitemap based on actual content
 * @returns A sitemap configuration for Next.js
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.globaltravelreport.com';
  const currentDate = new Date();

  // Get all stories
  const stories = await getAllStories();

  // Extract unique categories, countries, and tags from actual stories
  const _categories = Array.from(new Set(stories
    .map(story => story.category)
    .filter(Boolean)
  ));



  // Static routes
  const routes = [
    '',
    '/about',
    '/contact',
    '/stories',
    '/guides',
    '/privacy-policy',
    '/terms-of-service',
    '/categories', // Add the main categories page
    '/destinations',
    '/countries',
    '/offers',
  ].map((route) => ({
    url: `${baseUrl}${route}`,
    // No lastModified: these pages' content is not tied to a known edit date, and
    // stamping them with "now" on every request teaches Google to ignore lastmod.
    changeFrequency: route === '' || route === '/stories' || route === '/categories' ? 'daily' as const : 'monthly' as const,
    priority: route === '' ? 1 : route === '/categories' ? 0.9 : 0.8,
  }));

  // Dynamic routes for stories with proper lastModified dates and image sitemaps
  const storyRoutes = stories.map((story) => {
    try {
      // Enhance the story with SEO optimizations
      const enhancedStory = enhanceStoryForSEO(story);

      const imageUrl = enhancedStory.imageUrl || enhancedStory.coverImage?.url;

      // Calculate story age for priority adjustment
      const storyDate = new Date(enhancedStory.publishedAt || currentDate);
      const daysSincePublished = Math.floor((currentDate.getTime() - storyDate.getTime()) / (1000 * 60 * 60 * 24));
      const isRecent = daysSincePublished <= 30;
      const isArchived = daysSincePublished > 30;

      // Use actual published date for lastModified, but ensure it's not in the future
      const publishedDate = storyDate > currentDate ? currentDate : storyDate;
      const lastModified = enhancedStory.updatedAt
        ? new Date(enhancedStory.updatedAt) > currentDate ? currentDate : new Date(enhancedStory.updatedAt)
        : publishedDate;

      // Calculate priority based on multiple factors for better SEO
      let priority = 0.7; // Default priority

      // Recent stories get higher priority
      if (isRecent) {
        priority = 0.9; // High priority for recent content
      } else if (isArchived && daysSincePublished <= 365) {
        priority = 0.6; // Medium priority for archived content (still indexable)
      } else if (isArchived && daysSincePublished > 365) {
        priority = 0.4; // Lower priority for very old content but still indexable
      }

      // Increase priority for featured or editor's pick stories
      if (enhancedStory.featured) priority += 0.2;
      if (enhancedStory.editorsPick) priority += 0.1;

      // Increase priority for stories with more tags (indicates more comprehensive content)
      if (enhancedStory.tags && enhancedStory.tags.length > 5) priority += 0.05;

      // Cap priority at 1.0
      priority = Math.min(priority, 1.0);

      // Set appropriate change frequency based on story age
      let changeFrequency: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never' = 'weekly';

      if (isRecent) {
        changeFrequency = 'daily'; // Recent stories may get updates
      } else if (isArchived && daysSincePublished <= 180) {
        changeFrequency = 'weekly'; // Recent archive content
      } else if (isArchived && daysSincePublished <= 365) {
        changeFrequency = 'monthly'; // Older archive content
      } else {
        changeFrequency = 'yearly'; // Very old content, rarely changes
      }

      // Create the basic sitemap entry
      const sitemapEntry: any = {
        url: `${baseUrl}/stories/${enhancedStory.slug}`,
        lastModified,
        changeFrequency,
        priority,
      };

      // Next's MetadataRoute sitemap expects image URLs as strings.
      if (imageUrl) {
        const fullImageUrl = imageUrl.startsWith('http')
          ? imageUrl
          : `${baseUrl}${imageUrl.startsWith('/') ? imageUrl : `/${imageUrl}`}`;

        sitemapEntry.images = [fullImageUrl];
      }

      return sitemapEntry;
    } catch (_error) {
      // If there's any error processing a story, return a basic entry with current date
      console.error(_error);
      return {
        url: `${baseUrl}/stories/${story.slug}`,
        lastModified: currentDate,
        changeFrequency: 'weekly' as const,
        priority: 0.7,
      };
    }
  });

  // Category routes - use the CATEGORIES constant for all defined categories
  // (empty categories are left out because their pages return 404)
  const categoryRoutes = filterCategoriesWithStories(CATEGORIES, await getCategoriesWithStories()).map((category) => {
    // Featured categories get higher priority
    const priority = category.featured ? 0.8 : 0.6;

    return {
      url: `${baseUrl}/categories/${category.slug}`,
      lastModified: currentDate,
      changeFrequency: "weekly" as const,
      priority,
    };
  });

  // Country routes - dynamically generated from actual stories
  const countryRoutes = getCountrySlugsWithStories(stories).map((country) => ({
    url: `${baseUrl}/countries/${country}`,
    lastModified: currentDate,
    changeFrequency: "weekly" as const,
    priority: 0.6,
  }));

  const guideRoutes: MetadataRoute.Sitemap = EVERGREEN_GUIDES.map((guide) => ({
    url: `${baseUrl}/guides/${guide.slug}`,
    lastModified: new Date(guide.lastCheckedIso),
    changeFrequency: 'monthly' as const,
    priority: 0.9,
  }));

  const entries: MetadataRoute.Sitemap = [
    ...guideRoutes,
    ...routes,
    ...storyRoutes,
    ...categoryRoutes,
    ...countryRoutes,
  ];

  return entries.map((entry) => ({
    ...entry,
    url: escapeSitemapXml(entry.url),
    ...(entry.images ? { images: entry.images.map(escapeSitemapXml) } : {}),
  }));
}
