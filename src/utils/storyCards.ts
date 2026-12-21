import type { Story } from '../../types/Story';

/**
 * Slim story card data for listing pages.
 *
 * Listing pages (/stories, /archive, category pages) hand their stories to client
 * components, and Next.js serialises every field of every story into the page.
 * The full list objects carry ~30 fields each (duplicate aliases such as image,
 * summary, keywords, date and type, plus source URLs, hashes and photographer
 * data), which made /stories and /archive about 1.6 MB of HTML each.
 *
 * Only the fields the cards, filters and search actually use are kept.
 */
export interface StoryCardData {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  publishedAt: string;
  category: string;
  country: string;
  tags: string[];
  featured: boolean;
  editorsPick: boolean;
  imageUrl?: string;
}

const MAX_CARD_EXCERPT = 220;

function toIso(value: Story['publishedAt'] | undefined): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
}

function trimExcerpt(text: string | undefined): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= MAX_CARD_EXCERPT) return clean;
  const cut = clean.slice(0, MAX_CARD_EXCERPT);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 120 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\s]+$/, '') + '…';
}

export function toStoryCard(story: Story, imageUrl?: string): StoryCardData {
  const card: StoryCardData = {
    id: story.id,
    slug: story.slug,
    title: story.title,
    excerpt: trimExcerpt(story.excerpt || story.summary),
    publishedAt: toIso(story.publishedAt || story.date),
    category: story.category || '',
    country: story.country || '',
    tags: Array.isArray(story.tags) ? story.tags.filter(Boolean) : [],
    featured: Boolean(story.featured),
    editorsPick: Boolean(story.editorsPick),
  };
  const image = imageUrl || story.imageUrl || story.image;
  if (image) card.imageUrl = image;
  return card;
}

export function toStoryCards(stories: readonly Story[]): StoryCardData[] {
  return stories.map((story) => toStoryCard(story));
}

/** Cards only need the fields the unique-image helper reads. */
export function cardImageInputs(cards: readonly StoryCardData[]) {
  return cards.map((card) => ({ id: card.id, slug: card.slug, imageUrl: card.imageUrl }));
}
