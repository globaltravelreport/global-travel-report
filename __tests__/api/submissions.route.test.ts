/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';

const mockVerify = jest.fn();
const mockRateLimit = jest.fn();
const mockStore = jest.fn();
const mockNotify = jest.fn();

jest.mock('@/utils/recaptcha', () => ({ verifyRecaptcha: (...a: unknown[]) => mockVerify(...a) }));
jest.mock('@/src/services/supabaseStoryStore', () => ({
  SupabaseStoryStore: {
    isConfigured: () => true,
    checkFormRateLimit: (...a: unknown[]) => mockRateLimit(...a),
  },
}));
jest.mock('@/src/services/storyDatabase', () => ({
  StoryDatabase: { getInstance: () => ({ storeSubmission: (...a: unknown[]) => mockStore(...a) }) },
}));
jest.mock('@/services/brevoService', () => ({ sendSubmissionNotification: (...a: unknown[]) => mockNotify(...a) }));
jest.mock('@/lib/admin-auth', () => ({ isAuthorizationResponse: () => false, requireRole: jest.fn() }));
jest.mock('isomorphic-dompurify', () => ({ __esModule: true, default: { sanitize: (v: string) => v } }));

import { POST } from '../../app/api/submissions/route';

let n = 0;
const make = (body: unknown) => {
  n += 1;
  return new NextRequest('http://localhost/api/submissions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': `192.0.2.${n}` },
    body: JSON.stringify(body),
  });
};

const valid = {
  name: 'Jane', email: 'jane@example.com', title: 'My trip', content: 'A great story about travel.',
  category: 'Travel', country: 'Japan', tags: 'japan', recaptchaToken: 'tok',
  formStartedAt: Date.now() - 60_000,
};

describe('POST /api/submissions spam protection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.RECAPTCHA_SECRET_KEY = 'secret';
    mockVerify.mockResolvedValue(true);
    mockRateLimit.mockResolvedValue('ok');
    mockStore.mockResolvedValue(undefined);
    mockNotify.mockResolvedValue(undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('accepts a normal submission', async () => {
    const res = await POST(make(valid));
    expect(res.status).toBe(200);
    expect(mockStore).toHaveBeenCalledTimes(1);
  });

  it('fake-succeeds without storing when the honeypot is filled', async () => {
    const res = await POST(make({ ...valid, company_website: 'spam' }));
    expect(res.status).toBe(200);
    expect(mockStore).not.toHaveBeenCalled();
    expect(mockNotify).not.toHaveBeenCalled();
    expect(mockVerify).not.toHaveBeenCalled();
  });

  it('fake-succeeds without storing when submitted too fast', async () => {
    const res = await POST(make({ ...valid, formStartedAt: Date.now() - 200 }));
    expect(res.status).toBe(200);
    expect(mockStore).not.toHaveBeenCalled();
  });

  it('asks to reload when the timestamp is missing', async () => {
    const { formStartedAt: _o, ...rest } = valid;
    const res = await POST(make(rest));
    expect(res.status).toBe(400);
    expect(mockStore).not.toHaveBeenCalled();
  });

  it('returns 429 from the shared rate limit', async () => {
    mockRateLimit.mockResolvedValue('global_limit');
    const res = await POST(make(valid));
    expect(res.status).toBe(429);
    expect(mockStore).not.toHaveBeenCalled();
  });

  it('rejects too many links', async () => {
    const links = Array.from({ length: 6 }, (_, i) => `http://x${i}.com`).join(' ');
    const res = await POST(make({ ...valid, content: links }));
    expect(res.status).toBe(400);
  });

  it('rejects a failed reCAPTCHA', async () => {
    mockVerify.mockResolvedValue(false);
    const res = await POST(make(valid));
    expect(res.status).toBe(400);
    expect(mockStore).not.toHaveBeenCalled();
  });

  it('rejects a missing reCAPTCHA token', async () => {
    const res = await POST(make({ ...valid, recaptchaToken: '' }));
    expect(res.status).toBe(400);
  });
});
