import type { StoryPipelineRun } from '@/src/services/supabaseStoryStore';

export const DAILY_PUBLISHING_TARGET = 5;
const SYDNEY_TIME_ZONE = 'Australia/Sydney';

export type PublishingHealthStatus = 'on_target' | 'in_progress' | 'at_risk' | 'behind' | 'unavailable';
export type PipelineRunOutcome = 'success' | 'partial' | 'failed';

export type RejectReasonSample = {
  status: string;
  reason: string;
  title: string;
};

export type LatestPipelineRunSummary = {
  started_at: string;
  finished_at?: string | null;
  success: boolean;
  outcome: PipelineRunOutcome;
  feeds_checked: number;
  candidates_found: number;
  summary: {
    target: number;
    outcome: PipelineRunOutcome;
    published: number;
    rejected: number;
    drafts: number;
    duplicates: number;
    failed: number;
    reviewedCandidates: number;
  };
  feedFailures: {
    count: number;
    reasons: string[];
  };
  /** Non-sensitive tally of processed[].reason for rejected items. */
  rejectReasonCounts: Record<string, number>;
  /** Up to 10 compact samples: status + reason + title only (no bodies/URLs). */
  rejectSamples: RejectReasonSample[];
};

export type PublishingHealth = {
  status: PublishingHealthStatus;
  date: string;
  dailyTarget: number;
  publishedStories: number;
  completedRuns: number;
  partialRuns: number;
  failedRuns: number;
  lastRunAt: string | null;
  latestRun: LatestPipelineRunSummary | null;
};

function localDateKey(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: SYDNEY_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
}

function localHour(date: Date): number {
  return Number(new Intl.DateTimeFormat('en-AU', {
    timeZone: SYDNEY_TIME_ZONE,
    hour: '2-digit',
    hourCycle: 'h23'
  }).format(date));
}

