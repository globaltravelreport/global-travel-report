/**
 * Unique story photos for any page that shows several stories at once.
 *
 * Rules:
 * - A story keeps its own photo the first time that photo appears on a page.
 * - A story with no photo, or whose photo is already used by an earlier story on
 *   the same page, gets a fallback picked from its slug/id (stable between renders).
 * - Fallbacks never repeat on a page while unused ones remain.
 *
 * Every fallback is a plain image URL (fixed Unsplash photos already used by the
 * site, or files in /public). Nothing here goes through Vercel image optimisation
 * (next.config.js sets images.unoptimized), so it adds no optimisation load.
 */
import type { Story } from '../../types/Story';

const unsplash = (id: string) => `https://images.unsplash.com/${id}?auto=format&q=80&w=1080`;

export const FALLBACK_STORY_IMAGES: readonly string[] = [
  unsplash('photo-1436491865332-7a61a109cc05'),
  unsplash('photo-1544551763-46a013bb70d5'),
  unsplash('photo-1566073771259-6a8506099945'),
  unsplash('photo-1506905925346-21bda4d32df4'),
  unsplash('photo-1500530855697-b586d89ba3ee'),
  unsplash('photo-1488646953014-85cb44e25828'),
  unsplash('photo-1452421822248-d4c2b47f0c81'),
  unsplash('photo-1414235077428-338989a2e8c0'),
  unsplash('photo-1571896349842-33c89424de2d'),
  unsplash('photo-1500534314209-a25ddb2bd429'),
  unsplash('photo-1485217988980-11786ced9454'),
  unsplash('photo-1554224155-6726b3ff858f'),
  unsplash('photo-1488085061387-422e29b40080'),
  '/images/news/airline-recovery.jpg',
  '/images/news/digital-nomad.jpg',
  '/images/news/hotel-innovations.jpg',
  '/images/news/sustainable-travel.jpg',
  '/images/news/travel-insurance.jpg',
  '/images/news/travel-restrictions.jpg',
];

type StoryImageInput = Pick<Story, 'id' | 'slug' | 'imageUrl'>;

/** Stable 32-bit FNV-1a hash. */
export function hashString(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Identity of a photo. Unsplash links to the same photo differ only by query
 * string (size, tracking ids), so the path alone identifies it.
 */
export function imageKey(url: string): string {
  const trimmed = url.trim();
  try {
    const parsed = new URL(trimmed, 'https://local.invalid');
    return `${parsed.hostname}${parsed.pathname}`.toLowerCase();
  } catch {
    return trimmed.toLowerCase();
  }
}

/** Fallback for one story, ignoring what else is on the page. */
export function getFallbackStoryImage(story: Pick<Story, 'id' | 'slug'>): string {
  const seed = story.slug || story.id || '';
  return FALLBACK_STORY_IMAGES[hashString(seed) % FALLBACK_STORY_IMAGES.length];
}

/**
 * Work out one image per story for a set of stories shown together.
 * Returns a map of story id -> image URL.
 */
export function getUniqueStoryImageMap(stories: readonly StoryImageInput[]): Map<string, string> {
  const result = new Map<string, string>();
  const used = new Set<string>();
  const needsFallback: StoryImageInput[] = [];

  // Pass 1: first story to use a photo keeps it.
  for (const story of stories) {
    const own = story.imageUrl?.trim();
    if (own && !used.has(imageKey(own))) {
      used.add(imageKey(own));
      result.set(story.id, own);
    } else {
      needsFallback.push(story);
    }
  }

  // Pass 2: everyone else gets a deterministic fallback that is not yet on the page.
  for (const story of needsFallback) {
    const seed = story.slug || story.id || '';
    const start = hashString(seed) % FALLBACK_STORY_IMAGES.length;
    let chosen = FALLBACK_STORY_IMAGES[start];

    for (let step = 0; step < FALLBACK_STORY_IMAGES.length; step += 1) {
      const candidate = FALLBACK_STORY_IMAGES[(start + step) % FALLBACK_STORY_IMAGES.length];
      if (!used.has(imageKey(candidate))) {
        chosen = candidate;
        break;
      }
    }

    used.add(imageKey(chosen));
    result.set(story.id, chosen);
  }

  return result;
}

/** Same stories, same order, each with its own unique image on the page. */
export function assignUniqueStoryImages<T extends StoryImageInput>(stories: readonly T[]): T[] {
  const images = getUniqueStoryImageMap(stories);
  return stories.map((story) => {
    const imageUrl = images.get(story.id);
    if (!imageUrl || imageUrl === story.imageUrl) {
      return story;
    }
    return { ...story, imageUrl, ...('image' in story ? { image: imageUrl } : {}) };
  });
}
