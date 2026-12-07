# Kotiya Brothers CashBook — Shared Personal Finance App

A mobile-first, CashBook-style personal finance web app built for **Pawan** and **Dev** to manage shared INR finances with real-time computed balances, IST timestamps, strict 2-member access control, Loans & EMI schedules, Credit Card tracking, PDF/Excel reports, and Phase 2 Gmail alert import.

## Tech Stack
- **Framework**: Next.js 16 (App Router, TypeScript, Server Actions)
- **UI**: Tailwind CSS v4 + shadcn/ui-style Radix primitives + Lucide icons + Recharts
- **Backend & Auth**: Supabase (Postgres + Auth + Row Level Security + Edge Functions)
- **Exports**: `exceljs` (`.xlsx` multi-sheet workbooks) & `jspdf` + `jspdf-autotable` (`.pdf`)
- **Locale**: Currency `INR (₹)`, Indian number formatting (`1,65,728`), timestamps in `IST (Asia/Kolkata)`
- **Hosting**: Vercel

---

## Strict Access Control (2-Member Allowlist)
Only these two accounts (both Admin) are allowed at the **Database Auth Trigger**, **Postgres Row Level Security (RLS)**, **Next.js Proxy/Middleware**, and **OAuth Callback** layers:
- `pavankotiya142@gmail.com` — **Pawan** (`9111547890`)
- `devkotiya123@gmail.com` — **Dev** (`9630769191`)

Every transaction records `created_by` and renders `"Entry by <name> at <IST time>"`. Deletions are soft-deletes (`deleted_at`), and all creates, edits, EMI payments, and deletes are logged in `activity_logs`.

---

## 1. Supabase Setup

1. Create a new project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** in your Supabase Dashboard and execute either:
   - `supabase/full_setup.sql` (all migrations combined), **or**
   - `supabase/migrations/0001_init_schema.sql` → `0002_views_functions_triggers.sql` → `0003_rls_policies.sql` → `0004_seed_defaults.sql` in order.
3. Configure **Authentication → Providers**:
   - **Email**: Enable Email provider (supports Magic Link & Email/Password).
   - **Google**: Enable Google OAuth and paste your Google Cloud OAuth Client ID & Secret.
4. Under **Authentication → URL Configuration**:
   - Set **Site URL** to `https://your-vercel-domain.vercel.app` (or `http://localhost:3000` for local dev).
   - Add **Redirect URLs**:
     - `http://localhost:3000/auth/callback`
     - `https://your-vercel-domain.vercel.app/auth/callback`
5. Copy your keys from **Project Settings → API**:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-only, never expose to client)

---

## 2. Local Development

```bash
# 1. Install dependencies
npm install

# 2. Create .env.local from .env.example and fill in your Supabase & Google keys
cp .env.example .env.local

# 3. Run unit tests & typechecks
npm test
npm run typecheck

# 4. Start local dev server
npm run dev
```

Open `http://localhost:3000`.

---

## 3. Phase 2: Gmail API (Read-Only) + Supabase Edge Function Setup

1. In [Google Cloud Console](https://console.cloud.google.com/):
   - Enable the **Gmail API**.
   - Configure OAuth Consent Screen (External/Testing — add `pavankotiya142@gmail.com` and `devkotiya123@gmail.com` as Test Users, and add scope `https://www.googleapis.com/auth/gmail.readonly`).
   - Create an OAuth 2.0 Web Client and add Authorized Redirect URIs:
     - `http://localhost:3000/api/gmail/callback`
     - `https://your-vercel-domain.vercel.app/api/gmail/callback`
2. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env.local` and Vercel Environment Variables.
3. Deploy the Supabase Edge Function (`supabase/functions/sync-gmail-alerts/index.ts`):
   ```bash
   supabase login
   supabase link --project-ref <your-project-ref>
   supabase secrets set GOOGLE_CLIENT_ID=<id> GOOGLE_CLIENT_SECRET=<secret> GMAIL_SYNC_CRON_SECRET=<random-secret>
   supabase functions deploy sync-gmail-alerts --no-verify-jwt
   ```
   *(The Edge Function validates the user JWT or `x-cron-secret` internally and checks the 2-email allowlist.)*
4. Visit `/imports` in the app to connect Gmail (Read-Only), click **Sync Gmail Now**, or test alert parsing immediately with the built-in **Test Alert Parser**.

---

## 4. Deploy to Vercel

1. Push this repository to GitHub (private repo recommended).
2. Go to [vercel.com/new](https://vercel.com/new) and import the repository.
3. Add all environment variables from `.env.example` in **Vercel Project → Settings → Environment Variables**:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `NEXT_PUBLIC_APP_URL` = `https://your-project.vercel.app`
   - `GOOGLE_CLIENT_ID` (Phase 2 Gmail sync)
   - `GOOGLE_CLIENT_SECRET` (Phase 2 Gmail sync)
   - `GMAIL_SYNC_CRON_SECRET` (optional)
4. Click **Deploy**.
5. After deployment, verify `https://your-project.vercel.app/auth/callback` and `/api/gmail/callback` are added to Supabase Auth Redirect URLs and Google Cloud OAuth Redirect URIs.
