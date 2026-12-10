/**
 * Country pages (/countries/<slug>) only exist when at least one published story
 * belongs to that country. The country page itself returns 404 otherwise, so
 * sitemaps must list the same set, or they advertise "not found" URLs.
 */
import type { Story } from '../../types/Story';
import { slugify } from './url';

/** Same conversion the country page uses to turn a URL slug back into a name. */
export function countryNameFromSlug(slug: string): string {
  return slug
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/**
 * Slugs of country pages that have stories, sorted and de-duplicated.
 * A slug is kept only if the country page can match it back to a story country.
 */
export function getCountrySlugsWithStories(stories: readonly Story[]): string[] {
  const storyCountries = new Set(
    stories.map((story) => story.country).filter((country): country is string => Boolean(country))
  );

  const slugs = new Set<string>();
  for (const country of storyCountries) {
    const slug = slugify(country);
    if (slug && storyCountries.has(countryNameFromSlug(slug))) {
      slugs.add(slug);
    }
  }

  return Array.from(slugs).sort();
}
