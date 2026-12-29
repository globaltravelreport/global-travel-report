/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';
import { runCandidateWaves } from '@/src/utils/publisherWaves';
import { computePipelineRunOutcome } from '@/src/utils/publishingHealth';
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
    processedAt: '2026-12-24T00:15:00.000Z',
    category: candidate.category,
    country: candidate.country,
    sourceUrl: candidate.sourceUrl,
    wordCount: paragraphs.join(' ').split(/\s+/).length
  };
}

describe('dailyAutoPublisher timeout & reporting fixes', () => {
  it('enforces 300-440 word guidance, Australian-angle guardrails, and zero-filler gates in buildRewritePrompt', () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), 'automation', 'dailyAutoPublisher.mjs'),
      'utf8'
    );
    expect(source).toContain('write 300 to 440 words across 4 to 6 substantial paragraphs (never fewer than 240 words');
    expect(source).toContain('Australian angle:');
    expect(source).toContain("Never include any 'Editorial note'");
    expect(source).toContain("process.env.MAX_STORIES_PER_DAY || '3'");
    expect(source).toContain("validation-failed:fallback-not-publishable");
    expect(source).toContain("validation-failed:too-few-words");
    expect(source).toContain("result.success = result.outcome === 'success';");
    // Ensure Unsplash lookup happens AFTER pre-image buildStory validation
    const preImageIdx = source.indexOf('const preImageBuilt = buildStory(enrichedSource, rewrite, null);');
    const findImageIdx = source.indexOf('const image = await findImage(rewrite.imageQuery, rewrite);');
    expect(preImageIdx).toBeGreaterThan(-1);
    expect(findImageIdx).toBeGreaterThan(preImageIdx);
  });

  it('publishes 5/5 stories cleanly in bounded parallel waves under realistic llama-3.3-70b latency (9.5s/story)', async () => {
    const categories = ['Airlines', 'Cruise', 'Accommodation', 'Tours', 'Destinations', 'Rail', 'Travel News', 'Luxury'];
    const candidates = categories.map((cat, idx) => makeCandidate(idx + 1, cat));
    const recentStories: Story[] = [];
    const persisted: Story[] = [];

    // Virtual clock starting at t=3000ms (after ~3s RSS fetch), deadline at 55000ms.
    let virtualNow = 3000;
    const deadline = 55000;
    let activeInWave = 0;
    let maxConcurrent = 0;

    const result = await runCandidateWaves({
      candidates,
      recentStories,
      targetCount: 5,
      concurrency: 3,
      deadline,
      minTimeForAiRewriteMs: 10000,
      mode: 'publish',
      now: () => virtualNow,
      processOne: async (source) => {
        activeInWave++;
        maxConcurrent = Math.max(maxConcurrent, activeInWave);
        await Promise.resolve();
        activeInWave--;
        if (activeInWave === 0) {
          // Each parallel wave takes ~9.5s wall-clock (not 3 * 9.5s!).
          virtualNow += 9500;
        }
        if (source.id === 'cand-1' || source.id === 'cand-2') {
          return {
            status: 'rejected',
            title: source.title,
            sourceUrl: source.sourceUrl,
            sourceWordCount: 180,
            reason: 'validation-failed:too-few-words'
          };
        }
        return {
          status: 'ready',
          story: makeReadyStory(source),
          sourceUrl: source.sourceUrl,
          sourceWordCount: 180
        };
      },
      persistStory: async (story) => {
        persisted.push(story);
      }
    });

    // 3 waves * 9.5s + 3s RSS = 31.5s total (< 55s budget, vs >65s sequentially!)
    expect(virtualNow).toBeLessThan(deadline);
    expect(maxConcurrent).toBeLessThanOrEqual(3);
    expect(persisted).toHaveLength(5);
    expect(result.summary.published).toBe(5);
    expect(result.summary.rejected).toBe(2);
    expect(result.summary.outcome).toBe('success');
    expect(computePipelineRunOutcome({ mode: 'publish', ...result.summary })).toBe('success');
  });

  it('stops cleanly before time budget is exhausted and reports partial (3/5) instead of success', async () => {
    const categories = ['Airlines', 'Cruise', 'Accommodation', 'Tours', 'Destinations', 'Rail'];
    const candidates = categories.map((cat, idx) => makeCandidate(idx + 1, cat));
    const recentStories: Story[] = [];
    const persisted: Story[] = [];

    let virtualNow = 35000; // Only 20s left before 55s deadline -> room for 1 wave of 3
    const deadline = 55000;
    let active = 0;

    const result = await runCandidateWaves({
      candidates,
      recentStories,
      targetCount: 5,
      concurrency: 3,
      deadline,
      minTimeForAiRewriteMs: 10000,
      mode: 'publish',
      now: () => virtualNow,
      processOne: async (source) => {
        active++;
        await Promise.resolve();
        active--;
        if (active === 0) virtualNow += 12000; // Now 47000ms -> 8s left < 10s minTime
        return {
          status: 'ready',
          story: makeReadyStory(source),
          sourceUrl: source.sourceUrl,
          sourceWordCount: 180
        };
      },
      persistStory: async (story) => {
        persisted.push(story);
      }
    });

    expect(persisted).toHaveLength(3);
    expect(result.summary.published).toBe(3);
    expect(result.summary.outcome).toBe('partial');
    expect(result.processed.some((p) => p.status === 'stopped' && p.reason === 'time-budget-exhausted')).toBe(true);
    // Remaining 3 candidates were NOT wastefully enriched/processed after budget ran out
    expect(result.summary.reviewedCandidates).toBe(3);
  });

  it('reports failed (never success) when 0 stories publish', async () => {
    const candidates = [makeCandidate(1, 'Airlines'), makeCandidate(2, 'Cruise')];
    const result = await runCandidateWaves({
      candidates,
      recentStories: [],
      targetCount: 5,
      concurrency: 3,
      deadline: Date.now() + 55000,
      minTimeForAiRewriteMs: 10000,
      mode: 'publish',
      processOne: async (source) => ({
        status: 'rejected',
        title: source.title,
        sourceUrl: source.sourceUrl,
        sourceWordCount: 180,
        reason: 'ai-rewrite-failed: provider error'
      }),
      persistStory: async () => {}
    });

    expect(result.summary.published).toBe(0);
    expect(result.summary.outcome).toBe('failed');
  });

  it('prevents over-publishing and preserves category diversity across waves', async () => {
    const candidates = [
      makeCandidate(1, 'Cruise', 'Royal Caribbean unveils Pacific dry dock schedule'),
      makeCandidate(2, 'Cruise', 'Viking adds Mekong river departures for Aussies'),
      makeCandidate(3, 'Cruise', 'Cunard expands Tasmanian coastal voyages'), // 3rd Cruise -> category-daily-limit!
      makeCandidate(4, 'Airlines', 'Qantas adds Brisbane to Tokyo winter seats'),
      makeCandidate(5, 'Accommodation', 'Monarto Safari Resort launches summer packages'),
      makeCandidate(6, 'Tours', 'Wendy Wu announces Japan cherry blossom itineraries'),
      makeCandidate(7, 'Destinations', 'New Zealand alpine rail resumes full service')
    ];
    const persisted: Story[] = [];

    const result = await runCandidateWaves({
      candidates,
      recentStories: [],
      targetCount: 5,
      concurrency: 3,
      deadline: Date.now() + 55000,
      minTimeForAiRewriteMs: 10000,
      mode: 'publish',
      processOne: async (source) => ({
        status: 'ready',
        story: makeReadyStory(source),
        sourceUrl: source.sourceUrl,
        sourceWordCount: 180
      }),
      persistStory: async (story) => {
        persisted.push(story);
      }
    });

    expect(persisted).toHaveLength(5);
    expect(persisted.filter((s) => s.category === 'Cruise')).toHaveLength(2);
    expect(result.processed.some((p) => p.status === 'rejected' && p.reason === 'category-daily-limit')).toBe(true);
    expect(result.summary.outcome).toBe('success');
  });
});
