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
 * cities and demonyms, weights the title, and answers 'Global' when it is not
 * confident.
 */

export const CATEGORY_KEYWORDS: Record<string, string[]> = {
  'Air Travel': ['flight', 'airline', 'airport', 'aviation', 'aircraft', 'route', 'lounge'],
  Cruise: ['cruise', 'ship', 'voyage', 'port', 'sailing', 'river cruise'],
  Accommodation: ['hotel', 'resort', 'accommodation', 'suite', 'lodging', 'villa'],
  Destinations: ['destination', 'city', 'country', 'island', 'beach', 'region'],
  Tours: ['tour', 'itinerary', 'guide', 'excursion', 'experience', 'activity', 'rail', 'train'],
  'Travel Deals': ['deal', 'sale', 'discount', 'offer', 'fare', 'value', 'budget'],
  'Travel Safety': ['warning', 'advice', 'visa', 'passport', 'safety', 'alert', 'security', 'health'],
  'Food & Drink': ['food', 'drink', 'dining', 'restaurant', 'cuisine', 'culinary', 'wine', 'bar'],
  'Luxury Travel': ['luxury', 'premium', 'first class', 'business class', 'high-end', 'exclusive'],
  'Sustainable Travel': ['sustainable', 'eco', 'responsible', 'carbon', 'green', 'conservation'],
  'Travel Tech': ['app', 'technology', 'digital', 'esim', 'wifi', 'booking platform', 'online'],
  'Finance & Points': ['points', 'miles', 'credit card', 'currency', 'bank', 'insurance', 'money', 'rewards'],
  'Travel News': ['travel news', 'tourism', 'travel industry', 'industry', 'association', 'council', 'merger', 'agency', 'agent', 'operator']
};

/** A mention in the title counts this many times as a mention in the body. */
export const TITLE_WEIGHT = 3;
/** Minimum weighted score before a country is trusted; below this we say Global. */
export const MIN_COUNTRY_SCORE = 2;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function countKeyword(lowerText: string, keyword: string): number {
  const matches = lowerText.match(new RegExp(`\\b${escapeRegExp(keyword)}\\b`, 'g'));
  return matches?.length || 0;
}

/**
 * Scores every category. Title hits count TITLE_WEIGHT times so the headline
 * subject beats incidental words in the body (a hotel story that also mentions
 * its restaurant, bar and wine list is still a hotel story).
 */
export function inferCategory(text: string, title = ''): string {
  const lowerBody = (text || '').toLowerCase();
  const lowerTitle = (title || '').toLowerCase();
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
  'United States': [
    'united states', 'u.s.', 'usa', 'new york', 'los angeles', 'las vegas', 'san francisco', 'san diego', 'seattle',
    'miami', 'florida', 'california', 'hawaii', 'alaska', 'texas', 'chicago', 'orlando', 'boston', 'washington dc',
    'new orleans', 'nashville', 'galveston', 'fort lauderdale', 'port canaveral'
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
  Norway: ['norway', 'oslo', 'bergen']
};

/**
 * Phrases that look like a place but are not a country signal. They are matched
 * first (longest wins) so their words cannot be counted for a country.
 */
const NEUTRAL_PHRASES: string[] = ['indian ocean', 'pacific ocean', 'atlantic ocean', 'turkey sandwich'];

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
 * - Whole-word matches only ("Indian Ocean" is not India).
 * - Cities and demonyms count (Sydney -> Australia).
 * - Title mentions are worth TITLE_WEIGHT body mentions.
 * - Returns 'Global' when the best score is below MIN_COUNTRY_SCORE or when two
 *   countries tie for the best score.
 */
export function inferCountry(text: string, title = ''): string {
  const bodyCounts = countCountryMentions(text);
  const titleCounts = countCountryMentions(title);
  const totals = new Map<string, number>(bodyCounts);
  for (const [country, count] of titleCounts) {
    totals.set(country, (totals.get(country) || 0) + count * TITLE_WEIGHT);
  }

  const ranked = Array.from(totals.entries()).sort((a, b) => b[1] - a[1]);
  const [best, runnerUp] = ranked;
  if (!best || best[1] < MIN_COUNTRY_SCORE) return 'Global';
  if (runnerUp && runnerUp[1] === best[1]) return 'Global';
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
 * demonyms, airlines, brands) are left out. Used to decide which
 * /destinations/<place>-<country> pages exist.
 */
const NON_PLACE_ALIASES = new Set([
  'australia', 'new zealand', 'japan', 'japanese', 'thailand', 'thai', 'indonesia', 'indonesian',
  'fiji', 'fijian', 'united states', 'u.s.', 'usa', 'canada', 'canadian', 'united kingdom', 'uk',
  'britain', 'british', 'france', 'french', 'italy', 'italian', 'spain', 'spanish', 'greece', 'greek',
  'portugal', 'portuguese', 'germany', 'german', 'switzerland', 'swiss', 'netherlands', 'dutch',
  'ireland', 'irish', 'croatia', 'croatian', 'turkey', 'turkiye', 'türkiye', 'turkish', 'singapore',
  'singaporean', 'china', 'chinese', 'india', 'indian', 'vietnam', 'vietnamese', 'cambodia', 'cambodian',
  'malaysia', 'malaysian', 'philippines', 'filipino', 'south korea', 'korean', 'taiwan', 'taiwanese',
  'sri lanka', 'sri lankan', 'maldives', 'maldivian', 'united arab emirates', 'uae', 'emirati',
  'saudi arabia', 'saudi', 'qatar', 'qatari', 'mexico', 'mexican', 'brazil', 'brazilian', 'south africa',
  'south african', 'egypt', 'egyptian', 'morocco', 'moroccan', 'iceland', 'icelandic', 'norway',
  'lufthansa', 'tgv'
]);

export function getCountryPlaces(): Record<string, string[]> {
  const places: Record<string, string[]> = {};
  for (const [country, aliases] of Object.entries(COUNTRY_ALIASES)) {
    places[country] = aliases.filter((alias) => !NON_PLACE_ALIASES.has(alias));
  }
  return places;
}
