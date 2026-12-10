/**
 * Destination pages (/destinations/<city>-<country>) only exist when the site has
 * published stories for that country that actually mention the city. Anything else
 * must be a real 404, not a 200 page with a generated title.
 */
import type { Story } from '../../types/Story';
import { slugify } from './url';

export interface ResolvedDestination {
  city: string;
  country: string;
  stories: Story[];
}

/** Cities shorter than this are too ambiguous to match as whole words (e.g. "a", "go"). */
const MIN_CITY_LENGTH = 3;

function titleCase(text: string): string {
  return text
    .split(' ')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function publishedTime(story: Story): number {
  const time = new Date(story.publishedAt as string | Date).getTime();
  return Number.isNaN(time) ? 0 : time;
}

/**
 * Turn a destination slug into its city, country and stories, or null when the slug is
 * not a destination the site covers. The slug is "<city>-<country>", and both parts may
 * contain hyphens ("queenstown-new-zealand"), so every split point is tried. The country
 * must be one that has stories, and the city must be named (as a whole word) in the
 * title, excerpt or tags of at least one story from that country.
 */
export function resolveDestination(slug: string, stories: readonly Story[]): ResolvedDestination | null {
  if (!slug || typeof slug !== 'string' || slug !== slug.toLowerCase()) {
    return null;
  }

  const storiesByCountrySlug = new Map<string, { name: string; stories: Story[] }>();
  for (const story of stories) {
    if (!story?.country) continue;
    const countrySlug = slugify(story.country);
    if (!countrySlug) continue;
    const entry = storiesByCountrySlug.get(countrySlug) ?? { name: story.country, stories: [] };
    entry.stories.push(story);
    storiesByCountrySlug.set(countrySlug, entry);
  }

  for (let i = slug.indexOf('-'); i !== -1; i = slug.indexOf('-', i + 1)) {
    const citySlug = slug.slice(0, i);
    const countrySlug = slug.slice(i + 1);
    const country = storiesByCountrySlug.get(countrySlug);

    if (!country || !/^[a-z0-9-]+$/.test(citySlug) || citySlug.replace(/-/g, '').length < MIN_CITY_LENGTH) {
      continue;
    }

    const city = titleCase(citySlug.replace(/-/g, ' '));
    const cityPattern = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(city)}($|[^\\p{L}\\p{N}])`, 'iu');

    const matches = country.stories
      .filter((story) =>
        cityPattern.test(story.title || '') ||
        cityPattern.test(story.excerpt || '') ||
        (story.tags || []).some((tag) => cityPattern.test(tag))
      )
      .sort((a, b) => publishedTime(b) - publishedTime(a));

    if (matches.length > 0) {
      return { city, country: country.name, stories: matches };
    }
  }

  return null;
}
