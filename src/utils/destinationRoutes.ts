/**
 * Destination pages (/destinations/<city>-<country>) only exist when the site has
 * published stories for that country that actually mention the city. Anything else
 * must be a real 404, not a 200 page with a generated title.
 */
import type { Story } from '../../types/Story';
import { slugify } from './url';
import { getCountryPlaces } from './storyClassification';

export interface ResolvedDestination {
  city: string;
  country: string;
  stories: Story[];
  /** True when a story from this country names the city; false when the page only lists the country's stories. */
  cityNamedInStories: boolean;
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
 * must be one that has stories. If a story from that country names the city (as a whole
 * word in its title, excerpt or tags) those stories are shown. Otherwise the city must be a
 * known city or region of that country (from the country-inference place list), and the
 * page shows the country's stories. Anything else is null, so the page returns 404.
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

  const places = getCountryPlaces();

  for (let i = slug.indexOf('-'); i !== -1; i = slug.indexOf('-', i + 1)) {
    const citySlug = slug.slice(0, i);
    const countrySlug = slug.slice(i + 1);
    const country = storiesByCountrySlug.get(countrySlug);

    if (!country || !/^[a-z0-9-]+$/.test(citySlug) || citySlug.replace(/-/g, '').length < MIN_CITY_LENGTH) {
      continue;
    }

    const city = titleCase(citySlug.replace(/-/g, ' '));
    const cityPattern = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(city)}($|[^\\p{L}\\p{N}])`, 'iu');

    const countryStories = [...country.stories].sort((a, b) => publishedTime(b) - publishedTime(a));
    const matches = countryStories.filter((story) =>
      cityPattern.test(story.title || '') ||
      cityPattern.test(story.excerpt || '') ||
      (story.tags || []).some((tag) => cityPattern.test(tag))
    );

    if (matches.length > 0) {
      return { city, country: country.name, stories: matches, cityNamedInStories: true };
    }

    // A known city or region of this country is a real destination even when no story
    // names it yet. Show the country's stories instead of a 404.
    if (isKnownPlaceOfCountry(citySlug, country.name, places)) {
      return { city, country: country.name, stories: countryStories, cityNamedInStories: false };
    }
  }

  return null;
}

/** True when `placeSlug` (e.g. "tokyo", "gold-coast") is a known city or region of `country`. */
export function isKnownPlaceOfCountry(
  placeSlug: string,
  country: string,
  places: Record<string, string[]> = getCountryPlaces()
): boolean {
  const countryKey = Object.keys(places).find((name) => name.toLowerCase() === country.toLowerCase());
  if (!countryKey) return false;
  return places[countryKey].some((place) => slugify(place) === placeSlug);
}
