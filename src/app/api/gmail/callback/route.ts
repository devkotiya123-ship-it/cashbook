import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { isEmailAllowed } from '@/lib/auth-constants';

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const oauthError = searchParams.get('error');
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const expectedState = request.cookies.get('gmail_oauth_state')?.value;

  const origin = (process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin).replace(
    /\/$/,
    ''
  );

  if (oauthError) {
    return NextResponse.redirect(
      `${origin}/imports?error=${encodeURIComponent(oauthError)}`
    );
  }

  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(`${origin}/imports?error=invalid_oauth_state`);
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !isEmailAllowed(user.email)) {
    return NextResponse.redirect(`${origin}/unauthorized`);
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return NextResponse.redirect(`${origin}/imports?error=missing_google_credentials`);
  }

  const redirectUri = `${origin}/api/gmail/callback`;
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  const tokenJson = await tokenRes.json();
  if (!tokenRes.ok || !tokenJson.access_token) {
    const errCode =
      tokenJson?.error === 'redirect_uri_mismatch'
        ? 'redirect_uri_mismatch'
        : 'token_exchange_failed';
    return NextResponse.redirect(`${origin}/imports?error=${errCode}`);
  }

  // Fetch connected Gmail email address
  const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  const profileJson = await profileRes.json();
  const gmailEmail = ((profileJson.email as string | undefined) || user.email || '')
    .trim()
    .toLowerCase();

  if (!isEmailAllowed(gmailEmail)) {
    return NextResponse.redirect(`${origin}/imports?error=unauthorized_gmail`);
  }

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from('gmail_connections')
    .select('refresh_token')
    .eq('user_id', user.id)
    .maybeSingle();

  const refreshToken =
    (tokenJson.refresh_token as string | undefined) || existing?.refresh_token;

  if (!refreshToken) {
    return NextResponse.redirect(`${origin}/imports?error=missing_refresh_token`);
  }

  const expiresIn = Number(tokenJson.expires_in ?? 3500);
  const { error: upsertErr } = await admin.from('gmail_connections').upsert(
    {
      user_id: user.id,
      gmail_email: gmailEmail,
      refresh_token: refreshToken,
      access_token: tokenJson.access_token,
      token_expires_at: new Date(Date.now() + expiresIn * 1000).toISOString(),
      is_active: true,
    },
    { onConflict: 'user_id' }
  );

  if (upsertErr) {
    return NextResponse.redirect(`${origin}/imports?error=db_save_failed`);
  }

  const response = NextResponse.redirect(`${origin}/imports?connected=1`);
  response.cookies.delete('gmail_oauth_state');
  return response;
}
