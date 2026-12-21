/**
 * Country and category inference for the daily story pipeline.
 *
 * Kept free of runtime dependencies so it can be unit tested and imported from
 * automation/dailyAutoPublisher.mjs.
 *
 * Why this exists: the original inferCountry() did a substring search over a
 * fixed list and returned the first country found in list order, so one
 * passing mention ("one of Italy's Alpine destinations") beat the real subject
 * of the story (a Sydney hotel). This version matches whole words, knows
 * cities and demonyms, weights the title, ignores ship names / non-place
 * compounds, guards against multi-destination listicles, and answers 'Global'
 * when it is not confident.
 */

export const CATEGORY_KEYWORDS: Record<string, string[]> = {
  'Air Travel': [
    'flight', 'airline', 'airport', 'aviation', 'aircraft', 'route', 'lounge',
    'nonstop', 'non-stop', 'carrier', 'pilot', 'airfare',
    'qantas', 'qantaslink', 'jetstar', 'qatar airways', 'cathay pacific', 'air tahiti nui'
  ],
  Cruise: [
    'cruise', 'ship', 'voyage', 'port', 'sailing', 'river cruise', 'cruise line',
    'tender', 'embark', 'disembark', 'expedition ship',
    'royal caribbean', 'carnival', 'disney cruise', 'msc cruises', 'holland america',
    'princess cruises', 'norwegian cruise', 'celebrity cruises', 'hurtigruten',
    'swan hellenic', 'celestyal'
  ],
  Accommodation: ['hotel', 'resort', 'accommodation', 'suite', 'lodging', 'villa'],
  Destinations: ['destination', 'city', 'country', 'island', 'beach', 'region'],
  Tours: ['tour', 'itinerary', 'guide', 'excursion', 'experience', 'activity', 'rail', 'train', 'sleeper train'],
  'Travel Deals': [
    'deal', 'sale', 'discount', 'offer', 'fare', 'promo', 'promotion',
    'flash sale', 'airfare sale', 'special offer', 'earlybird', 'early-bird',
    'save up to', 'bargain'
  ],
  'Travel Safety': ['warning', 'advice', 'visa', 'passport', 'safety', 'alert', 'security', 'health'],
  'Food & Drink': ['food', 'drink', 'dining', 'restaurant', 'cuisine', 'culinary', 'wine', 'bar'],
  'Luxury Travel': ['luxury', 'premium', 'first class', 'business class', 'high-end', 'exclusive'],
  'Sustainable Travel': [
    'sustainable', 'sustainability', 'eco', 'responsible', 'carbon', 'green',
    'conservation', 'climate', 'emissions', 'net zero', 'net-zero', 'biodiversity', 'ecotourism'
  ],
  'Travel Tech': ['app', 'technology', 'digital', 'esim', 'wifi', 'booking platform', 'online'],
  'Finance & Points': ['points', 'miles', 'credit card', 'currency', 'bank', 'insurance', 'money', 'rewards'],
  'Travel News': [
    'travel news', 'tourism', 'travel industry', 'industry', 'association', 'council',
    'merger', 'agency', 'agent', 'operator', 'marketing', 'roi', 'strategy',
    'executive', 'appointment', 'revenue', 'trading', 'forecast', 'conference', 'events'
  ]
};

/**
 * Compound phrases whose component words would falsely trigger a category
 * (e.g., "passport-free tropical paradise" is not a Travel Safety warning).
 */
const CATEGORY_NEUTRAL_PHRASES: RegExp[] = [
  /\bpassport[-\s]free\b/gi,
  /\bvisa[-\s]free\b/gi,
  /\bhassle[-\s]free\b/gi,
  /\bworry[-\s]free\b/gi
];

/** A mention in the title counts this many times as a mention in the body. */
export const TITLE_WEIGHT = 3;
/** Minimum weighted score before a country is trusted; below this we say Global. */
export const MIN_COUNTRY_SCORE = 2;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sanitizeCategoryText(text: string): string {
  let cleaned = (text || '').toLowerCase();
  for (const pattern of CATEGORY_NEUTRAL_PHRASES) {
    cleaned = cleaned.replace(pattern, ' ');
  }
  return cleaned;
}

