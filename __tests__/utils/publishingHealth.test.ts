import type { StoryPipelineRun } from '@/src/services/supabaseStoryStore';
import {
  classifyPipelineRunOutcome,
  computePipelineRunOutcome,
  getPublishingHealth
} from '@/src/utils/publishingHealth';

function pipelineRun(overrides: Partial<StoryPipelineRun> = {}): StoryPipelineRun {
  return {
    id: 'run-1',
    mode: 'publish',
    success: true,
    started_at: '2026-06-20T00:00:00.000Z',
    feeds_checked: 4,
    candidates_found: 8,
    summary: { published: 5, target: 5, outcome: 'success' },
    feed_failures: [],
    processed: [],
    created_at: '2026-06-20T00:00:00.000Z',
    ...overrides
  };
}

describe('computePipelineRunOutcome & classifyPipelineRunOutcome', () => {
  it('classifies 0 published as failed (never success)', () => {
    expect(computePipelineRunOutcome({ mode: 'publish', published: 0, failed: 0, target: 5 })).toBe('failed');
    expect(classifyPipelineRunOutcome(pipelineRun({
      success: true, // legacy false-positive row
      summary: { published: 0, rejected: 10, failed: 0 }
    }))).toBe('failed');
  });

  it('classifies partial runs (e.g. 3/5) as partial (never success)', () => {
    expect(computePipelineRunOutcome({ mode: 'publish', published: 3, failed: 0, target: 5 })).toBe('partial');
    expect(classifyPipelineRunOutcome(pipelineRun({
      success: true, // legacy false-positive row (like 24 Dec)
      summary: { published: 3, rejected: 7, failed: 0 }
    }))).toBe('partial');
  });

  it('classifies full target with 0 failures as success', () => {
    expect(computePipelineRunOutcome({ mode: 'publish', published: 5, failed: 0, target: 5 })).toBe('success');
    expect(classifyPipelineRunOutcome(pipelineRun({
      success: true,
      summary: { published: 5, target: 5, outcome: 'success', failed: 0 }
    }))).toBe('success');
  });

  it('classifies target met with uncaught failures as partial', () => {
    expect(computePipelineRunOutcome({ mode: 'publish', published: 5, failed: 1, target: 5 })).toBe('partial');
  });
});

describe('getPublishingHealth', () => {
  const now = new Date('2026-06-20T04:00:00.000Z');

  it('reports on_target after a full 5/5 run in Sydney today', () => {
    const runs = [pipelineRun()];

    expect(getPublishingHealth(runs, now)).toMatchObject({
      status: 'on_target',
      dailyTarget: 5,
      publishedStories: 5,
      completedRuns: 1,
      partialRuns: 0,
      failedRuns: 0,
      latestRun: {
        started_at: '2026-06-20T00:00:00.000Z',
        success: true,
        outcome: 'success',
        feeds_checked: 4,
        candidates_found: 8,
        summary: {
          target: 5,
          outcome: 'success',
          published: 5,
          rejected: 0,
          drafts: 0,
          duplicates: 0,
          failed: 0,
          reviewedCandidates: 0
        },
        feedFailures: { count: 0, reasons: [] },
        rejectReasonCounts: {},
        rejectSamples: []
      }
    });
  });

  it('reports at_risk immediately on a single partial run (3/5) and sets latestRun.success=false', () => {
    const runs = [
      pipelineRun({
        success: true, // even legacy row with false success:true
        summary: { published: 3, rejected: 7, failed: 0, reviewedCandidates: 10 }
      })
    ];

    expect(getPublishingHealth(runs, now)).toMatchObject({
      status: 'at_risk',
      publishedStories: 3,
      completedRuns: 0,
      partialRuns: 1,
      failedRuns: 0,
      latestRun: {
        success: false,
        outcome: 'partial',
        summary: {
          published: 3,
          target: 5,
          outcome: 'partial'
        }
      }
    });
  });

  it('reports at_risk immediately on a single 0-publish run and sets latestRun.success=false', () => {
    const runs = [
      pipelineRun({
        success: true, // even legacy row with false success:true
        summary: { published: 0, rejected: 10, failed: 0, reviewedCandidates: 10 }
      })
    ];

    expect(getPublishingHealth(runs, now)).toMatchObject({
      status: 'at_risk',
      publishedStories: 0,
      completedRuns: 0,
      partialRuns: 0,
      failedRuns: 1,
      latestRun: {
        success: false,
        outcome: 'failed'
      }
    });
  });

  it('exposes compact feed failure reasons on latestRun', () => {
    const runs = [
      pipelineRun({
        success: false,
        feed_failures: [
          { feedUrl: 'https://www.travelweekly.com/rss', error: 'Status code 404' },
          { feedUrl: 'https://www.timeout.com/travel/rss', error: 'Status code 404' }
        ],
        summary: { published: 0, rejected: 2, drafts: 0, duplicates: 0, failed: 0, reviewedCandidates: 2 },
        candidates_found: 0
      })
    ];

    expect(getPublishingHealth(runs, now).latestRun).toMatchObject({
      success: false,
      outcome: 'failed',
      candidates_found: 0,
      feedFailures: {
        count: 2,
        reasons: [
          'www.travelweekly.com: Status code 404',
          'www.timeout.com: Status code 404'
        ]
      },
      summary: { published: 0, rejected: 2, reviewedCandidates: 2 }
    });
  });

  it('exposes rejectReasonCounts and title/reason samples from processed (including stopped)', () => {
    const runs = [
      pipelineRun({
        success: false,
        summary: { published: 0, rejected: 3, drafts: 0, duplicates: 0, failed: 0, reviewedCandidates: 3 },
        processed: [
          { status: 'rejected', reason: 'validation-failed', title: 'Qantas adds Tokyo flights' },
          { status: 'rejected', reason: 'validation-failed', title: 'Cruise line updates itinerary' },
          { status: 'rejected', reason: 'quality-gate:formula-fallback-title', title: 'Airline Update for Travellers' },
          { status: 'published', reason: undefined, title: 'Should be ignored' },
          { status: 'rejected', reason: 'validation-failed', title: 'x'.repeat(200), content: 'SECRET BODY' },
          { status: 'stopped', reason: 'time-budget-exhausted', title: '' }
        ]
      })
    ];

    const latest = getPublishingHealth(runs, now).latestRun;
    expect(latest?.rejectReasonCounts).toEqual({
      'validation-failed': 3,
      'quality-gate:formula-fallback-title': 1,
      'time-budget-exhausted': 1
    });
    expect(latest?.rejectSamples).toHaveLength(5);
    expect(latest?.rejectSamples[0]).toEqual({
      status: 'rejected',
      reason: 'validation-failed',
      title: 'Qantas adds Tokyo flights'
    });
    expect(latest?.rejectSamples[3].title).toHaveLength(120);
    expect(JSON.stringify(latest)).not.toContain('SECRET BODY');
  });

  it('flags multiple failed runs before the daily cutoff', () => {
    const runs = [
      pipelineRun({ id: 'failed-1', success: false, summary: { published: 0 } }),
      pipelineRun({ id: 'failed-2', success: false, summary: { published: 0 } })
    ];

    expect(getPublishingHealth(runs, now).status).toBe('at_risk');
  });

  it('reports behind after the final Sydney publishing window', () => {
    expect(getPublishingHealth([], new Date('2026-06-20T13:00:00.000Z'))).toMatchObject({
      status: 'behind',
      publishedStories: 0
    });
  });
});
