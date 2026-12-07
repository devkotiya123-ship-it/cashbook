import * as React from 'react';
import { requireAuthorizedMember } from '@/lib/supabase/require-member';
import { fetchBookName, fetchPendingImportsCount } from '@/lib/data-queries';
import { AppShell } from '@/components/layout/app-shell';

export const dynamic = 'force-dynamic';

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { profile } = await requireAuthorizedMember();
  const [bookName, pendingCount] = await Promise.all([
    fetchBookName(),
    fetchPendingImportsCount(),
  ]);

  return (
    <AppShell
      profile={profile}
      bookName={bookName}
      pendingImportsCount={pendingCount}
    >
      {children}
    </AppShell>
  );
}