function countKeyword(lowerText: string, keyword: string): number {
  const isSingleWord = !keyword.includes(' ') && !keyword.includes('-');
  const allowPlural = isSingleWord && keyword.length >= 4 && !keyword.endsWith('s');
  const suffix = allowPlural ? 's?' : '';
  const matches = lowerText.match(new RegExp(`\\b${escapeRegExp(keyword)}${suffix}\\b`, 'g'));
  return matches?.length || 0;
}

/**
 * Scores every category. Title hits count TITLE_WEIGHT times so the headline
 * subject beats incidental words in the body (a hotel story that also mentions
 * its restaurant, bar and wine list is still a hotel story).
 */
export function inferCategory(text: string, title = ''): string {
  const lowerBody = sanitizeCategoryText(text);
  const lowerTitle = sanitizeCategoryText(title);
  const scores = Object.entries(CATEGORY_KEYWORDS).map(([category, keywords]) => ({
    category,
    score: keywords.reduce(
      (total, keyword) => total + countKeyword(lowerBody, keyword) + TITLE_WEIGHT * countKeyword(lowerTitle, keyword),
      0
    )
  }));

  const industryScore = scores.find((item) => item.category === 'Travel News')?.score || 0;
  const specialistBest = scores
    .filter((item) => item.category !== 'Travel News')
    .sort((a, b) => b.score - a.score)[0];

  if (industryScore >= 2 && (!specialistBest || industryScore > specialistBest.score)) {
    return 'Travel News';
  }

  if (specialistBest?.score) {
    return specialistBest.category;
  }

  return 'Travel News';
}

