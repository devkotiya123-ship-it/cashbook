'use client';

import * as React from 'react';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import {
  approveEmailImportAction,
  disconnectGmailAction,
  parseTestAlertEmailAction,
  rejectEmailImportAction,
} from '@/lib/actions/imports';
import {
  formatINR,
  formatISTDateTime,
  istDateTimeLocalToISO,
  toISTDateTimeLocalValue,
} from '@/lib/format';
import type {
  AccountBalance,
  AppSettings,
  Category,
  EmailImportRecord,
  GmailConnectionStatus,
  MemberProfile,
  Party,
  TransactionType,
} from '@/lib/types';
import {
  MailCheck,
  RefreshCw,
  Check,
  X,
  FlaskConical,
  Link2,
  Unlink,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface ImportsViewProps {
  profile: MemberProfile;
  imports: EmailImportRecord[];
  gmailConnections: GmailConnectionStatus[];
  accounts: AccountBalance[];
  categories: Category[];
  parties: Party[];
  settings: AppSettings;
  oauthError?: string | null;
  oauthConnected?: boolean;
  isGmailOAuthConfigured?: boolean;
}

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  missing_google_client_id:
    'GOOGLE_CLIENT_ID is missing on the server. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel / .env.local and redeploy.',
  missing_google_credentials:
    'GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is missing on the server. Add both keys and redeploy.',
  access_denied:
    'Google access was denied. Make sure Gmail API is enabled, gmail.readonly scope is saved, and both Pawan & Dev emails are added under Google Auth Platform -> Audience -> Test users.',
  redirect_uri_mismatch:
    'Redirect URI mismatch. Add https://cashbook-flame.vercel.app/api/gmail/callback and http://localhost:3000/api/gmail/callback to Google Cloud OAuth Authorized redirect URIs.',
  token_exchange_failed:
    'Google OAuth token exchange failed. Check that GOOGLE_CLIENT_SECRET matches your Google Cloud Web client.',
  missing_refresh_token:
    'Google did not return a refresh token. Remove app access once in Google Account security and reconnect.',
  unauthorized_gmail:
    'Only pavankotiya142@gmail.com and devkotiya123@gmail.com are allowed to connect Gmail.',
  invalid_oauth_state:
    'OAuth session expired or mismatched. Make sure you start from https://cashbook-flame.vercel.app and try connecting again.',
  db_save_failed:
    'Connected with Google, but failed to save Gmail token to database.',
};

const SAMPLE_ALERTS = [
  {
    label: 'HDFC UPI Debit',
    from: 'alerts@hdfcbank.net',
    subject: 'HDFC Bank UPI transaction alert',
    body: 'Rs. 1,450.00 debited from A/c XX4321 on 07-12-2026 at Swiggy Instamart via UPI. Ref 634128901234.',
  },
  {
    label: 'ICICI Credit Card',
    from: 'credit_cards@icicibank.com',
    subject: 'Transaction Alert on ICICI Credit Card XX5678',
    body: 'INR 3,299.00 spent on ICICI Credit Card ending 5678 at Amazon India on 07-12-2026 at 04:15 PM.',
  },
  {
    label: 'SBI Credit / Salary',
    from: 'cbssbi.cas@alerts.sbi.co.in',
    subject: 'Credit alert in SBI Account',
    body: 'Your A/c XX9012 is credited with Rs. 65,000.00 on 01-12-2026 towards Salary Deposit via NEFT.',
  },
];

