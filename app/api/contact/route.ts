// Contact form API route
import { NextRequest } from "next/server";
import { verifyRecaptcha } from '@/utils/recaptcha';
import { ContactFormRequest } from '@/src/api/types';
import { createApiResponse } from '@/utils/api-response';
import { logError } from '@/utils/error-handler';
import { createOptionsHandler } from '@/utils/api-handler';
import config from '@/src/config';
import { rateLimit } from '@/utils/rate-limit';
import { getRequestIp } from '@/utils/request-ip';
import { SupabaseStoryStore } from '@/src/services/supabaseStoryStore';
import { checkFillTime, checkSharedRateLimit, hasTooManyLinks, hashClientIp, isHoneypotFilled } from '@/utils/form-guard';

function errorResponse(message: string, status: number) {
  return createApiResponse({ error: message, message }, { status });
}

/**
 * Store the message in Supabase (public.contact_messages, service role only).
 * @returns true when the message was saved
 */
async function saveMessage(data: ContactFormRequest, req: NextRequest): Promise<boolean> {
  try {
    if (!SupabaseStoryStore.isConfigured()) {
      console.error('Contact form: Supabase is not configured');
      return false;
    }

    const ip = getRequestIp(req);
    const ipHash = ip === 'unknown' ? null : hashClientIp(ip);

    await SupabaseStoryStore.saveContactMessage({
      name: data.name.trim(),
      email: data.email.trim(),
      subject: typeof data.subject === 'string' ? data.subject.trim() : null,
      message: data.message.trim(),
      ipHash,
      userAgent: req.headers.get('user-agent'),
    });

    return true;
  } catch (error) {
    // Log only the status line: Postgres error details can echo the submitted row.
    const reason = error instanceof Error ? error.message.split('{')[0].trim().slice(0, 120) : 'unknown error';
    console.error(`Contact form: failed to store message (${reason})`);
    return false;
  }
}

const DEFAULT_NOTIFY_EMAIL = 'admin@telenational.com.au';
const RESEND_TIMEOUT_MS = 8000;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Strip CR/LF so user input cannot inject extra header lines. */
function singleLine(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

/**
 * Email the saved message via Resend. Never throws: the visitor's submission
 * already succeeded once the message is stored.
 */
async function sendNotificationEmail(data: ContactFormRequest): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return;
  }

  try {
    const name = singleLine(data.name);
    const email = singleLine(data.email);
    const subject = typeof data.subject === 'string' ? singleLine(data.subject) : '';
    const message = data.message.trim();
    const timestamp = new Date().toISOString();
    const to = (process.env.CONTACT_NOTIFY_EMAIL || '').trim() || DEFAULT_NOTIFY_EMAIL;

    const text = [
      'New contact form message on Global Travel Report',
      '',
      `Name: ${name}`,
      `Email: ${email}`,
      `Subject: ${subject || '(none)'}`,
      `Received: ${timestamp}`,
      '',
      'Message:',
      message,
    ].join('\n');

    const html = [
      '<h2>New contact form message on Global Travel Report</h2>',
      '<table cellpadding="4" style="border-collapse:collapse">',
      `<tr><td><strong>Name</strong></td><td>${escapeHtml(name)}</td></tr>`,
      `<tr><td><strong>Email</strong></td><td>${escapeHtml(email)}</td></tr>`,
      `<tr><td><strong>Subject</strong></td><td>${escapeHtml(subject || '(none)')}</td></tr>`,
      `<tr><td><strong>Received</strong></td><td>${escapeHtml(timestamp)}</td></tr>`,
      '</table>',
      `<p style="white-space:pre-wrap">${escapeHtml(message)}</p>`,
    ].join('\n');

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'Global Travel Report <onboarding@resend.dev>',
        to: [to],
        reply_to: email,
        subject: `GTR contact: ${subject || name}`.slice(0, 200),
        text,
        html,
      }),
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
    });

    if (!response.ok) {
      console.error(`Contact form: notification email failed (Resend status ${response.status})`);
    }
  } catch (error) {
    const reason = error instanceof Error ? error.name : 'unknown error';
    console.error(`Contact form: notification email failed (${reason})`);
  }
}

