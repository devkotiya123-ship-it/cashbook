'use client';

import * as React from 'react';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { isEmailAllowed } from '@/lib/auth-constants';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { ShieldCheck, Wallet, Mail, Lock, Sparkles, ArrowRight, AlertCircle, CheckCircle2 } from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'magic' | 'password'>('magic');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isSupabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  async function handleGoogleLogin() {
    const supabase = createClient();
    setError(null);
    setNotice(null);
    setGoogleLoading(true);
    try {
      const redirectTo = `${window.location.origin}/auth/callback`;
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });
      if (oauthError) throw oauthError;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
      setGoogleLoading(false);
    }
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    setError(null);
    setNotice(null);

    const trimmed = email.trim().toLowerCase();
    if (!isEmailAllowed(trimmed)) {
      setError('Access denied: Only Pawan and Dev email accounts are permitted.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'magic') {
        const { error: otpError } = await supabase.auth.signInWithOtp({
          email: trimmed,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });
        if (otpError) throw otpError;
        setNotice(`Magic login link sent to ${trimmed}. Check your inbox!`);
      } else {
        const { data, error: pwError } = await supabase.auth.signInWithPassword({
          email: trimmed,
          password,
        });
        if (pwError) throw pwError;
        if (!isEmailAllowed(data.user?.email)) {
          await supabase.auth.signOut();
          setError('Access denied: Unauthorized email.');
          return;
        }
        router.push('/');
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-gradient-to-b from-indigo-50 via-slate-50 to-white px-4 py-8">
      <div className="w-full max-w-md space-y-5">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-600/25">
            <Wallet className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Kotiya Brothers CashBook
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Shared INR finances for Pawan &amp; Dev
          </p>
        </div>

        <Card className="border-slate-200/90 shadow-lg shadow-slate-200/40">
          <CardHeader className="pb-3">
            <CardTitle>Sign in to your CashBook</CardTitle>
            <CardDescription>
              Protected by strict 2-member access control
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!isSupabaseConfigured && (
              <div
                role="status"
                className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900"
              >
                <p className="font-bold">Supabase Environment Setup Needed</p>
                <p className="mt-1">
                  Copy <code>.env.example</code> to <code>.env.local</code>, add your{' '}
                  <code>NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
                  <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, then restart{' '}
                  <code>npm run dev</code>.
                </p>
              </div>
            )}

            <Button
              type="button"
              variant="outline"
              size="lg"
              className="w-full border-slate-300 bg-white font-semibold text-slate-800 hover:bg-slate-50"
              onClick={handleGoogleLogin}
              disabled={googleLoading || loading}
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              {googleLoading ? 'Redirecting to Google...' : 'Continue with Google'}
            </Button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200" />
              <span className="mx-3 shrink text-xs font-medium text-slate-400">
                OR USE EMAIL
              </span>
              <div className="flex-grow border-t border-slate-200" />
            </div>

            <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('magic');
                  setError(null);
                  setNotice(null);
                }}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  mode === 'magic'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Magic Link
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('password');
                  setError(null);
                  setNotice(null);
                }}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  mode === 'password'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Email &amp; Password
              </button>
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="login-email">Registered Email</Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
                  <Input
                    id="login-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="pavankotiya142@gmail.com"
                    className="pl-9"
                    autoComplete="email"
                  />
                </div>
              </div>

              {mode === 'password' && (
                <div className="space-y-1.5">
                  <Label htmlFor="login-password">Password</Label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
                    <Input
                      id="login-password"
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="pl-9"
                      autoComplete="current-password"
                    />
                  </div>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {notice && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-700"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{notice}</span>
                </div>
              )}

              <Button type="submit" size="lg" className="w-full" disabled={loading || googleLoading}>
                {mode === 'magic' ? (
                  <>
                    <Sparkles className="h-4 w-4" />
                    {loading ? 'Sending link...' : 'Send Magic Link'}
                  </>
                ) : (
                  <>
                    {loading ? 'Signing in...' : 'Sign In'}
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </form>

            <div className="flex items-start gap-2.5 rounded-xl bg-indigo-50/70 px-3 py-2.5 text-xs text-indigo-800">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
              <div>
                <p className="font-semibold">Private Family Book (Admin Only)</p>
                <p className="mt-0.5 text-indigo-700/80">
                  Authorized for Pawan &amp; Dev only. All other Google or email logins are automatically blocked.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
