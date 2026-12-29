import { isThinOrFormulaCopy } from '@/src/utils/publisherQuality';
import { getMatchingGuidesForStory, type TravelGuide } from '@/src/data/guides';

export const MIN_DISPLAY_WORD_COUNT = 180;

export interface LinkableStory {
  slug: string;
  title: string;
  category: string;
  country?: string;
  excerpt?: string;
  content?: string;
  wordCount?: number;
  status?: string;
}

export interface InArticleLinkBundle {
  guides: TravelGuide[];
  stories: LinkableStory[];
}

/**
 * Returns true if a story is a filler story or hidden under the 180-word rule
 * and therefore must never be promoted in internal links or related grids.
 */
export function isFillerOrHiddenStory(story: LinkableStory | null | undefined): boolean {
  if (!story || !story.slug || !story.title) {
    return true;
  }
  if (story.status && story.status !== 'published') {
    return true;
  }
  if (typeof story.wordCount === 'number' && story.wordCount > 0 && story.wordCount < MIN_DISPLAY_WORD_COUNT) {
    return true;
  }
  const rejectReason = isThinOrFormulaCopy({
    title: story.title,
    excerpt: story.excerpt || '',
    content: story.content || '',
  }, { forExistingLinks: true });
  return rejectReason !== null;
}

/**
 * Selects cache-friendly, relevant in-article internal links (matching evergreen guides
 * plus non-filler, non-hidden related stories) without extra network or DB calls.
 */
export function selectInArticleLinks(
  currentStory: {
    slug: string;
    title: string;
    category: string;
    country?: string;
    tags?: string[];
  },
  candidateStories: LinkableStory[],
  options: { maxStories?: number; maxGuides?: number } = {}
): InArticleLinkBundle {
  const maxStories = options.maxStories ?? 3;
  const maxGuides = options.maxGuides ?? 2;

  const guides = getMatchingGuidesForStory(currentStory, maxGuides);

  const seen = new Set<string>([currentStory.slug]);
  const stories: LinkableStory[] = [];

  for (const candidate of candidateStories) {
    if (!candidate || seen.has(candidate.slug)) continue;
    if (isFillerOrHiddenStory(candidate)) continue;
    seen.add(candidate.slug);
    stories.push(candidate);
    if (stories.length >= maxStories) break;
  }

  return { guides, stories };
}

/**
 * Splits already-sanitized story HTML after the 2nd paragraph when the article has
 * at least 4 paragraphs, allowing a clean server-rendered in-article reading box
 * without injecting unsanitized HTML.
 */
export function splitSanitizedHtmlForInArticleLinks(sanitizedHtml: string): {
  before: string;
  after: string | null;
} {
  const closingTag = '</p>';
  const matches: number[] = [];
  let idx = sanitizedHtml.indexOf(closingTag);
  while (idx !== -1) {
    matches.push(idx + closingTag.length);
    idx = sanitizedHtml.indexOf(closingTag, idx + closingTag.length);
  }

  if (matches.length < 4) {
    return { before: sanitizedHtml, after: null };
  }

  const splitAt = matches[1];
  const before = sanitizedHtml.slice(0, splitAt);
  const after = sanitizedHtml.slice(splitAt);
  if (!after.trim()) {
    return { before: sanitizedHtml, after: null };
  }
  return { before, after };
}
