/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';

const mockConfig = { api: { recaptcha: { secretKey: 'test-secret', siteKey: 'test-site' } } };
const mockVerify = jest.fn();
const mockSave = jest.fn();
const mockIsConfigured = jest.fn();
const mockRateLimit = jest.fn();

jest.mock('@/src/config', () => ({ __esModule: true, default: mockConfig }));
jest.mock('@/utils/recaptcha', () => ({ verifyRecaptcha: (...args: unknown[]) => mockVerify(...args) }));
jest.mock('@/src/services/supabaseStoryStore', () => ({
  SupabaseStoryStore: {
    isConfigured: () => mockIsConfigured(),
    saveContactMessage: (...args: unknown[]) => mockSave(...args),
    checkFormRateLimit: (...args: unknown[]) => mockRateLimit(...args),
  },
}));

import { POST } from '../../app/api/contact/route';

let ipCounter = 0;
function makeRequest(body: unknown, headers: Record<string, string> = {}) {
  ipCounter += 1;
  return new NextRequest('http://localhost/api/contact', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': `203.0.113.${ipCounter}`,
      'user-agent': 'jest-agent',
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

const validBody = {
  formStartedAt: Date.now() - 60_000,
  name: 'Jane Traveller',
  email: 'jane@example.com',
  subject: 'Partnership',
  message: 'Hello, I would like to talk about a partnership.',
};

describe('POST /api/contact', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockConfig.api.recaptcha.secretKey = 'test-secret';
    mockVerify.mockResolvedValue(true);
    mockSave.mockResolvedValue(undefined);
    mockIsConfigured.mockReturnValue(true);
    mockRateLimit.mockResolvedValue('ok');
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.RESEND_API_KEY;
    delete process.env.CONTACT_NOTIFY_EMAIL;
  });

  describe('email notification (Resend)', () => {
    const originalFetch = global.fetch;
    let fetchMock: jest.Mock;

    beforeEach(() => {
      fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200 });
      global.fetch = fetchMock as unknown as typeof fetch;
    });

    afterEach(() => {
      global.fetch = originalFetch;
    });

    it('emails the saved message to the default address with reply-to set to the visitor', async () => {
      process.env.RESEND_API_KEY = 'test-resend-key';
      const res = await POST(makeRequest(validBody, { 'x-recaptcha-token': 't' }));

      expect(res.status).toBe(200);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('https://api.resend.com/emails');
      expect(init.headers.Authorization).toBe('Bearer test-resend-key');
      const payload = JSON.parse(init.body);
      expect(payload.from).toBe('Global Travel Report <onboarding@resend.dev>');
      expect(payload.to).toEqual(['admin@telenational.com.au']);
      expect(payload.reply_to).toBe('jane@example.com');
      expect(payload.subject).toBe('GTR contact: Partnership');
      expect(payload.text).toContain('Jane Traveller');
      expect(payload.text).toContain(validBody.message);
      expect(mockSave.mock.invocationCallOrder[0]).toBeLessThan(fetchMock.mock.invocationCallOrder[0]);
    });

    it('uses CONTACT_NOTIFY_EMAIL when set and the name when there is no subject', async () => {
      process.env.RESEND_API_KEY = 'test-resend-key';
      process.env.CONTACT_NOTIFY_EMAIL = 'other@example.com';
      const { subject: _subject, ...noSubject } = validBody;
      await POST(makeRequest(noSubject, { 'x-recaptcha-token': 't' }));
      const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(payload.to).toEqual(['other@example.com']);
      expect(payload.subject).toBe('GTR contact: Jane Traveller');
    });

    it('escapes HTML in the email body', async () => {
      process.env.RESEND_API_KEY = 'test-resend-key';
      await POST(makeRequest({ ...validBody, message: '<script>alert(1)</script>' }, { 'x-recaptcha-token': 't' }));
      const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(payload.html).not.toContain('<script>');
      expect(payload.html).toContain('&lt;script&gt;');
    });

    it('still returns success when Resend rejects the email', async () => {
      process.env.RESEND_API_KEY = 'test-resend-key';
      fetchMock.mockResolvedValue({ ok: false, status: 422 });
      const res = await POST(makeRequest(validBody, { 'x-recaptcha-token': 't' }));
      expect(res.status).toBe(200);
    });

    it('still returns success when the Resend request throws', async () => {
      process.env.RESEND_API_KEY = 'test-resend-key';
      fetchMock.mockRejectedValue(new Error('network down'));
      const res = await POST(makeRequest(validBody, { 'x-recaptcha-token': 't' }));
      expect(res.status).toBe(200);
    });

    it('skips emailing when RESEND_API_KEY is not set', async () => {
      const res = await POST(makeRequest(validBody, { 'x-recaptcha-token': 't' }));
      expect(res.status).toBe(200);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('does not email when the message could not be saved', async () => {
      process.env.RESEND_API_KEY = 'test-resend-key';
      mockSave.mockRejectedValue(new Error('insert failed'));
      const res = await POST(makeRequest(validBody, { 'x-recaptcha-token': 't' }));
      expect(res.status).toBe(500);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it('verifies the reCAPTCHA header token and stores the message', async () => {
    const res = await POST(makeRequest(validBody, { 'x-recaptcha-token': 'good-token' }));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.data.message).toMatch(/sent successfully/i);
    expect(mockVerify).toHaveBeenCalledWith('good-token');
    expect(mockSave).toHaveBeenCalledTimes(1);
    const saved = mockSave.mock.calls[0][0];
    expect(saved).toMatchObject({
      name: 'Jane Traveller',
      email: 'jane@example.com',
      subject: 'Partnership',
      userAgent: 'jest-agent',
    });
    expect(saved.ipHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('also accepts the token in the JSON body', async () => {
    const res = await POST(makeRequest({ ...validBody, recaptchaToken: 'body-token' }));
    expect(res.status).toBe(200);
    expect(mockVerify).toHaveBeenCalledWith('body-token');
  });

  it('rejects the message with 403 when reCAPTCHA fails and stores nothing', async () => {
    mockVerify.mockResolvedValue(false);
    const res = await POST(makeRequest(validBody, { 'x-recaptcha-token': 'bad' }));
    const json = await res.json();

    expect(res.status).toBe(403);
    expect(json.success).toBe(false);
    expect(json.message).toMatch(/reCAPTCHA/);
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('rejects a request with no token (fail closed)', async () => {
    mockVerify.mockImplementation(async (token: string) => Boolean(token));
    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(403);
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('fails closed with 503 when the verifier throws', async () => {
    mockVerify.mockRejectedValue(new Error('network down'));
    const res = await POST(makeRequest(validBody, { 'x-recaptcha-token': 't' }));
    expect(res.status).toBe(503);
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('fails closed with 503 when the reCAPTCHA secret is not configured', async () => {
    mockConfig.api.recaptcha.secretKey = '';
    const res = await POST(makeRequest(validBody, { 'x-recaptcha-token': 't' }));
    expect(res.status).toBe(503);
    expect(mockVerify).not.toHaveBeenCalled();
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('returns a clear 500 error when the insert fails', async () => {
    mockSave.mockRejectedValue(new Error('Supabase contact_messages request failed: 404 {"message":"relation does not exist"}'));
    const res = await POST(makeRequest(validBody, { 'x-recaptcha-token': 't' }));
    const json = await res.json();

    expect(res.status).toBe(500);
    expect(json.success).toBe(false);
    expect(json.message).toMatch(/could not save your message/i);
  });

  it('returns a clear 500 error when Supabase is not configured', async () => {
    mockIsConfigured.mockReturnValue(false);
    const res = await POST(makeRequest(validBody, { 'x-recaptcha-token': 't' }));
    expect(res.status).toBe(500);
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('does not log the message body when the insert fails', async () => {
    mockSave.mockRejectedValue(new Error('Supabase contact_messages request failed: 400 {"details":"Failing row contains (secret message text)"}'));
    await POST(makeRequest(validBody, { 'x-recaptcha-token': 't' }));
    const logged = (console.error as jest.Mock).mock.calls.flat().join(' ');
    expect(logged).not.toContain('secret message text');
  });

  it.each([
    ['missing name', { ...validBody, name: '' }],
    ['bad email', { ...validBody, email: 'not-an-email' }],
    ['empty message', { ...validBody, message: '   ' }],
    ['message too long', { ...validBody, message: 'x'.repeat(5001) }],
    ['subject too long', { ...validBody, subject: 'x'.repeat(301) }],
  ])('rejects invalid input with 400: %s', async (_label, body) => {
    const res = await POST(makeRequest(body, { 'x-recaptcha-token': 't' }));
    expect(res.status).toBe(400);
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('rate limits after 5 messages from the same IP', async () => {
    const headers = { 'x-recaptcha-token': 't', 'x-forwarded-for': '198.51.100.99' };
    for (let i = 0; i < 5; i += 1) {
      const ok = await POST(makeRequest(validBody, headers));
      expect(ok.status).toBe(200);
    }
    const res = await POST(makeRequest(validBody, headers));
    expect(res.status).toBe(429);
  });

  describe('spam protection', () => {
    it('fake-succeeds without saving, emailing or checking reCAPTCHA when the honeypot is filled', async () => {
      process.env.RESEND_API_KEY = 're_test';
      const fetchMock = jest.fn();
      global.fetch = fetchMock as unknown as typeof fetch;
      const res = await POST(makeRequest({ ...validBody, company_website: 'http://spam.example' }, { 'x-recaptcha-token': 't' }));
      expect(res.status).toBe(200);
      expect((await res.json()).success).toBe(true);
      expect(mockSave).not.toHaveBeenCalled();
      expect(mockVerify).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('fake-succeeds without saving when the form was submitted in under 3 seconds', async () => {
      const res = await POST(makeRequest({ ...validBody, formStartedAt: Date.now() - 500 }, { 'x-recaptcha-token': 't' }));
      expect(res.status).toBe(200);
      expect(mockSave).not.toHaveBeenCalled();
      expect(mockVerify).not.toHaveBeenCalled();
    });

    it('asks the visitor to reload when the form timestamp is missing', async () => {
      const { formStartedAt: _omit, ...withoutTimestamp } = validBody;
      const res = await POST(makeRequest(withoutTimestamp, { 'x-recaptcha-token': 't' }));
      expect(res.status).toBe(400);
      expect(mockSave).not.toHaveBeenCalled();
    });

    it('rejects messages with more than 5 links', async () => {
      const spam = { ...validBody, message: 'a http://a.com b http://b.com c http://c.com d http://d.com e http://e.com f http://f.com' };
      const res = await POST(makeRequest(spam, { 'x-recaptcha-token': 't' }));
      expect(res.status).toBe(400);
      expect(mockSave).not.toHaveBeenCalled();
    });

    it('returns 429 when the shared (database) rate limit is hit, before checking reCAPTCHA', async () => {
      mockRateLimit.mockResolvedValue('ip_limit');
      const res = await POST(makeRequest(validBody, { 'x-recaptcha-token': 't' }));
      expect(res.status).toBe(429);
      expect(mockVerify).not.toHaveBeenCalled();
      expect(mockSave).not.toHaveBeenCalled();
      expect(mockRateLimit).toHaveBeenCalledWith(expect.objectContaining({ form: 'contact', ipMax: 5, globalMax: 100 }));
    });

    it('never sends a raw IP to the shared rate limiter', async () => {
      await POST(makeRequest(validBody, { 'x-recaptcha-token': 't', 'x-forwarded-for': '198.51.100.7' }));
      const arg = mockRateLimit.mock.calls[0][0];
      expect(JSON.stringify(arg)).not.toContain('198.51.100.7');
      expect(arg.ipHash).toMatch(/^[0-9a-f]{64}$/);
    });

    it('fails open (still saves) when the shared rate limit check errors', async () => {
      mockRateLimit.mockRejectedValue(new Error('db down'));
      const res = await POST(makeRequest(validBody, { 'x-recaptcha-token': 't' }));
      expect(res.status).toBe(200);
      expect(mockSave).toHaveBeenCalledTimes(1);
      expect((console.error as jest.Mock).mock.calls.flat().join(' ')).toMatch(/Form rate limit check failed/);
    });

    it('still rejects a missing reCAPTCHA token', async () => {
      mockVerify.mockResolvedValue(false);
      const res = await POST(makeRequest(validBody));
      expect(res.status).toBe(403);
      expect(mockSave).not.toHaveBeenCalled();
    });
  });
});
