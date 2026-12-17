/**
 * Shared cache tag and on-demand revalidation for public story reads.
 * Used so list/detail fetches stay fresh after the publisher writes a story.
 *
 * Time-based revalidation is deliberately long (see STORY_CACHE_REVALIDATE_SECONDS
 * and each route's `revalidate` export) to keep Vercel ISR writes low. Freshness
 * after a publish comes from revalidateStoryCache(), which every durable story
 * write calls via SupabaseStoryStore.upsertStory().
 */
export const STORY_CACHE_TAG = 'stories';
export const STORY_CACHE_REVALIDATE_SECONDS = 3600;

/** Concrete public paths that list or index stories and must refresh on publish. */
export const STORY_CACHE_STATIC_PATHS: readonly string[] = [
  '/',
  '/stories',
  '/archive',
  '/categories',
  '/destinations',
  '/rss.xml',
  '/sitemap.xml',
  '/server-sitemap.xml',
  '/api/stories',
];

/** Dynamic route patterns whose every generated page must refresh on publish. */
export const STORY_CACHE_DYNAMIC_PAGE_ROUTES: readonly string[] = [
  '/categories/[slug]',
  '/countries/[country]',
  '/destinations/[slug]',
];

export async function revalidateStoryCache(extraPaths: string[] = []): Promise<void> {
  try {
    const { revalidateTag, revalidatePath } = await import('next/cache');
    revalidateTag(STORY_CACHE_TAG, 'max');
    const paths = [...STORY_CACHE_STATIC_PATHS, ...extraPaths];
    for (const path of Array.from(new Set(paths))) {
      revalidatePath(path);
    }
    for (const route of STORY_CACHE_DYNAMIC_PAGE_ROUTES) {
      revalidatePath(route, 'page');
    }
  } catch (error) {
    console.warn(
      'Story cache revalidation skipped',
      error instanceof Error ? error.message : String(error)
    );
  }
}
