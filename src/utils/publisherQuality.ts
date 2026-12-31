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


const EDITORIAL_NOTE_OR_SOURCE_PATTERNS: RegExp[] = [
  // Editorial markers: a marker followed by a colon/dash, or a standalone heading.
  /\b(?:editorial[ \t]+note|editor(?:'|’)s[ \t]+note)[ \t*_]*[:–—]/i,
  /^[ \t>*_\-[(]*(?:editorial[ \t]+note|editor(?:'|’)s[ \t]+note)[ \t*_\])]*(?:$|[-])/im,
  // A credit must start its own line; mid-sentence "source:" is ordinary prose.
  /^[ \t>*_\-[(]*sources?[ \t*_\]]*:/im,
  // Attribution only when a known news outlet is named.
  new RegExp(
    '\\b(?:according[ \\t]+to(?:[ \\t]+(?:a[ \\t]+)?(?:report|article)[ \\t]+(?:by|from|in))?|(?:(?:originally|first)[ \\t]+)?reported[ \\t]+(?:by|in))[ \\t]+(?:the[ \\t]+)?(?:reporting[ \\t]+from[ \\t]+)?'
    + '(?:karryon|skift|simple[ \\t]+flying|cruise[ \\t]+hive|travel[ \\t]+off[ \\t]+path|travel[ \\t]+weekly|travelpulse|travel[ \\t]+pulse|cruise[ \\t]+industry[ \\t]+news|points[ \\t]+guy|cond[eé][ \\t]+nast[ \\t]+travell?er|new[ \\t]+york[ \\t]+times|royal[ \\t]+caribbean[ \\t]+blog|time[ \\t]+out|travel[ \\t]+[+][ \\t]+leisure|reuters)\\b',
    'i'
  ),
];

/**
 * Narrow publishing guard for unambiguous editorial notes, line-leading source
 * credits and attribution to known outlets. Preserves paragraph boundaries.
 */
export function hasEditorialNoteOrSourceReference(text = ''): boolean {
  // Detection only: treat markup boundaries as line breaks. Rendering still uses sanitizeStoryHtml.
  const clean = String(text || '')
    .split('<').join('\n')
    .split('>').join('\n')
    .split('\r').join('\n');
  return EDITORIAL_NOTE_OR_SOURCE_PATTERNS.some((pattern) => pattern.test(clean));
}


const AU_STRONG_SIGNALS = [
  /\b(?:australia|australian|aussies?|sydney|melbourne|brisbane|perth|adelaide|canberra|hobart|darwin|cairns|gold\s+coast)\b/i,
  /\b(?:qantas|jetstar|virgin\s+australia|rex\s+airlines?|bonza|smartraveller|australian\s+passport)\b/i,
  /\b(?:aud|a\$)\s?\d/i,
];

const AU_OUTBOUND_SIGNALS = [
  /\b(?:bali|indonesia|thailand|bangkok|phuket|japan|tokyo|osaka|fiji|new\s+zealand|auckland|queenstown|singapore|vietnam|hanoi|ho\s+chi\s+minh|malaysia|kuala\s+lumpur|hong\s+kong|pacific\s+cruise|trans-tasman)\b/i,
];

const NON_AU_DOMESTIC_PENALTIES = [
  /\b(?:americans?\s+can\s+now|u\.?s\.?\s+travellers?|tsa\s+precheck|amtrak|spirit\s+airlines|frontier\s+airlines|southwest\s+airlines|allegiant)\b/i,
];

/**
 * Scores an RSS candidate for relevance to Australian travellers so the daily
 * 3-story target favours stories with genuine Australian utility.
 */
export function scoreAustralianRelevance(input: {
  title?: string;
  content?: string;
  country?: string;
  sourceFeedUrl?: string;
}): number {
  const title = String(input?.title || '');
  const body = String(input?.content || '').slice(0, 1500);
  const country = String(input?.country || '');
  const feed = String(input?.sourceFeedUrl || '');
  let score = 0;

  if (/\.com\.au\b|karryon/i.test(feed)) score += 2;
  if (/\baustralia\b/i.test(country)) score += 4;

  for (const re of AU_STRONG_SIGNALS) {
    if (re.test(title)) score += 5;
    else if (re.test(body)) score += 2;
  }
  for (const re of AU_OUTBOUND_SIGNALS) {
    if (re.test(title)) score += 3;
    else if (re.test(body)) score += 1;
  }
  for (const re of NON_AU_DOMESTIC_PENALTIES) {
    if (re.test(title)) score -= 4;
  }

  return score;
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
export function isThinOrFormulaCopy(
  rewrite: RewriteLike | null | undefined,
  options: { forExistingLinks?: boolean } = {}
): string | null {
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
  // The publishing-only guard must not remove already published stories from internal links.
  if (!options.forExistingLinks && hasEditorialNoteOrSourceReference(blob)) {
    return 'editorial-note-or-source-ref';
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

const MILITARY_SUBJECT_PATTERNS: RegExp[] = [
  /\ba-10\b/i,
  /\bfighter[ -](?:jets?|aircraft|planes?)\b/i,
  /\b(?:combat|military|attack)[ -](?:aircraft|jets?|planes?|helicopters?|weapons?|radar planes?)\b/i,
  /\bair[ -]forces?\b/i,
  /\bpentagon\b/i,
  /\b(?:missiles?|artillery|warships?|warplanes?|stealth bombers?)\b/i,
  /\brounds per minute\b/i,
  /\bcombat operations?\b/i,
  /\bmilitary\b/i
];

const TRAVELLER_IMPACT = /\b(?:airlines?|airports?|passengers?|travell?ers?|travell?ing|tourists?|tourism|tours?|visitors?|museums?|air[ -]?shows?|memorials?|heritage|airspace|commercial flights?|cruises?|hotels?|discounts?)\b/i;

/** New-publication check only: military equipment coverage without a travel impact. */
export function isNonTravelMilitaryStory(input: { title?: string; content?: string } | null | undefined): boolean {
  const title = stripTags(input?.title || '');
  const content = stripTags(input?.content || '');
  const all = `${title}\n${content}`;
  const titleIsMilitary = MILITARY_SUBJECT_PATTERNS.some((pattern) => pattern.test(title));
  const militarySignals = MILITARY_SUBJECT_PATTERNS.filter((pattern) => pattern.test(all)).length;
  if (!titleIsMilitary && militarySignals < 3) return false;
  return !TRAVELLER_IMPACT.test(all);
}

/**
 * Detects numbered list headlines whose body explicitly leaves some promised
 * items unnamed, e.g. "These neighbourhoods, along with five others".
 */
export function hasIncompleteListicle(input: { title?: string; excerpt?: string; content?: string } | null | undefined): boolean {
  const title = stripTags(input?.title || '');
  const body = `${stripTags(input?.excerpt || '')}\n${stripTags(input?.content || '')}`;
  const numbered = /^(?:the\s+)?(?:top\s+)?(?:\d{1,2}|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty)\s+(.{0,100})/i.exec(title);
  if (!numbered) return false;

  const listLike =
    /\b(?:top|best|coolest|safest|greatest|hottest|cheapest|finest|favourite|favorite|undiscovered|forgotten|hidden|beautiful|amazing|essential)\b/i.test(title) ||
    /\b(?:to visit|to see|to try|to know|you should|worth visiting|tips|reasons|ways|things to do)\b/i.test(title);
  if (!listLike) return false;

  const count = '(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|several|many|a few)';
  const omitted = new RegExp(
    `\\b(?:along with|alongside|as well as|plus|and|among)\\s+(?:(?:the|another)\\s+)?${count}\\s+others?\\b`,
    'i'
  );
  const omittedNamed = new RegExp(
    `\\b(?:along with|alongside|as well as|plus|and)\\s+(?:(?:the|another)\\s+)?${count}\\s+other\\s+(?:neighbou?rhoods|destinations|places|cities|towns|hotels|resorts|islands|beaches|countries|attractions|restaurants|spots)\\b`,
    'i'
  );
  return omitted.test(body) || omittedNamed.test(body);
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
