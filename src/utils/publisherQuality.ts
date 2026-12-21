/**
 * Editorial quality gates, headline cleaning, and resilient JSON extraction
 * for the Global Travel Report daily story pipeline.
 *
 * Kept free of runtime dependencies so it can be unit tested directly and
 * imported from automation/dailyAutoPublisher.mjs.
 */

export const GENERIC_AI_PHRASES: string[] = [
  'travellers are set to',
  'travelers are set to',
  'whether you are a seasoned traveller',
  'whether you are a seasoned traveler',
  'hidden gem',
  'must-visit',
  'unforgettable experience',
  'in today\'s fast-paced world',
  'nestled in the heart of',
  'delve into',
  'game-changer',
  'seamless experience',
  'in conclusion',
  'offers something for everyone',
  'a testament to',
  'embark on a journey',
  'elevate your travel',
  'world-class experience'
];

/**
 * Known boilerplate/filler patterns from legacy and recent fallback templates
 * that must NEVER be published live.
 */
const FILLER_BODY_PATTERNS: RegExp[] = [
  /giving travellers another reason to check the details/i,
  /early reporting points to key supplier moves/i,
  /is the development australian travellers are watching in/i,
  /treat early notes as provisional until the operator booking path catches up/i,
  /treat early headlines as a planning signal only/i,
  /coverage so far centres on\b/i
];

const FILLER_EXCERPT_PATTERNS: RegExp[] = [
  /practical context for travellers checking/i,
  /planning note for australian travellers as details firm up/i
];

/** Words that should never be the final word of a complete news headline. */
const DANGLING_END_WORDS = new Set([
  'a', 'an', 'the',
  'and', 'or', 'but', 'nor', 'yet',
  'to', 'for', 'of', 'in', 'on', 'at', 'by', 'with', 'from', 'as', 'into', 'onto', 'than', 'per',
  'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'has', 'have', 'had', 'will', 'would', 'shall', 'should', 'can', 'could', 'may', 'might', 'must',
  'that', 'which', 'who', 'whom', 'whose', 'where', 'when', 'why', 'how',
  'you', 'your', 'their', 'its', 'our', 'his', 'her', 'my', 'this', 'these', 'those',
  'first', 'half', 'new', 'more', 'most', 'very', 'every', 'each', 'some', 'any'
]);

