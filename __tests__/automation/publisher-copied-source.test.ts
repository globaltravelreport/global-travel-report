/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import ts from 'typescript';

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
});
