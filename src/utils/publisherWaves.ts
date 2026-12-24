import { checkStoryDiversity } from '@/src/utils/storyDiversity';
import { computePipelineRunOutcome, type PipelineRunOutcome } from '@/src/utils/publishingHealth';
import type { Story } from '@/types/Story';

export interface WaveCandidate {
  id?: string;
  title: string;
  content: string;
  sourceUrl: string;
  category: string;
  country?: string;
  [key: string]: unknown;
}

export interface WaveProcessedItem {
  status: 'ready' | 'published' | 'draft' | 'duplicate' | 'rejected' | 'failed' | 'stopped';
  title?: string;
  sourceUrl?: string;
  sourceWordCount?: number;
  reason?: string;
  error?: string;
  message?: string;
  story?: Story;
}

export interface WaveSummary {
  target: number;
  outcome: PipelineRunOutcome;
  drafts: number;
  published: number;
  duplicates: number;
  rejected: number;
  failed: number;
  eligibleCandidates: number;
  reviewedCandidates: number;
}

export interface RunCandidateWavesOptions<T extends WaveCandidate = WaveCandidate> {
  candidates: T[];
  recentStories: Story[];
  targetCount: number;
  concurrency: number;
  deadline: number;
  minTimeForAiRewriteMs: number;
  minSourceWords?: number;
  mode: 'publish' | 'draft';
  processOne: (source: T, recentStories: Story[], deadline: number) => Promise<WaveProcessedItem>;
  persistStory?: (story: Story) => Promise<void>;
  now?: () => number;
}

function countWords(value = ''): number {
  return String(value).trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Processes candidates in bounded parallel waves so multi-story runs finish well
 * within Vercel's 60s Hobby limit without over-publishing or breaking diversity.
 */
export async function runCandidateWaves<T extends WaveCandidate = WaveCandidate>({
  candidates,
  recentStories,
  targetCount,
  concurrency,
  deadline,
  minTimeForAiRewriteMs,
  minSourceWords = 120,
  mode,
  processOne,
  persistStory,
  now = () => Date.now()
}: RunCandidateWavesOptions<T>): Promise<{ processed: WaveProcessedItem[]; summary: WaveSummary }> {
  const processed: WaveProcessedItem[] = [];
  const summary: WaveSummary = {
    target: targetCount,
    outcome: 'failed',
    drafts: 0,
    published: 0,
    duplicates: 0,
    rejected: 0,
    failed: 0,
    eligibleCandidates: 0,
    reviewedCandidates: 0
  };
  let producedCount = 0;
  let cursor = 0;
  const maxConcurrency = Math.max(1, concurrency);

  while (producedCount < targetCount && cursor < candidates.length) {
    if (now() + minTimeForAiRewriteMs > deadline) {
      processed.push({
        status: 'stopped',
        reason: 'time-budget-exhausted',
        message: 'Stopped before the next candidate wave so the Vercel function could finish cleanly.'
      });
      break;
    }

    const remainingNeeded = targetCount - producedCount;
    const waveSize = Math.min(maxConcurrency, remainingNeeded);
    const wave: T[] = [];
    const wavePlaceholders: Story[] = [];
    const nowDate = new Date(now());

    while (wave.length < waveSize && cursor < candidates.length) {
      const candidate = candidates[cursor++];
      const preCheck = checkStoryDiversity(candidate, [...recentStories, ...wavePlaceholders], nowDate);
      if (!preCheck.allowed) {
        const sourceWordCount = countWords(candidate.content);
        if (sourceWordCount >= minSourceWords) summary.eligibleCandidates++;
        summary.rejected++;
        summary.reviewedCandidates++;
        processed.push({
          status: 'rejected',
          title: candidate.title,
          sourceUrl: candidate.sourceUrl,
          sourceWordCount,
          reason: preCheck.reason
        });
        continue;
      }

      wave.push(candidate);
      wavePlaceholders.push({
        id: candidate.id || `placeholder-${cursor}`,
        slug: `placeholder-${cursor}`,
        title: candidate.title,
        excerpt: '',
        content: '',
        author: '',
        category: candidate.category,
        country: candidate.country || 'Global',
        tags: [],
        featured: false,
        editorsPick: false,
        publishedAt: nowDate.toISOString(),
        processedAt: nowDate.toISOString()
      });
    }

    if (wave.length === 0) {
      break;
    }

    const waveResults = await Promise.all(
      wave.map(async (source) => {
        try {
          const item = await processOne(source, recentStories, deadline);
          return { ok: true as const, source, item };
        } catch (error) {
          return {
            ok: false as const,
            source,
            error: error instanceof Error ? error.message : String(error)
          };
        }
      })
    );

    for (const entry of waveResults) {
      summary.reviewedCandidates++;

      if (!entry.ok) {
        summary.failed++;
        processed.push({
          status: 'failed',
          title: entry.source.title,
          sourceUrl: entry.source.sourceUrl,
          error: entry.error
        });
        continue;
      }

      const item = entry.item;
      if ((item.sourceWordCount || 0) >= minSourceWords) {
        summary.eligibleCandidates++;
      }

      if (item.story && (item.status === 'ready' || item.status === 'published' || item.status === 'draft')) {
        if (producedCount >= targetCount) {
          continue;
        }

        const finalDiversity = checkStoryDiversity(item.story, recentStories, new Date(now()));
        if (!finalDiversity.allowed) {
          summary.rejected++;
          processed.push({
            status: 'rejected',
            title: item.story.title,
            sourceUrl: item.sourceUrl,
            sourceWordCount: item.sourceWordCount,
            reason: finalDiversity.reason
          });
          continue;
        }

        try {
          if (item.status === 'ready' && persistStory) {
            await persistStory(item.story);
          }
          const finalStatus = mode === 'publish' ? 'published' : 'draft';
          const finalItem: WaveProcessedItem = { ...item, status: finalStatus };
          processed.push(finalItem);
          recentStories.push(item.story);
          producedCount++;
          if (finalStatus === 'published') summary.published++;
          else summary.drafts++;
        } catch (error) {
          summary.failed++;
          processed.push({
            status: 'failed',
            title: item.story.title || entry.source.title,
            sourceUrl: item.sourceUrl || entry.source.sourceUrl,
            error: error instanceof Error ? error.message : String(error)
          });
        }
        continue;
      }

      processed.push(item);
      if (item.status === 'duplicate') summary.duplicates++;
      if (item.status === 'rejected') summary.rejected++;
      if (item.status === 'failed') summary.failed++;
    }
  }

  summary.outcome = computePipelineRunOutcome({
    mode,
    published: summary.published,
    drafts: summary.drafts,
    failed: summary.failed,
    target: targetCount
  });

  return { processed, summary };
}
