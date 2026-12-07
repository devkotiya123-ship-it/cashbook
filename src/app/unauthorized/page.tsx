'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ShieldAlert, LogOut, ArrowLeft } from 'lucide-react';

export default function UnauthorizedPage() {
  const router = useRouter();

  async function handleSwitchAccount() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-slate-50 px-4 py-8">
      <Card className="w-full max-w-md border-rose-200 shadow-lg">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-600">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <CardTitle className="text-xl text-rose-900">Access Restricted</CardTitle>
          <CardDescription>
            This personal finance CashBook is strictly private to Pawan &amp; Dev.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-center">
          <p className="rounded-xl bg-rose-50 px-3 py-2.5 text-xs text-rose-700">
            Your signed-in email is not on the authorized allowlist (`pavankotiya142@gmail.com` or `devkotiya123@gmail.com`). Your session has been blocked by Row Level Security.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button variant="default" className="w-full" onClick={handleSwitchAccount}>
              <LogOut className="h-4 w-4" />
              Switch Account
            </Button>
            <Button variant="outline" className="w-full" asChild>
              <Link href="/login">
                <ArrowLeft className="h-4 w-4" />
                Back to Login
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
