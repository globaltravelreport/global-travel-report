/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import type { StoryGenerationJob } from '@/src/services/supabaseStoryStore';

const mockRun = jest.fn();
const SupabaseStoryStore = {
  isConfigured: jest.fn(() => true),
  completeStoryGenerationJob: jest.fn(),
  queuePartialPublishingRetry: jest.fn(),
  getLatestStoryGenerationJobs: jest.fn(),
} as any;

const workerExports: any = {};
const workerSource = fs.readFileSync(path.join(process.cwd(), 'src/services/storyGenerationWorker.ts'), 'utf8');
const compiled = ts.transpileModule(workerSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
vm.runInNewContext(compiled, {
  exports: workerExports,
  Date: new Proxy(function () {}, {
    construct: (_target, args) => args.length ? new Date(...args as [string]) : new Date(),
    get: (_target, key) => key === 'now' ? () => Date.now() : (Date as any)[key],
  }),
  Set,
  Number,
  Error,
  Array,
  require: (name: string) => {
    if (name.includes('supabaseStoryStore')) return { SupabaseStoryStore };
    if (name.includes('dailyAutoPublisher')) return { runDailyAutomation: mockRun };
    throw new Error('Unexpected import ' + name);
  },
});
const processStoryGenerationJob = workerExports.processStoryGenerationJob;

const store = SupabaseStoryStore;

function job(overrides: Partial<StoryGenerationJob> = {}): StoryGenerationJob {
  return {
    id: 'job-1',
    attempts: 1,
    status: 'running',
    created_at: '2026-12-31T00:14:54.000Z',
    ...overrides,
  } as StoryGenerationJob;
}

function partial() {
  return {
    success: false,
    outcome: 'partial',
    mode: 'publish',
    startedAt: '2026-12-31T00:14:55.000Z',
    summary: { target: 3, published: 2, failed: 0 },
    processed: [
      { status: 'published', sourceUrl: 'https://example.com/one' },
      { status: 'published', sourceUrl: 'https://example.com/two' },
      { status: 'rejected', sourceUrl: 'https://example.com/rejected', reason: 'category-daily-limit' },
      { status: 'stopped', reason: 'time-budget-exhausted' },
    ],
  };
}

async function queuedJob(overrides: Partial<StoryGenerationJob> = {}) {
  mockRun.mockResolvedValueOnce(partial());
  await processStoryGenerationJob(job());
  const saved = store.queuePartialPublishingRetry.mock.calls[0][1];
  mockRun.mockClear();
  return job({ attempts: 2, result: saved, ...overrides });
}

describe('partial publishing retry', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRun.mockReset();
    jest.useFakeTimers().setSystemTime(new Date('2026-12-31T01:00:00.000Z'));
    store.isConfigured.mockReturnValue(true);
    store.getLatestStoryGenerationJobs.mockResolvedValue([job()]);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('queues a timed-out partial run and retries only that remaining daily work once', async () => {
    const retry = await queuedJob();
    expect(store.queuePartialPublishingRetry).toHaveBeenCalledTimes(1);
    expect(store.completeStoryGenerationJob).not.toHaveBeenCalled();

    mockRun.mockResolvedValueOnce({
      ...partial(),
      summary: { target: 1, published: 0, failed: 0 },
    });
    await processStoryGenerationJob(retry);

    expect(mockRun).toHaveBeenCalledWith({
      target: 3,
      published: 2,
      previousSourceUrls: [
        'https://example.com/one',
        'https://example.com/two',
        'https://example.com/rejected',
      ],
    });
    expect(store.queuePartialPublishingRetry).toHaveBeenCalledTimes(1);
    expect(store.completeStoryGenerationJob).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['successful run', { success: true, outcome: 'success', summary: { target: 3, published: 3, failed: 0 } }, 1],
    ['draft run', { mode: 'draft' }, 1],
    ['run with a failure', { summary: { target: 3, published: 2, failed: 1 } }, 1],
    ['run without a timeout', { processed: [] }, 1],
    ['later attempt', {}, 2],
  ])('does not queue a retry for a %s', async (_name, changes, attempts) => {
    mockRun.mockResolvedValueOnce({ ...partial(), ...changes });
    await processStoryGenerationJob(job({ attempts: Number(attempts) }));
    expect(store.queuePartialPublishingRetry).not.toHaveBeenCalled();
    expect(store.completeStoryGenerationJob).toHaveBeenCalledTimes(1);
  });

  it('skips an expired retry', async () => {
    const retry = await queuedJob();
    jest.setSystemTime(new Date('2027-01-01T01:00:00.000Z'));
    await processStoryGenerationJob(retry);
    expect(mockRun).not.toHaveBeenCalled();
    expect(store.completeStoryGenerationJob).toHaveBeenCalledWith(
      'job-1', expect.objectContaining({ partialRetrySkipped: 'retry-expired' })
    );
  });

  it('does not run a third attempt', async () => {
    const retry = await queuedJob({ attempts: 3 });
    await processStoryGenerationJob(retry);
    expect(mockRun).not.toHaveBeenCalled();
  });

  it('skips when another publishing job exists today', async () => {
    const retry = await queuedJob();
    store.getLatestStoryGenerationJobs.mockResolvedValue([
      job(), job({ id: 'job-2', status: 'completed' }),
    ]);
    await processStoryGenerationJob(retry);
    expect(mockRun).not.toHaveBeenCalled();
  });

  it('does not publish when checking other jobs fails', async () => {
    const retry = await queuedJob();
    store.getLatestStoryGenerationJobs.mockRejectedValueOnce(new Error('database unavailable'));
    await expect(processStoryGenerationJob(retry)).rejects.toThrow('database unavailable');
    expect(mockRun).not.toHaveBeenCalled();
  });
});