/** Country -> names, demonyms and cities that identify it. All matched as whole words. */
const COUNTRY_ALIASES: Record<string, string[]> = {
  Australia: [
    'australia', 'sydney', 'melbourne', 'brisbane', 'perth', 'adelaide', 'canberra', 'darwin', 'cairns',
    'gold coast', 'sunshine coast', 'hobart', 'tasmania', 'queensland', 'new south wales',
    'northern territory', 'western australia', 'south australia', 'uluru', 'great barrier reef', 'whitsundays',
    'byron bay', 'barossa'
  ],
  'New Zealand': ['new zealand', 'auckland', 'queenstown', 'wellington', 'christchurch', 'rotorua', 'wanaka', 'wānaka'],
  Japan: ['japan', 'japanese', 'tokyo', 'kyoto', 'osaka', 'hokkaido', 'okinawa', 'hiroshima'],
  Thailand: ['thailand', 'thai', 'bangkok', 'phuket', 'chiang mai', 'koh samui', 'krabi'],
  Indonesia: ['indonesia', 'indonesian', 'bali', 'jakarta', 'lombok', 'komodo'],
  Fiji: ['fiji', 'fijian', 'nadi', 'denarau'],
  'French Polynesia': ['french polynesia', 'tahiti', 'bora bora', 'moorea'],
  Bahamas: ['bahamas', 'bahamian', 'nassau', 'half moon cay', 'grand bahama', 'cococay', 'coco cay', 'great stirrup cay'],
  'United States': [
    'united states', 'u.s.', 'usa', 'new york', 'los angeles', 'las vegas', 'san francisco', 'san diego', 'seattle',
    'miami', 'florida', 'california', 'hawaii', 'alaska', 'texas', 'chicago', 'orlando', 'boston', 'washington dc',
    'new orleans', 'nashville', 'galveston', 'fort lauderdale', 'port canaveral', 'juneau'
  ],
  Canada: ['canada', 'canadian', 'toronto', 'vancouver', 'montreal', 'banff', 'whistler', 'quebec', 'nova scotia'],
  'United Kingdom': [
    'united kingdom', 'uk', 'britain', 'british', 'london', 'england', 'scotland', 'edinburgh', 'wales',
    'manchester', 'heathrow', 'gatwick'
  ],
  France: ['france', 'french', 'paris', 'marseille', 'provence', 'cannes', 'lyon', 'bordeaux', 'french riviera', 'tgv'],
  Italy: [
    'italy', 'italian', 'rome', 'venice', 'milan', 'florence', 'tuscany', 'sicily', 'amalfi', 'naples',
    'sardinia', 'lake como', 'dolomites', 'courmayeur', 'civitavecchia'
  ],
  Spain: ['spain', 'spanish', 'barcelona', 'madrid', 'mallorca', 'majorca', 'ibiza', 'seville', 'canary islands', 'tenerife', 'valencia'],
  Greece: ['greece', 'greek', 'santorini', 'athens', 'mykonos', 'crete', 'rhodes', 'corfu'],
  Portugal: ['portugal', 'portuguese', 'lisbon', 'porto', 'algarve', 'madeira'],
  Germany: ['germany', 'german', 'berlin', 'munich', 'frankfurt', 'hamburg', 'lufthansa'],
  Switzerland: ['switzerland', 'swiss', 'zurich', 'geneva', 'zermatt'],
  Netherlands: ['netherlands', 'dutch', 'amsterdam', 'rotterdam'],
  Ireland: ['ireland', 'irish', 'dublin'],
  Croatia: ['croatia', 'croatian', 'dubrovnik', 'zagreb'],
  Turkey: ['turkey', 'turkiye', 'türkiye', 'turkish', 'istanbul', 'antalya'],
  Singapore: ['singapore', 'singaporean', 'changi'],
  'Hong Kong': ['hong kong'],
  China: ['china', 'chinese', 'beijing', 'shanghai', 'guangzhou', 'shenzhen'],
  India: ['india', 'indian', 'delhi', 'mumbai', 'kerala', 'goa', 'jaipur'],
  Vietnam: ['vietnam', 'vietnamese', 'hanoi', 'ho chi minh', 'da nang', 'halong bay'],
  Cambodia: ['cambodia', 'cambodian', 'siem reap', 'angkor'],
  Malaysia: ['malaysia', 'malaysian', 'kuala lumpur', 'penang', 'langkawi'],
  Philippines: ['philippines', 'filipino', 'manila', 'cebu', 'boracay', 'palawan'],
  'South Korea': ['south korea', 'korean', 'seoul', 'busan', 'jeju'],
  Taiwan: ['taiwan', 'taiwanese', 'taipei'],
  'Sri Lanka': ['sri lanka', 'sri lankan', 'colombo'],
  Maldives: ['maldives', 'maldivian'],
  'United Arab Emirates': ['united arab emirates', 'uae', 'dubai', 'abu dhabi', 'ras al khaimah', 'sharjah', 'emirati'],
  'Saudi Arabia': ['saudi arabia', 'saudi', 'riyadh', 'jeddah'],
  Qatar: ['qatar', 'qatari', 'doha'],
  Mexico: ['mexico', 'mexican', 'cancun', 'cozumel', 'tulum'],
  Brazil: ['brazil', 'brazilian', 'rio de janeiro'],
  'South Africa': ['south africa', 'south african', 'cape town', 'johannesburg'],
  Egypt: ['egypt', 'egyptian', 'cairo'],
  Morocco: ['morocco', 'moroccan', 'marrakech'],
  Iceland: ['iceland', 'icelandic', 'reykjavik'],
  Norway: ['norway', 'oslo', 'bergen', 'svalbard'],
  Sweden: ['sweden', 'swedish', 'stockholm', 'gothenburg']
};

/**
 * Phrases that look like a place but are not a country signal. They are matched
 * first (longest wins) so their words cannot be counted for a country.
 */
const NEUTRAL_PHRASES: string[] = [
  'indian ocean', 'pacific ocean', 'atlantic ocean', 'turkey sandwich',
  'nieuw amsterdam', 'ms amsterdam', 'ms rotterdam', 'ms eurodam', 'ms noordam',
  'air tahiti nui', 'cathay pacific', 'english channel', 'french fries',
  'spanish steps', 'greek yogurt', 'dutch auction'
];

