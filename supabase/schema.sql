-- =============================================================================
-- Finansal Tablo - Güvenli Supabase PostgreSQL Şeması (4 Modül + Auth + RLS)
-- =============================================================================
-- Kurulum:
-- 1. Supabase Dashboard -> SQL Editor bölümüne gidin ve bu dosyanın TAMAMINI
--    yapıştırıp "Run" butonuna tıklayın.
-- 2. Supabase Dashboard -> Authentication -> Providers -> Email sağlayıcısının
--    açık olduğundan emin olun.
-- 3. Project Settings -> API bölümünden Project URL ve publishable / anon key'i
--    Vercel ortam değişkenlerine veya uygulama Ayarlar ekranına girin.
-- =============================================================================

-- Ortak updated_at trigger fonksiyonu (immutable search_path ile güvenli)
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- =============================================================================
-- 1. Modül: Taksit & Ödeme Takibi (payment_items)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.payment_items (
  id TEXT NOT NULL,
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('installment', 'recurring', 'one_time')),
  category TEXT NOT NULL DEFAULT 'diger',
  card_name TEXT NOT NULL DEFAULT 'Genel',
  is_loan BOOLEAN NOT NULL DEFAULT FALSE,
  statement_day INTEGER,
  due_note TEXT,
  monthly_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  monthly_amounts JSONB,
  sub_entries JSONB,
  total_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_installments INTEGER NOT NULL DEFAULT 1,
  start_month TEXT NOT NULL,
  due_day INTEGER NOT NULL DEFAULT 15 CHECK (due_day >= 1 AND due_day <= 31),
  paid_months JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_payment_items_type ON public.payment_items (type);
CREATE INDEX IF NOT EXISTS idx_payment_items_start_month ON public.payment_items (start_month);
CREATE INDEX IF NOT EXISTS idx_payment_items_is_archived ON public.payment_items (is_archived);

DROP TRIGGER IF EXISTS trg_payment_items_updated_at ON public.payment_items;
CREATE TRIGGER trg_payment_items_updated_at
  BEFORE UPDATE ON public.payment_items
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- 2. Modül: Kartlarım & Kredilerim (card_accounts)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.card_accounts (
  id TEXT NOT NULL,
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  bank_key TEXT,
  bank_website TEXT,
  custom_logo_domain TEXT,
  card_network TEXT,
  is_loan BOOLEAN NOT NULL DEFAULT FALSE,
  statement_day INTEGER,
  due_day INTEGER NOT NULL DEFAULT 15 CHECK (due_day >= 1 AND due_day <= 31),
  due_note TEXT,
  card_number TEXT,
  expiry_date TEXT,
  cvv TEXT,
  card_holder_name TEXT,
  iban TEXT,
  card_color TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, id)
);

DROP TRIGGER IF EXISTS trg_card_accounts_updated_at ON public.card_accounts;
CREATE TRIGGER trg_card_accounts_updated_at
  BEFORE UPDATE ON public.card_accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- 3. Modül: Gelir Yönetimi (incomes)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.incomes (
  id TEXT NOT NULL,
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'maas',
  frequency TEXT NOT NULL DEFAULT 'recurring' CHECK (frequency IN ('recurring', 'one_time')),
  currency TEXT NOT NULL DEFAULT 'TRY',
  amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  monthly_amounts JSONB,
  start_month TEXT NOT NULL,
  end_month TEXT,
  deposit_day INTEGER NOT NULL DEFAULT 15 CHECK (deposit_day >= 1 AND deposit_day <= 31),
  received_months JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, id)
);

DROP TRIGGER IF EXISTS trg_incomes_updated_at ON public.incomes;
CREATE TRIGGER trg_incomes_updated_at
  BEFORE UPDATE ON public.incomes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- 4. Modül: Portföy & Yatırımlar (portfolio_holdings)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.portfolio_holdings (
  id TEXT NOT NULL,
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  asset_type TEXT NOT NULL CHECK (asset_type IN ('tefas', 'bist')),
  fund_kind TEXT,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  quantity NUMERIC(16, 4) NOT NULL DEFAULT 0,
  unit_price NUMERIC(16, 6) NOT NULL DEFAULT 0,
  previous_close NUMERIC(16, 6),
  daily_change_percent NUMERIC(10, 4) DEFAULT 0,
  price_date TEXT,
  price_updated_at TIMESTAMPTZ,
  source TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, id)
);

