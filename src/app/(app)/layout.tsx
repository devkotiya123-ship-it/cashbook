import * as React from 'react';
import { requireAuthorizedMember } from '@/lib/supabase/require-member';
import { fetchCoreLookups, fetchPendingImportsCount } from '@/lib/data-queries';
import { AppShell } from '@/components/layout/app-shell';

export const dynamic = 'force-dynamic';

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { profile } = await requireAuthorizedMember();
  const [{ settings }, pendingCount] = await Promise.all([
    fetchCoreLookups(),
    fetchPendingImportsCount(),
  ]);

  return (
    <AppShell
      profile={profile}
      bookName={settings.book_name}
      pendingImportsCount={pendingCount}
    >
      {children}
    </AppShell>
  );
}
