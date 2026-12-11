/**
 * @jest-environment node
 */
import { SupabaseStoryStore } from '@/src/services/supabaseStoryStore';

describe('SupabaseStoryStore.saveContactMessage', () => {
  const originalFetch = global.fetch;
  const fetchMock = jest.fn();

  beforeAll(() => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  });

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('POSTs the message to public.contact_messages with the service role key', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 201, text: async () => '' });

    await SupabaseStoryStore.saveContactMessage({
      name: 'Jane',
      email: 'jane@example.com',
      subject: '',
      message: 'Hello there',
      ipHash: 'abc',
      userAgent: 'u'.repeat(400),
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('https://example.supabase.co/rest/v1/contact_messages');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer test-service-role-key');
    expect(init.headers.Prefer).toBe('return=minimal');
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({
      name: 'Jane',
      email: 'jane@example.com',
      subject: null,
      message: 'Hello there',
      ip_hash: 'abc',
    });
    expect(body.user_agent).toHaveLength(300);
  });

  it('throws when Supabase rejects the insert', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 404, text: async () => 'relation does not exist' });

    await expect(
      SupabaseStoryStore.saveContactMessage({ name: 'a', email: 'a@b.co', message: 'hi' })
    ).rejects.toThrow(/contact_messages request failed: 404/);
  });

  it('calls the check_form_rate_limit function with the service role key', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, text: async () => '"ip_limit"' });
    const result = await SupabaseStoryStore.checkFormRateLimit({
      form: 'contact', ipHash: 'abcdef12', ipMax: 5, globalMax: 100, windowSeconds: 3600,
    });
    expect(result).toBe('ip_limit');
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('https://example.supabase.co/rest/v1/rpc/check_form_rate_limit');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer test-service-role-key');
    expect(JSON.parse(init.body)).toEqual({
      p_form: 'contact', p_ip_hash: 'abcdef12', p_ip_max: 5, p_global_max: 100, p_window_seconds: 3600,
    });
  });
});
