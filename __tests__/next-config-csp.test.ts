/**
 * @jest-environment node
 */
export {};

// eslint-disable-next-line @typescript-eslint/no-require-imports
const nextConfig = require('../next.config.js');

describe('Google Analytics Content Security Policy (next.config.js)', () => {
  async function directives(): Promise<Record<string, string[]>> {
    const rules: Array<{ source: string; headers: Array<{ key: string; value: string }> }> =
      await nextConfig.headers();
    const header = rules
      .find((rule) => rule.source === '/(.*)')
      ?.headers.find((h) => h.key === 'Content-Security-Policy');
    expect(header).toBeDefined();
    return Object.fromEntries(
      (header?.value || '')
        .split(';')
        .map((part) => part.trim().split(/\s+/))
        .filter((parts) => parts[0])
        .map(([name, ...sources]) => [name, sources])
    );
  }

  it('enforces a policy that allows GA4 collection and AdSense quality requests', async () => {
    const csp = await directives();
    expect(csp['connect-src']).toEqual(
      expect.arrayContaining([
        "'self'",
        'https://www.google-analytics.com',
        'https://www.googletagmanager.com',
        'https://*.google-analytics.com',
        'https://analytics.google.com',
        'https://*.analytics.google.com',
        'https://*.googletagmanager.com',
        'https://*.adtrafficquality.google',
      ])
    );
    expect(csp['connect-src']).not.toEqual(expect.arrayContaining(['*']));
    expect(csp['connect-src']).not.toContain('https:');
    expect(csp['connect-src']).not.toContain('https://*');
  });

  it('allows GA4 image requests and the Google tag script', async () => {
    const csp = await directives();
    expect(csp['img-src']).toEqual(
      expect.arrayContaining([
        'https://www.googletagmanager.com',
        'https://*.google-analytics.com',
        'https://*.googletagmanager.com',
      ])
    );
    expect(csp['script-src']).toContain('https://www.googletagmanager.com');
  });
});
