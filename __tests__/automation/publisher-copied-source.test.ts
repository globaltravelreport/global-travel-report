/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import ts from 'typescript';
import { hasIncompleteListicle, isNonTravelMilitaryStory } from '../../src/utils/publisherQuality';

const file = fs.readFileSync(path.join(process.cwd(), 'automation', 'dailyAutoPublisher.mjs'), 'utf8');

function extract(name: string): string {
  const sf = ts.createSourceFile('dailyAutoPublisher.mjs', file, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  for (const node of sf.statements) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) {
      return node.getText(sf);
    }
  }
  throw new Error('Missing function ' + name);
}

const copied = 'Royal Caribbean cancelled the beach club passes after a pricing error.';
const source = {
  title: 'Cruise line withdraws discounted beach passes',
  sourceUrl: 'https://example.com/cruise',
  category: 'Cruise',
  content: copied + ' ' + Array.from({ length: 150 }, (_, i) => 'sourceword' + i).join(' '),
};
const original = Array.from({ length: 4 }, (_, p) =>
  Array.from({ length: 75 }, (_, i) => 'original' + p + 'word' + i).join(' ') + '.'
);

function response(paragraphs: string[]) {
  return {
    content: JSON.stringify({
      status: 'accepted',
      title: 'Royal Caribbean withdraws beach club passes sold during promotion',
      excerpt: 'Royal Caribbean has withdrawn beach club passes that customers bought during a discounted promotion.',
      paragraphs,
      category: 'Cruise',
      country: 'Global',
      tags: ['cruise'],
    }),
  };
}

function load(generateStoryContent: jest.Mock) {
  const context: any = {
    console: { warn: jest.fn(), log: jest.fn(), error: jest.fn() },
    Date, crypto, generateStoryContent,
    MAX_PIPELINE_RUNTIME_MS: 55000,
    MIN_SOURCE_WORDS: 120,
    MIN_REWRITTEN_WORDS: 180,
    MAX_AI_REWRITE_ATTEMPTS: 2,
    MIN_TIME_FOR_AI_REWRITE_MS: 10000,
    ALLOWED_CATEGORIES: ['Cruise', 'Travel News'],
    extractJson: JSON.parse,
    findGenericAiPhrases: () => [],
    isThinOrFormulaCopy: () => null,
    hasEditorialNoteOrSourceReference: () => false,
    isFormulaFallbackTitle: () => false,
    hasIncompleteListicle, isNonTravelMilitaryStory,
    inferCategory: () => 'Cruise',
    inferCountry: () => 'Global',
    buildFallbackTitle: (s: string) => s,
    normaliseCategory: (s: string) => s,
    extractTags: () => ['cruise'],
  };
  vm.createContext(context);
  const names = ['stripHtml', 'wordCount', 'truncate', 'slugify', 'hash', 'normaliseForComparison',
    'hasCopiedSentence', 'splitSentences', 'buildRewritePrompt', 'rewriteSource', 'buildStory'];
  vm.runInContext(names.map(extract).join('\n') + '\nhasUnsupportedNumbers = () => false;', context);
  return context;
}

