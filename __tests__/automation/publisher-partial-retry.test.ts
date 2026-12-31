/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import ts from 'typescript';
import { runCandidateWaves } from '@/src/utils/publisherWaves';
import type { Story } from '@/types/Story';

const file = fs.readFileSync(path.join(process.cwd(), 'automation/dailyAutoPublisher.mjs'), 'utf8');

function extract(name: string): string {
  const sf = ts.createSourceFile('dailyAutoPublisher.mjs', file, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const node = sf.statements.find((s) => ts.isFunctionDeclaration(s) && s.name?.text === name);
  if (!node) throw new Error('Missing ' + name);
  return node.getText(sf);
}

function existing(id: number): Story {
  const now = new Date().toISOString();
  return {
    id: `rss-existing-${id}`,
    slug: `existing-${id}`,
    title: `Existing article ${id}`,
    excerpt: '',
    content: '',
    author: '',
    category: `Existing ${id}`,
    country: 'Australia',
    tags: [],
    featured: false,
    editorsPick: false,
    publishedAt: now,
    processedAt: now,
    sourceUrl: `https://example.com/existing-${id}`,
  };
}

function setup(count: number) {
  const today = Array.from({ length: count }, (_, i) => existing(i + 1));
  const candidates = [
    { title: 'Existing source', sourceUrl: 'https://example.com/existing-1', category: 'Old' },
    { title: 'Previously rejected', sourceUrl: 'https://example.com/rejected', category: 'Old rejected' },
    { title: 'Qantas adds winter flights', sourceUrl: 'https://example.com/new-1', category: 'Air Travel' },
    { title: 'Viking opens Mekong departures', sourceUrl: 'https://example.com/new-2', category: 'Cruise' },
    { title: 'Japanese railways expand services', sourceUrl: 'https://example.com/new-3', category: 'Tours' },
  ].map((c) => ({ ...c, content: Array(180).fill('travel').join(' ') }));

  const dbStore = {
    isConfigured: () => true,
    getPublishedStories: jest.fn(async () => today),
    recordPipelineRun: jest.fn(),
    saveDraft: jest.fn(),
  };
  const db = {
    // Simulate a stale cached list that does not yet include today's stories.
    getAllStories: jest.fn(async () => []),
    addStory: jest.fn(async (story: Story) => { today.push(story); }),
  };
  const context: any = {
    console: { log: jest.fn(), warn: jest.fn() },
    Date, Map, Set, Number, Error, crypto,
    validateEnvironment: () => {},
    getRuntimeFeedUrls: async () => ['https://example.com/feed'],
    uniqueFeedUrls: (urls: string[]) => urls,
    AUTO_PUBLISH_STORIES: true,
    MAX_STORIES_PER_RUN: 3,
    MAX_PIPELINE_RUNTIME_MS: 55000,
    MAX_CANDIDATES_TO_REVIEW: 12,
    PUBLISHER_CONCURRENCY: 3,
    MIN_TIME_FOR_AI_REWRITE_MS: 10000,
    MIN_SOURCE_WORDS: 120,
    SupabaseStoryStore: dbStore,
    db,
    repairPublishedFallbackStories: async () => 0,
    fetchRssCandidates: async () => ({ candidates, failures: [] }),
    isNonTravelMilitaryStory: () => false,
    normaliseCategory: (c: string) => c,
    runCandidateWaves,
    processCandidate: async (source: any) => ({
      status: 'ready',
      sourceUrl: source.sourceUrl,
      sourceWordCount: 180,
      story: {
        ...existing(10),
        id: 'rss-' + source.sourceUrl,
        slug: source.sourceUrl,
        title: source.title,
        category: source.category,
        sourceUrl: source.sourceUrl,
      },
    }),
  };
  vm.createContext(context);
  vm.runInContext(
    ['slugify', 'hash', 'selectDiverseCandidates', 'runDailyAutomation'].map(extract).join('\n'),
    context
  );
  return { context, db, dbStore };
}

const retry = {
  target: 3,
  published: 2,
  previousSourceUrls: ['https://example.com/rejected'],
};

describe('publisher fills only the remaining daily stories', () => {
  it('publishes one missing story using fresh data and skips previously handled sources', async () => {
    const { context, db, dbStore } = setup(2);
    const result = await context.runDailyAutomation(retry);
    expect(dbStore.getPublishedStories).toHaveBeenCalledWith(expect.objectContaining({ cache: 'none' }));
    expect(db.addStory).toHaveBeenCalledTimes(1);
    expect(db.addStory.mock.calls[0][0].sourceUrl).toContain('/new-');
    expect(result.processed.every((p: any) => p.sourceUrl?.includes('/new-'))).toBe(true);
    expect(result.summary.published).toBe(1);
  });

  it('publishes nothing when the daily target has already been reached', async () => {
    const { context, db } = setup(3);
    const result = await context.runDailyAutomation(retry);
    expect(db.addStory).not.toHaveBeenCalled();
    expect(result.skippedRetry).toBe('daily-target-reached');
  });

  it('uses the larger current count if another story was published meanwhile', async () => {
    const { context, db } = setup(2);
    await context.runDailyAutomation({ ...retry, published: 1 });
    expect(db.addStory).toHaveBeenCalledTimes(1);
  });

  it('fails without publishing if current stories cannot be read', async () => {
    const { context, db, dbStore } = setup(2);
    dbStore.getPublishedStories.mockRejectedValueOnce(new Error('database unavailable'));
    await expect(context.runDailyAutomation(retry)).rejects.toThrow('database unavailable');
    expect(db.addStory).not.toHaveBeenCalled();
  });

  it('leaves the normal daily run at three stories', async () => {
    const { context, db, dbStore } = setup(0);
    await context.runDailyAutomation();
    expect(db.addStory).toHaveBeenCalledTimes(3);
    expect(dbStore.getPublishedStories).not.toHaveBeenCalled();
  });
});
