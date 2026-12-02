import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

function redirectWithCookies(
  request: NextRequest,
  supabaseResponse: NextResponse,
  pathname: string
) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = '';
  const redirectResponse = NextResponse.redirect(url);
  supabaseResponse.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie);
  });
  return redirectResponse;
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // IMPORTANT: Avoid writing any logic between createServerClient and
  // supabase.auth.getUser().
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const isLoginRoute = pathname === '/login' || pathname.startsWith('/login/');
  const isAuthCallbackRoute =
    pathname === '/auth/callback' || pathname.startsWith('/auth/callback/');
  const isPendingRoute =
    pathname === '/pending-approval' ||
    pathname.startsWith('/pending-approval/');

  // Allow OAuth callback route to complete uninterrupted
  if (isAuthCallbackRoute) {
    return supabaseResponse;
  }

  // Unauthenticated users can only view /login
  if (!user) {
    if (!isLoginRoute) {
      return redirectWithCookies(request, supabaseResponse, '/login');
    }
    return supabaseResponse;
  }

  // Authenticated user: resolve authoritative role_id from public.users,
  // falling back to user_metadata.role_id (and finally 1 / Pending).
  let roleId: number | null = null;

  const { data: profile } = await supabase
    .from('users')
    .select('role_id')
    .eq('id', user.id)
    .maybeSingle();

  if (profile && typeof profile.role_id === 'number') {
    roleId = profile.role_id;
  } else if (user.user_metadata?.role_id !== undefined) {
    const parsed = Number(user.user_metadata.role_id);
    if (!Number.isNaN(parsed)) {
      roleId = parsed;
    }
  }

  const effectiveRoleId = roleId ?? 1;

  if (effectiveRoleId <= 1) {
    if (!isPendingRoute && !isLoginRoute) {
      return redirectWithCookies(request, supabaseResponse, '/pending-approval');
    }
    return supabaseResponse;
  }

  // Approved staff/admin (role_id > 1): redirect away from auth holding screens
  if (isLoginRoute || isPendingRoute) {
    return redirectWithCookies(request, supabaseResponse, '/');
  }

  return supabaseResponse;
}