function publishedCount(summary: Record<string, unknown>): number {
  const value = summary.published;
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function numberField(summary: Record<string, unknown>, key: string): number {
  const value = summary[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function isPipelineRunOutcome(value: unknown): value is PipelineRunOutcome {
  return value === 'success' || value === 'partial' || value === 'failed';
}

/**
 * Classifies a pipeline run into 'success', 'partial', or 'failed'.
 * - 'success': met the target with zero uncaught failures.
 * - 'partial': produced at least 1 story/draft, but fell short of target or had failures.
 * - 'failed': produced 0 stories/drafts.
 */
export function computePipelineRunOutcome(input: {
  mode?: string;
  published?: number;
  drafts?: number;
  failed?: number;
  target?: number;
}): PipelineRunOutcome {
  const mode = input.mode === 'draft' ? 'draft' : 'publish';
  const produced = mode === 'draft'
    ? (typeof input.drafts === 'number' && Number.isFinite(input.drafts) ? input.drafts : 0)
    : (typeof input.published === 'number' && Number.isFinite(input.published) ? input.published : 0);
  const failed = typeof input.failed === 'number' && Number.isFinite(input.failed) ? input.failed : 0;
  const target = typeof input.target === 'number' && Number.isFinite(input.target) && input.target > 0
    ? input.target
    : DAILY_PUBLISHING_TARGET;

  if (produced <= 0) {
    return 'failed';
  }
  if (produced >= target && failed === 0) {
    return 'success';
  }
  return 'partial';
}

/**
 * Classifies a stored StoryPipelineRun row, safely handling both new rows
 * (which carry summary.outcome & summary.target) and legacy rows where
 * success was falsely recorded as true on 0-publish or partial runs.
 */
export function classifyPipelineRunOutcome(
  run: Pick<StoryPipelineRun, 'mode' | 'success' | 'summary'>
): PipelineRunOutcome {
  const summary = (run.summary || {}) as Record<string, unknown>;
  if (isPipelineRunOutcome(summary.outcome)) {
    return summary.outcome;
  }

  const target = numberField(summary, 'target') > 0
    ? numberField(summary, 'target')
    : DAILY_PUBLISHING_TARGET;
  const outcome = computePipelineRunOutcome({
    mode: run.mode,
    published: numberField(summary, 'published'),
    drafts: numberField(summary, 'drafts'),
    failed: numberField(summary, 'failed'),
    target
  });

  if (outcome === 'success' && !run.success) {
    return 'partial';
  }
  return outcome;
}

function compactFeedFailures(feedFailures: unknown[]): LatestPipelineRunSummary['feedFailures'] {
  const reasons: string[] = [];

  for (const failure of feedFailures || []) {
    if (!failure || typeof failure !== 'object') continue;
    const record = failure as Record<string, unknown>;
    const feedUrl = typeof record.feedUrl === 'string' ? record.feedUrl : '';
    const error = typeof record.error === 'string' ? record.error : 'unknown error';
    const host = (() => {
      try {
        return feedUrl ? new URL(feedUrl).host : '';
      } catch {
        return '';
      }
    })();
    const reason = host ? `${host}: ${error}` : error;
    if (reason && !reasons.includes(reason)) {
      reasons.push(reason);
    }
    if (reasons.length >= 5) break;
  }

  return {
    count: Array.isArray(feedFailures) ? feedFailures.length : 0,
    reasons
  };
}

function compactRejectDiagnostics(processed: unknown[]): {
  rejectReasonCounts: Record<string, number>;
  rejectSamples: RejectReasonSample[];
} {
  const rejectReasonCounts: Record<string, number> = {};
  const rejectSamples: RejectReasonSample[] = [];

  for (const item of processed || []) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const status = typeof record.status === 'string' ? record.status : '';
    if (status !== 'rejected' && status !== 'stopped') continue;

    const reason = typeof record.reason === 'string' && record.reason.trim()
      ? record.reason.trim()
      : 'unknown';
    rejectReasonCounts[reason] = (rejectReasonCounts[reason] || 0) + 1;

    if (rejectSamples.length < 10) {
      const title = typeof record.title === 'string' ? record.title.trim().slice(0, 120) : '';
      rejectSamples.push({ status, reason, title });
    }
  }

  return { rejectReasonCounts, rejectSamples };
}

export function summariseLatestPipelineRun(
  run: StoryPipelineRun | null | undefined
): LatestPipelineRunSummary | null {
  if (!run) {
    return null;
  }

  const summary = (run.summary || {}) as Record<string, unknown>;
  const target = numberField(summary, 'target') > 0
    ? numberField(summary, 'target')
    : DAILY_PUBLISHING_TARGET;
  const outcome = classifyPipelineRunOutcome(run);
  const rejectDiagnostics = compactRejectDiagnostics(Array.isArray(run.processed) ? run.processed : []);

  return {
    started_at: run.started_at,
    finished_at: run.finished_at ?? null,
    success: outcome === 'success',
    outcome,
    feeds_checked: run.feeds_checked,
    candidates_found: run.candidates_found,
    summary: {
      target,
      outcome,
      published: numberField(summary, 'published'),
      rejected: numberField(summary, 'rejected'),
      drafts: numberField(summary, 'drafts'),
      duplicates: numberField(summary, 'duplicates'),
      failed: numberField(summary, 'failed'),
      reviewedCandidates: numberField(summary, 'reviewedCandidates')
    },
    feedFailures: compactFeedFailures(Array.isArray(run.feed_failures) ? run.feed_failures : []),
    rejectReasonCounts: rejectDiagnostics.rejectReasonCounts,
    rejectSamples: rejectDiagnostics.rejectSamples
  };
}

export function getPublishingHealth(
  runs: StoryPipelineRun[],
  now: Date = new Date()
): PublishingHealth {
  const date = localDateKey(now);
  const todaysRuns = runs.filter((run) => localDateKey(new Date(run.started_at)) === date);
  const publishedStories = todaysRuns.reduce((total, run) => total + publishedCount(run.summary), 0);
  const todaysOutcomes = todaysRuns.map((run) => classifyPipelineRunOutcome(run));
  const completedRuns = todaysOutcomes.filter((outcome) => outcome === 'success').length;
  const partialRuns = todaysOutcomes.filter((outcome) => outcome === 'partial').length;
  const failedRuns = todaysOutcomes.filter((outcome) => outcome === 'failed').length;
  const lastRunAt = todaysRuns[0]?.started_at || null;

  let status: PublishingHealthStatus = 'in_progress';
  if (publishedStories >= DAILY_PUBLISHING_TARGET) {
    status = 'on_target';
  } else if (localHour(now) >= 23) {
    status = 'behind';
  } else if (failedRuns > 0 || partialRuns > 0) {
    status = 'at_risk';
  }

  return {
    status,
    date,
    dailyTarget: DAILY_PUBLISHING_TARGET,
    publishedStories,
    completedRuns,
    partialRuns,
    failedRuns,
    lastRunAt,
    // Prefer the absolute latest stored run (may be prior Sydney day) for ops diagnosis.
    latestRun: summariseLatestPipelineRun(runs[0] || null)
  };
}
