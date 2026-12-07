import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import type {
  AccountBalance,
  ActivityLog,
  AppSettings,
  Category,
  CreditCardSummary,
  EmailImportRecord,
  EmiRecord,
  GmailConnectionStatus,
  LoanSummary,
  MemberProfile,
  Party,
  TransactionRecord,
} from '@/lib/types';

export const fetchBookName = cache(async (): Promise<string> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from('app_settings')
    .select('book_name')
    .eq('id', 'default')
    .maybeSingle();
  return data?.book_name ?? 'Pawan & Dev CashBook';
});

export const fetchCoreLookups = cache(async () => {
  const supabase = await createClient();

  const [accountsRes, categoriesRes, partiesRes, settingsRes, membersRes] =
    await Promise.all([
      supabase
        .from('account_balances')
        .select('*')
        .order('is_default', { ascending: false })
        .order('account_type', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('categories')
        .select('id, name, type, icon, color, is_system')
        .is('deleted_at', null)
        .order('name', { ascending: true }),
      supabase
        .from('parties')
        .select('id, name, phone, party_type, notes')
        .is('deleted_at', null)
        .order('name', { ascending: true }),
      supabase.from('app_settings').select('*').eq('id', 'default').maybeSingle(),
      supabase
        .from('profiles')
        .select('id, email, full_name, phone, role, avatar_url, is_active')
        .order('full_name', { ascending: true }),
    ]);

  const settings: AppSettings = settingsRes.data ?? {
    id: 'default',
    book_name: 'Pawan & Dev CashBook',
    entry_fields: {
      showParty: true,
      requireParty: false,
      showCategory: true,
      requireCategory: false,
      showPaymentMode: true,
      requirePaymentMode: true,
      showNote: true,
      requireNote: false,
    },
    payment_modes: [
      'Cash',
      'UPI',
      'Bank Transfer',
      'IMPS',
      'NEFT',
      'Debit Card',
      'Credit Card',
      'Auto Debit / NACH',
    ],
    updated_at: new Date().toISOString(),
  };

  return {
    accounts: (accountsRes.data ?? []) as AccountBalance[],
    categories: (categoriesRes.data ?? []) as Category[],
    parties: (partiesRes.data ?? []) as Party[],
    settings,
    members: (membersRes.data ?? []) as MemberProfile[],
  };
});

export const fetchTransactions = cache(async (): Promise<TransactionRecord[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('transactions')
    .select(
      `
      id, type, amount, account_id, to_account_id, category_id, party_id,
      payment_mode, note, occurred_at, source, created_by, updated_by,
      deleted_at, created_at, updated_at,
      account:accounts!transactions_account_id_fkey(id, name, account_type, color),
      to_account:accounts!transactions_to_account_id_fkey(id, name, account_type, color),
      category:categories!transactions_category_id_fkey(id, name, color, icon),
      party:parties!transactions_party_id_fkey(id, name),
      creator:profiles!transactions_created_by_fkey(id, full_name, email),
      updater:profiles!transactions_updated_by_fkey(id, full_name)
    `
    )
    .is('deleted_at', null)
    .order('occurred_at', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error loading transactions:', error.message);
    return [];
  }

  return (data ?? []) as unknown as TransactionRecord[];
});

export const fetchLoansAndEmis = cache(async (): Promise<{
  loans: LoanSummary[];
  emis: EmiRecord[];
}> => {
  const supabase = await createClient();
  const [loansRes, emisRes] = await Promise.all([
    supabase
      .from('loan_summaries')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase
      .from('emis')
      .select(
        `
        id, loan_id, installment_number, due_date, amount,
        principal_component, interest_component, status, is_preexisting,
        paid_at, paid_account_id, transaction_id, paid_by,
        payer:profiles!emis_paid_by_fkey(full_name),
        paid_account:accounts!emis_paid_account_id_fkey(name)
      `
      )
      .is('deleted_at', null)
      .order('installment_number', { ascending: true }),
  ]);

  return {
    loans: (loansRes.data ?? []) as LoanSummary[],
    emis: (emisRes.data ?? []) as unknown as EmiRecord[],
  };
});

export const fetchCreditCards = cache(async (): Promise<CreditCardSummary[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from('credit_card_summaries')
    .select('*')
    .order('card_name', { ascending: true });
  return (data ?? []) as CreditCardSummary[];
});

export const fetchPendingImportsCount = cache(async (): Promise<number> => {
  const supabase = await createClient();
  const { count } = await supabase
    .from('email_imports')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'pending')
    .is('deleted_at', null);
  return count ?? 0;
});

export const fetchEmailImports = cache(async (): Promise<{
  imports: EmailImportRecord[];
  gmailConnections: GmailConnectionStatus[];
}> => {
  const supabase = await createClient();
  const [importsRes, connRes] = await Promise.all([
    supabase
      .from('email_imports')
      .select('*')
      .is('deleted_at', null)
      .order('parsed_occurred_at', { ascending: false })
      .limit(100),
    supabase.rpc('get_gmail_connection_statuses'),
  ]);

  return {
    imports: (importsRes.data ?? []) as EmailImportRecord[],
    gmailConnections: (connRes.data ?? []) as GmailConnectionStatus[],
  };
});

export const fetchActivityLogs = cache(async (limit = 100): Promise<ActivityLog[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from('activity_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  return (data ?? []) as ActivityLog[];
});
