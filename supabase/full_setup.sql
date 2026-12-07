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
-- Migration 0002: Auth Allowlist Enforcement, Computed Views, RPCs & Audit Triggers

-- 1. Helper: check whether current authenticated session belongs to Pawan or Dev
CREATE OR REPLACE FUNCTION public.is_authorized_member()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.allowed_members am
    JOIN public.profiles p ON lower(p.email) = lower(am.email)
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND lower(coalesce(auth.jwt() ->> 'email', '')) = lower(am.email)
  );
$$;

-- 2. Auth Trigger: block any email outside Pawan & Dev at signup/creation time
CREATE OR REPLACE FUNCTION public.enforce_allowed_email()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.email IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.allowed_members am
    WHERE lower(am.email) = lower(NEW.email)
  ) THEN
    RAISE EXCEPTION 'Access denied: % is not authorized for this CashBook. Only Pawan and Dev can sign in.', coalesce(NEW.email, '<empty>');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_allowed_email ON auth.users;
CREATE TRIGGER trg_enforce_allowed_email
  BEFORE INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_allowed_email();

-- 3. Auth Trigger: auto-provision / sync profile row with canonical member info
CREATE OR REPLACE FUNCTION public.sync_member_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_member public.allowed_members%ROWTYPE;
  v_avatar text;
BEGIN
  SELECT * INTO v_member
  FROM public.allowed_members am
  WHERE lower(am.email) = lower(NEW.email);

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Access denied: % is not authorized for this CashBook.', NEW.email;
  END IF;

  v_avatar := coalesce(
    NEW.raw_user_meta_data ->> 'avatar_url',
    NEW.raw_user_meta_data ->> 'picture'
  );

  INSERT INTO public.profiles (id, email, full_name, phone, role, avatar_url, is_active)
  VALUES (NEW.id, lower(NEW.email), v_member.display_name, v_member.phone, v_member.role, v_avatar, true)
  ON CONFLICT (id) DO UPDATE
  SET
    email = EXCLUDED.email,
    full_name = v_member.display_name,
    phone = v_member.phone,
    role = v_member.role,
    avatar_url = coalesce(EXCLUDED.avatar_url, public.profiles.avatar_url),
    updated_at = now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_member_profile ON auth.users;
CREATE TRIGGER trg_sync_member_profile
  AFTER INSERT OR UPDATE OF email, raw_user_meta_data ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_member_profile();

-- 4. Updated_at timestamp helper
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- Apply touch_updated_at to mutable tables
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles', 'accounts', 'credit_cards', 'categories', 'parties',
    'transactions', 'loans', 'emis', 'app_settings', 'gmail_connections', 'email_imports'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_touch_%I ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE TRIGGER trg_touch_%I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();', tbl, tbl);
  END LOOP;
END $$;