/** Headlines that inherently cover multiple destinations/countries. */
const MULTI_DESTINATION_TITLE_REGEX = /\b(?:\d+\s+(?:destinations?|countries|cities|places|islands|beaches|spots|regions|arctic countries)|do not visit list|top\s+\d+\s+(?:destinations?|places|countries|cities))\b/i;

/** Words that follow an "Australian" demonym when it names the audience, not the place. */
const AUDIENCE_FOLLOWERS = /^\s+(travellers?|travelers?|agents?|advisors?|advisers?|consumers?|passengers?|holidaymakers?|customers?|tourists?|public|market|clients?|guests?|readers?|families|couples|retailers?)\b/i;

interface AliasEntry {
  alias: string;
  country: string | null;
}

const ALIAS_ENTRIES: AliasEntry[] = [
  ...Object.entries(COUNTRY_ALIASES).flatMap(([country, aliases]) => aliases.map((alias) => ({ alias, country }))),
  ...NEUTRAL_PHRASES.map((alias) => ({ alias, country: null }))
].sort((a, b) => b.alias.length - a.alias.length);

const ALIAS_LOOKUP = new Map<string, string | null>(ALIAS_ENTRIES.map((entry) => [entry.alias, entry.country]));

// Whole-word boundaries that work for accented letters and for aliases ending in "." (u.s.).
const ALIAS_REGEX = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${ALIAS_ENTRIES.map((entry) => escapeRegExp(entry.alias)).join('|')})(?![\\p{L}\\p{N}])`,
  'giu'
);

// "Norwegian" and "American" are mostly cruise-line, airline or audience words, so they are not country aliases.
// "Australian" is handled separately because it is both: see AUDIENCE_FOLLOWERS.
const AUSTRALIAN_REGEX = /(?<![\p{L}\p{N}])australian(s?)(?![\p{L}\p{N}])/giu;

/** Weighted mention counts per country for one piece of text. */
function countCountryMentions(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  if (!text) return counts;

  const add = (country: string) => counts.set(country, (counts.get(country) || 0) + 1);

  for (const match of text.matchAll(ALIAS_REGEX)) {
    const country = ALIAS_LOOKUP.get(match[0].toLowerCase());
    if (country) add(country);
  }

  for (const match of text.matchAll(AUSTRALIAN_REGEX)) {
    const after = text.slice((match.index || 0) + match[0].length, (match.index || 0) + match[0].length + 40);
    if (!AUDIENCE_FOLLOWERS.test(after)) add('Australia');
  }

  return counts;
}

/**
 * Picks the country a story is about.
 *
 * - Whole-word matches only ("Indian Ocean" is not India, "Nieuw Amsterdam" is not Netherlands).
 * - Cities and demonyms count (Sydney -> Australia, Half Moon Cay -> Bahamas).
 * - Title mentions are worth TITLE_WEIGHT body mentions.
 * - Multi-destination listicles or body-only roundups without a dominant country return 'Global'.
 * - Returns 'Global' when the best score is below MIN_COUNTRY_SCORE or when two
 *   countries tie for the best score.
 */
export function inferCountry(text: string, title = ''): string {
  const bodyCounts = countCountryMentions(text);
  const titleCounts = countCountryMentions(title);

  // Multi-destination listicle headline with no single country named in the title
  if (titleCounts.size === 0 && MULTI_DESTINATION_TITLE_REGEX.test(title) && bodyCounts.size >= 2) {
    return 'Global';
  }

  // Cross-border headline naming two or more countries equally (e.g. "From Stockholm to Norway")
  if (titleCounts.size >= 2) {
    const rankedTitle = Array.from(titleCounts.entries()).sort((a, b) => b[1] - a[1]);
    if (rankedTitle[0][1] === rankedTitle[1][1]) {
      return 'Global';
    }
  }

  const totals = new Map<string, number>(bodyCounts);
  for (const [country, count] of titleCounts) {
    totals.set(country, (totals.get(country) || 0) + count * TITLE_WEIGHT);
  }

  const ranked = Array.from(totals.entries()).sort((a, b) => b[1] - a[1]);
  const [best, runnerUp] = ranked;
  if (!best || best[1] < MIN_COUNTRY_SCORE) return 'Global';
  if (runnerUp && runnerUp[1] === best[1]) return 'Global';

  // When the headline names no country and 3+ countries appear in the body,
  // require clear dominance (>50% of mentions and lead of >= 2) to avoid tagging
  // roundups with whichever country appeared once more.
  if (titleCounts.size === 0 && bodyCounts.size >= 3) {
    let totalBodyMentions = 0;
    for (const count of bodyCounts.values()) {
      totalBodyMentions += count;
    }
    if (best[1] / totalBodyMentions < 0.5 || (runnerUp && best[1] - runnerUp[1] < 2)) {
      return 'Global';
    }
  }

  return best[0];
}

/** True when the title itself identifies the country (by name, city or demonym). */
export function countryAppearsInTitle(country: string, title: string): boolean {
  if (!country || country === 'Global') return false;
  return (countCountryMentions(title).get(country) || 0) > 0;
}

export interface CountryCopyContext {
  /** The title identifies the country, so the copy may name it. */
  inTitle: boolean;
  /** " in Country" when it adds information the title lacks, otherwise "". */
  where: string;
}

/**
 * Decides whether generated prose may name the stored country. The stored
 * country can come from a passing mention in the source, so it is only written
 * into sentences when the headline itself identifies it.
 */
export function getCountryCopyContext(country: string, title: string): CountryCopyContext {
  const inTitle = countryAppearsInTitle(country, title);
  const literal = inTitle && title.toLowerCase().includes(country.toLowerCase());
  return { inTitle, where: inTitle && !literal ? ` in ${country}` : '' };
}

/**
 * Places (cities, regions, islands) that belong to each country, taken from the same
 * alias list used for country inference. Non-place aliases (the country name itself,
 * demonyms, transport brands) are excluded so destination pages only match real places.
 */
const NON_PLACE_ALIASES = new Set<string>([
  'australia', 'new zealand', 'japan', 'japanese', 'thailand', 'thai', 'indonesia', 'indonesian',
  'fiji', 'fijian', 'french polynesia', 'bahamas', 'bahamian', 'united states', 'u.s.', 'usa',
  'canada', 'canadian', 'united kingdom', 'uk', 'britain', 'british', 'france', 'french',
  'italy', 'italian', 'spain', 'spanish', 'greece', 'greek', 'portugal', 'portuguese',
  'germany', 'german', 'switzerland', 'swiss', 'netherlands', 'dutch', 'ireland', 'irish',
  'croatia', 'croatian', 'turkey', 'turkiye', 'türkiye', 'turkish', 'singapore', 'singaporean',
  'hong kong', 'china', 'chinese', 'india', 'indian', 'vietnam', 'vietnamese', 'cambodia', 'cambodian',
  'malaysia', 'malaysian', 'philippines', 'filipino', 'south korea', 'korean', 'taiwan', 'taiwanese',
  'sri lanka', 'sri lankan', 'maldives', 'maldivian', 'united arab emirates', 'uae', 'emirati',
  'saudi arabia', 'saudi', 'qatar', 'qatari', 'mexico', 'mexican', 'brazil', 'brazilian', 'south africa',
  'south african', 'egypt', 'egyptian', 'morocco', 'moroccan', 'iceland', 'icelandic', 'norway',
  'sweden', 'swedish', 'lufthansa', 'tgv'
]);

export function getCountryPlaces(): Record<string, string[]> {
  const places: Record<string, string[]> = {};
  for (const [country, aliases] of Object.entries(COUNTRY_ALIASES)) {
    places[country] = aliases.filter((alias) => !NON_PLACE_ALIASES.has(alias));
  }
  return places;
}
