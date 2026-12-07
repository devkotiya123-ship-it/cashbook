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