const SUCCESS_MESSAGE = 'Message sent successfully. We will get back to you soon!';

function fakeSuccess() {
  return createApiResponse({ message: SUCCESS_MESSAGE });
}

/**
 * Handle OPTIONS requests for CORS preflight
 */
export const OPTIONS = createOptionsHandler();

/**
 * Handle POST requests to the contact form API
 */
export const POST = async (req: NextRequest) => {
  try {
    const limited = await rateLimit(req, { maxRequests: 5, windowMs: 10 * 60 * 1000 });
    if (!limited.success) {
      return errorResponse('Too many messages. Please try again later.', 429);
    }

    const data = await req.json() as ContactFormRequest;

    // Bot traps. Bots get a fake "success" so they learn nothing; nothing is saved or emailed.
    if (isHoneypotFilled(data)) {
      console.warn('Contact form: honeypot field filled, ignoring submission');
      return fakeSuccess();
    }

    const fillTime = checkFillTime(data);
    if (fillTime === 'too_fast') {
      console.warn('Contact form: submitted too quickly, ignoring submission');
      return fakeSuccess();
    }
    if (fillTime === 'missing') {
      return errorResponse('Please reload the page and try again.', 400);
    }

    // Basic validation
    if (
      !data || typeof data !== 'object' ||
      typeof data.name !== 'string' || typeof data.email !== 'string' || typeof data.message !== 'string' ||
      !data.name.trim() || !data.email.trim() || !data.message.trim() ||
      data.name.length > 200 || data.email.length > 254 || data.message.length > 5000 ||
      (data.subject !== undefined && (typeof data.subject !== 'string' || data.subject.length > 300)) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)
    ) {
      return errorResponse('Please fill in your name, a valid email address and a message.', 400);
    }

    if (hasTooManyLinks(data.message, data.subject, data.name)) {
      return errorResponse('Please remove some of the links from your message and try again.', 400);
    }

    // Shared limit across all server instances: 5 per visitor and 100 in total per hour.
    const allowed = await checkSharedRateLimit(req, { form: 'contact', ipMax: 5, globalMax: 100, windowSeconds: 3600 });
    if (!allowed) {
      return errorResponse('Too many messages. Please try again later.', 429);
    }

    // Check if we're in development mode
    const isDevelopment = process.env.NODE_ENV === 'development';

    if (!isDevelopment) {
      // Fail closed: without a configured secret we cannot verify anyone.
      if (!config.api.recaptcha.secretKey) {
        console.error('Contact form: reCAPTCHA secret key is not configured');
        return errorResponse('Verification is unavailable. Please try again later.', 503);
      }

      try {
        // The page sends the token in a header; the JSON body is accepted too.
        const token = req.headers.get('X-Recaptcha-Token') ||
          (typeof data.recaptchaToken === 'string' ? data.recaptchaToken : '');

        const isValid = await verifyRecaptcha(token);

        if (!isValid) {
          return errorResponse('reCAPTCHA verification failed. Please try again.', 403);
        }
      } catch (_error) {
        console.error(_error);
        // Fail closed: a reCAPTCHA outage must not open the form to spam bots.
        return errorResponse('Verification failed. Please try again later.', 503);
      }
    }

    const saved = await saveMessage(data, req);

    if (!saved) {
      return errorResponse('Sorry, we could not save your message. Please try again later.', 500);
    }

    await sendNotificationEmail(data);

    return createApiResponse({ message: SUCCESS_MESSAGE });
  } catch (error) {
    logError(error, { context: 'Contact form submission' });

    return errorResponse('Failed to send message. Please try again later.', 500);
  }
};
