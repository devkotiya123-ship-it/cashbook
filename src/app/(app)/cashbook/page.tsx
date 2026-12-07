import * as React from 'react';
import { fetchCoreLookups, fetchTransactions } from '@/lib/data-queries';
import { CashbookView } from '@/components/cashbook/cashbook-view';

export const dynamic = 'force-dynamic';

export default async function CashbookPage({
  searchParams,
}: {
  searchParams: Promise<{ account?: string }>;
}) {
  const params = await searchParams;
  const [{ accounts, categories, parties, members, settings }, transactions] =
    await Promise.all([fetchCoreLookups(), fetchTransactions()]);

  return (
    <CashbookView
      transactions={transactions}
      accounts={accounts}
      categories={categories}
      parties={parties}
      members={members}
      settings={settings}
      initialAccountId={params.account ?? ''}
    />
  );
}