function PendingImportCard({
  item,
  accounts,
  categories,
  parties,
  settings,
}: {
  item: EmailImportRecord;
  accounts: AccountBalance[];
  categories: Category[];
  parties: Party[];
  settings: AppSettings;
}) {
  const defaultAccount =
    item.suggested_account_id ??
    accounts.find((a) => a.account_type !== 'credit_card')?.id ??
    accounts[0]?.id ??
    '';

  const [type, setType] = useState<TransactionType>(item.parsed_type);
  const [amount, setAmount] = useState(String(item.parsed_amount));
  const [accountId, setAccountId] = useState(defaultAccount);
  const [toAccountId, setToAccountId] = useState(
    accounts.find((a) => a.id !== defaultAccount)?.id ?? ''
  );
  const [categoryId, setCategoryId] = useState(item.suggested_category_id ?? '');
  const [partyId, setPartyId] = useState(item.suggested_party_id ?? '');
  const [paymentMode, setPaymentMode] = useState(item.parsed_payment_mode || 'UPI');
  const [occurredLocal, setOccurredLocal] = useState(
    toISTDateTimeLocalValue(item.parsed_occurred_at)
  );
  const [note, setNote] = useState(
    item.parsed_merchant || item.email_subject || ''
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const filteredCategories = categories.filter(
    (c) => c.type === 'both' || c.type === type
  );

  async function handleApprove() {
    setErr(null);
    setBusy(true);
    try {
      const res = await approveEmailImportAction({
        importId: item.id,
        type,
        amount: Number(amount),
        accountId,
        toAccountId: type === 'transfer' ? toAccountId : null,
        categoryId: type === 'transfer' ? null : categoryId || null,
        partyId: type === 'transfer' ? null : partyId || null,
        paymentMode,
        note,
        occurredAtIso: istDateTimeLocalToISO(occurredLocal),
      });
      if (!res.ok) setErr(res.error);
    } finally {
      setBusy(false);
    }
  }

  async function handleReject() {
    setErr(null);
    setBusy(true);
    try {
      const res = await rejectEmailImportAction(item.id);
      if (!res.ok) setErr(res.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="border-indigo-200/80">
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge
                variant={
                  item.confidence === 'high'
                    ? 'success'
                    : item.confidence === 'medium'
                    ? 'warning'
                    : 'secondary'
                }
              >
                {item.confidence} confidence
              </Badge>
              {item.parsed_account_hint && (
                <Badge variant="default">{item.parsed_account_hint}</Badge>
              )}
              <span className="text-[11px] text-slate-400">
                {formatISTDateTime(item.parsed_occurred_at)}
              </span>
            </div>
            <p className="truncate text-sm font-bold text-slate-900">
              {item.email_subject || 'Bank Alert'}
            </p>
            <p className="text-xs text-slate-500">{item.email_from}</p>
          </div>
          <span
            className={cn(
              'tabular-nums text-lg font-extrabold',
              type === 'cash_in'
                ? 'text-emerald-600'
                : type === 'cash_out'
                ? 'text-rose-600'
                : 'text-indigo-600'
            )}
          >
            {formatINR(Number(amount || 0))}
          </span>
        </div>

        {item.email_snippet && (
          <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
            {item.email_snippet}
          </p>
        )}

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="space-y-1">
            <Label>Type</Label>
            <Select
              value={type}
              onChange={(e) => setType(e.target.value as TransactionType)}
            >
              <option value="cash_out">Cash Out</option>
              <option value="cash_in">Cash In</option>
              <option value="transfer">Transfer</option>
            </Select>
          </div>

          <div className="space-y-1">
            <Label>Amount (₹)</Label>
            <Input
              type="number"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>

          <div className="space-y-1">
            <Label>{type === 'transfer' ? 'From Account' : 'Account'}</Label>
            <Select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </div>

          {type === 'transfer' ? (
            <div className="space-y-1">
              <Label>To Account</Label>
              <Select
                value={toAccountId}
                onChange={(e) => setToAccountId(e.target.value)}
              >
                {accounts
                  .filter((a) => a.id !== accountId)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </Select>
            </div>
          ) : (
            <div className="space-y-1">
              <Label>Category</Label>
              <Select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <option value="">Uncategorized</option>
                {filteredCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
          )}

          {type !== 'transfer' && (
            <div className="space-y-1">
              <Label>Party</Label>
              <Select
                value={partyId}
                onChange={(e) => setPartyId(e.target.value)}
              >
                <option value="">None</option>
                {parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div className="space-y-1">
            <Label>Mode</Label>
            <Select
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value)}
            >
              {settings.payment_modes.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1">
            <Label>Date/Time (IST)</Label>
            <Input
              type="datetime-local"
              value={occurredLocal}
              onChange={(e) => setOccurredLocal(e.target.value)}
            />
          </div>

          <div className="space-y-1 col-span-2 sm:col-span-1">
            <Label>Note</Label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>

        {err && (
          <p className="text-xs text-rose-600">{err}</p>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={handleReject}
            className="text-slate-600"
          >
            <X className="h-4 w-4" />
            Dismiss
          </Button>
          <Button
            size="sm"
            variant="success"
            disabled={busy}
            onClick={handleApprove}
          >
            <Check className="h-4 w-4" />
            {busy ? 'Approving...' : 'Approve & Add to Cashbook'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function ImportsView({
  profile,
  imports,
  gmailConnections,
  accounts,
  categories,
  parties,
  settings,
  oauthError = null,
  oauthConnected = false,
  isGmailOAuthConfigured = true,
}: ImportsViewProps) {
  const router = useRouter();
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(
    oauthConnected
      ? 'Gmail connected successfully! Tap "Sync Gmail Now" to scan bank & UPI alert emails.'
      : null
  );
  const [syncErr, setSyncErr] = useState<string | null>(
    oauthError
      ? OAUTH_ERROR_MESSAGES[oauthError] ?? `Gmail OAuth error: ${oauthError}`
      : null
  );

  const [showTester, setShowTester] = useState(false);
  const [testFrom, setTestFrom] = useState(SAMPLE_ALERTS[0].from);
  const [testSubject, setTestSubject] = useState(SAMPLE_ALERTS[0].subject);
  const [testBody, setTestBody] = useState(SAMPLE_ALERTS[0].body);
  const [testing, setTesting] = useState(false);

  const myConn = gmailConnections.find((c) => c.user_id === profile.id);
  const pending = imports.filter((i) => i.status === 'pending');
  const history = imports.filter((i) => i.status !== 'pending');

  async function handleSyncNow() {
    setSyncMsg(null);
    setSyncErr(null);
    setSyncing(true);
    try {
      const res = await fetch('/api/gmail/sync', { method: 'POST' });
      const json = await res.json();
      if (!res.ok) {
        setSyncErr(json.error || 'Sync failed.');
      } else {
        setSyncMsg(
          `Scanned ${json.scannedMessages ?? 0} messages, created ${json.insertedPending ?? 0} pending entry/entries.`
        );
        router.refresh();
      }
    } catch (err) {
      setSyncErr(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setSyncing(false);
    }
  }

  async function handleTestParse(e: React.FormEvent) {
    e.preventDefault();
    setSyncErr(null);
    setSyncMsg(null);
    setTesting(true);
    try {
      const res = await parseTestAlertEmailAction({
        from: testFrom,
        subject: testSubject,
        body: testBody,
      });
      if (!res.ok) {
        setSyncErr(res.error);
      } else {
        setSyncMsg('Parsed alert added to Pending Approval queue below!');
        setShowTester(false);
      }
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Email Import (Gmail Read-Only)
          </h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Reads bank, UPI &amp; credit card alert emails via Supabase Edge Function for approval before hitting Cashbook
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowTester((v) => !v)}
          >
            <FlaskConical className="h-4 w-4" />
            Test Alert Parser
          </Button>
          {myConn && (
            <Button size="sm" disabled={syncing} onClick={handleSyncNow}>
              <RefreshCw className={cn('h-4 w-4', syncing && 'animate-spin')} />
              {syncing ? 'Syncing Gmail...' : 'Sync Gmail Now'}
            </Button>
          )}
        </div>
      </div>

      {/* Gmail Connection Card */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <MailCheck className="h-4 w-4 text-indigo-600" />
            Gmail Read-Only Connection ({profile.full_name})
          </CardTitle>
          <CardDescription>
            Uses read-only `gmail.readonly` OAuth scope. Emails stay pending until you explicitly approve them.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          {myConn ? (
            <>
              <div className="space-y-0.5 text-xs">
                <div className="flex items-center gap-2">
                  <Badge variant="success">Connected</Badge>
                  <span className="font-semibold text-slate-900">
                    {myConn.gmail_email}
                  </span>
                </div>
                <p className="text-slate-500">
                  Last synced:{' '}
                  {myConn.last_synced_at
                    ? formatISTDateTime(myConn.last_synced_at)
                    : 'Never'}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="text-rose-600 border-rose-200 hover:bg-rose-50"
                onClick={async () => {
                  await disconnectGmailAction();
                  router.refresh();
                }}
              >
                <Unlink className="h-3.5 w-3.5" />
                Disconnect
              </Button>
            </>
          ) : (
            <>
              <p className="text-xs text-slate-600">
                {isGmailOAuthConfigured
                  ? `Not connected yet for ${profile.email}. Connect your Gmail inbox to scan bank/UPI alerts automatically.`
                  : 'Server Gmail OAuth setup incomplete (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET missing).'}
              </p>
              {isGmailOAuthConfigured ? (
                <Button asChild size="sm">
                  <a href="/api/gmail/connect">
                    <Link2 className="h-4 w-4" />
                    Connect Gmail (Read-Only)
                  </a>
                </Button>
              ) : (
                <Button size="sm" variant="outline" disabled>
                  <Link2 className="h-4 w-4" />
                  Setup Pending
                </Button>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {syncMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{syncMsg}</span>
        </div>
      )}

      {syncErr && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{syncErr}</span>
        </div>
      )}

      {/* Parser Test Panel */}
      {showTester && (
        <Card className="border-indigo-200 bg-indigo-50/30">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Test Bank / UPI Email Parser</CardTitle>
            <CardDescription>
              Paste any Indian bank/UPI/credit card alert text or pick a sample to queue a pending entry right now.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {SAMPLE_ALERTS.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => {
                    setTestFrom(s.from);
                    setTestSubject(s.subject);
                    setTestBody(s.body);
                  }}
                  className="rounded-full border border-indigo-200 bg-white px-3 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                >
                  {s.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleTestParse} className="space-y-2.5">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Input
                  placeholder="From email"
                  value={testFrom}
                  onChange={(e) => setTestFrom(e.target.value)}
                />
                <Input
                  placeholder="Email subject"
                  value={testSubject}
                  onChange={(e) => setTestSubject(e.target.value)}
                />
              </div>
              <Textarea
                rows={3}
                placeholder="Paste alert email body..."
                value={testBody}
                onChange={(e) => setTestBody(e.target.value)}
              />
              <Button type="submit" size="sm" disabled={testing}>
                {testing ? 'Parsing...' : 'Parse into Pending Queue'}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Pending Queue */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-bold text-slate-900">
            Pending Approval ({pending.length})
          </h2>
        </div>

        {pending.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-xs text-slate-500">
              No pending email alerts. Connect Gmail and tap &ldquo;Sync Gmail Now&rdquo;, or use &ldquo;Test Alert Parser&rdquo; above.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {pending.map((item) => (
              <PendingImportCard
                key={item.id}
                item={item}
                accounts={accounts}
                categories={categories}
                parties={parties}
                settings={settings}
              />
            ))}
          </div>
        )}
      </section>

      {/* History */}
      {history.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-sm font-bold text-slate-900">
            Reviewed Alerts ({history.length})
          </h2>
          <Card>
            <CardContent className="divide-y divide-slate-100 p-0">
              {history.slice(0, 20).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-800">
                      {item.parsed_merchant || item.email_subject || 'Bank Alert'}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {formatISTDateTime(item.parsed_occurred_at)} · {item.parsed_account_hint || item.parsed_payment_mode}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="tabular-nums font-bold text-slate-700">
                      {formatINR(item.parsed_amount)}
                    </span>
                    <Badge variant={item.status === 'approved' ? 'success' : 'secondary'}>
                      {item.status}
                    </Badge>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </section>
      )}
    </div>
  );
}