-- 5. Computed Views (NO manual editing of balances!)
-- 5a. Account Balances View
CREATE OR REPLACE VIEW public.account_balances
WITH (security_invoker = true) AS
WITH ledger_legs AS (
  SELECT
    t.account_id,
    CASE
      WHEN t.type = 'cash_in' THEN t.amount
      ELSE -t.amount
    END AS signed_delta,
    CASE WHEN t.type = 'cash_in' THEN t.amount ELSE 0::numeric(14,2) END AS total_in,
    CASE WHEN t.type = 'cash_out' THEN t.amount ELSE 0::numeric(14,2) END AS total_out,
    CASE WHEN t.type = 'transfer' THEN t.amount ELSE 0::numeric(14,2) END AS transfer_out,
    0::numeric(14,2) AS transfer_in
  FROM public.transactions t
  WHERE t.deleted_at IS NULL
  UNION ALL
  SELECT
    t.to_account_id AS account_id,
    t.amount AS signed_delta,
    0::numeric(14,2) AS total_in,
    0::numeric(14,2) AS total_out,
    0::numeric(14,2) AS transfer_out,
    t.amount AS transfer_in
  FROM public.transactions t
  WHERE t.deleted_at IS NULL
    AND t.type = 'transfer'
    AND t.to_account_id IS NOT NULL
),
agg AS (
  SELECT
    l.account_id,
    coalesce(sum(l.signed_delta), 0)::numeric(14,2) AS net_delta,
    coalesce(sum(l.total_in), 0)::numeric(14,2) AS total_in,
    coalesce(sum(l.total_out), 0)::numeric(14,2) AS total_out,
    coalesce(sum(l.transfer_in), 0)::numeric(14,2) AS transfer_in,
    coalesce(sum(l.transfer_out), 0)::numeric(14,2) AS transfer_out
  FROM ledger_legs l
  GROUP BY l.account_id
)
SELECT
  a.id,
  a.name,
  a.account_type,
  a.institution_name,
  a.account_number_last4,
  a.opening_balance,
  a.color,
  a.is_default,
  a.created_by,
  a.created_at,
  a.updated_at,
  coalesce(agg.total_in, 0)::numeric(14,2) AS total_in,
  coalesce(agg.total_out, 0)::numeric(14,2) AS total_out,
  coalesce(agg.transfer_in, 0)::numeric(14,2) AS transfer_in,
  coalesce(agg.transfer_out, 0)::numeric(14,2) AS transfer_out,
  CASE
    WHEN a.account_type = 'credit_card'
      THEN (-a.opening_balance) + coalesce(agg.net_delta, 0)
    ELSE a.opening_balance + coalesce(agg.net_delta, 0)
  END::numeric(14,2) AS signed_balance,
  CASE
    WHEN a.account_type = 'credit_card'
      THEN GREATEST(0, a.opening_balance - coalesce(agg.net_delta, 0))
    ELSE a.opening_balance + coalesce(agg.net_delta, 0)
  END::numeric(14,2) AS current_balance
FROM public.accounts a
LEFT JOIN agg ON agg.account_id = a.id
WHERE a.deleted_at IS NULL;

-- 5b. Credit Card Summaries View
CREATE OR REPLACE VIEW public.credit_card_summaries
WITH (security_invoker = true) AS
SELECT
  cc.id,
  cc.account_id,
  cc.card_name,
  cc.issuer,
  cc.last4,
  cc.credit_limit,
  cc.billing_date,
  cc.due_date,
  cc.holder_name,
  cc.created_by,
  cc.created_at,
  cc.updated_at,
  ab.opening_balance AS opening_outstanding,
  ab.current_balance AS outstanding,
  GREATEST(0, cc.credit_limit - ab.current_balance)::numeric(14,2) AS available_credit,
  CASE
    WHEN cc.credit_limit > 0
      THEN ROUND((ab.current_balance / cc.credit_limit) * 100.0, 1)
    ELSE 0
  END AS utilization_pct
FROM public.credit_cards cc
JOIN public.account_balances ab ON ab.id = cc.account_id
WHERE cc.deleted_at IS NULL;

