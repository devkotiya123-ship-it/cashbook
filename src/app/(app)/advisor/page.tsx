import * as React from 'react';
import { requireAuthorizedMember } from '@/lib/supabase/require-member';
import {
  fetchCoreLookups,
  fetchCreditCards,
  fetchLoansAndEmis,
  fetchPendingImportsCount,
  fetchTransactions,
} from '@/lib/data-queries';
import { buildFinanceAudit } from '@/lib/finance-advisor';
import { AdvisorView } from '@/components/advisor/advisor-view';

export const dynamic = 'force-dynamic';

export default async function AdvisorPage() {
  const { profile } = await requireAuthorizedMember();
  const [lookups, transactions, loansData, cards, pendingImportsCount] = await Promise.all([
    fetchCoreLookups(),
    fetchTransactions(),
    fetchLoansAndEmis(),
    fetchCreditCards(),
    fetchPendingImportsCount(),
  ]);

  const audit = buildFinanceAudit({
    accounts: lookups.accounts,
    transactions,
    loans: loansData.loans,
    emis: loansData.emis,
    cards,
    pendingImportsCount,
  });

  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());

  return (
    <AdvisorView
      memberName={profile.full_name}
      initialAudit={audit}
      hasGeminiKey={hasGeminiKey}
    />
  );
}