DROP TRIGGER IF EXISTS trg_portfolio_holdings_updated_at ON public.portfolio_holdings;
CREATE TRIGGER trg_portfolio_holdings_updated_at
  BEFORE UPDATE ON public.portfolio_holdings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- Tablo Erişim Yetkileri & Row Level Security (RLS)
-- =============================================================================
REVOKE ALL ON public.payment_items FROM anon;
REVOKE ALL ON public.card_accounts FROM anon;
REVOKE ALL ON public.incomes FROM anon;
REVOKE ALL ON public.portfolio_holdings FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.payment_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.card_accounts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.incomes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.portfolio_holdings TO authenticated;

ALTER TABLE public.payment_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.card_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incomes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portfolio_holdings ENABLE ROW LEVEL SECURITY;

-- 1) payment_items politikaları
DROP POLICY IF EXISTS "Users read own payment_items" ON public.payment_items;
DROP POLICY IF EXISTS "Users insert own payment_items" ON public.payment_items;
DROP POLICY IF EXISTS "Users update own payment_items" ON public.payment_items;
DROP POLICY IF EXISTS "Users delete own payment_items" ON public.payment_items;

CREATE POLICY "Users read own payment_items"
  ON public.payment_items FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);
CREATE POLICY "Users insert own payment_items"
  ON public.payment_items FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users update own payment_items"
  ON public.payment_items FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users delete own payment_items"
  ON public.payment_items FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- 2) card_accounts politikaları
DROP POLICY IF EXISTS "Users read own card_accounts" ON public.card_accounts;
DROP POLICY IF EXISTS "Users insert own card_accounts" ON public.card_accounts;
DROP POLICY IF EXISTS "Users update own card_accounts" ON public.card_accounts;
DROP POLICY IF EXISTS "Users delete own card_accounts" ON public.card_accounts;

CREATE POLICY "Users read own card_accounts"
  ON public.card_accounts FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);
CREATE POLICY "Users insert own card_accounts"
  ON public.card_accounts FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users update own card_accounts"
  ON public.card_accounts FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users delete own card_accounts"
  ON public.card_accounts FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- 3) incomes politikaları
DROP POLICY IF EXISTS "Users read own incomes" ON public.incomes;
DROP POLICY IF EXISTS "Users insert own incomes" ON public.incomes;
DROP POLICY IF EXISTS "Users update own incomes" ON public.incomes;
DROP POLICY IF EXISTS "Users delete own incomes" ON public.incomes;

CREATE POLICY "Users read own incomes"
  ON public.incomes FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);
CREATE POLICY "Users insert own incomes"
  ON public.incomes FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users update own incomes"
  ON public.incomes FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users delete own incomes"
  ON public.incomes FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- 4) portfolio_holdings politikaları
DROP POLICY IF EXISTS "Users read own portfolio_holdings" ON public.portfolio_holdings;
DROP POLICY IF EXISTS "Users insert own portfolio_holdings" ON public.portfolio_holdings;
DROP POLICY IF EXISTS "Users update own portfolio_holdings" ON public.portfolio_holdings;
DROP POLICY IF EXISTS "Users delete own portfolio_holdings" ON public.portfolio_holdings;

CREATE POLICY "Users read own portfolio_holdings"
  ON public.portfolio_holdings FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);
CREATE POLICY "Users insert own portfolio_holdings"
  ON public.portfolio_holdings FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users update own portfolio_holdings"
  ON public.portfolio_holdings FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Users delete own portfolio_holdings"
  ON public.portfolio_holdings FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- =============================================================================
-- Realtime Yayını (Tüm 4 Tablo)
-- =============================================================================
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['payment_items', 'card_accounts', 'incomes', 'portfolio_holdings']
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END $$;
