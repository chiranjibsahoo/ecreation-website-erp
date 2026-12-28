import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { ADMIN_SESSION_COOKIE, verifyAdminSessionToken } from '@/lib/auth/adminSession';

/**
 * Next.js 16 Server Network Boundary Guard (Node.js runtime).
 * Enforces server-side authentication on all `/admin/*` pages before rendering
 * so nobody can bypass login via client DevTools or spoofed localStorage.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const isAdminProtectedRoute =
    pathname.startsWith('/admin') ||
    pathname === '/downloads/ecreation-admin.apk' ||
    pathname === '/api/app-version';

  if (isAdminProtectedRoute) {
    const token = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    const hasSignedAdminCookie = verifyAdminSessionToken(token).valid;
    const hasSupabaseCookie = request.cookies
      .getAll()
      .some((c) => c.name.startsWith('sb-') && c.name.includes('auth-token') && Boolean(c.value));

    if (!hasSignedAdminCookie && !hasSupabaseCookie) {
      if (pathname.startsWith('/api/') || pathname.startsWith('/downloads/')) {
        return NextResponse.json(
          { error: 'Unauthorized: Admin ERP authentication required.' },
          { status: 401, headers: { 'Cache-Control': 'no-store, private' } }
        );
      }
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('redirect', `${pathname}${search}`);
      const res = NextResponse.redirect(loginUrl);
      res.headers.set('Cache-Control', 'no-store, private');
      return res;
    }
  }

  const response = NextResponse.next();
  if (pathname.startsWith('/admin') || pathname.startsWith('/api/') || pathname.startsWith('/downloads/')) {
    response.headers.set('Cache-Control', 'no-store, private');
  }
  return response;
}

export const config = {
  matcher: ['/admin/:path*', '/api/:path*', '/downloads/ecreation-admin.apk']
};
