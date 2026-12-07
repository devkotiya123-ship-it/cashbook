-- Migration 0001: Core Schema for Pawan & Dev Shared Personal Finance (CashBook)
-- Currency: INR | Timezone: Asia/Kolkata (IST)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Strict 2-user allowlist (Pawan & Dev)
CREATE TABLE IF NOT EXISTS public.allowed_members (
  email text PRIMARY KEY,
  display_name text NOT NULL,
  phone text NOT NULL,
  role text NOT NULL DEFAULT 'admin' CHECK (role IN ('admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.allowed_members (email, display_name, phone, role)
VALUES
  ('pavankotiya142@gmail.com', 'Pawan', '9111547890', 'admin'),
  ('devkotiya123@gmail.com', 'Dev', '9630769191', 'admin')
ON CONFLICT (email) DO UPDATE
SET
  display_name = EXCLUDED.display_name,
  phone = EXCLUDED.phone,
  role = EXCLUDED.role;

-- 2. Member profiles synced from auth.users
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  full_name text NOT NULL,
  phone text NOT NULL,
  role text NOT NULL DEFAULT 'admin' CHECK (role IN ('admin')),
  avatar_url text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Accounts (Cash in Hand, Bank accounts, UPI wallets, Credit Cards)
CREATE TABLE IF NOT EXISTS public.accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  account_type text NOT NULL CHECK (account_type IN ('cash', 'bank', 'upi', 'credit_card')),
  institution_name text,
  account_number_last4 text,
  -- For asset accounts (cash/bank/upi): opening asset balance.
  -- For credit_card accounts: opening outstanding debt (>= 0).
  opening_balance numeric(14, 2) NOT NULL DEFAULT 0,
  color text NOT NULL DEFAULT '#4f46e5',
  is_default boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.profiles(id),
  updated_by uuid REFERENCES public.profiles(id),
  deleted_at timestamptz,
  deleted_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_accounts_active ON public.accounts (account_type) WHERE deleted_at IS NULL;

-- 4. Credit Cards (linked 1:1 with accounts of type 'credit_card')
CREATE TABLE IF NOT EXISTS public.credit_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL UNIQUE REFERENCES public.accounts(id),
  card_name text NOT NULL,
  issuer text NOT NULL,
  last4 text,
  credit_limit numeric(14, 2) NOT NULL DEFAULT 0 CHECK (credit_limit >= 0),
  billing_date smallint NOT NULL CHECK (billing_date BETWEEN 1 AND 31),
  due_date smallint NOT NULL CHECK (due_date BETWEEN 1 AND 31),
  holder_name text DEFAULT 'Shared',
  created_by uuid REFERENCES public.profiles(id),
  updated_by uuid REFERENCES public.profiles(id),
  deleted_at timestamptz,
  deleted_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Categories (editable)
CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  type text NOT NULL CHECK (type IN ('cash_in', 'cash_out', 'both')),
  icon text NOT NULL DEFAULT 'tag',
  color text NOT NULL DEFAULT '#4f46e5',
  is_system boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.profiles(id),
  updated_by uuid REFERENCES public.profiles(id),
  deleted_at timestamptz,
  deleted_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_unique_name
  ON public.categories (lower(name), type) WHERE deleted_at IS NULL;

-- 6. Parties (editable)
CREATE TABLE IF NOT EXISTS public.parties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  phone text,
  party_type text NOT NULL DEFAULT 'merchant' CHECK (party_type IN ('person', 'merchant', 'lender', 'utility', 'other')),
  notes text,
  created_by uuid REFERENCES public.profiles(id),
  updated_by uuid REFERENCES public.profiles(id),
  deleted_at timestamptz,
  deleted_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_parties_unique_name
  ON public.parties (lower(name)) WHERE deleted_at IS NULL;

-- 7. Transactions (Cash In, Cash Out, Transfer)
CREATE TABLE IF NOT EXISTS public.transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type IN ('cash_in', 'cash_out', 'transfer')),
  amount numeric(14, 2) NOT NULL CHECK (amount > 0),
  account_id uuid NOT NULL REFERENCES public.accounts(id),
  to_account_id uuid REFERENCES public.accounts(id),
  category_id uuid REFERENCES public.categories(id),
  party_id uuid REFERENCES public.parties(id),
  payment_mode text NOT NULL DEFAULT 'UPI',
  note text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'emi', 'card_payment', 'email_import')),
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id),
  updated_by uuid REFERENCES public.profiles(id),
  deleted_at timestamptz,
  deleted_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_transfer_accounts CHECK (
    (type = 'transfer' AND to_account_id IS NOT NULL AND to_account_id <> account_id)
    OR
    (type IN ('cash_in', 'cash_out') AND to_account_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_transactions_occurred_at
  ON public.transactions (occurred_at DESC, created_at DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_transactions_account
  ON public.transactions (account_id)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_transactions_to_account
  ON public.transactions (to_account_id)
  WHERE deleted_at IS NULL AND to_account_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_transactions_created_by
  ON public.transactions (created_by)
  WHERE deleted_at IS NULL;

-- 8. Loans
CREATE TABLE IF NOT EXISTS public.loans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lender text NOT NULL,
  loan_name text NOT NULL,
  principal numeric(14, 2) NOT NULL CHECK (principal > 0),
  opening_outstanding numeric(14, 2) NOT NULL CHECK (opening_outstanding >= 0),
  interest_rate numeric(6, 3) NOT NULL DEFAULT 0 CHECK (interest_rate >= 0),
  emi_amount numeric(14, 2) NOT NULL CHECK (emi_amount > 0),
  emi_date smallint NOT NULL CHECK (emi_date BETWEEN 1 AND 31),
  tenure_months integer NOT NULL CHECK (tenure_months > 0 AND tenure_months <= 600),
  start_date date NOT NULL,
  default_account_id uuid REFERENCES public.accounts(id),
  notes text,
  created_by uuid REFERENCES public.profiles(id),
  updated_by uuid REFERENCES public.profiles(id),
  deleted_at timestamptz,
  deleted_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 9. EMIs (schedule per loan)
CREATE TABLE IF NOT EXISTS public.emis (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES public.loans(id),
  installment_number integer NOT NULL CHECK (installment_number > 0),
  due_date date NOT NULL,
  amount numeric(14, 2) NOT NULL CHECK (amount > 0),
  principal_component numeric(14, 2) NOT NULL DEFAULT 0 CHECK (principal_component >= 0),
  interest_component numeric(14, 2) NOT NULL DEFAULT 0 CHECK (interest_component >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid')),
  is_preexisting boolean NOT NULL DEFAULT false,
  paid_at timestamptz,
  paid_account_id uuid REFERENCES public.accounts(id),
  transaction_id uuid REFERENCES public.transactions(id),
  paid_by uuid REFERENCES public.profiles(id),
  created_by uuid REFERENCES public.profiles(id),
  updated_by uuid REFERENCES public.profiles(id),
  deleted_at timestamptz,
  deleted_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_emis_loan_installment
  ON public.emis (loan_id, installment_number) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_emis_due_status
  ON public.emis (status, due_date) WHERE deleted_at IS NULL;

-- 10. App Settings (entry fields customization, payment modes, book metadata)
CREATE TABLE IF NOT EXISTS public.app_settings (
  id text PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  book_name text NOT NULL DEFAULT 'Pawan & Dev CashBook',
  entry_fields jsonb NOT NULL DEFAULT '{
    "showParty": true,
    "requireParty": false,
    "showCategory": true,
    "requireCategory": false,
    "showPaymentMode": true,
    "requirePaymentMode": true,
    "showNote": true,
    "requireNote": false
  }'::jsonb,
  payment_modes text[] NOT NULL DEFAULT ARRAY[
    'Cash',
    'UPI',
    'Bank Transfer',
    'IMPS',
    'NEFT',
    'Debit Card',
    'Credit Card',
    'Auto Debit / NACH'
  ],
  updated_by uuid REFERENCES public.profiles(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 11. Immutable Activity Log
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL,
  entity_id uuid,
  action text NOT NULL CHECK (action IN ('create', 'update', 'delete', 'restore', 'mark_paid', 'unmark_paid', 'approve', 'reject')),
  actor_id uuid REFERENCES public.profiles(id),
  actor_name text NOT NULL,
  summary text NOT NULL,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_created_at
  ON public.activity_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_entity
  ON public.activity_logs (entity_type, entity_id);

-- 12. Phase 2: Gmail Connections (read-only OAuth tokens kept server-only)
CREATE TABLE IF NOT EXISTS public.gmail_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  gmail_email text NOT NULL,
  refresh_token text NOT NULL,
  access_token text,
  token_expires_at timestamptz,
  sync_query text NOT NULL DEFAULT 'subject:(debited OR credited OR spent OR transaction OR UPI OR alert OR "Credit Card") newer_than:14d',
  last_synced_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 13. Phase 2: Email Imports (pending approval queue before hitting cashbook)
CREATE TABLE IF NOT EXISTS public.email_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES public.profiles(id),
  gmail_message_id text NOT NULL,
  email_from text,
  email_subject text,
  email_snippet text,
  email_received_at timestamptz,
  parsed_type text NOT NULL CHECK (parsed_type IN ('cash_in', 'cash_out', 'transfer')),
  parsed_amount numeric(14, 2) NOT NULL CHECK (parsed_amount > 0),
  parsed_merchant text,
  parsed_account_hint text,
  suggested_account_id uuid REFERENCES public.accounts(id),
  suggested_category_id uuid REFERENCES public.categories(id),
  suggested_party_id uuid REFERENCES public.parties(id),
  parsed_payment_mode text NOT NULL DEFAULT 'UPI',
  parsed_occurred_at timestamptz NOT NULL DEFAULT now(),
  confidence text NOT NULL DEFAULT 'medium' CHECK (confidence IN ('high', 'medium', 'low')),
  parser_rule text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  approved_transaction_id uuid REFERENCES public.transactions(id),
  reviewed_by uuid REFERENCES public.profiles(id),
  reviewed_at timestamptz,
  deleted_at timestamptz,
  deleted_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_email_imports_dedupe
  ON public.email_imports (owner_user_id, gmail_message_id);
CREATE INDEX IF NOT EXISTS idx_email_imports_status
  ON public.email_imports (status, parsed_occurred_at DESC) WHERE deleted_at IS NULL;
