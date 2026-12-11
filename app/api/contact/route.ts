// Contact form API route
import { NextRequest } from "next/server";
// import { z } from 'zod';
import { verifyRecaptcha } from '@/utils/recaptcha';
import { ContactFormRequest } from '@/src/api/types';
// import { contactFormSchema } from '@/utils/validation';
import { createApiResponse, createValidationErrorResponse } from '@/utils/api-response';
import { logError } from '@/utils/error-handler';
import { createApiHandler, createOptionsHandler } from '@/utils/api-handler';
import config from '@/src/config';
import { rateLimit } from '@/utils/rate-limit';

/**
 * Send an email (Edge-compatible version)
 * @param data - The validated contact form data
 * @returns Promise resolving to a boolean indicating success
 */
async function sendEmail(data: ContactFormRequest): Promise<boolean> {
  try {
    // In Edge runtime, we can't use nodemailer directly
    // Instead, we'll log the email details and return success
    // In a production environment, you would use a service like SendGrid, Mailgun, etc.
    // that provides an HTTP API instead of SMTP

    console.log('Contact form submission received:');
    console.log(`From: ${data.name} <${data.email}>`);
    console.log(`Subject: ${data.subject || 'New message from website'}`);
    console.log(`Message length: ${data.message.length}`);

    // For now, we'll simulate a successful email send
    // In production, replace this with an HTTP API call to your email service

    return true;
  } catch (_error) {
    console.error(_error);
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
      return createApiResponse(
        new Error('Too many messages. Please try again later.'),
        { status: 429 }
      );
    }

    const data = await req.json() as ContactFormRequest;

    // Basic validation
    if (
      typeof data.name !== 'string' || typeof data.email !== 'string' || typeof data.message !== 'string' ||
      !data.name || !data.email || !data.message ||
      data.name.length > 200 || data.email.length > 254 || data.message.length > 5000 ||
      (data.subject !== undefined && (typeof data.subject !== 'string' || data.subject.length > 300)) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)
    ) {
      return createApiResponse(
        new Error('Missing required fields'),
        { status: 400 }
      );
    }

    // Check if we're in development mode
    const isDevelopment = process.env.NODE_ENV === 'development';

    // In production, verify reCAPTCHA if configured
    if (!isDevelopment && config.api.recaptcha.secretKey) {
      try {
        // Get the reCAPTCHA token from the request headers
        const token = req.headers.get('X-Recaptcha-Token') || '';

        // Verify the token
        const isValid = await verifyRecaptcha(token);

        if (!isValid) {
          return createApiResponse(
            new Error('reCAPTCHA verification failed. Please try again.'),
            { status: 403 }
          );
        }
      } catch (_error) {
        console.error(_error);
        // Fail closed: a reCAPTCHA outage must not open the form to spam bots.
        return createApiResponse(
          new Error('Verification failed. Please try again later.'),
          { status: 503 }
        );
      }
    }

    // Send the email
    const emailSent = await sendEmail(data);

    if (!emailSent) {
      return createApiResponse(
        new Error('Failed to send message. Please try again later.'),
        { status: 500 }
      );
    }

    // Return success response
    return createApiResponse({
      message: 'Message sent successfully. We will get back to you soon!'
    });
  } catch (error) {
    logError(error, { context: 'Contact form submission' });

    return createApiResponse(
      new Error('Failed to send message. Please try again later.'),
      {
        status: 500,
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0',
        }
      }
    );
  }
};