const TRAILING_DANGLING_PUNCT = /[,:;\-—–'‘"“(]$/;

function stripTags(value = ''): string {
  return String(value || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findGenericAiPhrases(text: string): string[] {
  const haystack = String(text || '').toLowerCase();
  return GENERIC_AI_PHRASES.filter((phrase) => haystack.includes(phrase));
}

export function isFormulaFallbackTitle(title = ''): boolean {
  return /update for travellers/i.test(title);
}

/**
 * Detects headlines that were chopped mid-phrase (e.g., "... 7 Destinations You",
 * "... Western Sydney Airport's first", "... at Half", "... for travellers,").
 */
export function hasTruncatedOrDanglingTitle(title = ''): boolean {
  const clean = stripTags(title);
  if (!clean) return true;
  if (TRAILING_DANGLING_PUNCT.test(clean)) return true;

  // Unbalanced quotes or parentheses are a strong sign of mid-phrase truncation.
  const openParens = (clean.match(/\(/g) || []).length;
  const closeParens = (clean.match(/\)/g) || []).length;
  if (openParens > closeParens) return true;

  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length < 3) return false;
  const lastWord = words[words.length - 1]
    .replace(/^[‘’'"“”([\s]+|[.!?'’"“”)\]\s]+$/g, '')
    .toLowerCase();

  return DANGLING_END_WORDS.has(lastWord);
}

/**
 * Cleans a headline without chopping it at 60 characters mid-phrase.
 * Preserves complete headlines up to maxLength (default 110 chars).
 * If a headline exceeds maxLength, splits on a natural clause boundary first.
 */
export function buildFallbackTitle(text = '', maxLength = 110): string {
  const clean = stripTags(text)
    .replace(/\s*[|\-—:]\s*(Travel Weekly|TravelPulse|Cruise Industry News|Cruise Critic|Time Out|Travel \+ Leisure|Karryon|Skift|Travel Off Path|Cruise Hive).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (clean.length <= maxLength) {
    return clean;
  }

  // Prefer a complete leading clause before a separator if it is substantial.
  const clauseMatch = clean.match(/^(.{28,}?)(?:\s*[—–|]\s*|:\s+|\s+-\s+)/);
  if (clauseMatch && clauseMatch[1].trim().length <= maxLength && !hasTruncatedOrDanglingTitle(clauseMatch[1].trim())) {
    return clauseMatch[1].trim();
  }

  const words = clean.split(/\s+/);
  let title = '';
  for (const word of words) {
    const next = title ? `${title} ${word}` : word;
    if (next.length > maxLength) {
      break;
    }
    title = next;
  }

  const titleWords = title.split(/\s+/).filter(Boolean);
  while (titleWords.length > 4) {
    const candidate = titleWords.join(' ').replace(/[,:;\-—–]+$/, '').trim();
    if (!hasTruncatedOrDanglingTitle(candidate)) {
      return candidate;
    }
    titleWords.pop();
  }

  return titleWords.join(' ').replace(/[,:;\-—–]+$/, '').trim() || clean.slice(0, maxLength).replace(/\s+\S*$/, '').trim();
}

export interface RewriteLike {
  title?: string;
  excerpt?: string;
  content?: string;
  fallback?: boolean;
  safeFallback?: boolean;
}

/**
 * Editorial quality gate: returns a short rejection reason code when copy is
 * formulaic, filler, truncated, or AI-cliché-heavy; otherwise null.
 */
export function isThinOrFormulaCopy(rewrite: RewriteLike | null | undefined): string | null {
  const title = rewrite?.title || '';
  const excerpt = rewrite?.excerpt || '';
  const content = rewrite?.content || '';
  const blob = `${title}\n${excerpt}\n${content}`;

  if (rewrite?.fallback || rewrite?.safeFallback) {
    return 'fallback-not-publishable';
  }
  if (isFormulaFallbackTitle(title)) {
    return 'formula-fallback-title';
  }
  if (hasTruncatedOrDanglingTitle(title)) {
    return 'truncated-title';
  }
  if (FILLER_EXCERPT_PATTERNS.some((pattern) => pattern.test(excerpt))) {
    return 'formula-excerpt';
  }
  if (FILLER_BODY_PATTERNS.some((pattern) => pattern.test(content))) {
    return 'formula-body';
  }
  if (findGenericAiPhrases(blob).length >= 2) {
    return 'generic-ai-phrases';
  }
  // Titles that are mostly category labels with almost no news noun
  if (/^(Australia|Canada|Global)?\s*(Airline|Cruise|Tours|Destinations|Accommodation|Travel News|Luxury Travel)\b/i.test(title)
    && title.split(/\s+/).length <= 6) {
    return 'thin-title';
  }
  return null;
}

/**
 * Escapes raw control characters inside JSON string literals and strips
 * trailing commas before '}' or ']' so minor LLM formatting slips still parse.
 */
export function repairJsonString(raw: string): string {
  let out = '';
  let inString = false;
  let escaped = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
      } else if (ch === '\\') {
        out += ch;
        escaped = true;
      } else if (ch === '"') {
        out += ch;
        inString = false;
      } else if (ch === '\n') {
        out += '\\n';
      } else if (ch === '\r') {
        out += '\\r';
      } else if (ch === '\t') {
        out += '\\t';
      } else if (ch.charCodeAt(0) < 0x20) {
        // Drop other illegal control chars inside strings
        out += ' ';
      } else {
        out += ch;
      }
    } else {
      if (ch === '"') {
        inString = true;
      }
      out += ch;
    }
  }

  // Strip trailing commas before closing '}' or ']'
  return out.replace(/,\s*([}\]])/g, '$1');
}

/**
 * Extracts the first balanced JSON object from an LLM response, tolerating
 * markdown fences, leading/trailing prose, raw newlines inside strings, and
 * trailing commas.
 */
export function extractJson(text: string): Record<string, unknown> {
  const input = String(text || '');
  const fenced = input.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : input;

  const start = candidate.indexOf('{');
  if (start === -1) {
    throw new Error('AI response did not contain a JSON object');
  }

  // Walk to find the matching closing brace for the first '{'
  let depth = 0;
  let inString = false;
  let escaped = false;
  let end = -1;

  for (let i = start; i < candidate.length; i++) {
    const ch = candidate[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
    } else {
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth++;
      } else if (ch === '}') {
        depth--;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
  }

  const slice = end > start
    ? candidate.slice(start, end + 1)
    : candidate.slice(start, candidate.lastIndexOf('}') + 1);

  if (!slice || slice.length < 2) {
    throw new Error('AI response did not contain a complete JSON object');
  }

  try {
    return JSON.parse(slice);
  } catch {
    return JSON.parse(repairJsonString(slice));
  }
}
