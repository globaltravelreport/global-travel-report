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
 * Starts a replacement as soon as a candidate finishes, without waiting for the
 * rest of its wave. Concurrency, daily limits and diversity checks remain bounded.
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
  let stoppedForTime = false;
  const maxConcurrency = Math.max(1, concurrency);

  type Settled =
    | { ok: true; source: T; item: WaveProcessedItem }
    | { ok: false; source: T; error: string };
  type ActiveTask = {
    placeholder: Story;
    promise: Promise<{ task: ActiveTask; entry: Settled }>;
    done?: Settled;
  };
  const active: ActiveTask[] = [];

  while (true) {
    while (
      active.length < maxConcurrency &&
      producedCount + active.length < targetCount &&
      cursor < candidates.length &&
      !stoppedForTime
    ) {
      if (now() + minTimeForAiRewriteMs > deadline) {
        stoppedForTime = true;
        break;
      }

      const candidate = candidates[cursor++];
      const nowDate = new Date(now());
      const preCheck = checkStoryDiversity(
        candidate,
        [...recentStories, ...active.map((task) => task.placeholder)],
        nowDate
      );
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

      const placeholder: Story = {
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
      };

      const task = { placeholder } as ActiveTask;
      let started: Promise<WaveProcessedItem>;
      try {
        started = processOne(candidate, recentStories, deadline);
      } catch (error) {
        started = Promise.reject(error);
      }
      task.promise = Promise.resolve(started).then(
        (item): { task: ActiveTask; entry: Settled } => {
          const entry: Settled = { ok: true, source: candidate, item };
          task.done = entry;
          return { task, entry };
        },
        (error): { task: ActiveTask; entry: Settled } => {
          const entry: Settled = {
            ok: false,
            source: candidate,
            error: error instanceof Error ? error.message : String(error)
          };
          task.done = entry;
          return { task, entry };
        }
      );
      active.push(task);
    }

    if (active.length === 0) {
      break;
    }

    await Promise.race(active.map((task) => task.promise));
    const completed = active
      .filter((task) => task.done)
      .map((task) => ({ task, entry: task.done as Settled }));

    for (const { task, entry } of completed) {
      active.splice(active.indexOf(task), 1);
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
            title: item.story.title || entry.source.title,
            sourceUrl: item.sourceUrl || entry.source.sourceUrl,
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
          processed.push({ ...item, status: finalStatus });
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

  if (stoppedForTime && producedCount < targetCount) {
    processed.push({
      status: 'stopped',
      reason: 'time-budget-exhausted',
      message: 'Stopped before the next candidate wave so the Vercel function could finish cleanly.'
    });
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
