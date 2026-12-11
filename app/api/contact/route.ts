// Contact form API route
import { NextRequest } from "next/server";
import { createHash } from 'crypto';
import { verifyRecaptcha } from '@/utils/recaptcha';
import { ContactFormRequest } from '@/src/api/types';
import { createApiResponse } from '@/utils/api-response';
import { logError } from '@/utils/error-handler';
import { createOptionsHandler } from '@/utils/api-handler';
import config from '@/src/config';
import { rateLimit } from '@/utils/rate-limit';
import { getRequestIp } from '@/utils/request-ip';
import { SupabaseStoryStore } from '@/src/services/supabaseStoryStore';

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
    const ipHash = ip === 'unknown' ? null : createHash('sha256').update(ip).digest('hex');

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

    return createApiResponse({
      message: 'Message sent successfully. We will get back to you soon!'
    });
  } catch (error) {
    logError(error, { context: 'Contact form submission' });

    return errorResponse('Failed to send message. Please try again later.', 500);
  }
};
