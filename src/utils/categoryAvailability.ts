/**
 * Which categories currently have published stories.
 *
 * Used to hide empty categories from navigation/listings and to 404 an empty
 * category page. It uses a tiny "category column only" read (shared cache with
 * the other public story reads) rather than loading every story.
 *
 * Important: if we cannot tell (database outage, not configured in production)
 * this returns null, and callers must then show everything. A database problem
 * must never make real categories disappear or turn into 404s.
 */
import { normalizeCategorySlug, type Category } from '../config/categories';
import { SupabaseStoryStore } from '../services/supabaseStoryStore';

export type CategoryAvailability = ReadonlySet<string> | null;

export async function getCategoriesWithStories(): Promise<CategoryAvailability> {
  try {
    if (SupabaseStoryStore.isConfigured()) {
      const categories = await SupabaseStoryStore.getPublishedCategories();
      if (categories.length === 0) {
        // No stories at all looks like a data problem, not "every category is empty".
        return null;
      }
      return new Set(categories.map((category) => normalizeCategorySlug(category)));
    }

    if (process.env.NODE_ENV === 'production') {
      return null;
    }

    // Local development/tests: judge by the sample stories.
    const { getAllStories } = await import('./stories');
    const stories = await getAllStories();
    return new Set(stories.map((story) => normalizeCategorySlug(story.category)));
  } catch (error) {
    console.error('Category availability unavailable; showing all categories', error);
    return null;
  }
}

/** True/false when we know, true when we cannot tell. */
export function categoryHasStories(availability: CategoryAvailability, slug: string): boolean {
  return availability === null || availability.has(normalizeCategorySlug(slug));
}

export function filterCategoriesWithStories<T extends Pick<Category, 'slug'>>(
  categories: readonly T[],
  availability: CategoryAvailability
): T[] {
  return categories.filter((category) => categoryHasStories(availability, category.slug));
}

