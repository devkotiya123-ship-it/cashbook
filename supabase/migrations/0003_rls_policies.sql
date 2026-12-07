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