-- 5c. Loan Summaries View (computed outstanding from opening_outstanding - principal paid in non-deleted EMI txns)
CREATE OR REPLACE VIEW public.loan_summaries
WITH (security_invoker = true) AS
WITH emi_stats AS (
  SELECT
    e.loan_id,
    count(*) FILTER (WHERE e.deleted_at IS NULL) AS total_emis,
    count(*) FILTER (
      WHERE e.deleted_at IS NULL
        AND e.status = 'paid'
        AND (e.is_preexisting = true OR t.id IS NOT NULL)
    ) AS paid_emis,
    count(*) FILTER (
      WHERE e.deleted_at IS NULL
        AND (
          e.status = 'pending'
          OR (e.status = 'paid' AND e.is_preexisting = false AND t.id IS NULL)
        )
    ) AS pending_emis,
    coalesce(sum(
      CASE
        WHEN e.deleted_at IS NULL
          AND e.status = 'paid'
          AND e.is_preexisting = false
          AND t.id IS NOT NULL
        THEN e.principal_component
        ELSE 0
      END
    ), 0)::numeric(14,2) AS principal_paid_via_app,
    coalesce(sum(
      CASE
        WHEN e.deleted_at IS NULL
          AND e.status = 'paid'
          AND e.is_preexisting = false
          AND t.id IS NOT NULL
        THEN e.amount
        ELSE 0
      END
    ), 0)::numeric(14,2) AS total_paid_via_app,
    min(e.due_date) FILTER (
      WHERE e.deleted_at IS NULL
        AND (
          e.status = 'pending'
          OR (e.status = 'paid' AND e.is_preexisting = false AND t.id IS NULL)
        )
    ) AS next_emi_due_date
  FROM public.emis e
  LEFT JOIN public.transactions t
    ON t.id = e.transaction_id
    AND t.deleted_at IS NULL
  GROUP BY e.loan_id
)
SELECT
  l.id,
  l.lender,
  l.loan_name,
  l.principal,
  l.opening_outstanding,
  l.interest_rate,
  l.emi_amount,
  l.emi_date,
  l.tenure_months,
  l.start_date,
  l.default_account_id,
  l.notes,
  l.created_by,
  l.created_at,
  l.updated_at,
  coalesce(es.total_emis, 0)::integer AS total_emis,
  coalesce(es.paid_emis, 0)::integer AS paid_emis,
  coalesce(es.pending_emis, 0)::integer AS pending_emis,
  coalesce(es.total_paid_via_app, 0)::numeric(14,2) AS total_paid_via_app,
  GREATEST(0, l.opening_outstanding - coalesce(es.principal_paid_via_app, 0))::numeric(14,2) AS outstanding_balance,
  es.next_emi_due_date
FROM public.loans l
LEFT JOIN emi_stats es ON es.loan_id = l.id
WHERE l.deleted_at IS NULL;

