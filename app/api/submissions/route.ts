import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
import { CreateUserSubmissionData, UserSubmission } from '@/types/UserSubmission';
import { sendSubmissionNotification } from '@/services/brevoService';
// import { requireEditor } from '@/src/middleware/admin-auth'; // Unused import
import DOMPurify from 'isomorphic-dompurify';
import { isAuthorizationResponse, requireRole } from '@/lib/admin-auth';
import { rateLimit } from '@/utils/rate-limit';

/**
 * POST /api/submissions
 * Handle new story submissions from users
 */
export async function POST(request: NextRequest) {
  try {
    const limited = await rateLimit(request, { maxRequests: 3, windowMs: 10 * 60 * 1000 });
    if (!limited.success) {
      return NextResponse.json(
        { error: 'Too many submissions. Please try again later.' },
        { status: 429 }
      );
    }

    const body = await request.json();

    // Extract form data
    const {
      name,
      email,
      title,
      content,
      category,
      country,
      tags,
      recaptchaToken
    } = body;

    // Validate required fields
    if (!name || !email || !title || !content || !category || !country || !tags) {
      return NextResponse.json(
        { error: 'All fields are required' },
        { status: 400 }
      );
    }

    const fieldLimits: Record<string, number> = {
      name: 200, email: 254, title: 300, content: 20000, category: 100, country: 100, tags: 500, recaptchaToken: 4000,
    };
    for (const [field, max] of Object.entries(fieldLimits)) {
      const value = body[field];
      if (value !== undefined && (typeof value !== 'string' || value.length > max)) {
        return NextResponse.json(
          { error: `Invalid ${field}` },
          { status: 400 }
        );
      }
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return NextResponse.json(
        { error: 'Please enter a valid email address' },
        { status: 400 }
      );
    }

    // Validate reCAPTCHA
    if (!recaptchaToken) {
      return NextResponse.json(
        { error: 'Please complete the reCAPTCHA verification' },
        { status: 400 }
      );
    }

    // Verify reCAPTCHA token
    try {
      if (!process.env.RECAPTCHA_SECRET_KEY) {
        return NextResponse.json(
          { error: 'Verification is unavailable. Please try again later.' },
          { status: 503 }
        );
      }
      const recaptchaResponse = await fetch(
        'https://www.google.com/recaptcha/api/siteverify',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            secret: process.env.RECAPTCHA_SECRET_KEY,
            response: recaptchaToken,
          }).toString(),
        }
      );

      const recaptchaResult = await recaptchaResponse.json();

      if (!recaptchaResult.success) {
        return NextResponse.json(
          { error: 'reCAPTCHA verification failed. Please try again.' },
          { status: 400 }
        );
      }
    } catch (__error) {
      console.error(__error);
      return NextResponse.json(
        { error: 'Verification failed. Please try again.' },
        { status: 500 }
      );
    }

    // Sanitize user input to prevent XSS
    const sanitizedData: CreateUserSubmissionData = {
      name: DOMPurify.sanitize(name).trim(),
      email: DOMPurify.sanitize(email).toLowerCase().trim(),
      title: DOMPurify.sanitize(title).trim(),
      content: DOMPurify.sanitize(content).trim(),
      category: DOMPurify.sanitize(category).trim(),
      country: DOMPurify.sanitize(country).trim(),
      tags: tags.split(',').map((tag: string) => DOMPurify.sanitize(tag).trim()).filter(Boolean)
    };

    // Validate sanitized content
    if (!sanitizedData.name || !sanitizedData.email || !sanitizedData.title || !sanitizedData.content) {
      return NextResponse.json(
        { error: 'Invalid content detected. Please check your input and try again.' },
        { status: 400 }
      );
    }

    // Create submission object
    const submission: UserSubmission = {
      id: `submission_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      ...sanitizedData,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    // Store in database (using StoryDatabase for now, but could be moved to dedicated collection)
    const { StoryDatabase } = await import('@/src/services/storyDatabase');
    const db = StoryDatabase.getInstance();

    // Store submission in a separate collection
    await db.storeSubmission(submission);

    // Send notification emails via Brevo
    try {
      await sendSubmissionNotification(submission);
    } catch (emailError) {
      console.error('Failed to send notification email:', emailError);
      // Don't fail the submission if email fails, but log it
    }

    return NextResponse.json({
      success: true,
      message: 'Thank you for your submission! Our editorial team will review it and get back to you soon.',
      submissionId: submission.id
    });

  } catch (__error) {
    console.error(__error);
    return NextResponse.json(
      { error: 'Something went wrong. Please try again later.' },
      { status: 500 }
    );
  }
}

/**
 * GET /api/submissions
 * Get all user submissions (admin only)
 */
export async function GET(request: NextRequest) {
  try {
    const authorization = await requireRole('admin', 'editor');
    if (isAuthorizationResponse(authorization)) return authorization;

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status'); // 'pending', 'approved', 'rejected', or null for all

    const { StoryDatabase } = await import('@/src/services/storyDatabase');
    const db = StoryDatabase.getInstance();

    const submissions = await db.getAllSubmissions(status as any);

    return NextResponse.json({
      success: true,
      submissions
    });

  } catch (__error) {
    console.error(__error);
    return NextResponse.json(
      { error: 'Failed to fetch submissions' },
      { status: 500 }
    );
  }
}
