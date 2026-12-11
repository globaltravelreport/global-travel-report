/**
 * @jest-environment node
 */
import { evaluateRecaptchaResponse } from '@/utils/recaptcha';

const hosts = ['www.globaltravelreport.com', 'globaltravelreport.com'];

describe('evaluateRecaptchaResponse', () => {
  it('accepts a v2 success from our hostname', () => {
    expect(evaluateRecaptchaResponse({ success: true, hostname: 'www.globaltravelreport.com' }, 0.5, { allowedHostnames: hosts })).toBe(true);
  });

  it('rejects failure and unknown hostnames', () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(evaluateRecaptchaResponse({ success: false }, 0.5, { allowedHostnames: hosts })).toBe(false);
    expect(evaluateRecaptchaResponse({ success: true, hostname: 'evil.example' }, 0.5, { allowedHostnames: hosts })).toBe(false);
  });

  it('accepts when Google gives no hostname (v2 test keys)', () => {
    expect(evaluateRecaptchaResponse({ success: true }, 0.5, { allowedHostnames: hosts })).toBe(true);
  });

  it('supports ".example.com" style subdomain entries', () => {
    expect(evaluateRecaptchaResponse({ success: true, hostname: 'a.b.example.com' }, 0.5, { allowedHostnames: ['.example.com'] })).toBe(true);
  });

  it('enforces the v3 score', () => {
    expect(evaluateRecaptchaResponse({ success: true, score: 0.9 }, 0.5, { allowedHostnames: hosts })).toBe(true);
    expect(evaluateRecaptchaResponse({ success: true, score: 0.3 }, 0.5, { allowedHostnames: hosts })).toBe(false);
  });

  it('enforces the v3 action only when one is expected', () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(evaluateRecaptchaResponse({ success: true, score: 0.9, action: 'contact' }, 0.5, { allowedHostnames: hosts, expectedAction: 'contact' })).toBe(true);
    expect(evaluateRecaptchaResponse({ success: true, score: 0.9, action: 'login' }, 0.5, { allowedHostnames: hosts, expectedAction: 'contact' })).toBe(false);
    expect(evaluateRecaptchaResponse({ success: true, score: 0.9, action: 'login' }, 0.5, { allowedHostnames: hosts })).toBe(true);
  });
});
