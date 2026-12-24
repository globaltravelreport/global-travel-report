/**
 * @jest-environment node
 */
jest.mock('@/src/services/supabaseStoryStore', () => ({
  SupabaseStoryStore: {
    isConfigured: jest.fn(),
    getLatestPipelineRuns: jest.fn()
  }
}));

import { GET } from '../../app/api/health/route';
import { SupabaseStoryStore } from '@/src/services/supabaseStoryStore';

const mockedStore = SupabaseStoryStore as jest.Mocked<typeof SupabaseStoryStore>;

describe('GET /api/health', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    mockedStore.isConfigured.mockReturnValue(true);
  });

  it('returns HTTP 200 and reports on_target for a full 5/5 run', async () => {
    const nowIso = new Date().toISOString();
    mockedStore.getLatestPipelineRuns.mockResolvedValue([
      {
        id: 'run-ok',
        mode: 'publish',
        success: true,
        started_at: nowIso,
        finished_at: nowIso,
        feeds_checked: 8,
        candidates_found: 55,
        summary: { published: 5, target: 5, outcome: 'success', rejected: 0, drafts: 0, duplicates: 0, failed: 0, reviewedCandidates: 5 },
        feed_failures: [],
        processed: [],
        created_at: nowIso
      }
    ]);

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.status).toBe('ok');
    expect(body.publishing.status).toBe('on_target');
    expect(body.publishing.latestRun.outcome).toBe('success');
    expect(body.publishing.latestRun.success).toBe(true);
  });

  it('returns HTTP 200 and exposes partial outcome + at_risk on a 3/5 run', async () => {
    const nowIso = new Date().toISOString();
    mockedStore.getLatestPipelineRuns.mockResolvedValue([
      {
        id: 'run-partial',
        mode: 'publish',
        success: false,
        started_at: nowIso,
        finished_at: nowIso,
        feeds_checked: 8,
        candidates_found: 55,
        summary: { published: 3, target: 5, outcome: 'partial', rejected: 4, drafts: 0, duplicates: 0, failed: 0, reviewedCandidates: 7 },
        feed_failures: [],
        processed: [{ status: 'stopped', reason: 'time-budget-exhausted' }],
        created_at: nowIso
      }
    ]);

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.status).toBe('ok');
    expect(body.publishing.latestRun.outcome).toBe('partial');
    expect(body.publishing.latestRun.success).toBe(false);
    expect(body.publishing.partialRuns).toBe(1);
    expect(['at_risk', 'behind']).toContain(body.publishing.status);
  });

  it('returns HTTP 200 and exposes failed outcome on a 0-publish run', async () => {
    const nowIso = new Date().toISOString();
    mockedStore.getLatestPipelineRuns.mockResolvedValue([
      {
        id: 'run-failed',
        mode: 'publish',
        success: false,
        started_at: nowIso,
        finished_at: nowIso,
        feeds_checked: 8,
        candidates_found: 55,
        summary: { published: 0, target: 5, outcome: 'failed', rejected: 10, drafts: 0, duplicates: 0, failed: 0, reviewedCandidates: 10 },
        feed_failures: [],
        processed: [],
        created_at: nowIso
      }
    ]);

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.status).toBe('ok');
    expect(body.publishing.latestRun.outcome).toBe('failed');
    expect(body.publishing.latestRun.success).toBe(false);
    expect(body.publishing.failedRuns).toBe(1);
    expect(['at_risk', 'behind']).toContain(body.publishing.status);
  });
});
