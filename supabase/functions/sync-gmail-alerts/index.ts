// Supabase Edge Function: sync-gmail-alerts
// Reads Gmail alert emails (gmail.readonly scope) for Pawan & Dev,
// parses Indian bank/UPI/credit card alerts, and inserts `pending` rows into `email_imports`.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ALLOWED_EMAILS = new Set([
  'pavankotiya142@gmail.com',
  'devkotiya123@gmail.com',
]);

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
};

const AMOUNT_REGEXES = [
  /(?:INR|Rs\.?|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
  /(?:amount\s*(?:of|:)?\s*(?:INR|Rs\.?|₹)?\s*)([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
];
const DEBIT_KEYWORDS =
  /\b(debited|spent|paid|sent|withdrawn|purchase|txn\s*of|charged|deducted|payment\s+of|autopay)\b/i;
const CREDIT_KEYWORDS =
  /\b(credited|received|deposited|refund(?:ed)?|cashback|reversed)\b/i;
const ACCOUNT_LAST4_REGEXES = [
  /(?:a\/c|acct|account|card)\s*(?:no\.?|number|ending\s*(?:with|in)?|xx+|\*+)?\s*[x*]*([0-9]{4})\b/i,
  /\b(?:xx|x\*|\*{2,})([0-9]{4})\b/i,
];
const MERCHANT_REGEXES = [
  /\b(?:at|to|towards|info[:\s]+(?:upi\/p2[ma]\/[^/]+\/)?)\s+([A-Za-z0-9][A-Za-z0-9 &._'-]{1,45}?)(?=\s+(?:on|via|using|from|ref|upi|avl|available|not|if|dated|for)\b|[.,;\n]|$)/i,
  /\bVPA\s+([a-z0-9._-]+@[a-z0-9]+)/i,
  /\bUPI\/(?:P2M|P2A|DR|CR)\/[^/]+\/([^/\n;]{2,40})/i,
];
const IST_DATE_REGEX =
  /\b(\d{1,2})[-/](\d{1,2}|[A-Za-z]{3})[-/](\d{2,4})(?:\s*(?:at|,)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?/i;
const MONTH_MAP: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function stripHtml(text: string): string {
  return text
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeBase64Url(data: string): string {
  const normalized = data.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const bytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

interface GmailPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPart[];
}

function extractGmailBody(payload?: GmailPart): string {
  if (!payload) return '';
  let plain = '';
  let html = '';

  const walk = (part: GmailPart) => {
    if (part.body?.data) {
      const text = decodeBase64Url(part.body.data);
      if (part.mimeType === 'text/plain') plain += ` ${text}`;
      else if (part.mimeType === 'text/html') html += ` ${text}`;
      else if (!plain) plain += ` ${text}`;
    }
    if (part.parts) {
      for (const child of part.parts) walk(child);
    }
  };

  walk(payload);
  return plain.trim() || stripHtml(html);
}

function parseIndianDateToISO(text: string, fallbackDate?: string): string {
  const match = text.match(IST_DATE_REGEX);
  if (match) {
    const day = Number(match[1]);
    const rawMonth = match[2];
    const month = /^\d+$/.test(rawMonth)
      ? Number(rawMonth)
      : MONTH_MAP[rawMonth.toLowerCase().slice(0, 3)] ?? 0;
    let year = Number(match[3]);
    if (year < 100) year += 2000;

    if (day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 2020 && year <= 2099) {
      let hour = match[4] ? Number(match[4]) : 12;
      const minute = match[5] ? Number(match[5]) : 0;
      const second = match[6] ? Number(match[6]) : 0;
      const ampm = match[7]?.toUpperCase();
      if (ampm === 'PM' && hour < 12) hour += 12;
      if (ampm === 'AM' && hour === 12) hour = 0;

      const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}+05:30`;
      const parsed = new Date(iso);
      if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
    }
  }
  if (fallbackDate) {
    const d = new Date(fallbackDate);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return new Date().toISOString();
}

function detectPaymentMode(text: string): string {
  if (/\bcredit\s*card\b/i.test(text)) return 'Credit Card';
  if (/\bdebit\s*card\b|\batm\b/i.test(text)) return 'Debit Card';
  if (/\bupi\b|\bvpa\b|gpay|phonepe|paytm|bhim|@ok|@ybl|@ibl|@axl/i.test(text)) return 'UPI';
  if (/\bimps\b/i.test(text)) return 'IMPS';
  if (/\bneft\b/i.test(text)) return 'NEFT';
  if (/\bnach\b|\bauto[- ]?debit\b|\be-mandate\b/i.test(text)) return 'Auto Debit / NACH';
  return 'Bank Transfer';
}

function detectBankHint(text: string, fromEmail?: string): string | null {
  const source = `${fromEmail ?? ''} ${text}`;
  const banks: [string, RegExp][] = [
    ['HDFC', /\bhdfc\b/i],
    ['ICICI', /\bicici\b/i],
    ['SBI', /\bsbi\b|state bank/i],
    ['Axis', /\baxis\b/i],
    ['Kotak', /\bkotak\b/i],
    ['IDFC First', /\bidfc\b/i],
    ['IndusInd', /\bindusind\b/i],
    ['Federal', /\bfederal\b/i],
    ['GPay', /\bgpay\b|google pay/i],
    ['PhonePe', /\bphonepe\b/i],
    ['Paytm', /\bpaytm\b/i],
  ];
  for (const [label, rx] of banks) {
    if (rx.test(source)) return label;
  }
  return null;
}

function parseAlert(subject: string, body: string, from: string, receivedAt: string) {
  const combined = `${stripHtml(subject)} ${stripHtml(body)}`.trim();
  if (/\b(?:otp|one time password|verification code)\b/i.test(combined) && !DEBIT_KEYWORDS.test(combined)) {
    return null;
  }

  let amount: number | null = null;
  for (const rx of AMOUNT_REGEXES) {
    const m = combined.match(rx);
    if (m?.[1]) {
      const val = Number(m[1].replace(/,/g, ''));
      if (Number.isFinite(val) && val > 0 && val < 100_000_000) {
        amount = Math.round(val * 100) / 100;
        break;
      }
    }
  }

  const isDebit = DEBIT_KEYWORDS.test(combined);
  const isCredit = CREDIT_KEYWORDS.test(combined);
  if (!amount || (!isDebit && !isCredit)) return null;

  let type: 'cash_in' | 'cash_out' = 'cash_out';
  if (isCredit && !isDebit) type = 'cash_in';
  else if (isCredit && isDebit) {
    const debitPos = combined.search(DEBIT_KEYWORDS);
    const creditPos = combined.search(CREDIT_KEYWORDS);
    type = creditPos >= 0 && creditPos < debitPos ? 'cash_in' : 'cash_out';
  }

  let accountLast4: string | null = null;
  for (const rx of ACCOUNT_LAST4_REGEXES) {
    const m = combined.match(rx);
    if (m?.[1]) {
      accountLast4 = m[1];
      break;
    }
  }

  let merchant: string | null = null;
  for (const rx of MERCHANT_REGEXES) {
    const m = combined.match(rx);
    if (m?.[1]) {
      const cand = m[1].trim().replace(/\s+/g, ' ');
      if (cand.length >= 2 && !/^(?:your|the|account|a\/c|card|bank)$/i.test(cand)) {
        merchant = cand;
        break;
      }
    }
  }

  const bankHint = detectBankHint(combined, from);
  const accountHint =
    bankHint && accountLast4
      ? `${bankHint} XX${accountLast4}`
      : bankHint ?? (accountLast4 ? `XX${accountLast4}` : null);

  const confidence: 'high' | 'medium' | 'low' =
    amount && accountHint && merchant ? 'high' : amount && (accountHint || merchant) ? 'medium' : 'low';

  return {
    type,
    amount,
    merchant,
    accountHint,
    accountLast4,
    paymentMode: detectPaymentMode(combined),
    occurredAt: parseIndianDateToISO(combined, receivedAt),
    confidence,
    rule: bankHint ? `indian_bank_${bankHint.toLowerCase().replace(/\s+/g, '_')}` : 'generic_inr_alert',
  };
}

async function refreshGoogleAccessToken(refreshToken: string) {
  const clientId = Deno.env.get('GOOGLE_CLIENT_ID');
  const clientSecret = Deno.env.get('GOOGLE_CLIENT_SECRET');
  if (!clientId || !clientSecret) {
    throw new Error('GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET not configured on Edge Function.');
  }

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });

  const json = await res.json();
  if (!res.ok || !json.access_token) {
    throw new Error(json.error_description || 'Failed to refresh Gmail access token.');
  }
  return {
    accessToken: json.access_token as string,
    expiresIn: Number(json.expires_in ?? 3500),
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const cronSecret = Deno.env.get('GMAIL_SYNC_CRON_SECRET');

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const reqCronSecret = req.headers.get('x-cron-secret');
    const authHeader = req.headers.get('Authorization');

    let targetUserId: string | null = null;

    if (cronSecret && reqCronSecret === cronSecret) {
      targetUserId = null; // Sync all active connections
    } else if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.slice(7);
      const { data: userRes, error: authErr } = await admin.auth.getUser(token);
      if (authErr || !userRes.user || !ALLOWED_EMAILS.has((userRes.user.email ?? '').toLowerCase())) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        });
      }
      targetUserId = userRes.user.id;
    } else {
      return new Response(JSON.stringify({ error: 'Missing authorization' }), {
        status: 401,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    let connQuery = admin.from('gmail_connections').select('*').eq('is_active', true);
    if (targetUserId) {
      connQuery = connQuery.eq('user_id', targetUserId);
    }

    const { data: connections, error: connErr } = await connQuery;
    if (connErr) throw connErr;

    if (!connections || connections.length === 0) {
      return new Response(
        JSON.stringify({ ok: true, syncedConnections: 0, scannedMessages: 0, insertedPending: 0 }),
        { status: 200, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    const [{ data: accounts }, { data: parties }] = await Promise.all([
      admin.from('accounts').select('id, name, institution_name, account_number_last4').is('deleted_at', null),
      admin.from('parties').select('id, name').is('deleted_at', null),
    ]);

    let scannedMessages = 0;
    let insertedPending = 0;

    for (const conn of connections) {
      const { accessToken, expiresIn } = await refreshGoogleAccessToken(conn.refresh_token);

      await admin
        .from('gmail_connections')
        .update({
          access_token: accessToken,
          token_expires_at: new Date(Date.now() + expiresIn * 1000).toISOString(),
        })
        .eq('id', conn.id);

      const q = encodeURIComponent(conn.sync_query);
      const listRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${q}&maxResults=25`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );

      if (!listRes.ok) {
        const errText = await listRes.text();
        throw new Error(`Gmail list error: ${errText}`);
      }

      const listData = await listRes.json();
      const messages = (listData.messages ?? []) as { id: string }[];
      if (messages.length === 0) {
        await admin
          .from('gmail_connections')
          .update({ last_synced_at: new Date().toISOString() })
          .eq('id', conn.id);
        continue;
      }

      const messageIds = messages.map((m) => m.id);
      const { data: existingRows } = await admin
        .from('email_imports')
        .select('gmail_message_id')
        .eq('owner_user_id', conn.user_id)
        .in('gmail_message_id', messageIds);

      const seen = new Set((existingRows ?? []).map((r) => r.gmail_message_id));

      for (const msgRef of messages) {
        if (seen.has(msgRef.id)) continue;
        scannedMessages += 1;

        const msgRes = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${msgRef.id}?format=full`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        if (!msgRes.ok) continue;

        const msgJson = await msgRes.json();
        const headers = (msgJson.payload?.headers ?? []) as { name: string; value: string }[];
        const getHeader = (name: string) =>
          headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';

        const subject = getHeader('Subject');
        const from = getHeader('From');
        const dateHeader = getHeader('Date');
        const receivedAt = msgJson.internalDate
          ? new Date(Number(msgJson.internalDate)).toISOString()
          : dateHeader
          ? new Date(dateHeader).toISOString()
          : new Date().toISOString();

        const body = extractGmailBody(msgJson.payload);
        const parsed = parseAlert(subject, body || msgJson.snippet || '', from, receivedAt);
        if (!parsed) continue;

        let matchedAccountId: string | null = null;
        if (accounts) {
          if (parsed.accountLast4) {
            matchedAccountId =
              accounts.find((a) => a.account_number_last4 === parsed.accountLast4)?.id ?? null;
          }
          if (!matchedAccountId && parsed.accountHint) {
            const word = parsed.accountHint.split(' ')[0].toLowerCase();
            matchedAccountId =
              accounts.find(
                (a) =>
                  a.name.toLowerCase().includes(word) ||
                  (a.institution_name ?? '').toLowerCase().includes(word)
              )?.id ?? null;
          }
        }

        let matchedPartyId: string | null = null;
        if (parties && parsed.merchant) {
          const mLow = parsed.merchant.toLowerCase();
          matchedPartyId =
            parties.find(
              (p) => mLow.includes(p.name.toLowerCase()) || p.name.toLowerCase().includes(mLow)
            )?.id ?? null;
        }

        const { error: insertErr } = await admin.from('email_imports').upsert(
          {
            owner_user_id: conn.user_id,
            gmail_message_id: msgRef.id,
            email_from: from,
            email_subject: subject,
            email_snippet: (msgJson.snippet || body).slice(0, 280),
            email_received_at: receivedAt,
            parsed_type: parsed.type,
            parsed_amount: parsed.amount,
            parsed_merchant: parsed.merchant,
            parsed_account_hint: parsed.accountHint,
            suggested_account_id: matchedAccountId,
            suggested_party_id: matchedPartyId,
            parsed_payment_mode: parsed.paymentMode,
            parsed_occurred_at: parsed.occurredAt,
            confidence: parsed.confidence,
            parser_rule: parsed.rule,
            status: 'pending',
          },
          { onConflict: 'owner_user_id,gmail_message_id', ignoreDuplicates: true }
        );

        if (!insertErr) insertedPending += 1;
      }

      await admin
        .from('gmail_connections')
        .update({ last_synced_at: new Date().toISOString() })
        .eq('id', conn.id);
    }

    return new Response(
      JSON.stringify({
        ok: true,
        syncedConnections: connections.length,
        scannedMessages,
        insertedPending,
      }),
      { status: 200, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Sync failed' }),
      { status: 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  }
});
