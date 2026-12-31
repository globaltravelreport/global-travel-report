/**
 * Global Travel Report Daily Story Pipeline
 *
 * RSS sources -> fact-safe AI rewrite -> Unsplash image -> draft/publish -> site RSS.
 *
 * By default this creates validated drafts in the run result. Set
 * AUTO_PUBLISH_STORIES=true only after editorial review is ready.
 */

import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import Parser from 'rss-parser';
import dotenv from 'dotenv';
import { generateStoryContent } from '../src/services/aiService.ts';
import { StoryDatabase } from '../src/services/storyDatabase.ts';
import { SupabaseStoryStore } from '../src/services/supabaseStoryStore.ts';
import { UnsplashService } from '../src/services/unsplashService.ts';
import { checkStoryDiversity } from '../src/utils/storyDiversity.ts';
import { computePipelineRunOutcome } from '../src/utils/publishingHealth.ts';
import { runCandidateWaves } from '../src/utils/publisherWaves.ts';
import {
  CATEGORY_KEYWORDS,
  inferCategory,
  inferCountry
} from '../src/utils/storyClassification.ts';
import {
  buildFallbackTitle,
  extractJson,
  findGenericAiPhrases,
  isFormulaFallbackTitle,
  isThinOrFormulaCopy,
  hasEditorialNoteOrSourceReference,
  scoreAustralianRelevance,
  isNonTravelMilitaryStory,
  hasIncompleteListicle
} from '../src/utils/publisherQuality.ts';

dotenv.config({ path: '.env.local' });

// A single daily cron run publishes the 3-story quality-first editorial target.
// Keeps stories stronger and stays safely inside Vercel Hobby runtime limits
// and the free Cloudflare Workers AI allowance.
const MAX_STORIES_PER_RUN = Math.max(1, Math.min(Number.parseInt(process.env.MAX_STORIES_PER_DAY || '3', 10), 5));
const MIN_SOURCE_WORDS = Number.parseInt(process.env.MIN_RSS_SOURCE_WORDS || '120', 10);
const MIN_REWRITTEN_WORDS = Number.parseInt(process.env.MIN_REWRITTEN_STORY_WORDS || '180', 10);
const MAX_CANDIDATES_TO_REVIEW = Math.max(5, Math.min(Number.parseInt(process.env.MAX_RSS_CANDIDATES_TO_REVIEW || '12', 10), 15));
const MAX_AI_REWRITE_ATTEMPTS = Math.max(1, Math.min(Number.parseInt(process.env.MAX_AI_REWRITE_ATTEMPTS || '2', 10), 3));
const PUBLISHER_CONCURRENCY = Math.max(1, Math.min(Number.parseInt(process.env.PUBLISHER_CONCURRENCY || '3', 10), 4));
const MAX_PIPELINE_RUNTIME_MS = Math.min(Number.parseInt(process.env.MAX_STORY_PIPELINE_RUNTIME_MS || '55000', 10), 55000);
// Leave headroom for one AI rewrite + JSON parse + persist before Hobby's hard 60s kill.
const MIN_TIME_FOR_AI_REWRITE_MS = Math.max(6000, Number.parseInt(process.env.MIN_TIME_FOR_AI_REWRITE_MS || '10000', 10));
const ARTICLE_FETCH_TIMEOUT_MS = Number.parseInt(process.env.ARTICLE_FETCH_TIMEOUT_MS || '2500', 10);
// Publishing is the default production behavior. Set this to "false" only
// when deliberately switching the pipeline to draft-only review mode.
const AUTO_PUBLISH_STORIES = process.env.AUTO_PUBLISH_STORIES !== 'false';

const parser = new Parser({
  timeout: Number.parseInt(process.env.RSS_FETCH_TIMEOUT_MS || '5000', 10),
  headers: {
    'User-Agent': 'GlobalTravelReport/2.0 (+https://www.globaltravelreport.com)'
  },
  customFields: {
    item: [
      ['content:encoded', 'contentEncoded'],
      ['dc:creator', 'creator'],
      ['media:content', 'media'],
      ['media:thumbnail', 'thumbnail']
    ]
  }
});

const db = StoryDatabase.getInstance();
const unsplashService = UnsplashService.getInstance();

const DEFAULT_FEEDS = [
  'https://www.cruiseindustrynews.com/cruise-news/feed/',
  'https://www.travelpulse.com/rss/news',
  'https://skift.com/feed/',
  'https://thepointsguy.com/feed/',
  'https://www.cntraveler.com/feed/rss',
  'https://rss.nytimes.com/services/xml/rss/nyt/Travel.xml'
];

const ALLOWED_CATEGORIES = [...new Set([...Object.keys(CATEGORY_KEYWORDS), 'Travel News'])];

const CATEGORY_ALIASES = {
  airline: 'Air Travel',
  airlines: 'Air Travel',
  'air travel': 'Air Travel',
  flights: 'Air Travel',
  cruises: 'Cruise',
  hotels: 'Accommodation',
  hotel: 'Accommodation',
  deals: 'Travel Deals',
  safety: 'Travel Safety',
  'travel tips': 'Travel News',
  'food dining': 'Food & Drink',
  'food & dining': 'Food & Drink',
  'food wine': 'Food & Drink',
  adventure: 'Tours',
  culture: 'Destinations',
  nature: 'Destinations',
  luxury: 'Luxury Travel',
  budget: 'Travel Deals',
  finance: 'Finance & Points',
  insurance: 'Finance & Points',
  rail: 'Tours',
  tech: 'Travel Tech',
  sustainability: 'Sustainable Travel',
  sustainable: 'Sustainable Travel'
};

const FALLBACK_UNSPLASH_IMAGES = [
  {
    category: 'Cruise',
    imageUrl: 'https://images.unsplash.com/photo-1548574505-5e239809ee19?auto=format&q=80&w=2400',
    imageAlt: 'Cruise ship at sea',
    photographer: { name: 'Alonso Reyes', username: 'alonsoreyes', url: 'https://unsplash.com/@alonsoreyes', profileUrl: 'https://unsplash.com/@alonsoreyes' }
  },
  {
    category: 'Air Travel',
    imageUrl: 'https://images.unsplash.com/photo-1436491865332-7a61a109cc05?auto=format&q=80&w=2400',
    imageAlt: 'Aircraft wing above the clouds',
    photographer: { name: 'Ross Parmly', username: 'rparmly', url: 'https://unsplash.com/@rparmly', profileUrl: 'https://unsplash.com/@rparmly' }
  },
  {
    category: 'Accommodation',
    imageUrl: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&q=80&w=2400',
    imageAlt: 'Hotel resort pool',
    photographer: { name: 'Emile Guillemot', username: 'emilegt', url: 'https://unsplash.com/@emilegt', profileUrl: 'https://unsplash.com/@emilegt' }
  },
  {
    category: 'Destinations',
    imageUrl: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&q=80&w=2400',
    imageAlt: 'Ocean beach destination',
    photographer: { name: 'Jared Rice', username: 'jareddrice', url: 'https://unsplash.com/@jareddrice', profileUrl: 'https://unsplash.com/@jareddrice' }
  },
  {
    category: 'Travel News',
    imageUrl: 'https://images.unsplash.com/photo-1488085061387-422e29b40080?auto=format&q=80&w=2400',
    imageAlt: 'Traveller looking at an airport departure board',
    photographer: { name: 'Jakob Owens', username: 'jakobowens1', url: 'https://unsplash.com/@jakobowens1', profileUrl: 'https://unsplash.com/@jakobowens1' }
  }
];

