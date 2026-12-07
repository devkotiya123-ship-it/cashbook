import * as React from 'react';
import { fetchCoreLookups, fetchLoansAndEmis } from '@/lib/data-queries';
import { LoansView } from '@/components/loans/loans-view';

export const dynamic = 'force-dynamic';

export default async function LoansPage() {
  const [{ accounts, settings }, { loans, emis }] = await Promise.all([
    fetchCoreLookups(),
    fetchLoansAndEmis(),
  ]);

  return (
    <LoansView
      loans={loans}
      emis={emis}
      accounts={accounts}
      settings={settings}
    />
  );
}
