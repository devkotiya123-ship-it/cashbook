import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isEmailAllowed } from '@/lib/auth-constants';

const PUBLIC_PATHS = [
  '/login',
  '/auth/callback',
  '/unauthorized',
  '/manifest.webmanifest',
  '/manifest.json',
  '/apple-icon',
  '/icon',
  '/icons',
  '/favicon.ico',
];

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const pathname = request.nextUrl.pathname;

  if (!supabaseUrl || !supabaseAnonKey) {
    if (pathname !== '/login') {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/login';
      loginUrl.searchParams.set('setup', 'missing_env');
      return NextResponse.redirect(loginUrl);
    }
    return supabaseResponse;
  }

  const isPublicPath = PUBLIC_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );

  // Fast-path: if there is no Supabase auth cookie at all, avoid a network roundtrip
  const hasAuthCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith('sb-') && c.name.includes('-auth-token'));

  if (!hasAuthCookie) {
    if (!isPublicPath) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/login';
      return NextResponse.redirect(loginUrl);
    }
    return supabaseResponse;
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // getClaims() verifies JWT via cached JWKS / local WebCrypto when asymmetric,
  // avoiding a remote Auth server hop on every route transition.
  const { data: claimsData } = await supabase.auth.getClaims();
  const email = claimsData?.claims?.email as string | undefined;

  if (!claimsData?.claims?.sub) {
    if (!isPublicPath) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/login';
      return NextResponse.redirect(loginUrl);
    }
    return supabaseResponse;
  }

  // Strictly block anyone except Pawan and Dev
  if (!isEmailAllowed(email)) {
    await supabase.auth.signOut();
    if (pathname !== '/unauthorized') {
      const unauthUrl = request.nextUrl.clone();
      unauthUrl.pathname = '/unauthorized';
      unauthUrl.searchParams.set('reason', 'not_allowed');
      return NextResponse.redirect(unauthUrl);
    }
    return supabaseResponse;
  }

  if (pathname === '/login') {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = '/';
    return NextResponse.redirect(homeUrl);
  }

  return supabaseResponse;
}
