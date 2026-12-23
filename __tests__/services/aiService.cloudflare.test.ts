/**
 * @jest-environment node
 */
import { generateStoryContent, unwrapCloudflareContent, DEFAULT_CLOUDFLARE_AI_MODEL } from '@/src/services/aiService';
import { extractJson } from '@/src/utils/publisherQuality';

const article = {
  status: 'accepted',
  title: 'Azamara Cruises unveils $80m makeover',
  excerpt: 'Azamara Cruises reveals major onboard renovations across its fleet',
  paragraphs: ['One.', 'Two.', 'Three.']
};

const chatCompletion = (content: unknown) => ({
  id: 'chatcmpl-123',
  object: 'chat.completion',
  created: 1797991572,
  model: '@cf/meta/llama-3.3-70b-instruct-sd',
  choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }]
});

describe('unwrapCloudflareContent', () => {
  it('unwraps a chat completion serialised as a JSON string (newer Workers AI models)', () => {
    const wrapped = JSON.stringify(chatCompletion(JSON.stringify(article)));
    const text = unwrapCloudflareContent(wrapped);
    expect(extractJson(text)).toEqual(article);
  });

  it('unwraps a chat completion returned as an object', () => {
    expect(extractJson(unwrapCloudflareContent(chatCompletion(JSON.stringify(article))))).toEqual(article);
  });

  it('joins array-style message content parts', () => {
    const parts = [{ type: 'text', text: '{"status":' }, { type: 'text', text: '"accepted"}' }];
    expect(unwrapCloudflareContent(JSON.stringify(chatCompletion(parts)))).toBe('{"status":"accepted"}');
  });

  it('leaves plain model text unchanged (legacy response shape)', () => {
    const plain = JSON.stringify(article);
    expect(unwrapCloudflareContent(plain)).toBe(plain);
    expect(unwrapCloudflareContent('Headline: Something')).toBe('Headline: Something');
  });

  it('leaves article JSON that merely mentions choices unchanged', () => {
    const plain = '{"status":"accepted","title":"Flight choices expand"}';
    expect(unwrapCloudflareContent(plain)).toBe(plain);
  });

  it('returns empty string for empty content so the caller reports an empty response', () => {
    expect(unwrapCloudflareContent(JSON.stringify(chatCompletion(''))).trim()).toBe('');
    expect(unwrapCloudflareContent(undefined)).toBe('');
  });
});

describe('Cloudflare provider defaults', () => {
  const originalEnv = process.env;
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      AI_PROVIDER: 'cloudflare',
      CLOUDFLARE_AI_WORKER_URL: 'https://worker.example.test',
      CLOUDFLARE_AI_WORKER_TOKEN: 'test-token'
    };
    delete process.env.CLOUDFLARE_AI_MODEL;
  });

  afterEach(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
  });

  it('defaults to a current model, not the deprecated llama-3.2-3b-instruct', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ content: JSON.stringify(chatCompletion(JSON.stringify(article))), model: DEFAULT_CLOUDFLARE_AI_MODEL })
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await generateStoryContent('Rewrite this');

    const sent = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(sent.model).toBe('@cf/meta/llama-3.3-70b-instruct-fp8-fast');
    expect(sent.model).not.toContain('llama-3.2-3b-instruct');
    expect(extractJson(result.content)).toEqual(article);
  });

  it('honours CLOUDFLARE_AI_MODEL when set', async () => {
    process.env.CLOUDFLARE_AI_MODEL = '@cf/ibm-granite/granite-4.0-h-micro';
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ content: JSON.stringify(article) })
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await generateStoryContent('Rewrite this');
    const sent = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(sent.model).toBe('@cf/ibm-granite/granite-4.0-h-micro');
    expect(extractJson(result.content)).toEqual(article);
  });
});
