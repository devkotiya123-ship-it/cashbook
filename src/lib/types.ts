export type UserRole = 'admin';

export interface MemberProfile {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  role: UserRole;
  avatar_url: string | null;
  is_active: boolean;
}

export type AccountType = 'cash' | 'bank' | 'upi' | 'credit_card';

export interface AccountBalance {
  id: string;
  name: string;
  account_type: AccountType;
  institution_name: string | null;
  account_number_last4: string | null;
  opening_balance: number;
  color: string;
  is_default: boolean;
  total_in: number;
  total_out: number;
  transfer_in: number;
  transfer_out: number;
  signed_balance: number;
  current_balance: number;
  created_at: string;
}

export interface CreditCardSummary {
  id: string;
  account_id: string;
  card_name: string;
  issuer: string;
  last4: string | null;
  credit_limit: number;
  billing_date: number;
  due_date: number;
  holder_name: string | null;
  opening_outstanding: number;
  outstanding: number;
  available_credit: number;
  utilization_pct: number;
  created_at: string;
}

export interface Category {
  id: string;
  name: string;
  type: 'cash_in' | 'cash_out' | 'both';
  icon: string;
  color: string;
  is_system: boolean;
}

export interface Party {
  id: string;
  name: string;
  phone: string | null;
  party_type: 'person' | 'merchant' | 'lender' | 'utility' | 'other';
  notes: string | null;
}

export type TransactionType = 'cash_in' | 'cash_out' | 'transfer';

export interface TransactionRecord {
  id: string;
  type: TransactionType;
  amount: number;
  account_id: string;
  to_account_id: string | null;
  category_id: string | null;
  party_id: string | null;
  payment_mode: string;
  note: string | null;
  occurred_at: string;
  source: 'manual' | 'emi' | 'card_payment' | 'email_import';
  created_by: string;
  updated_by: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  account?: { id: string; name: string; account_type: AccountType; color: string } | null;
  to_account?: { id: string; name: string; account_type: AccountType; color: string } | null;
  category?: { id: string; name: string; color: string; icon: string } | null;
  party?: { id: string; name: string } | null;
  creator?: { id: string; full_name: string; email: string } | null;
  updater?: { id: string; full_name: string } | null;
}

export interface LoanSummary {
  id: string;
  lender: string;
  loan_name: string;
  principal: number;
  opening_outstanding: number;
  interest_rate: number;
  emi_amount: number;
  emi_date: number;
  tenure_months: number;
  start_date: string;
  default_account_id: string | null;
  notes: string | null;
  total_emis: number;
  paid_emis: number;
  pending_emis: number;
  total_paid_via_app: number;
  outstanding_balance: number;
  next_emi_due_date: string | null;
  created_at: string;
}

export interface EmiRecord {
  id: string;
  loan_id: string;
  installment_number: number;
  due_date: string;
  amount: number;
  principal_component: number;
  interest_component: number;
  status: 'pending' | 'paid';
  is_preexisting: boolean;
  paid_at: string | null;
  paid_account_id: string | null;
  transaction_id: string | null;
  paid_by: string | null;
  payer?: { full_name: string } | null;
  paid_account?: { name: string } | null;
}

export interface EntryFieldSettings {
  showParty: boolean;
  requireParty: boolean;
  showCategory: boolean;
  requireCategory: boolean;
  showPaymentMode: boolean;
  requirePaymentMode: boolean;
  showNote: boolean;
  requireNote: boolean;
}

export interface AppSettings {
  id: string;
  book_name: string;
  entry_fields: EntryFieldSettings;
  payment_modes: string[];
  updated_at: string;
}

export interface ActivityLog {
  id: string;
  entity_type: string;
  entity_id: string | null;
  action: 'create' | 'update' | 'delete' | 'restore' | 'mark_paid' | 'unmark_paid' | 'approve' | 'reject';
  actor_id: string | null;
  actor_name: string;
  summary: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  created_at: string;
}

export interface GmailConnectionStatus {
  id: string;
  user_id: string;
  gmail_email: string;
  sync_query: string;
  last_synced_at: string | null;
  is_active: boolean;
  updated_at: string;
}

export interface EmailImportRecord {
  id: string;
  owner_user_id: string;
  gmail_message_id: string;
  email_from: string | null;
  email_subject: string | null;
  email_snippet: string | null;
  email_received_at: string | null;
  parsed_type: TransactionType;
  parsed_amount: number;
  parsed_merchant: string | null;
  parsed_account_hint: string | null;
  suggested_account_id: string | null;
  suggested_category_id: string | null;
  suggested_party_id: string | null;
  parsed_payment_mode: string;
  parsed_occurred_at: string;
  confidence: 'high' | 'medium' | 'low';
  parser_rule: string | null;
  status: 'pending' | 'approved' | 'rejected';
  approved_transaction_id: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}