function getFeedUrls() {
  const configured = process.env.RSS_FEED_URLS;
  if (!configured) {
    return DEFAULT_FEEDS;
  }

  return configured
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean);
}

async function getSupabaseFeedUrls() {
  if (!SupabaseStoryStore.isConfigured()) {
    return [];
  }

  try {
    const feedUrls = await SupabaseStoryStore.getEnabledFeedUrls();
    return Array.isArray(feedUrls) ? feedUrls.filter(Boolean) : [];
  } catch (error) {
    console.warn('Supabase RSS source lookup failed:', error instanceof Error ? error.message : String(error));
    return [];
  }
}

async function getRuntimeFeedUrls() {
  // Prefer explicit env when set, but runDailyAutomation may fall back if those feeds
  // all fail or yield zero candidates (stale RSS_FEED_URLS must not starve the pipeline).
  if (process.env.RSS_FEED_URLS) {
    return getFeedUrls();
  }

  const supabaseFeeds = await getSupabaseFeedUrls();
  if (supabaseFeeds.length > 0) {
    return supabaseFeeds;
  }

  return DEFAULT_FEEDS;
}

function uniqueFeedUrls(urls = []) {
  const seen = new Set();
  const unique = [];
  for (const url of urls) {
    const trimmed = String(url || '').trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    unique.push(trimmed);
  }
  return unique;
}

async function getFallbackFeedUrls(excludeUrls = []) {
  const exclude = new Set(excludeUrls);
  const supabaseFeeds = (await getSupabaseFeedUrls()).filter((url) => !exclude.has(url));
  if (supabaseFeeds.length > 0) {
    return supabaseFeeds;
  }

  return DEFAULT_FEEDS.filter((url) => !exclude.has(url));
}

function stripHtml(value = '') {
  return String(value)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeHtmlEntities(value = '') {
  return String(value)
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number.parseInt(code, 10)))
    .replace(/&#x([a-f0-9]+);/gi, (_, code) => String.fromCharCode(Number.parseInt(code, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');
}

function wordCount(value = '') {
  return stripHtml(value).split(/\s+/).filter(Boolean).length;
}

function truncate(value = '', limit = 7000) {
  const clean = stripHtml(value);
  return clean.length > limit ? `${clean.slice(0, limit)}...` : clean;
}

function extractMetaContent(html, property) {
  const pattern = new RegExp(`<meta[^>]+(?:property|name)=["']${property}["'][^>]+content=["']([^"']+)["'][^>]*>`, 'i');
  return decodeHtmlEntities(pattern.exec(html)?.[1] || '');
}

function extractReadableArticleText(html = '') {
  const cleanedHtml = String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ');

  const candidates = [
    ...cleanedHtml.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/gi),
    ...cleanedHtml.matchAll(/<main\b[^>]*>([\s\S]*?)<\/main>/gi),
    ...cleanedHtml.matchAll(/<div\b[^>]+(?:class|id)=["'][^"']*(?:post-content|entry-content|article-content|story-content|content__article|article-body)[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi)
  ].map((match) => stripHtml(decodeHtmlEntities(match[1])));

  const bestCandidate = candidates
    .filter((text) => wordCount(text) >= 80)
    .sort((a, b) => wordCount(b) - wordCount(a))[0];

  if (bestCandidate) {
    return bestCandidate;
  }

  const metaDescription = extractMetaContent(cleanedHtml, 'og:description') ||
    extractMetaContent(cleanedHtml, 'description');

  if (metaDescription) {
    return stripHtml(metaDescription);
  }

  const paragraphs = [...cleanedHtml.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => stripHtml(decodeHtmlEntities(match[1])))
    .filter((paragraph) => wordCount(paragraph) >= 8);

  return paragraphs.join('\n\n');
}

async function fetchArticleText(url) {
  if (!url || !/^https?:\/\//i.test(url)) {
    return '';
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), ARTICLE_FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'GlobalTravelReport/2.0 (+https://www.globaltravelreport.com)',
        Accept: 'text/html,application/xhtml+xml'
      },
      redirect: 'follow'
    });

    const contentType = response.headers.get('content-type') || '';
    if (!response.ok || !contentType.toLowerCase().includes('html')) {
      return '';
    }

    return extractReadableArticleText(await response.text());
  } catch (error) {
    console.warn('Article page lookup failed:', url, error instanceof Error ? error.message : String(error));
    return '';
  } finally {
    clearTimeout(timeout);
  }
}

async function enrichCandidateContent(source) {
  if (wordCount(source.content) >= MIN_SOURCE_WORDS) {
    return source;
  }

  const articleText = await fetchArticleText(source.sourceUrl);
  if (wordCount(articleText) <= wordCount(source.content)) {
    return source;
  }

  return {
    ...source,
    content: articleText,
    rssSnippet: source.content,
    category: inferCategory(articleText, source.title),
    country: inferCountry(articleText, source.title)
  };
}

function slugify(value = '') {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 90);
}

function hash(value = '') {
  return crypto.createHash('sha256').update(value).digest('hex').slice(0, 20);
}