-- 5d. Safe Gmail Connection Status Function & View (never exposes OAuth tokens to browser)
CREATE OR REPLACE FUNCTION public.get_gmail_connection_statuses()
RETURNS TABLE (
  id uuid,
  user_id uuid,
  gmail_email text,
  sync_query text,
  last_synced_at timestamptz,
  is_active boolean,
  updated_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    gc.id,
    gc.user_id,
    gc.gmail_email,
    gc.sync_query,
    gc.last_synced_at,
    gc.is_active,
    gc.updated_at
  FROM public.gmail_connections gc
  WHERE public.is_authorized_member();
$$;

-- 6. Audit Log Trigger Function (automatic who & when on every insert/update/soft-delete)
CREATE OR REPLACE FUNCTION public.write_activity_log()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id uuid;
  v_actor_name text;
  v_action text;
  v_summary text;
  v_entity_id uuid;
  v_old jsonb;
  v_new jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_entity_id := CASE WHEN (to_jsonb(NEW) ? 'id') AND (to_jsonb(NEW) ->> 'id') ~ '^[0-9a-fA-F-]{36}$'
      THEN (to_jsonb(NEW) ->> 'id')::uuid ELSE NULL END;
    v_new := to_jsonb(NEW);
    v_actor_id := coalesce(
      auth.uid(),
      NULLIF(v_new ->> 'created_by', '')::uuid,
      NULLIF(v_new ->> 'updated_by', '')::uuid
    );
    v_action := 'create';
    v_old := NULL;
  ELSIF TG_OP = 'UPDATE' THEN
    v_entity_id := CASE WHEN (to_jsonb(NEW) ? 'id') AND (to_jsonb(NEW) ->> 'id') ~ '^[0-9a-fA-F-]{36}$'
      THEN (to_jsonb(NEW) ->> 'id')::uuid ELSE NULL END;
    v_old := to_jsonb(OLD);
    v_new := to_jsonb(NEW);
    IF (v_old ->> 'deleted_at') IS NULL AND (v_new ->> 'deleted_at') IS NOT NULL THEN
      v_action := 'delete';
      v_actor_id := coalesce(
        auth.uid(),
        NULLIF(v_new ->> 'deleted_by', '')::uuid,
        NULLIF(v_new ->> 'updated_by', '')::uuid
      );
    ELSIF (v_old ->> 'deleted_at') IS NOT NULL AND (v_new ->> 'deleted_at') IS NULL THEN
      v_action := 'restore';
      v_actor_id := coalesce(auth.uid(), NULLIF(v_new ->> 'updated_by', '')::uuid);
    ELSE
      v_action := 'update';
      v_actor_id := coalesce(auth.uid(), NULLIF(v_new ->> 'updated_by', '')::uuid);
    END IF;
  END IF;

  SELECT p.full_name INTO v_actor_name
  FROM public.profiles p
  WHERE p.id = v_actor_id;

  v_actor_name := coalesce(v_actor_name, 'System');

  IF TG_TABLE_NAME = 'transactions' THEN
    v_summary := format(
      '%s %sd %s entry of Rs.%s',
      v_actor_name,
      v_action,
      replace(coalesce(v_new ->> 'type', ''), '_', ' '),
      coalesce(v_new ->> 'amount', '0')
    );
  ELSIF TG_TABLE_NAME = 'emis' THEN
    IF v_action = 'update' AND (v_old ->> 'status') = 'pending' AND (v_new ->> 'status') = 'paid' THEN
      v_action := 'mark_paid';
      v_summary := format('%s marked EMI #%s paid (Rs.%s)', v_actor_name, coalesce(v_new ->> 'installment_number', ''), coalesce(v_new ->> 'amount', '0'));
    ELSIF v_action = 'update' AND (v_old ->> 'status') = 'paid' AND (v_new ->> 'status') = 'pending' THEN
      v_action := 'unmark_paid';
      v_summary := format('%s reverted EMI #%s to pending', v_actor_name, coalesce(v_new ->> 'installment_number', ''));
    ELSE
      v_summary := format('%s %sd EMI #%s', v_actor_name, v_action, coalesce(v_new ->> 'installment_number', ''));
    END IF;
  ELSIF TG_TABLE_NAME = 'email_imports' THEN
    IF v_action = 'update' AND (v_old ->> 'status') = 'pending' AND (v_new ->> 'status') = 'approved' THEN
      v_action := 'approve';
      v_summary := format('%s approved email import of Rs.%s', v_actor_name, coalesce(v_new ->> 'parsed_amount', '0'));
    ELSIF v_action = 'update' AND (v_old ->> 'status') = 'pending' AND (v_new ->> 'status') = 'rejected' THEN
      v_action := 'reject';
      v_summary := format('%s dismissed email import of Rs.%s', v_actor_name, coalesce(v_new ->> 'parsed_amount', '0'));
    ELSE
      v_summary := format('%s %sd email import', v_actor_name, v_action);
    END IF;
  ELSE
    v_summary := format(
      '%s %sd %s (%s)',
      v_actor_name,
      v_action,
      TG_TABLE_NAME,
      coalesce(v_new ->> 'name', v_new ->> 'loan_name', v_new ->> 'card_name', v_new ->> 'book_name', v_entity_id::text)
    );
  END IF;

  INSERT INTO public.activity_logs (entity_type, entity_id, action, actor_id, actor_name, summary, old_data, new_data)
  VALUES (TG_TABLE_NAME, v_entity_id, v_action, v_actor_id, v_actor_name, v_summary, v_old, v_new);

  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'transactions', 'accounts', 'credit_cards', 'loans', 'emis',
    'categories', 'parties', 'app_settings', 'email_imports'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_%I ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_audit_%I AFTER INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.write_activity_log();',
      tbl, tbl
    );
  END LOOP;
END $$;

