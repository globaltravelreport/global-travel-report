import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/proxy';
import { requiresAuthSession } from '@/lib/requires-auth-session';

export { requiresAuthSession };

export async function proxy(request: NextRequest) {
  // Anonymous public pages should not refresh Supabase Auth on every visit.
  const response = requiresAuthSession(request.nextUrl.pathname)
    ? await updateSession(request)
    : NextResponse.next({ request });
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  return response;
}

export const config = {
  // Only routes that refresh a Supabase session (see requiresAuthSession) run the proxy.
  // Public pages and crawlers skip it, which removes proxy invocations and their
  // incoming Fast Origin Transfer; their security headers come from next.config.js.
  matcher: [
    '/admin/:path*',
    '/login/:path*',
    '/dashboard/:path*',
    '/auth/:path*',
    '/api/admin/:path*',
    '/api/auth/:path*',
  ],
};
