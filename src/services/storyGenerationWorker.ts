import { SupabaseStoryStore, StoryGenerationJob } from '@/src/services/supabaseStoryStore';

type RetryMarker = {
  startedAt: string;
  target: number;
  published: number;
  previousSourceUrls: string[];
};

type PublisherResult = {
  success?: boolean;
  outcome?: string;
  mode?: string;
  startedAt?: string;
  summary?: {
    target?: number;
    published?: number;
    failed?: number;
  };
  processed?: Array<{
    status?: string;
    reason?: string;
    sourceUrl?: string;
    story?: { sourceUrl?: string };
  }>;
  partialRetry?: RetryMarker;
};

const MAX_RETRY_AGE_MS = 6 * 60 * 60 * 1000;

function utcDay(timestamp: number): string {
  return new Date(timestamp).toISOString().slice(0, 10);
}

export async function processStoryGenerationJob(job: StoryGenerationJob): Promise<unknown> {
  const previous = job.result && typeof job.result === 'object'
    ? job.result as PublisherResult
    : null;
  const marker = previous?.partialRetry;

  if (marker) {
    const now = Date.now();
    const started = Date.parse(marker.startedAt);
    let skippedRetry = '';

    if (job.attempts !== 2) {
      skippedRetry = 'retry-limit';
    } else if (
      !Number.isFinite(started) ||
      now < started ||
      now - started > MAX_RETRY_AGE_MS ||
      utcDay(started) !== utcDay(now)
    ) {
      skippedRetry = 'retry-expired';
    } else if (
      !Number.isInteger(marker.target) ||
      !Number.isInteger(marker.published) ||
      marker.target < 1 ||
      marker.published < 0 ||
      marker.published >= marker.target ||
      !Array.isArray(marker.previousSourceUrls)
    ) {
      skippedRetry = 'invalid-retry-data';
    } else {
      const latestJobs = await SupabaseStoryStore.getLatestStoryGenerationJobs(20);
      if (!Array.isArray(latestJobs)) {
        throw new Error('Could not check other publishing jobs before retry');
      }
      const anotherJob = latestJobs.some((other) => {
        if (other.id === job.id) return false;
        const created = Date.parse(other.created_at);
        return other.status === 'running' || !Number.isFinite(created) || utcDay(created) === utcDay(now);
      });
      if (anotherJob) skippedRetry = 'another-publishing-job';
    }

    if (skippedRetry) {
      const skipped = { ...previous, partialRetrySkipped: skippedRetry };
      await SupabaseStoryStore.completeStoryGenerationJob(job.id, skipped);
      return skipped;
    }

    const { runDailyAutomation } = await import('@/automation/dailyAutoPublisher.mjs');
    const retryResult = await runDailyAutomation({
      target: marker.target,
      published: marker.published,
      previousSourceUrls: marker.previousSourceUrls
    });
    const saved = { ...retryResult, partialRetry: marker };
    await SupabaseStoryStore.completeStoryGenerationJob(job.id, saved);
    return saved;
  }

  const { runDailyAutomation } = await import('@/automation/dailyAutoPublisher.mjs');
  const result = await runDailyAutomation();
  const run = result as PublisherResult | null;
  const target = run?.summary?.target;
  const published = run?.summary?.published;
  const timedOut = Array.isArray(run?.processed) && run.processed.some((item) =>
    typeof item.reason === 'string' && item.reason.includes('time-budget-exhausted')
  );

  if (
    job.attempts === 1 &&
    run?.mode === 'publish' &&
    run.success === false &&
    timedOut &&
    run.summary?.failed === 0 &&
    typeof run.startedAt === 'string' &&
    Number.isFinite(Date.parse(run.startedAt)) &&
    typeof target === 'number' && Number.isInteger(target) && target > 0 &&
    typeof published === 'number' && Number.isInteger(published) && published >= 0 &&
    published < target &&
    SupabaseStoryStore.isConfigured()
  ) {
    const previousSourceUrls = [...new Set(
      (run.processed || [])
        .filter((item) => !(typeof item.reason === 'string' && item.reason.includes('time-budget-exhausted')))
        .flatMap((item) => [item.sourceUrl, item.story?.sourceUrl])
        .filter((url): url is string => typeof url === 'string' && url.length > 0)
    )];

    const queued = {
      ...run,
      partialRetry: {
        startedAt: run.startedAt,
        target,
        published,
        previousSourceUrls
      }
    };
    await SupabaseStoryStore.queuePartialPublishingRetry(job.id, queued);
    return result;
  }

  await SupabaseStoryStore.completeStoryGenerationJob(job.id, result);
  return result;
}