-- 7. Atomic RPC: Mark EMI Paid -> auto-creates cash_out transaction
CREATE OR REPLACE FUNCTION public.mark_emi_paid(
  p_emi_id uuid,
  p_account_id uuid,
  p_payment_mode text DEFAULT 'Auto Debit / NACH',
  p_paid_at timestamptz DEFAULT now(),
  p_note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_emi public.emis%ROWTYPE;
  v_loan public.loans%ROWTYPE;
  v_category_id uuid;
  v_party_id uuid;
  v_tx_id uuid;
  v_note text;
BEGIN
  IF NOT public.is_authorized_member() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_emi
  FROM public.emis
  WHERE id = p_emi_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'EMI not found';
  END IF;

  IF v_emi.status = 'paid' THEN
    RAISE EXCEPTION 'EMI is already marked paid';
  END IF;

  SELECT * INTO v_loan
  FROM public.loans
  WHERE id = v_emi.loan_id AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found';
  END IF;

  -- Find or fall back to Loan EMI category
  SELECT id INTO v_category_id
  FROM public.categories
  WHERE deleted_at IS NULL AND lower(name) = 'loan emi'
  LIMIT 1;

  -- Match lender party if exists
  SELECT id INTO v_party_id
  FROM public.parties
  WHERE deleted_at IS NULL AND lower(name) = lower(v_loan.lender)
  LIMIT 1;

  v_note := coalesce(
    nullif(trim(p_note), ''),
    format('EMI #%s/%s - %s (%s)', v_emi.installment_number, v_loan.tenure_months, v_loan.loan_name, v_loan.lender)
  );

  INSERT INTO public.transactions (
    type, amount, account_id, category_id, party_id, payment_mode, note, occurred_at, source, created_by
  ) VALUES (
    'cash_out', v_emi.amount, p_account_id, v_category_id, v_party_id,
    coalesce(nullif(trim(p_payment_mode), ''), 'Auto Debit / NACH'),
    v_note, coalesce(p_paid_at, now()), 'emi', v_uid
  )
  RETURNING id INTO v_tx_id;

  UPDATE public.emis
  SET
    status = 'paid',
    is_preexisting = false,
    paid_at = coalesce(p_paid_at, now()),
    paid_account_id = p_account_id,
    transaction_id = v_tx_id,
    paid_by = v_uid,
    updated_by = v_uid
  WHERE id = p_emi_id;

  RETURN v_tx_id;
END;
$$;

-- 8. Atomic RPC: Revert EMI Paid -> soft-deletes linked cash_out transaction
CREATE OR REPLACE FUNCTION public.unmark_emi_paid(p_emi_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_emi public.emis%ROWTYPE;
BEGIN
  IF NOT public.is_authorized_member() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_emi
  FROM public.emis
  WHERE id = p_emi_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'EMI not found';
  END IF;

  IF v_emi.transaction_id IS NOT NULL THEN
    UPDATE public.transactions
    SET deleted_at = now(), deleted_by = v_uid, updated_by = v_uid
    WHERE id = v_emi.transaction_id AND deleted_at IS NULL;
  END IF;

  UPDATE public.emis
  SET
    status = 'pending',
    is_preexisting = false,
    paid_at = NULL,
    paid_account_id = NULL,
    transaction_id = NULL,
    paid_by = NULL,
    updated_by = v_uid
  WHERE id = p_emi_id;
END;
$$;

-- 9. Atomic RPC: Approve Pending Email Import -> creates transaction in cashbook
CREATE OR REPLACE FUNCTION public.approve_email_import(
  p_import_id uuid,
  p_type text,
  p_amount numeric,
  p_account_id uuid,
  p_to_account_id uuid DEFAULT NULL,
  p_category_id uuid DEFAULT NULL,
  p_party_id uuid DEFAULT NULL,
  p_payment_mode text DEFAULT 'UPI',
  p_note text DEFAULT NULL,
  p_occurred_at timestamptz DEFAULT now()
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_imp public.email_imports%ROWTYPE;
  v_tx_id uuid;
BEGIN
  IF NOT public.is_authorized_member() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_imp
  FROM public.email_imports
  WHERE id = p_import_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Email import not found';
  END IF;

  IF v_imp.status <> 'pending' THEN
    RAISE EXCEPTION 'Email import already %', v_imp.status;
  END IF;

  INSERT INTO public.transactions (
    type, amount, account_id, to_account_id, category_id, party_id,
    payment_mode, note, occurred_at, source, created_by
  ) VALUES (
    p_type, p_amount, p_account_id,
    CASE WHEN p_type = 'transfer' THEN p_to_account_id ELSE NULL END,
    p_category_id, p_party_id,
    coalesce(nullif(trim(p_payment_mode), ''), 'UPI'),
    coalesce(nullif(trim(p_note), ''), v_imp.parsed_merchant, v_imp.email_subject),
    coalesce(p_occurred_at, v_imp.parsed_occurred_at, now()),
    'email_import',
    v_uid
  )
  RETURNING id INTO v_tx_id;

  UPDATE public.email_imports
  SET
    status = 'approved',
    approved_transaction_id = v_tx_id,
    reviewed_by = v_uid,
    reviewed_at = now()
  WHERE id = p_import_id;

  RETURN v_tx_id;
END;
$$;
-- Migration 0003: Strict Row Level Security (RLS) Policies
-- Only Pawan (pavankotiya142@gmail.com) and Dev (devkotiya123@gmail.com) can access any data.
-- Hard DELETE is blocked on core tables (soft delete via deleted_at only).

ALTER TABLE public.allowed_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emis ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gmail_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_imports ENABLE ROW LEVEL SECURITY;

-- allowed_members: readable by authorized members
DROP POLICY IF EXISTS "allowed_members_select" ON public.allowed_members;
CREATE POLICY "allowed_members_select" ON public.allowed_members
  FOR SELECT TO authenticated
  USING (public.is_authorized_member());

-- profiles: authorized members can view both profiles and update own profile
DROP POLICY IF EXISTS "profiles_select" ON public.profiles;
CREATE POLICY "profiles_select" ON public.profiles
  FOR SELECT TO authenticated
  USING (public.is_authorized_member());

DROP POLICY IF EXISTS "profiles_update_self" ON public.profiles;
CREATE POLICY "profiles_update_self" ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.is_authorized_member() AND id = auth.uid())
  WITH CHECK (public.is_authorized_member() AND id = auth.uid());

-- Shared finance tables: both Pawan & Dev are Admins and manage shared finances together
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'accounts', 'credit_cards', 'categories', 'parties',
    'transactions', 'loans', 'emis', 'email_imports'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%I_select" ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "%I_select" ON public.%I FOR SELECT TO authenticated USING (public.is_authorized_member());',
      tbl, tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS "%I_insert" ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "%I_insert" ON public.%I FOR INSERT TO authenticated WITH CHECK (public.is_authorized_member());',
      tbl, tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS "%I_update" ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "%I_update" ON public.%I FOR UPDATE TO authenticated USING (public.is_authorized_member()) WITH CHECK (public.is_authorized_member());',
      tbl, tbl
    );
  END LOOP;
END $$;

-- app_settings: shared settings readable & updatable by Pawan and Dev
DROP POLICY IF EXISTS "app_settings_select" ON public.app_settings;
CREATE POLICY "app_settings_select" ON public.app_settings
  FOR SELECT TO authenticated
  USING (public.is_authorized_member());

DROP POLICY IF EXISTS "app_settings_update" ON public.app_settings;
CREATE POLICY "app_settings_update" ON public.app_settings
  FOR UPDATE TO authenticated
  USING (public.is_authorized_member())
  WITH CHECK (public.is_authorized_member());

-- activity_logs: read-only for authenticated members (written only by SECURITY DEFINER triggers)
DROP POLICY IF EXISTS "activity_logs_select" ON public.activity_logs;
CREATE POLICY "activity_logs_select" ON public.activity_logs
  FOR SELECT TO authenticated
  USING (public.is_authorized_member());

-- gmail_connections: NEVER expose refresh_token/access_token directly to browser clients!
-- Only service_role (Next.js server routes & Edge Functions) accesses gmail_connections directly;
-- clients call public.get_gmail_connection_statuses() RPC instead.
REVOKE ALL ON public.gmail_connections FROM anon, authenticated;
DROP POLICY IF EXISTS "gmail_connections_owner_select_via_view" ON public.gmail_connections;

-- Grant view & RPC access cleanly to authenticated
GRANT SELECT ON public.account_balances TO authenticated;
GRANT SELECT ON public.credit_card_summaries TO authenticated;
GRANT SELECT ON public.loan_summaries TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_authorized_member() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_gmail_connection_statuses() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_emi_paid(uuid, uuid, text, timestamptz, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.unmark_emi_paid(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_email_import(uuid, text, numeric, uuid, uuid, uuid, uuid, text, text, timestamptz) TO authenticated;
-- Migration 0004: Default Seed Data (Idempotent)

-- Default App Settings
INSERT INTO public.app_settings (id, book_name)
VALUES ('default', 'Pawan & Dev CashBook')
ON CONFLICT (id) DO NOTHING;

-- Default Cash in Hand Account (if no active cash account exists yet)
INSERT INTO public.accounts (name, account_type, institution_name, opening_balance, color, is_default)
SELECT 'Cash in Hand', 'cash', 'Physical Cash', 0, '#16a34a', true
WHERE NOT EXISTS (
  SELECT 1 FROM public.accounts WHERE account_type = 'cash' AND deleted_at IS NULL
);

-- Default Categories (Indian Household & Shared Finances)
INSERT INTO public.categories (name, type, icon, color, is_system)
SELECT v.name, v.type, v.icon, v.color, v.is_system
FROM (
  VALUES
    -- Income categories
    ('Salary', 'cash_in', 'briefcase', '#16a34a', true),
    ('Business / Freelance', 'cash_in', 'laptop', '#059669', true),
    ('Rent Received', 'cash_in', 'home', '#0d9488', true),
    ('Interest & Dividends', 'cash_in', 'trending-up', '#0284c7', true),
    ('Cashback & Refunds', 'cash_in', 'rotate-ccw', '#10b981', true),
    ('Other Income', 'cash_in', 'plus-circle', '#22c55e', true),
    -- Expense categories
    ('Groceries & Kirana', 'cash_out', 'shopping-basket', '#ea580c', true),
    ('Food & Dining', 'cash_out', 'utensils', '#f97316', true),
    ('Utilities & Electricity', 'cash_out', 'zap', '#eab308', true),
    ('Mobile & Wi-Fi', 'cash_out', 'wifi', '#06b6d4', true),
    ('Fuel & Transport', 'cash_out', 'car', '#3b82f6', true),
    ('Rent & Maintenance', 'cash_out', 'building', '#6366f1', true),
    ('Loan EMI', 'cash_out', 'landmark', '#dc2626', true),
    ('Medical & Health', 'cash_out', 'heart-pulse', '#e11d48', true),
    ('Shopping', 'cash_out', 'shopping-bag', '#ec4899', true),
    ('Travel', 'cash_out', 'plane', '#8b5cf6', true),
    ('Household Help', 'cash_out', 'users', '#14b8a6', true),
    ('Subscriptions', 'cash_out', 'repeat', '#7c3aed', true),
    ('Family & Gifts', 'cash_out', 'gift', '#d946ef', true),
    ('Other Expense', 'cash_out', 'receipt', '#64748b', true)
) AS v(name, type, icon, color, is_system)
WHERE NOT EXISTS (
  SELECT 1 FROM public.categories c
  WHERE lower(c.name) = lower(v.name) AND c.type = v.type AND c.deleted_at IS NULL
);