describe('publisher copied-source retry', () => {
  it('instructs the model to paraphrase and retries a copied sentence', async () => {
    const generate = jest.fn()
      .mockResolvedValueOnce(response([copied, ...original.slice(1)]))
      .mockResolvedValueOnce(response(original));
    const ctx = load(generate);
    const result = await ctx.rewriteSource(source);
    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate.mock.calls[0][0]).toContain('Write every sentence in your own words.');
    expect(generate.mock.calls[1][0]).toContain('You copied a sentence');
    expect(result.status).toBe('accepted');
    expect(ctx.buildStory(source, result, null).story).not.toBeNull();
  });

  it('still rejects copied text when the retry also copies the source', async () => {
    const generate = jest.fn().mockResolvedValue(response([copied, ...original.slice(1)]));
    const ctx = load(generate);
    const result = await ctx.rewriteSource(source);
    expect(generate).toHaveBeenCalledTimes(2);
    expect(ctx.buildStory(source, result, null).validationError).toBe('validation-failed:copied-source-sentence');
  });

  it('does not retry original text', async () => {
    const generate = jest.fn().mockResolvedValue(response(original));
    const ctx = load(generate);
    const result = await ctx.rewriteSource(source);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(ctx.buildStory(source, result, null).story).not.toBeNull();
  });

  it('does not start a retry after the time budget is exhausted', async () => {
    const generate = jest.fn();
    const ctx = load(generate);
    const result = await ctx.rewriteSource(source, Date.now() + 1000);
    expect(generate).not.toHaveBeenCalled();
    expect(result.status).toBe('rejected');
  });

  it('rejects a military-only source before requesting an AI rewrite', async () => {
    const generate = jest.fn();
    const ctx = load(generate);
    const military = {"slug": "a-10-warthog-s-30mm-cannon-fires-3-900-rounds-25fcc762", "title": "A-10 Warthog's 30mm Cannon Fires 3,900 Rounds", "excerpt": "The A-10 Warthog's cannon fires 3,900 rounds per minute, making it effective", "content": "The Fairchild Republic A-10 Thunderbolt II, also known as the Warthog, is a formidable aircraft with a unique feature: its 30mm cannon. This nose-mounted weapon, the General Electric GAU-8/A Avenger, is a hydraulically driven, seven-barrel rotary cannon that fires 3,900 rounds per minute.\n\nThe design of the A-10 was centered around this powerful cannon, with the entire jet shaped to accommodate its capabilities. The cannon's firing mechanism is distinct from most other systems, relying on hydraulic power rather than gas pressure or recoil from fired cartridges to cycle.\n\nThe A-10's cannon is capable of generating an average recoil force of 10,000 pounds-force, which is more than the maximum thrust of one of the aircraft's two GE TF34 turbofan engines. To mitigate this force, engineers mounted the gun system slightly left of the fuselage centerline, allowing the aircraft to maintain its crosshairs aligned with the jet's centerline.\n\nDespite attempts to retire the A-10, the aircraft is slated to remain in active service through at least 2030. Its long loiter endurance and low-speed stability make it an effective platform for combat operations, particularly when paired with inexpensive, laser-guided 70 mm rockets. The A-10's cannon has proven to be a valuable asset in modern asymmetric conflicts, where it can be used to destroy small drone targets with a single burst.\n\nThe cost-effectiveness of the A-10's cannon is a significant advantage in these conflicts. Firing a short burst of 30-mm shells costs only a few thousand dollars, whereas an AIM-9X Sidewinder missile can cost around $450,000. This makes the A-10 an attractive option for taking out cheap, one-way attack drones, which can cost less than $50,000.\n\nThe A-10's slow flight speed also makes it well-suited for gun runs, allowing pilots to comfortably sit behind a drone and take it out with a single burst. As the aircraft continues to prove its value in combat operations, it is likely to remain a vital part of the US Air Force's arsenal for years to come.", "category": "Air Travel"};
    const result = await ctx.rewriteSource({ ...source, title: military.title, content: military.content });
    expect(result).toEqual({ status: 'rejected', reason: 'non-travel-military-story' });
    expect(generate).not.toHaveBeenCalled();
    const built = ctx.buildStory(source, { ...military, paragraphs: military.content.split('\n\n') }, null);
    expect(built.story).toBeNull();
    expect(built.validationError).toBe('validation-failed:non-travel-military-story');
  });

  it('retries a rewrite whose numbered headline omits items', async () => {
    const list = {"slug": "7-coolest-us-neighborhoods-to-visit-in-2027-ea945832", "title": "7 Coolest US Neighborhoods to Visit in 2027", "excerpt": "Discover the 7 coolest US neighborhoods to visit in 2027, featuring newly opened waterfront parks and chef-driven market halls", "content": "When planning a US city break, many travellers stick to familiar areas, but in 2027, some of the coolest neighborhoods are worth exploring. Instead of visiting the usual tourist spots, consider heading to one of the 7 distinct US districts that are experiencing a breakout moment.\n\nOne such neighborhood is the Platinum Triangle in Anaheim, California. For years, visiting Anaheim meant theme parks, but with the opening of OCVIBE, a 100-acre walkable entertainment district, travellers can enjoy live music, cocktails, and chef-driven dining without buying a theme park pass.\n\nThe Platinum Triangle is home to the Katella Commons Market Hall, a massive food hall with 21 distinct kitchens and 6 bar and lounge concepts. The area is also set to feature a 5,000-capacity concert hall, designed by Populous, which will host mid-sized music events.\n\nAnother neighborhood worth visiting is Mott Haven and the Lower Concourse Waterfront in the Bronx, New York. This area is often overlooked by travellers, but with the opening of the Hip Hop Museum, it's set to become a cultural hub. The museum will be located in Bronx Point, along the Harlem River, and will provide a unique insight into the history of hip-hop.\n\nThese neighborhoods, along with five others, are set to become the coolest places to visit in the US in 2027. With their unique blend of culture, entertainment, and dining options, they're sure to appeal to travellers looking for a new experience. Whether you're interested in music, food, or history, there's something for everyone in these up-and-coming neighborhoods.\n\nWhen planning your trip, be sure to research each neighborhood thoroughly to make the most of your visit. With new openings and events happening throughout the year, it's essential to stay up-to-date with the latest information to ensure you don't miss out on any of the action.", "category": "Destinations"};
    const bad = JSON.parse(response(list.content.split('\n\n')).content);
    bad.title = list.title;
    bad.excerpt = list.excerpt;
    const generate = jest.fn()
      .mockResolvedValueOnce({ content: JSON.stringify(bad) })
      .mockResolvedValueOnce(response(original));
    const ctx = load(generate);
    const result = await ctx.rewriteSource(source);
    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate.mock.calls[1][0]).toContain('incomplete-listicle');
    expect(ctx.buildStory(source, result, null).story).not.toBeNull();
    const blocked = ctx.buildStory(source, { ...list, paragraphs: list.content.split('\n\n') }, null);
    expect(blocked.story).toBeNull();
    expect(blocked.validationError).toBe('validation-failed:incomplete-listicle');
  });
});
