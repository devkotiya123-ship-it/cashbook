import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isEmailAllowed } from '@/lib/auth-constants';

export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !isEmailAllowed(user.email)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    return NextResponse.json({ error: 'Missing active session token' }, { status: 401 });
  }

  const fnUrl =
    process.env.SUPABASE_GMAIL_SYNC_FUNCTION_URL ||
    `${process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '')}/functions/v1/sync-gmail-alerts`;

  try {
    const fnRes = await fetch(fnUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ trigger: 'manual' }),
    });

    const payload = await fnRes.json();
    if (!fnRes.ok) {
      return NextResponse.json(
        { error: payload.error || 'Edge Function returned an error.' },
        { status: fnRes.status }
      );
    }

    return NextResponse.json(payload);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Failed to invoke sync-gmail-alerts Edge Function: ${err.message}`
            : 'Edge Function unreachable.',
      },
      { status: 502 }
    );
  }
}
