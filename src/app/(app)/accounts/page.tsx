import * as React from 'react';
import { fetchCoreLookups } from '@/lib/data-queries';
import { AccountsView } from '@/components/accounts/accounts-view';

export const dynamic = 'force-dynamic';

export default async function AccountsPage() {
  const { accounts, categories, parties, settings } = await fetchCoreLookups();

  return (
    <AccountsView
      accounts={accounts}
      categories={categories}
      parties={parties}
      settings={settings}
    />
  );
}
