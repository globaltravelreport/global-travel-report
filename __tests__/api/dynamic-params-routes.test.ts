/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';

const mockGetStoryBySlug = jest.fn();
const mockGetSubmissionById = jest.fn();
const mockApproveSubmissionToStory = jest.fn();
const mockUpdateSubmissionStatus = jest.fn();

jest.mock('@/src/services/storyDatabase', () => ({
  StoryDatabase: {
    getInstance: () => ({
      getStoryBySlug: mockGetStoryBySlug,
      getSubmissionById: mockGetSubmissionById,
      approveSubmissionToStory: mockApproveSubmissionToStory,
      updateSubmissionStatus: mockUpdateSubmissionStatus,
    }),
  },
}));

jest.mock('@/lib/admin-auth', () => ({
  requireRole: jest.fn().mockResolvedValue({ id: 'admin-1', email: 'admin@example.com', role: 'admin' }),
  isAuthorizationResponse: jest.fn().mockReturnValue(false),
}));

import { GET as getStoryBySlugRoute } from '../../app/api/stories/[slug]/route';
import { POST as approveSubmissionRoute } from '../../app/api/submissions/[id]/approve/route';
import { POST as rejectSubmissionRoute } from '../../app/api/submissions/[id]/reject/route';

describe('Next.js 16 async params route handlers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('GET /api/stories/[slug] awaits params and returns the matching story', async () => {
    mockGetStoryBySlug.mockResolvedValueOnce({
      id: 's1',
      slug: 'istanbul-to-bursa',
      title: 'Istanbul to Bursa',
    });

    const req = new NextRequest('https://www.globaltravelreport.com/api/stories/istanbul-to-bursa');
    const res = await getStoryBySlugRoute(req, { params: Promise.resolve({ slug: 'istanbul-to-bursa' }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.story.slug).toBe('istanbul-to-bursa');
    expect(mockGetStoryBySlug).toHaveBeenCalledWith('istanbul-to-bursa');
  });

  it('GET /api/stories/[slug] returns 404 when story does not exist', async () => {
    mockGetStoryBySlug.mockResolvedValueOnce(null);

    const req = new NextRequest('https://www.globaltravelreport.com/api/stories/missing');
    const res = await getStoryBySlugRoute(req, { params: Promise.resolve({ slug: 'missing' }) });
    expect(res.status).toBe(404);
  });

  it('POST /api/submissions/[id]/approve awaits params and approves a pending submission', async () => {
    mockGetSubmissionById.mockResolvedValueOnce({ id: 'sub-1', status: 'pending' });
    mockApproveSubmissionToStory.mockResolvedValueOnce({
      id: 'story-1',
      title: 'Reader Story',
      slug: 'reader-story',
    });

    const req = new NextRequest('https://www.globaltravelreport.com/api/submissions/sub-1/approve', {
      method: 'POST',
    });
    const res = await approveSubmissionRoute(req, { params: Promise.resolve({ id: 'sub-1' }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(mockGetSubmissionById).toHaveBeenCalledWith('sub-1');
  });

  it('POST /api/submissions/[id]/reject awaits params and rejects a pending submission', async () => {
    mockGetSubmissionById.mockResolvedValueOnce({ id: 'sub-2', status: 'pending' });
    mockUpdateSubmissionStatus.mockResolvedValueOnce({ id: 'sub-2', status: 'rejected' });

    const req = new NextRequest('https://www.globaltravelreport.com/api/submissions/sub-2/reject', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Off topic' }),
    });
    const res = await rejectSubmissionRoute(req, { params: Promise.resolve({ id: 'sub-2' }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(mockUpdateSubmissionStatus).toHaveBeenCalledWith('sub-2', {
      status: 'rejected',
      rejectionReason: 'Off topic',
    });
  });
});
