/**
 * @jest-environment node
 */
jest.mock('@/src/services/supabaseStoryStore', () => ({
  SupabaseStoryStore: {
    isConfigured: jest.fn(),
    claimStoryGenerationJob: jest.fn(),
    enqueueStoryGenerationJob: jest.fn(),
    failStoryGenerationJob: jest.fn(),
    completeStoryGenerationJob: jest.fn(),
    getLatestStoryGenerationJobs: jest.fn(),
    getLatestPipelineRuns: jest.fn(),
  },
}));

jest.mock('@/src/services/storyGenerationWorker', () => ({
  processStoryGenerationJob: jest.fn(),
}));

import { NextRequest } from 'next/server';
import { GET as dailyGet } from '../../app/api/cron/dailyAutoPublisher/route';
import { GET as workerGet } from '../../app/api/cron/storyQueueWorker/route';
import { SupabaseStoryStore } from '@/src/services/supabaseStoryStore';
import { processStoryGenerationJob } from '@/src/services/storyGenerationWorker';

const store = SupabaseStoryStore as jest.Mocked<typeof SupabaseStoryStore>;
const processJob = processStoryGenerationJob as jest.MockedFunction<typeof processStoryGenerationJob>;

const SECRET = 'test-cron-secret';

function authedRequest(path: string) {
  return new NextRequest(`https://www.globaltravelreport.com${path}`, {
    headers: { authorization: `Bearer ${SECRET}` },
  });
}

const routes: Array<[string, (req: NextRequest) => Promise<Response>, string]> = [
  ['dailyAutoPublisher', dailyGet, '/api/cron/dailyAutoPublisher'],
  ['storyQueueWorker', workerGet, '/api/cron/storyQueueWorker'],
];

describe.each(routes)('%s cron route: success flag fails closed', (_name, handler, path) => {
  const originalSecret = process.env.CRON_SECRET;

  beforeEach(() => {
    jest.resetAllMocks();
    process.env.CRON_SECRET = SECRET;
    store.isConfigured.mockReturnValue(true);
    store.claimStoryGenerationJob.mockResolvedValue({ id: 'job-1' } as never);
  });

  afterAll(() => {
    if (originalSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = originalSecret;
  });

  it.each([
    ['missing success flag', { outcome: 'success', published: 5 }],
    ['undefined success flag', { success: undefined, published: 5 }],
    ['string success flag', { success: 'true', published: 5 }],
    ['numeric success flag', { success: 1, published: 5 }],
    ['null result', null],
  ])('reports success: false when the publisher result has a %s', async (_label, result) => {
    processJob.mockResolvedValue(result as never);
    const res = await handler(authedRequest(path));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.processed).toBe(true);
    expect(body.success).toBe(false);
  });

  it('reports outcome failed when success is missing and no outcome is given', async () => {
    processJob.mockResolvedValue({ published: 0 } as never);
    const body = await (await handler(authedRequest(path))).json();
    expect(body.success).toBe(false);
    expect(body.outcome).toBe('failed');
  });

  it('passes through an explicit boolean success: true', async () => {
    processJob.mockResolvedValue({ success: true, outcome: 'success' } as never);
    const body = await (await handler(authedRequest(path))).json();
    expect(body.success).toBe(true);
    expect(body.outcome).toBe('success');
  });

  it('passes through an explicit boolean success: false (partial run)', async () => {
    processJob.mockResolvedValue({ success: false, outcome: 'partial' } as never);
    const body = await (await handler(authedRequest(path))).json();
    expect(body.success).toBe(false);
    expect(body.outcome).toBe('partial');
  });

  it('rejects unauthorized requests', async () => {
    const res = await handler(new NextRequest(`https://www.globaltravelreport.com${path}`));
    expect(res.status).toBe(401);
    expect(processJob).not.toHaveBeenCalled();
  });
});

describe('daily publisher and an unfinished previous-day retry', () => {
  const originalSecret = process.env.CRON_SECRET;
  beforeEach(() => {
    jest.resetAllMocks();
    process.env.CRON_SECRET = SECRET;
    store.isConfigured.mockReturnValue(true);
  });
  afterAll(() => {
    if (originalSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = originalSecret;
  });

  it('closes the old retry and runs a new daily job', async () => {
    const oldJob = {
      id: 'old-retry',
      result: { partialRetry: { startedAt: '2020-01-01T00:00:00.000Z' } },
    };
    const todayJob = { id: 'today-job' };
    store.claimStoryGenerationJob
      .mockResolvedValueOnce(oldJob as never)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(todayJob as never);
    processJob.mockResolvedValue({ success: true, outcome: 'success' } as never);

    const body = await (await dailyGet(authedRequest('/api/cron/dailyAutoPublisher'))).json();
    expect(store.completeStoryGenerationJob).toHaveBeenCalledWith(
      'old-retry', expect.objectContaining({ partialRetrySkipped: 'retry-expired' })
    );
    expect(store.enqueueStoryGenerationJob).toHaveBeenCalledTimes(1);
    expect(processJob).toHaveBeenCalledTimes(1);
    expect(processJob).toHaveBeenCalledWith(todayJob);
    expect(body.jobId).toBe('today-job');
  });
});
