import * as React from 'react';
import { requireAuthorizedMember } from '@/lib/supabase/require-member';
import {
  fetchCoreLookups,
  fetchCreditCards,
  fetchLoansAndEmis,
  fetchPendingImportsCount,
  fetchTransactions,
} from '@/lib/data-queries';
import { DashboardView } from '@/components/dashboard/dashboard-view';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const { profile } = await requireAuthorizedMember();
  const [
    { accounts, categories, parties, settings },
    transactions,
    { loans, emis },
    cards,
    pendingImportsCount,
  ] = await Promise.all([
    fetchCoreLookups(),
    fetchTransactions(),
    fetchLoansAndEmis(),
    fetchCreditCards(),
    fetchPendingImportsCount(),
  ]);

  return (
    <DashboardView
      profile={profile}
      accounts={accounts}
      transactions={transactions}
      categories={categories}
      parties={parties}
      loans={loans}
      emis={emis}
      cards={cards}
      settings={settings}
      pendingImportsCount={pendingImportsCount}
    />
  );
}
