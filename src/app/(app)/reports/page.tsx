import * as React from 'react';
import { fetchCoreLookups, fetchTransactions } from '@/lib/data-queries';
import { ReportsView } from '@/components/reports/reports-view';

export const dynamic = 'force-dynamic';

export default async function ReportsPage() {
  const [{ members, settings }, transactions] = await Promise.all([
    fetchCoreLookups(),
    fetchTransactions(),
  ]);

  return (
    <ReportsView
      transactions={transactions}
      members={members}
      settings={settings}
    />
  );
}
