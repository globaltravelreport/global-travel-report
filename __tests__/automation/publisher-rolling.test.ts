/**
 * @jest-environment node
 */
import { runCandidateWaves } from '@/src/utils/publisherWaves';
import type { Story } from '@/types/Story';

function makeCandidate(index: number, category = 'Travel News', customTitle?: string) {
  return {
    id: `cand-${index}`,
    title: customTitle || `Distinct travel headline number ${index} covering regional route launch`,
    content: Array.from({ length: 180 }, (_, i) => `fact${index}_${i}`).join(' '),
    sourceUrl: `https://example.com/news/story-${index}`,
    sourceFeedUrl: 'https://example.com/feed',
    sourceName: 'Example Travel',
    originalPublishedAt: '2026-12-24T00:00:00.000Z',
    category,
    country: 'Australia'
  };
}

function makeReadyStory(candidate: ReturnType<typeof makeCandidate>): Story {
  const paragraphs = Array.from({ length: 5 }, (_, p) =>
    `Paragraph ${p + 1} for ${candidate.id} provides concrete travel scheduling context for Australian travellers planning regional flights, hotel stays, and seasonal connections across the network without relying on filler copy or unsupported claims.`
  );
  return {
    id: `rss-${candidate.id}`,
    slug: `story-${candidate.id}`,
    title: candidate.title,
    excerpt: 'Concrete schedule update giving Australian travellers additional nonstop seats and clearer booking windows across regional routes.',
    content: paragraphs.join('\n\n'),
    author: '',
    tags: ['travel news'],
    featured: false,
    editorsPick: false,
    publishedAt: '2026-12-24T00:15:00.000Z',
    processedAt: new Date().toISOString(),
    category: candidate.category,
    country: candidate.country,
    sourceUrl: candidate.sourceUrl,
    wordCount: paragraphs.join(' ').split(/\s+/).length
  };
}

describe('rolling publisher replacements', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });

  it('starts replacements before slower candidates finish and reaches five stories', async () => {
    const categories = ['Airlines', 'Cruise', 'Accommodation', 'Tours', 'Destinations', 'Rail', 'Food', 'Luxury', 'Finance'];
    const candidates = categories.map((cat, i) => makeCandidate(i + 1, cat));
    const startedAt = Date.now();
    const starts: Record<string, number> = {};
    const persisted: Story[] = [];
    let active = 0;
    let maxActive = 0;

    const run = runCandidateWaves({
      candidates,
      recentStories: [],
      targetCount: 5,
      concurrency: 3,
      deadline: startedAt + 55000,
      minTimeForAiRewriteMs: 10000,
      mode: 'publish',
      processOne: async (source) => {
        starts[source.id] = Date.now() - startedAt;
        active++;
        maxActive = Math.max(maxActive, active);
        const index = Number(source.id.split('-')[1]);
        const duration = index === 1 ? 8000 : index === 2 ? 12000 : index === 3 ? 30000 : 10000;
        await new Promise((resolve) => setTimeout(resolve, duration));
        active--;
        if (index <= 2) {
          return { status: 'rejected', title: source.title, sourceUrl: source.sourceUrl, sourceWordCount: 180, reason: 'rejected' };
        }
        return { status: 'ready', story: makeReadyStory(source), sourceUrl: source.sourceUrl, sourceWordCount: 180 };
      },
      persistStory: async (story) => { persisted.push(story); }
    });

    await jest.advanceTimersByTimeAsync(8000);
    expect(starts['cand-4']).toBe(8000);
    expect(persisted).toHaveLength(0);
    await jest.runAllTimersAsync();
    const result = await run;

    expect(result.summary.published).toBe(5);
    expect(persisted).toHaveLength(5);
    expect(new Set(persisted.map((s) => s.id)).size).toBe(5);
    expect(maxActive).toBe(3);
    expect(Date.now() - startedAt).toBe(32000);
  });

  it('continues after a candidate throws and respects the final diversity check', async () => {
    const candidates = [
      makeCandidate(1, 'A', 'First cruise story'),
      makeCandidate(2, 'B', 'Second Carnival sailing'),
      makeCandidate(3, 'C', 'Third Carnival sailing'),
      makeCandidate(4, 'D', 'Fourth cruise story'),
      makeCandidate(5, 'E', 'Fifth cruise story')
    ];
    const persisted: Story[] = [];
    const run = runCandidateWaves({
      candidates,
      recentStories: [],
      targetCount: 2,
      concurrency: 2,
      deadline: Date.now() + 55000,
      minTimeForAiRewriteMs: 10000,
      mode: 'publish',
      processOne: async (source) => {
        if (source.id === 'cand-1') throw new Error('provider failure');
        const story = makeReadyStory(source);
        if (source.id === 'cand-2' || source.id === 'cand-3') story.category = 'Cruise';
        return { status: 'ready', story, sourceUrl: source.sourceUrl, sourceWordCount: 180 };
      },
      persistStory: async (story) => { persisted.push(story); }
    });
    const result = await run;
    expect(result.summary.failed).toBe(1);
    expect(result.summary.published).toBe(2);
    expect(persisted).toHaveLength(2);
    expect(result.processed.some((p) => p.reason === 'recent-topic-duplicate')).toBe(true);
  });
});
