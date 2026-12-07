import * as React from 'react';
import { fetchCoreLookups, fetchCreditCards } from '@/lib/data-queries';
import { CardsView } from '@/components/cards/cards-view';

export const dynamic = 'force-dynamic';

export default async function CreditCardsPage() {
  const [{ accounts, settings }, cards] = await Promise.all([
    fetchCoreLookups(),
    fetchCreditCards(),
  ]);

  return <CardsView cards={cards} accounts={accounts} settings={settings} />;
}