function parseDate(value) {
  if (!value) {
    return null;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function normaliseCategory(value, fallback = 'Travel News') {
  const candidates = String(value || '')
    .split(/[|,;/]/)
    .map((category) => category.trim())
    .filter(Boolean);

  for (const candidate of candidates) {
    const alias = CATEGORY_ALIASES[candidate.toLowerCase().replace(/-/g, ' ').replace(/\s+/g, ' ').trim()];
    if (alias) {
      return alias;
    }

    const exact = ALLOWED_CATEGORIES.find((category) => category.toLowerCase() === candidate.toLowerCase());
    if (exact) {
      return exact;
    }
  }

  const inferred = inferCategory(`${value || ''} ${fallback || ''}`);
  return ALLOWED_CATEGORIES.includes(inferred) ? inferred : 'Travel News';
}

function selectDiverseCandidates(candidates, limit) {
  const byCategory = new Map();

  for (const candidate of candidates) {
    const category = normaliseCategory(candidate.category);
    const bucket = byCategory.get(category) || [];
    bucket.push(candidate);
    byCategory.set(category, bucket);
  }

  const selected = [];
  const categories = Array.from(byCategory.keys());

  while (selected.length < limit) {
    let addedCandidate = false;

    for (const category of categories) {
      const candidate = byCategory.get(category)?.shift();
      if (!candidate) continue;

      selected.push(candidate);
      addedCandidate = true;

      if (selected.length >= limit) break;
    }

    if (!addedCandidate) break;
  }

  return selected;
}

function extractTags(text) {
  const lower = text.toLowerCase();
  const candidates = [
    'travel news', 'air travel', 'cruise', 'accommodation', 'destinations',
    'australian travellers', 'travel safety', 'travel deals', 'tours', 'food and drink',
    'luxury travel', 'sustainable travel', 'travel tech', 'finance and points'
  ];

  return candidates.filter((tag) => lower.includes(tag.replace(' travel', ''))).slice(0, 6);
}

function extractNumbers(text) {
  return new Set((text.match(/\b\d+(?:[.,]\d+)?%?\b/g) || []).map((value) => value.replace(/,/g, '')));
}

function hasUnsupportedNumbers(sourceText, rewrittenText) {
  const sourceNumbers = extractNumbers(sourceText);
  const rewrittenNumbers = extractNumbers(rewrittenText);

  for (const value of rewrittenNumbers) {
    if (!sourceNumbers.has(value)) {
      return true;
    }
  }

  return false;
}

function normaliseForComparison(text = '') {
  return stripHtml(text)
    .toLowerCase()
    .replace(/['']/g, "'")
    .replace(/[^a-z0-9%.' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasCopiedSentence(sourceText = '', rewrittenText = '') {
  const source = normaliseForComparison(sourceText);
  return splitSentences(rewrittenText)
    .map(normaliseForComparison)
    .some((sentence) => wordCount(sentence) >= 8 && source.includes(sentence));
}

function splitSentences(text = '') {
  return stripHtml(text)
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => wordCount(sentence) >= 8);
}

function buildMetaExcerpt(text = '') {
  const base = stripHtml(text).replace(/\s+/g, ' ').trim();
  // Prefer source/lead text only — never pad with a shared sitewide blurb.
  let excerpt = base;
  if (!excerpt) {
    return '';
  }

  if (excerpt.length > 155) {
    return `${excerpt.slice(0, 152).replace(/\s+\S*$/, '')}...`;
  }

  return excerpt;
}

function shouldRepairFallbackStory(story) {
  if (!story?.rewritten) {
    return false;
  }

  const title = story.title || '';
  const excerpt = story.excerpt || '';
  const content = story.content || '';
  return (
    isFormulaFallbackTitle(title) ||
    /practical context for travellers checking/i.test(excerpt) ||
    (title.includes('“') && title.includes('Travel Update')) ||
    content.includes('update centres on')
  );
}

/** Cheap title/excerpt-only cleanup for old formula publishes — no full body rewrite. */
function cheapRepairFormulaStoryFields(story) {
  let title = stripHtml(story.title || '').replace(/\s+/g, ' ').trim();
  let excerpt = stripHtml(story.excerpt || '').replace(/\s+/g, ' ').trim();

  const formula = title.match(/^(.+?)\s+Update for Travellers:\s*(.+)$/i);
  if (formula) {
    const after = formula[2].trim();
    const before = formula[1].trim().replace(/\s+Update for Travellers$/i, '').trim();
    const afterWords = after.split(/\s+/).filter(Boolean);
    const weakTail = /^(why|how|what|this|that|royal|aussie|years|year|update)$/i.test(after)
      || (afterWords.length <= 2 && /^(years|why|how)\b/i.test(after));
    if (!weakTail && (after.length >= 14 || afterWords.length >= 2)) {
      // Prefer concrete colon-tail: "Wyndham Watching", "Intrepid reveals", "Cruise Guest Confronts Alleged"
      title = buildFallbackTitle(after);
    } else if (!weakTail && after.length >= 6) {
      title = buildFallbackTitle(after);
    } else if (before.length >= 8) {
      title = buildFallbackTitle(weakTail && after ? `${before}: ${after}` : before);
    } else {
      title = buildFallbackTitle(title.replace(/\s*Update for Travellers:?\s*/ig, ' ').replace(/\s+/g, ' ').trim());
    }
  } else if (isFormulaFallbackTitle(title)) {
    title = buildFallbackTitle(title.replace(/\s*Update for Travellers:?\s*/ig, ' ').replace(/\s+/g, ' ').trim());
  }

  if (/practical context for travellers checking/i.test(excerpt) || !excerpt || excerpt.length < 50) {
    const lead = splitSentences(story.content || '').slice(0, 2).join(' ')
      || stripHtml(story.content || '').replace(/\s+/g, ' ').trim().slice(0, 180);
    excerpt = buildMetaExcerpt(`${title}. ${lead}`.trim());
  }

  return { title, excerpt };
}

async function repairPublishedFallbackStories() {
  // Off by default: needs explicit CoS/Rodney approval before touching live titles.
  if (process.env.REPAIR_FORMULA_STORY_TITLES !== 'true') {
    return 0;
  }
  if (!AUTO_PUBLISH_STORIES || !SupabaseStoryStore.isConfigured()) {
    return 0;
  }

  try {
    const stories = await SupabaseStoryStore.getPublishedStories({ includeContent: true, cache: 'none', limit: 40 });
    // Cap per cron run; ~166 formula titles in sitemap today — flag stays off until CoS approves.
    const repairable = stories.slice(0, 40).filter(shouldRepairFallbackStory);
    let repaired = 0;

    for (const story of repairable) {
      const { title, excerpt } = cheapRepairFormulaStoryFields(story);
      if (!title || title === story.title && excerpt === story.excerpt) {
        continue;
      }
      if (isFormulaFallbackTitle(title) || !excerpt || excerpt.length < 50) {
        console.warn(`[REPAIR SKIP] Still formula/thin after cheap cleanup: ${story.title}`);
        continue;
      }

      await SupabaseStoryStore.upsertStory({
        ...story,
        title,
        // Keep existing slug so live /stories/... URLs do not 404.
        excerpt,
        // Keep existing body — title/excerpt-only cleanup.
        updatedAt: new Date().toISOString()
      });
      repaired += 1;
    }

    return repaired;
  } catch (error) {
    console.warn('Published fallback story repair skipped:', error instanceof Error ? error.message : String(error));
    return 0;
  }
}

function normaliseFeedItem(item, feedUrl) {
  const content = stripHtml(
    item.contentEncoded ||
    item.content ||
    item['content:encoded'] ||
    item.summary ||
    item.contentSnippet ||
    item.description ||
    ''
  );

  const link = item.link || item.guid || '';
  const title = stripHtml(item.title || '');

  return {
    id: hash(`${link}:${title}`),
    title,
    content,
    sourceUrl: link,
    sourceFeedUrl: feedUrl,
    sourceName: stripHtml(item.feedTitle || ''),
    guid: item.guid || link,
    originalPublishedAt: parseDate(item.isoDate || item.pubDate || item.published),
    category: inferCategory(content, title),
    country: inferCountry(content, title),
    rssWordCount: wordCount(content)
  };
}

async function fetchFeedCandidates(feedUrl) {
  try {
    const feed = await parser.parseURL(feedUrl);
    const items = (feed.items || [])
      .slice(0, 8)
      .map((item) => normaliseFeedItem({ ...item, feedTitle: feed.title }, feedUrl))
      .filter((item) => item.title && item.sourceUrl && item.content);

    if (SupabaseStoryStore.isConfigured()) {
      try {
        await SupabaseStoryStore.recordFeedCheck(feedUrl, null);
      } catch (error) {
        console.warn('Supabase feed success logging failed:', error instanceof Error ? error.message : String(error));
      }
    }

    return { candidates: items, failure: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (SupabaseStoryStore.isConfigured()) {
      try {
        await SupabaseStoryStore.recordFeedCheck(feedUrl, message);
      } catch (loggingError) {
        console.warn('Supabase feed failure logging failed:', loggingError instanceof Error ? loggingError.message : String(loggingError));
      }
    }

    return { candidates: [], failure: { feedUrl, error: message } };
  }
}

async function fetchRssCandidates(feedUrls) {
  const feedResults = await Promise.all(feedUrls.map((feedUrl) => fetchFeedCandidates(feedUrl)));
  const candidates = feedResults.flatMap((result) => result.candidates);
  const failures = feedResults
    .map((result) => result.failure)
    .filter(Boolean);

  const seen = new Set();
  const unique = candidates
    .filter((item) => {
      const key = item.sourceUrl || item.guid || item.title;
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    })
    .sort((a, b) => {
      const aHasEnoughText = a.rssWordCount >= MIN_SOURCE_WORDS ? 1 : 0;
      const bHasEnoughText = b.rssWordCount >= MIN_SOURCE_WORDS ? 1 : 0;

      if (aHasEnoughText !== bHasEnoughText) {
        return bHasEnoughText - aHasEnoughText;
      }

      const aAuScore = scoreAustralianRelevance(a);
      const bAuScore = scoreAustralianRelevance(b);
      if (aAuScore !== bAuScore) {
        return bAuScore - aAuScore;
      }

      if (a.rssWordCount !== b.rssWordCount) {
        return b.rssWordCount - a.rssWordCount;
      }

      return (new Date(b.originalPublishedAt || 0).getTime()) - (new Date(a.originalPublishedAt || 0).getTime());
    });

  return { candidates: unique, failures };
}

function buildRewritePrompt(source, previousError = '') {
  return `You are a human travel editor at Global Travel Report writing for Australian readers.

Rewrite this RSS source into an original travel news article that sounds like a real journalist wrote it — not an AI summary.

Hard rules:
- Return only valid JSON. No markdown.
- Do not invent dates, prices, passenger numbers, route details, opening dates, warnings, visa rules, quotes, or statistics.
- If the source text does not support a detail, omit it.
- The source has already passed the minimum quality check. Do not reject normal travel news, aviation, cruise, hotel, destination, travel technology, travel safety or travel industry stories.
- Return "status": "accepted" unless the source is unrelated to travel or impossible to understand.
- Aviation is relevant when it concerns airlines, airports, passengers or travellers. Reject military aircraft, weapons and combat stories unless they directly affect travellers or concern a travel attraction, such as a museum or air show.
- If the title promises a numbered list, name every item in the article. If the available source or word limit cannot cover every item, use a headline about the specific places or items covered, without a numbered-list promise. The excerpt must match what the article actually covers.
- Use Australian English (favourite, organise, travelling, harbour).
- Write every sentence in your own words. Do not copy any sentence of eight or more words from the source text into the excerpt or paragraphs; restructure the wording while keeping the facts.
- Voice: practical, warm, clear, confident editorial desk — never salesy, breathless, or robotic.
- Australian angle: explain what the news means for Australian travellers — such as Australian departures, local availability, or AUD prices — ONLY where those facts appear in the source. Never invent currency conversions, AUD equivalents, routes, or prices not stated in the source.
- Never include any 'Editorial note', 'Editor's note', source credit (such as 'according to [publication]' or 'Source:'), or external links/URLs anywhere in the title, excerpt, or paragraphs.
- Do not mention AI, automation, RSS, rewriting, prompts, or content generation.
- Choose exactly one category from this list: ${ALLOWED_CATEGORIES.join(', ')}. Do not invent or modify category names.
- Title: complete, natural editorial headline (50 to 95 characters, never cut off mid-phrase). Must name the operator, place, or concrete change from the source. Never use "Update for Travellers" or category-only headlines.
- Bad title examples to avoid: "Luxury Travel Update for Travellers: Inside Abercrombie Kent", "Australia Airline Update for Travellers: years How", "Greece Accommodation Update for Travellers: Wyndham Watching".
- Good title examples: "Abercrombie & Kent adds Patagonia small-group departures", "Qantas tweaks Sydney–Tokyo schedule for peak season", "Wyndham expands Greece hotel pipeline".
- Excerpt: one complete, grammatically finished sentence, up to 155 characters, unique to THIS story — say what changed and for whom. Never cut the excerpt off mid-sentence. Never reuse a shared blurb like "Practical context for travellers checking bookings…".
- Match the article's tense and status in both the headline and excerpt: if a service, train, flight, hotel, attraction or rule is planned, announced, under construction or opening on a future date, do not describe it as already open, operating or connecting cities today.
- Length: write 260 to 380 words across 4 to 6 substantial paragraphs (never fewer than 220 words — articles under 200 words will be rejected). Use concrete facts, dates, routes, and context from the source; never pad with fluff or clichés.
- Paragraphs: 4 to 6 substantial paragraphs with varied openings and sentence rhythm. Do NOT follow a fixed template every time. Mix news-first, context-first, or detail-first openings across stories.
- Ban formula openings and clichés such as: "travellers are set to", "whether you are a seasoned traveller", "hidden gem", "must-visit", "paradise", "unforgettable experience", "in today's fast-paced world", "nestled in the heart of", "delve into", "game-changer", "seamless experience", "in conclusion".
- Do not end with a generic wrap-up. Close with a concrete planning note, timing caveat, or booking implication when relevant. Do not tell readers to leave the site to "check the original source" or click through to another publication.
- Prefer concrete nouns and verbs from the source over abstract praise.
- The "publishedAt" field must use the source.originalPublishedAt value provided below. Do not use the current time.
- The "imageQuery" must be a vivid, specific scene description for an Unsplash image search (e.g. "Sydney Harbour Bridge at sunset aerial view"). Avoid generic terms like "travel" or "holiday".
- The "imageAltText" must be a descriptive 10 to 15 word sentence for Google image SEO, describing the scene as it relates to the article.
${previousError ? `- Your previous response failed validation: ${previousError}. Return only the JSON object this time.` : ''}

Return this JSON shape:
{
  "status": "accepted",
  "title": "complete natural editorial headline (50-95 chars, never cut off)",
  "excerpt": "useful meta description between 140 and 155 characters",
  "publishedAt": "${source.originalPublishedAt || new Date().toISOString()}",
  "paragraphs": ["4 to 6 substantial human-sounding paragraphs totaling 260-380 words"],
  "category": "one exact category from the allowed list",
  "country": "best matching country or Global",
  "tags": ["5", "short", "tags"],
  "imageQuery": "vivid specific Unsplash travel scene search query",
  "imageAltText": "10 to 15 word descriptive sentence for Google image SEO"
}

Source title: ${source.title}
Source URL: ${source.sourceUrl}
Source published date: ${source.originalPublishedAt || 'unknown'}
Source category hint: ${source.category}
Source text:
${truncate(source.content, 3200)}`;
}

async function rewriteSource(source, deadline = Date.now() + MAX_PIPELINE_RUNTIME_MS) {
  if (isNonTravelMilitaryStory(source)) {
    return { status: 'rejected', reason: 'non-travel-military-story' };
  }
  if (wordCount(source.content) < MIN_SOURCE_WORDS) {
    return {
      status: 'rejected',
      reason: `Source too thin: ${wordCount(source.content)} words`
    };
  }

  let parsed;
  let previousError = '';

  for (let attempt = 0; attempt < MAX_AI_REWRITE_ATTEMPTS; attempt++) {
    const remainingMs = deadline - Date.now();
    if (remainingMs < MIN_TIME_FOR_AI_REWRITE_MS) {
      console.warn(`[TIME BUDGET] Stopping AI rewrite for "${source.title}" before Vercel timeout (attempt ${attempt + 1}/${MAX_AI_REWRITE_ATTEMPTS})`);
      previousError = previousError || 'time-budget-exhausted before AI rewrite';
      break;
    }

    try {
      const response = await generateStoryContent(buildRewritePrompt(source, previousError), {
        // Moderate temperature: enough voice, low enough for reliable JSON from Workers AI.
        temperature: attempt === 0 ? 0.35 : 0.25,
        maxTokens: 1400,
        timeoutMs: Math.max(5000, remainingMs - 2000)
      });

      const candidate = extractJson(response.content);
      if (candidate.status !== 'accepted') {
        previousError = candidate.reason
          ? `You returned rejected: ${candidate.reason}. This source is eligible; rewrite it as accepted JSON unless it is unrelated to travel.`
          : 'You returned rejected. This source is eligible; rewrite it as accepted JSON unless it is unrelated to travel.';
        continue;
      }

      const candidateParagraphs = Array.isArray(candidate.paragraphs)
        ? candidate.paragraphs.map(stripHtml).filter(Boolean)
        : [];
      if (!candidate.title || !candidate.excerpt || candidateParagraphs.length < 3) {
        previousError = 'Response was missing title, excerpt, or at least 3 paragraphs. Return complete JSON.';
        continue;
      }

      const candidateWords = wordCount(candidateParagraphs.join('\n\n'));
      if (candidateWords < MIN_REWRITTEN_WORDS) {
        previousError = `Response was too short (${candidateWords} words). Expand using concrete facts from the source to at least ${Math.max(MIN_REWRITTEN_WORDS + 40, 220)} words across 4 to 6 paragraphs.`;
        continue;
      }

      const candidateText = [
        candidate.title,
        candidate.excerpt,
        ...candidateParagraphs
      ].join('\n');
      if (hasEditorialNoteOrSourceReference(candidateText)) {
        previousError = 'Do not include any editorial note, source attribution, or URL in the title, excerpt, or paragraphs.';
        continue;
      }

      if (
        attempt < MAX_AI_REWRITE_ATTEMPTS - 1 &&
        hasCopiedSentence(source.content, [candidate.excerpt, ...candidateParagraphs].join('\n'))
      ) {
        previousError = 'You copied a sentence of eight or more words from the source. Rewrite every sentence in your own words while keeping the same facts.';
        continue;
      }

      const banned = findGenericAiPhrases(candidateText);
      const formulaReason = isThinOrFormulaCopy({
        title: String(candidate.title),
        excerpt: String(candidate.excerpt),
        content: candidateParagraphs.join('\n')
      });
      if (hasIncompleteListicle({
        title: String(candidate.title),
        excerpt: String(candidate.excerpt),
        content: candidateParagraphs.join('\n')
      })) {
        previousError = 'incomplete-listicle: Name every item promised by the numbered headline, or change the title and excerpt to describe only the specific items covered.';
        continue;
      }

      if (formulaReason) {
        previousError = `Copy failed editorial quality check (${formulaReason}). Write a complete news headline naming the operator/place/change and original article prose.`;
        continue;
      }
      if (banned.length > 0 && attempt < MAX_AI_REWRITE_ATTEMPTS - 1) {
        previousError = `Remove generic/AI-sounding phrases (${banned.slice(0, 4).join(', ')}) and rewrite in a natural editorial voice with varied paragraph openings.`;
        continue;
      }

      parsed = candidate;
      break;
    } catch (error) {
      previousError = error instanceof Error ? error.message : String(error);
      console.warn(`[AI REWRITE] Attempt ${attempt + 1}/${MAX_AI_REWRITE_ATTEMPTS} failed for "${source.title}": ${previousError}`);
    }
  }

  // Hard quality gate: NEVER fall back to thin boilerplate filler for live publishing.
  if (!parsed) {
    return {
      status: 'rejected',
      reason: `ai-rewrite-failed: ${previousError || 'AI response was not valid JSON'}`
    };
  }

  const finalParagraphs = Array.isArray(parsed.paragraphs)
    ? parsed.paragraphs.map(stripHtml).filter(Boolean)
    : [];

  if (!parsed.title || !parsed.excerpt || finalParagraphs.length < 3) {
    return {
      status: 'rejected',
      reason: 'ai-rewrite-failed: AI response was incomplete'
    };
  }

  const phraseHits = findGenericAiPhrases([
    parsed.title,
    parsed.excerpt,
    ...finalParagraphs
  ].join('\n'));
  if (phraseHits.length > 0) {
    console.warn(`[HUMANIZE] Soft-fail phrases still present for "${parsed.title || source.title}": ${phraseHits.join(', ')}`);
  }

  const finalText = [
    parsed.title,
    parsed.excerpt,
    ...finalParagraphs
  ].join('\n');

  if (hasUnsupportedNumbers(`${source.title} ${source.content}`, finalText)) {
    return {
      status: 'rejected',
      reason: 'AI introduced numbers not present in source'
    };
  }

  const inferredCategory = inferCategory(source.content, source.title);
  const inferredCountry = inferCountry(source.content, source.title);
  const cleanTitle = buildFallbackTitle(stripHtml(parsed.title), 110);

  const outgoing = {
    status: 'accepted',
    title: cleanTitle,
    excerpt: stripHtml(parsed.excerpt),
    paragraphs: finalParagraphs,
    content: finalParagraphs.join('\n\n'),
    publishedAt: parsed.publishedAt || source.originalPublishedAt,
    category: normaliseCategory(parsed.category, inferredCategory),
    country: parsed.country || inferredCountry || 'Global',
    tags: Array.isArray(parsed.tags) ? parsed.tags.map(stripHtml).filter(Boolean).slice(0, 8) : extractTags(finalText),
    imageQuery: stripHtml(parsed.imageQuery || `${inferredCountry} ${inferredCategory} travel`),
    imageAltText: stripHtml(parsed.imageAltText || cleanTitle || source.title),
    fallback: false,
    safeFallback: false
  };

  // Last line of defence: never hand formula, filler, or truncated copy to publish.
  const voiceFail = isThinOrFormulaCopy(outgoing);
  if (voiceFail) {
    return {
      status: 'rejected',
      reason: `Editorial voice gate: ${voiceFail}`
    };
  }

  return outgoing;
}

async function triggerUnsplashDownload(downloadLocation) {
  if (!downloadLocation || !process.env.UNSPLASH_ACCESS_KEY) {
    return;
  }

  try {
    await fetch(`${downloadLocation}?client_id=${process.env.UNSPLASH_ACCESS_KEY}`);
  } catch (error) {
    console.warn('Unsplash download tracking failed:', error instanceof Error ? error.message : String(error));
  }
}

function fallbackImage(query, context = {}) {
  const text = `${context.category || ''} ${context.title || ''} ${query || ''}`.toLowerCase();
  const preferred = FALLBACK_UNSPLASH_IMAGES.find((image) => text.includes(image.category.toLowerCase())) ||
    FALLBACK_UNSPLASH_IMAGES.find((image) => text.includes('cruise') && image.category === 'Cruise') ||
    FALLBACK_UNSPLASH_IMAGES.find((image) => text.includes('airline') && image.category === 'Air Travel') ||
    FALLBACK_UNSPLASH_IMAGES.find((image) => text.includes('hotel') && image.category === 'Accommodation') ||
    FALLBACK_UNSPLASH_IMAGES.find((image) => text.includes('destination') && image.category === 'Destinations') ||
    FALLBACK_UNSPLASH_IMAGES[Math.abs(hash(text).split('').reduce((sum, char) => sum + char.charCodeAt(0), 0)) % FALLBACK_UNSPLASH_IMAGES.length];

  return {
    imageUrl: preferred.imageUrl,
    imageAlt: preferred.imageAlt,
    photographer: preferred.photographer,
    imageCredit: `Photo by ${preferred.photographer.name} on Unsplash`,
    imageCreditUrl: preferred.photographer.profileUrl
  };
}

async function findImage(query, context = {}) {
  try {
    const images = await unsplashService.searchImages(query, {
      orientation: 'landscape',
      perPage: 1
    });

    const image = images[0];
    if (!image) {
      return fallbackImage(query, context);
    }

    await triggerUnsplashDownload(image.downloadLocation);

    return {
      imageUrl: image.url,
      imageAlt: image.alt,
      photographer: {
        name: image.photographer.name,
        username: image.photographer.username,
        url: image.photographer.profileUrl,
        profileUrl: image.photographer.profileUrl
      },
      imageCredit: `Photo by ${image.photographer.name} on Unsplash`,
      imageCreditUrl: image.photographer.profileUrl
    };
  } catch (error) {
    console.warn('Unsplash image lookup failed:', error instanceof Error ? error.message : String(error));
    return fallbackImage(query, context);
  }
}

async function isDuplicate(source) {
  const sourceHash = hash(`${source.sourceUrl}:${source.title}`);
  const sourceSlug = slugify(source.title);

  if (SupabaseStoryStore.isConfigured()) {
    try {
      return await SupabaseStoryStore.hasStoryOrDraft(source.sourceUrl, sourceHash, sourceSlug);
    } catch (error) {
      console.warn('Supabase duplicate lookup failed:', error instanceof Error ? error.message : String(error));
    }
  }

  const existing = await db.getAllStories();

  return existing.some((story) => (
    story.sourceUrl === source.sourceUrl ||
    story.contentHash === sourceHash ||
    story.slug === sourceSlug
  ));
}

function buildStory(source, rewrite, image) {
  const fail = (validationError, detail) => {
    console.warn(`[VALIDATION FAILED] Skipping story: ${rewrite?.title || 'Untitled'} - ${detail}`);
    return { story: null, validationError };
  };

  if (isNonTravelMilitaryStory(source) || isNonTravelMilitaryStory(rewrite)) {
    return fail('validation-failed:non-travel-military-story', 'military story without travel relevance');
  }
  if (hasIncompleteListicle(rewrite)) {
    return fail('validation-failed:incomplete-listicle', 'numbered headline omits promised items');
  }
  if (!rewrite.title || rewrite.title.length < 20) {
    return fail('validation-failed:title-too-short', 'title too short or missing');
  }
  if (isFormulaFallbackTitle(rewrite.title)) {
    return fail('validation-failed:formula-title', 'formula Update for Travellers title');
  }
  const thinReason = isThinOrFormulaCopy(rewrite);
  if (thinReason) {
    return fail(`validation-failed:${thinReason}`, thinReason);
  }
  if (!rewrite.excerpt || rewrite.excerpt.length < 50) {
    return fail('validation-failed:excerpt-too-short', 'excerpt too short or missing');
  }
  const paragraphs = Array.isArray(rewrite.paragraphs)
    ? rewrite.paragraphs
    : String(rewrite.content || '').split(/\n{2,}/).map(stripHtml).filter(Boolean);

  if (paragraphs.length < 3) {
    return fail('validation-failed:too-few-paragraphs', 'fewer than 3 paragraphs');
  }
  const contentWordCount = wordCount(rewrite.content);
  if (contentWordCount < MIN_REWRITTEN_WORDS) {
    return fail('validation-failed:too-few-words', `fewer than ${MIN_REWRITTEN_WORDS} rewritten words`);
  }

  if (rewrite.fallback || rewrite.safeFallback) {
    return fail('validation-failed:fallback-not-publishable', 'fallback/filler copy cannot be published');
  }
  if (normaliseForComparison(rewrite.title) === normaliseForComparison(source.title)) {
    return fail('validation-failed:copied-source-title', 'copied source title');
  }
  if (hasCopiedSentence(source.content, `${rewrite.excerpt}\n${rewrite.content}`)) {
    return fail('validation-failed:copied-source-sentence', 'copied source sentence');
  }

  const genericHits = findGenericAiPhrases(`${rewrite.title}\n${rewrite.excerpt}\n${rewrite.content}`);
  if (genericHits.length >= 3) {
    return fail('validation-failed:generic-ai-phrases', `too many generic AI phrases (${genericHits.join(', ')})`);
  }

  const now = new Date().toISOString();
  const originalPublishedAt = rewrite.publishedAt || source.originalPublishedAt || now;
  // The public feed should reflect when Global Travel Report published the
  // article, while retaining the source timestamp separately for attribution.
  const publishedAt = now;
  const contentHash = hash(`${source.sourceUrl}:${source.title}`);
  // Suffix content hash so generic fallback titles cannot collide on the unique slug column.
  const slug = `${slugify(rewrite.title)}-${contentHash.slice(0, 8)}`.replace(/-+$/g, '').slice(0, 90);

  let excerpt = rewrite.excerpt || '';
  if (excerpt.length > 155) {
    excerpt = excerpt.slice(0, 152) + '...';
  }

  return {
    story: {
      id: `rss-${contentHash}`,
      slug,
      title: rewrite.title,
      excerpt,
      content: rewrite.content,
      author: '',
      publishedAt,
      updatedAt: now,
      date: publishedAt,
      originalPublishedAt,
      firstSeenAt: now,
      source: source.sourceName || source.sourceFeedUrl,
      sourceUrl: source.sourceUrl,
      ingestionSource: source.sourceFeedUrl,
      contentHash,
      category: rewrite.category,
      country: rewrite.country,
      tags: rewrite.tags?.length ? rewrite.tags : ['travel news'],
      featured: false,
      editorsPick: false,
      rewritten: true,
      processedAt: now,
      wordCount: contentWordCount,
      imageUrl: image?.imageUrl || '',
      imageAlt: rewrite.imageAltText || image?.imageAlt || rewrite.title,
      imageCredit: image?.imageCredit,
      imageCreditUrl: image?.imageCreditUrl,
      photographer: image?.photographer
    },
    validationError: null
  };
}

async function processCandidate(
  source,
  recentStories,
  deadline = Date.now() + MAX_PIPELINE_RUNTIME_MS,
  options = {}
) {
  const { persist = true } = options;

  if (await isDuplicate(source)) {
    return {
      status: 'duplicate',
      title: source.title,
      sourceUrl: source.sourceUrl,
      sourceWordCount: wordCount(source.content)
    };
  }

  const diversity = checkStoryDiversity(source, recentStories);
  if (!diversity.allowed) {
    return {
      status: 'rejected',
      title: source.title,
      sourceUrl: source.sourceUrl,
      sourceWordCount: wordCount(source.content),
      reason: diversity.reason
    };
  }

  const enrichedSource = await enrichCandidateContent(source);
  const sourceWordCount = wordCount(enrichedSource.content);
  const rewrite = await rewriteSource(enrichedSource, deadline);
  if (rewrite.status !== 'accepted') {
    return {
      status: 'rejected',
      title: enrichedSource.title,
      sourceUrl: enrichedSource.sourceUrl,
      sourceWordCount,
      reason: rewrite.reason
    };
  }

  const formulaReason = isThinOrFormulaCopy(rewrite);
  if (formulaReason) {
    return {
      status: 'rejected',
      title: rewrite.title || enrichedSource.title,
      sourceUrl: enrichedSource.sourceUrl,
      sourceWordCount,
      reason: `quality-gate:${formulaReason}`
    };
  }

  // Validate story quality/word-count BEFORE spending an Unsplash API call.
  const preImageBuilt = buildStory(enrichedSource, rewrite, null);
  if (!preImageBuilt.story) {
    return {
      status: 'rejected',
      title: rewrite.title || 'Untitled',
      sourceUrl: enrichedSource.sourceUrl,
      sourceWordCount,
      reason: preImageBuilt.validationError || 'validation-failed'
    };
  }

  const image = await findImage(rewrite.imageQuery, rewrite);
  const story = {
    ...preImageBuilt.story,
    imageUrl: image?.imageUrl || '',
    imageAlt: rewrite.imageAltText || image?.imageAlt || rewrite.title,
    imageCredit: image?.imageCredit,
    imageCreditUrl: image?.imageCreditUrl,
    photographer: image?.photographer
  };

  if (persist) {
    if (AUTO_PUBLISH_STORIES) {
      await db.addStory(story);
    } else if (SupabaseStoryStore.isConfigured()) {
      await SupabaseStoryStore.saveDraft(story);
    }
  }

  return {
    status: persist ? (AUTO_PUBLISH_STORIES ? 'published' : 'draft') : 'ready',
    story,
    sourceUrl: enrichedSource.sourceUrl,
    sourceWordCount
  };
}

/** @param {{ target: number, published: number, previousSourceUrls: string[] } | null} retry */
async function runDailyAutomation(retry = null) {
  validateEnvironment();

  const deadline = Date.now() + MAX_PIPELINE_RUNTIME_MS;
  let feedUrls = uniqueFeedUrls(await getRuntimeFeedUrls());
  const startedAt = new Date().toISOString();
  const mode = AUTO_PUBLISH_STORIES ? 'publish' : 'draft';
  const result = {
    success: false,
    outcome: 'failed',
    mode,
    startedAt,
    finishedAt: null,
    feedsChecked: feedUrls.length,
    feedFailures: [],
    candidatesFound: 0,
    eligibleCandidatesFound: 0,
    processed: [],
    summary: {
      target: MAX_STORIES_PER_RUN,
      outcome: 'failed',
      drafts: 0,
      published: 0,
      duplicates: 0,
      rejected: 0,
      failed: 0,
      eligibleCandidates: 0,
      reviewedCandidates: 0
    }
  };

  let runTarget = MAX_STORIES_PER_RUN;
  if (retry && (!AUTO_PUBLISH_STORIES || !SupabaseStoryStore.isConfigured())) {
    throw new Error('Partial publishing retry requires published mode and Supabase');
  }

  console.log('Starting Global Travel Report daily story pipeline');
  console.log(`Mode: ${result.mode} (target: ${runTarget}, concurrency: ${PUBLISHER_CONCURRENCY})`);

  const repairedStories = await repairPublishedFallbackStories();
  if (repairedStories > 0) {
    console.log(`Cleaned ${repairedStories} previously published fallback story`);
  }

  let { candidates, failures } = await fetchRssCandidates(feedUrls);

  // Stale RSS_FEED_URLS (or a dead Supabase list) can return all failures / 0 candidates.
  // Fall back to Supabase-enabled feeds, then baked-in DEFAULT_FEEDS, without re-fetching
  // URLs already tried in this run.
  if (feedUrls.length > 0 && (candidates.length === 0 || failures.length >= feedUrls.length)) {
    const fallbackUrls = uniqueFeedUrls(await getFallbackFeedUrls(feedUrls));
    if (fallbackUrls.length > 0) {
      console.warn(
        `Primary RSS sources yielded ${candidates.length} candidates / ${failures.length} failures; falling back to ${fallbackUrls.length} alternate feed(s)`
      );
      const fallback = await fetchRssCandidates(fallbackUrls);
      feedUrls = uniqueFeedUrls([...feedUrls, ...fallbackUrls]);
      candidates = fallback.candidates;
      failures = [...failures, ...fallback.failures];
    }
  }

  result.feedsChecked = feedUrls.length;
  result.feedFailures = failures;
  result.candidatesFound = candidates.length;

  const loadedStories = await db.getAllStories();
  let recentStories = loadedStories;
  if (retry) {
    // Refresh immediately before selecting candidates and include hidden stories for deduplication.
    const start = new Date(startedAt);
    start.setUTCHours(0, 0, 0, 0);
    const retryStories = await SupabaseStoryStore.getPublishedStories({
      publishedAfter: start.toISOString(),
      cache: 'none'
    });
    if (!Array.isArray(retryStories)) {
      throw new Error('Could not refresh today’s stories for publishing retry');
    }
    const automatedToday = retryStories.filter((story) => String(story.id || '').startsWith('rss-')).length;
    runTarget = Math.min(MAX_STORIES_PER_RUN, retry.target) - Math.max(retry.published, automatedToday);
    if (runTarget <= 0) {
      return {
        ...result,
        success: true,
        outcome: 'success',
        finishedAt: new Date().toISOString(),
        skippedRetry: 'daily-target-reached',
        summary: { ...result.summary, target: 0, outcome: 'success' }
      };
    }
    const merged = new Map(loadedStories.map((story) => [story.id, story]));
    for (const story of retryStories) merged.set(story.id, story);
    recentStories = [...merged.values()];
  }
  const existingSourceUrls = new Set(recentStories.map((story) => story.sourceUrl).filter(Boolean));
  const existingContentHashes = new Set(recentStories.map((story) => story.contentHash).filter(Boolean));
  const existingSlugs = new Set(recentStories.map((story) => story.slug).filter(Boolean));
  const unseenCandidates = candidates.filter((candidate) => {
    const candidateHash = hash(`${candidate.sourceUrl}:${candidate.title}`);
    return !existingSourceUrls.has(candidate.sourceUrl) &&
      !existingContentHashes.has(candidateHash) &&
      !existingSlugs.has(slugify(candidate.title));
  });
  const previousUrls = new Set(retry?.previousSourceUrls || []);
  const travelCandidates = unseenCandidates.filter((candidate) =>
    !isNonTravelMilitaryStory(candidate) && !previousUrls.has(candidate.sourceUrl)
  );
  const selected = selectDiverseCandidates(travelCandidates, MAX_CANDIDATES_TO_REVIEW);

  const waveOutcome = await runCandidateWaves({
    candidates: selected,
    recentStories,
    targetCount: runTarget,
    concurrency: PUBLISHER_CONCURRENCY,
    deadline,
    minTimeForAiRewriteMs: MIN_TIME_FOR_AI_REWRITE_MS,
    minSourceWords: MIN_SOURCE_WORDS,
    mode,
    processOne: (source, stories, runDeadline) =>
      processCandidate(source, stories, runDeadline, { persist: false }),
    persistStory: async (story) => {
      if (AUTO_PUBLISH_STORIES) {
        await db.addStory(story);
      } else if (SupabaseStoryStore.isConfigured()) {
        await SupabaseStoryStore.saveDraft(story);
      }
    }
  });

  result.processed = waveOutcome.processed;
  result.summary = waveOutcome.summary;
  result.eligibleCandidatesFound = waveOutcome.summary.eligibleCandidates;
  result.outcome = waveOutcome.summary.outcome;
  result.finishedAt = new Date().toISOString();
  result.success = result.outcome === 'success';

  if (SupabaseStoryStore.isConfigured()) {
    try {
      await SupabaseStoryStore.recordPipelineRun(result);
    } catch (error) {
      console.warn('Supabase pipeline run logging failed:', error instanceof Error ? error.message : String(error));
    }
  }

  console.log('Daily story pipeline finished', result.summary);
  return result;
}

function validateEnvironment() {
  const provider = (process.env.AI_PROVIDER || 'openai').toLowerCase();
  const required = ['UNSPLASH_ACCESS_KEY'];

  if (provider === 'cloudflare') {
    required.push('CLOUDFLARE_AI_WORKER_URL', 'CLOUDFLARE_AI_WORKER_TOKEN');
  } else if (provider === 'google') {
    required.push('GOOGLE_API_KEY');
  } else {
    required.push('OPENAI_API_KEY');
  }

  const missing = required.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runDailyAutomation()
    .then((result) => {
      console.log(JSON.stringify(result, null, 2));
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}

export { runDailyAutomation, runCandidateWaves, buildRewritePrompt, buildStory, computePipelineRunOutcome };
