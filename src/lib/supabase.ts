import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import {
  BankKey,
  CardAccount,
  CardNetwork,
  DailyBalanceSnapshot,
  IncomeCategory,
  IncomeCurrency,
  IncomeFrequency,
  IncomeItem,
  PaymentCategory,
  PaymentItem,
  PaymentType,
  PortfolioAssetType,
  PortfolioHolding,
  SnapshotDetails,
  SubPaymentEntry,
  SupabaseConfig,
  SupabaseUserInfo,
  TefasFundKind,
} from '../types/finance';

// -----------------------------------------------------------------------------
// Row Interfaces (PostgreSQL snake_case)
// -----------------------------------------------------------------------------

interface SupabasePaymentRow {
  id: string;
  user_id?: string;
  title: string;
  type: string;
  category: string;
  card_name: string;
  is_loan?: boolean | null;
  statement_day?: number | null;
  due_note?: string | null;
  monthly_amount: number | string;
  monthly_amounts?: Record<string, number> | null;
  sub_entries?: unknown;
  total_amount: number | string;
  total_installments: number;
  start_month: string;
  due_day: number;
  paid_months: unknown;
  notes: string | null;
  is_archived: boolean;
  created_at: string;
  updated_at?: string;
}

interface SupabaseCardRow {
  id: string;
  user_id?: string;
  name: string;
  bank_key: string | null;
  bank_website: string | null;
  custom_logo_domain: string | null;
  card_network: string | null;
  is_loan: boolean;
  statement_day: number | null;
  due_day: number;
  due_note: string | null;
  card_number: string | null;
  expiry_date: string | null;
  cvv: string | null;
  card_holder_name: string | null;
  iban: string | null;
  card_color: string | null;
  created_at: string;
  updated_at?: string;
}

interface SupabaseIncomeRow {
  id: string;
  user_id?: string;
  title: string;
  category: string;
  frequency?: string | null;
  currency?: string | null;
  amount: number | string;
  monthly_amounts?: Record<string, number> | null;
  start_month: string;
  end_month?: string | null;
  deposit_day: number;
  received_months: unknown;
  notes: string | null;
  created_at: string;
  updated_at?: string;
}

interface SupabasePortfolioRow {
  id: string;
  user_id?: string;
  asset_type: string;
  fund_kind: string | null;
  code: string;
  name: string;
  quantity: number | string;
  unit_price: number | string;
  previous_close: number | string | null;
  daily_change_percent: number | string | null;
  price_date: string | null;
  price_updated_at: string | null;
  source: string | null;
  created_at: string;
  updated_at?: string;
}

export interface AllModulesData {
  paymentItems: PaymentItem[];
  cards: CardAccount[];
  incomes: IncomeItem[];
  portfolioHoldings: PortfolioHolding[];
}

// -----------------------------------------------------------------------------
// Config & Client Creation
// -----------------------------------------------------------------------------

/** Reads Supabase credentials from public Expo environment variables if configured. */
export function getEnvSupabaseConfig(): SupabaseConfig | null {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (url && anonKey) {
    return { url, anonKey };
  }
  return null;
}

/** Creates a Supabase client with persistent AsyncStorage-backed auth session. */
export function createDynamicSupabaseClient(
  config: SupabaseConfig | null
): SupabaseClient | null {
  if (!config?.url?.trim() || !config?.anonKey?.trim()) {
    return null;
  }

  try {
    return createClient(config.url.trim(), config.anonKey.trim(), {
      auth: {
        storage: AsyncStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: Platform.OS === 'web',
      },
    });
  } catch {
    return null;
  }
}

/** Validates Supabase project URL & connectivity via auth session handshake. */
export async function testSupabaseConnection(
  config: SupabaseConfig
): Promise<{ ok: boolean; error?: string }> {
  const trimmedUrl = config.url?.trim() || '';
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co/i.test(trimmedUrl)) {
    return {
      ok: false,
      error: 'Geçerli bir Supabase URL girin (örn. https://xxxx.supabase.co).',
    };
  }

  const client = createDynamicSupabaseClient(config);
  if (!client) {
    return { ok: false, error: 'Geçersiz Supabase URL veya Anon Key formatı.' };
  }

  try {
    const { error } = await client.auth.getSession();
    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Supabase sunucusuna bağlanılamadı.',
    };
  }
}

// -----------------------------------------------------------------------------
// Authentication Helpers
// -----------------------------------------------------------------------------

export function toSupabaseUserInfo(user: User | null | undefined): SupabaseUserInfo | null {
  if (!user?.id) return null;
  return {
    id: user.id,
    email: user.email ?? null,
  };
}

export async function getCurrentSupabaseUser(
  client: SupabaseClient
): Promise<SupabaseUserInfo | null> {
  const { data } = await client.auth.getSession();
  return toSupabaseUserInfo(data?.session?.user);
}

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'E-posta veya şifre hatalı.';
  }
  if (lower.includes('email not confirmed')) {
    return 'E-posta adresi henüz doğrulanmamış. Gelen kutunu kontrol et veya Supabase Dashboard → Authentication → Providers → Email ayarından "Confirm email" seçeneğini kapat.';
  }
  if (lower.includes('user already registered')) {
    return 'Bu e-posta adresi zaten kayıtlı. Giriş Yap butonunu kullanabilirsin.';
  }
  if (lower.includes('password should be at least')) {
    return 'Şifre en az 6 karakter olmalıdır.';
  }
  return message;
}

export async function signInWithSupabaseEmail(
  client: SupabaseClient,
  email: string,
  password: string
): Promise<{ ok: boolean; user?: SupabaseUserInfo; error?: string }> {
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  });

  if (error) {
    return { ok: false, error: translateAuthError(error.message) };
  }
  const userInfo = toSupabaseUserInfo(data.user ?? data.session?.user);
  if (!userInfo) {
    return { ok: false, error: 'Oturum bilgisi alınamadı.' };
  }
  return { ok: true, user: userInfo };
}

export async function updateSupabasePassword(
  client: SupabaseClient,
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await client.auth.updateUser({ password: newPassword });
  if (error) {
    return { ok: false, error: translateAuthError(error.message) };
  }
  return { ok: true };
}

export async function signUpWithSupabaseEmail(
  client: SupabaseClient,
  email: string,
  password: string
): Promise<{ ok: boolean; user?: SupabaseUserInfo; message?: string; error?: string }> {
  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
  });

  if (error) {
    return { ok: false, error: translateAuthError(error.message) };
  }

  const userInfo = toSupabaseUserInfo(data.session?.user);
  if (!data.session) {
    return {
      ok: true,
      message:
        'Hesap oluşturuldu! E-posta onay linki gönderildi — onayladıktan sonra giriş yapabilirsin.',
    };
  }

  return {
    ok: true,
    user: userInfo ?? undefined,
    message: 'Hesap oluşturuldu ve otomatik giriş yapıldı.',
  };
}

export async function signOutFromSupabase(client: SupabaseClient): Promise<void> {
  await client.auth.signOut();
}

// -----------------------------------------------------------------------------
// Row Mappers (Domain <-> PostgreSQL)
// -----------------------------------------------------------------------------

function sanitizeNumberMap(raw: unknown): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const result: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const num = Number(v);
    if (Number.isFinite(num)) {
      result[k] = num;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function sanitizeStringArray(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
}

function mapRowToPaymentItem(row: SupabasePaymentRow): PaymentItem {
  const monthlyAmounts = sanitizeNumberMap(row.monthly_amounts);
  const rawSubs = Array.isArray(row.sub_entries)
    ? (row.sub_entries as SubPaymentEntry[])
    : undefined;
  let subEntries = rawSubs;
  if (rawSubs && rawSubs.length === 1 && monthlyAmounts && Object.keys(monthlyAmounts).length > 0) {
    const first = rawSubs[0];
    const schedKeys = Object.keys(monthlyAmounts).sort();
    subEntries = [
      {
        ...first,
        startMonth: schedKeys[0] ?? row.start_month,
        totalInstallments: schedKeys.length,
        monthlyAmount: Number(row.monthly_amount) || first.monthlyAmount,
        months: { ...monthlyAmounts },
      },
    ];
  }

  return {
    id: row.id,
    title: row.title,
    type: (row.type as PaymentType) || 'installment',
    category: (row.category as PaymentCategory) || 'diger',
    cardName: row.card_name || 'Genel',
    isLoan: Boolean(row.is_loan),
    statementDay:
      row.statement_day !== null && row.statement_day !== undefined
        ? Number(row.statement_day)
        : undefined,
    dueNote: row.due_note ?? undefined,
    monthlyAmount: Number(row.monthly_amount) || 0,
    monthlyAmounts,
    subEntries,
    totalAmount: Number(row.total_amount) || 0,
    totalInstallments: Number(row.total_installments) || 1,
    startMonth: row.start_month,
    dueDay: Number(row.due_day) || 15,
    paidMonths: sanitizeStringArray(row.paid_months),
    notes: row.notes ?? undefined,
    isArchived: Boolean(row.is_archived),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPaymentItemToRow(item: PaymentItem, userId: string): Record<string, unknown> {
  return {
    id: item.id,
    user_id: userId,
    title: item.title,
    type: item.type,
    category: item.category,
    card_name: item.cardName,
    is_loan: Boolean(item.isLoan),
    statement_day: item.statementDay ?? null,
    due_note: item.dueNote ?? null,
    monthly_amount: item.monthlyAmount,
    monthly_amounts: item.monthlyAmounts ?? null,
    sub_entries: item.subEntries ?? null,
    total_amount: item.totalAmount,
    total_installments: item.totalInstallments,
    start_month: item.startMonth,
    due_day: item.dueDay,
    paid_months: item.paidMonths,
    notes: item.notes ?? null,
    is_archived: Boolean(item.isArchived),
    created_at: item.createdAt,
    updated_at: item.updatedAt ?? item.createdAt,
  };
}

function mapRowToCardAccount(row: SupabaseCardRow): CardAccount {
  return {
    id: row.id,
    name: row.name,
    bankKey: (row.bank_key as BankKey) || undefined,
    bankWebsite: row.bank_website ?? undefined,
    customLogoDomain: row.custom_logo_domain ?? undefined,
    cardNetwork: (row.card_network as CardNetwork) || undefined,
    isLoan: Boolean(row.is_loan),
    statementDay:
      row.statement_day !== null && row.statement_day !== undefined
        ? Number(row.statement_day)
        : undefined,
    dueDay: Number(row.due_day) || 15,
    dueNote: row.due_note ?? undefined,
    cardNumber: row.card_number ?? undefined,
    expiryDate: row.expiry_date ?? undefined,
    cvv: row.cvv ?? undefined,
    cardHolderName: row.card_holder_name ?? undefined,
    iban: row.iban ?? undefined,
    cardColor: row.card_color ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapCardAccountToRow(card: CardAccount, userId: string): Record<string, unknown> {
  return {
    id: card.id,
    user_id: userId,
    name: card.name,
    bank_key: card.bankKey ?? null,
    bank_website: card.bankWebsite ?? null,
    custom_logo_domain: card.customLogoDomain ?? null,
    card_network: card.cardNetwork ?? null,
    is_loan: Boolean(card.isLoan),
    statement_day: card.statementDay ?? null,
    due_day: card.dueDay,
    due_note: card.dueNote ?? null,
    card_number: card.cardNumber ?? null,
    expiry_date: card.expiryDate ?? null,
    cvv: card.cvv ?? null,
    card_holder_name: card.cardHolderName ?? null,
    iban: card.iban ?? null,
    card_color: card.cardColor ?? null,
    created_at: card.createdAt,
    updated_at: card.updatedAt ?? card.createdAt,
  };
}

function mapRowToIncomeItem(row: SupabaseIncomeRow): IncomeItem {
  return {
    id: row.id,
    title: row.title,
    category: (row.category as IncomeCategory) || 'maas',
    frequency: (row.frequency as IncomeFrequency) === 'one_time' ? 'one_time' : 'recurring',
    currency: (row.currency as IncomeCurrency) || 'TRY',
    amount: Number(row.amount) || 0,
    monthlyAmounts: sanitizeNumberMap(row.monthly_amounts),
    startMonth: row.start_month,
    endMonth: row.end_month ?? undefined,
    depositDay: Number(row.deposit_day) || 15,
    receivedMonths: sanitizeStringArray(row.received_months),
    notes: row.notes ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapIncomeItemToRow(inc: IncomeItem, userId: string): Record<string, unknown> {
  return {
    id: inc.id,
    user_id: userId,
    title: inc.title,
    category: inc.category,
    frequency: inc.frequency,
    currency: inc.currency ?? 'TRY',
    amount: inc.amount,
    monthly_amounts: inc.monthlyAmounts ?? null,
    start_month: inc.startMonth,
    end_month: inc.endMonth ?? null,
    deposit_day: inc.depositDay,
    received_months: inc.receivedMonths,
    notes: inc.notes ?? null,
    created_at: inc.createdAt,
    updated_at: inc.updatedAt ?? inc.createdAt,
  };
}

function mapRowToPortfolioHolding(row: SupabasePortfolioRow): PortfolioHolding {
  return {
    id: row.id,
    assetType: (row.asset_type as PortfolioAssetType) === 'bist' ? 'bist' : 'tefas',
    fundKind: (row.fund_kind as TefasFundKind) || undefined,
    code: row.code,
    name: row.name,
    quantity: Number(row.quantity) || 0,
    unitPrice: Number(row.unit_price) || 0,
    previousClose:
      row.previous_close !== null && row.previous_close !== undefined
        ? Number(row.previous_close)
        : null,
    dailyChangePercent:
      row.daily_change_percent !== null && row.daily_change_percent !== undefined
        ? Number(row.daily_change_percent)
        : 0,
    priceDate: row.price_date ?? null,
    priceUpdatedAt: row.price_updated_at ?? null,
    source: row.source ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPortfolioHoldingToRow(
  holding: PortfolioHolding,
  userId: string
): Record<string, unknown> {
  return {
    id: holding.id,
    user_id: userId,
    asset_type: holding.assetType,
    fund_kind: holding.fundKind ?? null,
    code: holding.code,
    name: holding.name,
    quantity: holding.quantity,
    unit_price: holding.unitPrice,
    previous_close: holding.previousClose ?? null,
    daily_change_percent: holding.dailyChangePercent ?? 0,
    price_date: holding.priceDate ?? null,
    price_updated_at: holding.priceUpdatedAt ?? null,
    source: holding.source ?? null,
    created_at: holding.createdAt,
    updated_at: holding.updatedAt ?? holding.createdAt,
  };
}

// -----------------------------------------------------------------------------
// Individual Table Fetch / Upsert / Delete
// -----------------------------------------------------------------------------

export async function fetchPaymentsFromSupabase(
  client: SupabaseClient,
  userId: string
): Promise<PaymentItem[]> {
  const { data, error } = await client
    .from('payment_items')
    .select('*')
    .eq('user_id', userId)
    .eq('is_archived', false)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return ((data as SupabasePaymentRow[]) ?? []).map(mapRowToPaymentItem);
}

export async function upsertPaymentToSupabase(
  client: SupabaseClient,
  userId: string,
  item: PaymentItem
): Promise<void> {
  const { error } = await client
    .from('payment_items')
    .upsert(mapPaymentItemToRow(item, userId), { onConflict: 'user_id,id' });
  if (error) throw new Error(error.message);
}

export async function deletePaymentFromSupabase(
  client: SupabaseClient,
  userId: string,
  id: string
): Promise<void> {
  const { error } = await client
    .from('payment_items')
    .delete()
    .eq('user_id', userId)
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function fetchCardsFromSupabase(
  client: SupabaseClient,
  userId: string
): Promise<CardAccount[]> {
  const { data, error } = await client
    .from('card_accounts')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  if (error) throw new Error(error.message);
  return ((data as SupabaseCardRow[]) ?? []).map(mapRowToCardAccount);
}

export async function upsertCardToSupabase(
  client: SupabaseClient,
  userId: string,
  card: CardAccount
): Promise<void> {
  const { error } = await client
    .from('card_accounts')
    .upsert(mapCardAccountToRow(card, userId), { onConflict: 'user_id,id' });
  if (error) throw new Error(error.message);
}

export async function deleteCardFromSupabase(
  client: SupabaseClient,
  userId: string,
  id: string
): Promise<void> {
  const { error } = await client
    .from('card_accounts')
    .delete()
    .eq('user_id', userId)
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function fetchIncomesFromSupabase(
  client: SupabaseClient,
  userId: string
): Promise<IncomeItem[]> {
  const { data, error } = await client
    .from('incomes')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return ((data as SupabaseIncomeRow[]) ?? []).map(mapRowToIncomeItem);
}

export async function upsertIncomeToSupabase(
  client: SupabaseClient,
  userId: string,
  income: IncomeItem
): Promise<void> {
  const { error } = await client
    .from('incomes')
    .upsert(mapIncomeItemToRow(income, userId), { onConflict: 'user_id,id' });
  if (error) throw new Error(error.message);
}

export async function deleteIncomeFromSupabase(
  client: SupabaseClient,
  userId: string,
  id: string
): Promise<void> {
  const { error } = await client
    .from('incomes')
    .delete()
    .eq('user_id', userId)
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function fetchPortfolioFromSupabase(
  client: SupabaseClient,
  userId: string
): Promise<PortfolioHolding[]> {
  const { data, error } = await client
    .from('portfolio_holdings')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return ((data as SupabasePortfolioRow[]) ?? []).map(mapRowToPortfolioHolding);
}

export async function upsertPortfolioToSupabase(
  client: SupabaseClient,
  userId: string,
  holding: PortfolioHolding
): Promise<void> {
  const { error } = await client
    .from('portfolio_holdings')
    .upsert(mapPortfolioHoldingToRow(holding, userId), { onConflict: 'user_id,id' });
  if (error) throw new Error(error.message);
}

export async function upsertPortfolioBatchToSupabase(
  client: SupabaseClient,
  userId: string,
  holdings: PortfolioHolding[]
): Promise<void> {
  if (holdings.length === 0) return;
  const rows = holdings.map((h) => mapPortfolioHoldingToRow(h, userId));
  const { error } = await client
    .from('portfolio_holdings')
    .upsert(rows, { onConflict: 'user_id,id' });
  if (error) throw new Error(error.message);
}

export async function deletePortfolioFromSupabase(
  client: SupabaseClient,
  userId: string,
  id: string
): Promise<void> {
  const { error } = await client
    .from('portfolio_holdings')
    .delete()
    .eq('user_id', userId)
    .eq('id', id);
  if (error) throw new Error(error.message);
}

// -----------------------------------------------------------------------------
// Unified 4-Module Two-Way Merge Sync
// -----------------------------------------------------------------------------

interface SyncableRecord {
  id: string;
  createdAt: string;
  updatedAt?: string;
}

export function getRecordTimestampMs(rec: SyncableRecord): number {
  const updatedMs = rec.updatedAt ? Date.parse(rec.updatedAt) : NaN;
  const createdMs = rec.createdAt ? Date.parse(rec.createdAt) : NaN;
  const safeUpdated = Number.isFinite(updatedMs) ? updatedMs : 0;
  const safeCreated = Number.isFinite(createdMs) ? createdMs : 0;
  return Math.max(safeUpdated, safeCreated);
}

export function getMaxRecordsTimestampMs<T extends SyncableRecord>(list: T[]): number {
  let max = 0;
  for (const item of list) {
    const t = getRecordTimestampMs(item);
    if (t > max) max = t;
  }
  return max;
}

export function getMaxAllModulesTimestampMs(data: AllModulesData): number {
  return Math.max(
    getMaxRecordsTimestampMs(data.paymentItems),
    getMaxRecordsTimestampMs(data.cards),
    getMaxRecordsTimestampMs(data.incomes),
    getMaxRecordsTimestampMs(data.portfolioHoldings)
  );
}

export type SyncTable = 'payment_items' | 'card_accounts' | 'incomes' | 'portfolio_holdings';
export type DirtyIdMap = Record<SyncTable, string[]>;

async function replaceRemoteTableWithLocalSnapshot<T extends SyncableRecord>(
  client: SupabaseClient,
  table: string,
  userId: string,
  remoteList: T[],
  localList: T[],
  toRow: (item: T, uid: string) => Record<string, unknown>
): Promise<T[]> {
  const localIds = new Set(localList.map((item) => item.id));
  const staleRemoteIds = remoteList
    .filter((remote) => !localIds.has(remote.id))
    .map((remote) => remote.id);

  if (staleRemoteIds.length > 0) {
    const { error: delError } = await client
      .from(table)
      .delete()
      .eq('user_id', userId)
      .in('id', staleRemoteIds);
    if (delError) throw new Error(delError.message);
  }

  if (localList.length > 0) {
    const rows = localList.map((item) => toRow(item, userId));
    const { error } = await client.from(table).upsert(rows, { onConflict: 'user_id,id' });
    if (error) throw new Error(error.message);
  }

  return localList;
}

async function upsertSubset<T extends SyncableRecord>(
  client: SupabaseClient,
  table: string,
  userId: string,
  list: T[],
  ids: Set<string>,
  toRow: (item: T, uid: string) => Record<string, unknown>
): Promise<number> {
  const subset = list.filter((item) => ids.has(item.id));
  if (subset.length === 0) return 0;
  const { error } = await client
    .from(table)
    .upsert(
      subset.map((item) => toRow(item, userId)),
      { onConflict: 'user_id,id' }
    );
  if (error) throw new Error(error.message);
  return subset.length;
}

/**
 * Sends ONLY the records that changed locally (dirty ids) to the cloud.
 */
export async function pushDirtyToSupabase(
  client: SupabaseClient,
  userId: string,
  data: AllModulesData,
  dirty: DirtyIdMap
): Promise<number> {
  const counts = await Promise.all([
    upsertSubset(
      client,
      'payment_items',
      userId,
      data.paymentItems,
      new Set(dirty.payment_items),
      mapPaymentItemToRow
    ),
    upsertSubset(
      client,
      'card_accounts',
      userId,
      data.cards,
      new Set(dirty.card_accounts),
      mapCardAccountToRow
    ),
    upsertSubset(
      client,
      'incomes',
      userId,
      data.incomes,
      new Set(dirty.incomes),
      mapIncomeItemToRow
    ),
    upsertSubset(
      client,
      'portfolio_holdings',
      userId,
      data.portfolioHoldings,
      new Set(dirty.portfolio_holdings),
      mapPortfolioHoldingToRow
    ),
  ]);
  return counts.reduce((a, b) => a + b, 0);
}

/**
 * Very light query: latest updated_at across all 4 tables (no row data is downloaded).
 */
export async function fetchRemoteLatestStampMs(
  client: SupabaseClient,
  userId: string
): Promise<number> {
  const tables: SyncTable[] = ['payment_items', 'card_accounts', 'incomes', 'portfolio_holdings'];
  const stamps = await Promise.all(
    tables.map(async (table) => {
      const { data, error } = await client
        .from(table)
        .select('updated_at')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
        .limit(1);
      if (error) throw new Error(error.message);
      const raw = (data as { updated_at?: string }[] | null)?.[0]?.updated_at;
      const ms = raw ? Date.parse(raw) : 0;
      return Number.isFinite(ms) ? ms : 0;
    })
  );
  return Math.max(0, ...stamps);
}

async function mergeTableRecordLevel<T extends SyncableRecord>(
  client: SupabaseClient,
  table: string,
  userId: string,
  remoteList: T[],
  localList: T[],
  dirtyIds: Set<string>,
  toRow: (item: T, uid: string) => Record<string, unknown>,
  pushAllLocal: boolean
): Promise<T[]> {
  const merged = new Map<string, T>();
  for (const remote of remoteList) {
    merged.set(remote.id, remote);
  }

  const toPush: T[] = [];
  for (const local of localList) {
    const remote = merged.get(local.id);
    const isDirty = pushAllLocal || dirtyIds.has(local.id);
    if (!remote) {
      // Not in cloud: new local record (dirty) is kept & pushed; otherwise it was deleted elsewhere.
      if (isDirty) {
        merged.set(local.id, local);
        toPush.push(local);
      }
      continue;
    }
    if (isDirty && getRecordTimestampMs(local) >= getRecordTimestampMs(remote)) {
      merged.set(local.id, local);
      toPush.push(local);
    }
  }

  if (toPush.length > 0) {
    const { error } = await client
      .from(table)
      .upsert(
        toPush.map((item) => toRow(item, userId)),
        { onConflict: 'user_id,id' }
      );
    if (error) throw new Error(error.message);
  }

  return Array.from(merged.values());
}

export interface SyncModulesResult extends AllModulesData {
  latestTimestampMs: number;
}

/**
 * Record-level two-way sync:
 * - Same record changed on two devices -> the latest update wins.
 * - Different records changed on different devices -> all are kept.
 * - Records missing from the cloud and not changed locally were deleted elsewhere -> dropped.
 * - forceTables (JSON import / sample data) replace the cloud table with the local list.
 */
export async function syncAllModulesWithSupabase(
  client: SupabaseClient,
  userId: string,
  localData: AllModulesData,
  dirty: DirtyIdMap,
  forceTables: SyncTable[] = []
): Promise<SyncModulesResult> {
  const [remotePayments, remoteCards, remoteIncomes, remotePortfolio] = await Promise.all([
    fetchPaymentsFromSupabase(client, userId),
    fetchCardsFromSupabase(client, userId),
    fetchIncomesFromSupabase(client, userId),
    fetchPortfolioFromSupabase(client, userId),
  ]);

  const hasRemoteData =
    remotePayments.length > 0 ||
    remoteCards.length > 0 ||
    remoteIncomes.length > 0 ||
    remotePortfolio.length > 0;
  const pushAllLocal = !hasRemoteData;

  const [paymentItems, cards, incomes, portfolioHoldings] = await Promise.all([
    forceTables.includes('payment_items')
      ? replaceRemoteTableWithLocalSnapshot(
          client,
          'payment_items',
          userId,
          remotePayments,
          localData.paymentItems,
          mapPaymentItemToRow
        )
      : mergeTableRecordLevel(
          client,
          'payment_items',
          userId,
          remotePayments,
          localData.paymentItems,
          new Set(dirty.payment_items),
          mapPaymentItemToRow,
          pushAllLocal
        ),
    forceTables.includes('card_accounts')
      ? replaceRemoteTableWithLocalSnapshot(
          client,
          'card_accounts',
          userId,
          remoteCards,
          localData.cards,
          mapCardAccountToRow
        )
      : mergeTableRecordLevel(
          client,
          'card_accounts',
          userId,
          remoteCards,
          localData.cards,
          new Set(dirty.card_accounts),
          mapCardAccountToRow,
          pushAllLocal
        ),
    forceTables.includes('incomes')
      ? replaceRemoteTableWithLocalSnapshot(
          client,
          'incomes',
          userId,
          remoteIncomes,
          localData.incomes,
          mapIncomeItemToRow
        )
      : mergeTableRecordLevel(
          client,
          'incomes',
          userId,
          remoteIncomes,
          localData.incomes,
          new Set(dirty.incomes),
          mapIncomeItemToRow,
          pushAllLocal
        ),
    forceTables.includes('portfolio_holdings')
      ? replaceRemoteTableWithLocalSnapshot(
          client,
          'portfolio_holdings',
          userId,
          remotePortfolio,
          localData.portfolioHoldings,
          mapPortfolioHoldingToRow
        )
      : mergeTableRecordLevel(
          client,
          'portfolio_holdings',
          userId,
          remotePortfolio,
          localData.portfolioHoldings,
          new Set(dirty.portfolio_holdings),
          mapPortfolioHoldingToRow,
          pushAllLocal
        ),
  ]);

  const result: AllModulesData = { paymentItems, cards, incomes, portfolioHoldings };
  return { ...result, latestTimestampMs: getMaxAllModulesTimestampMs(result) };
}


// -----------------------------------------------------------------------------
// Daily Genel Bilanço Snapshots
// -----------------------------------------------------------------------------

interface SupabaseDailySnapshotRow {
  id: string;
  user_id: string;
  snapshot_date: string;
  taken_at: string;
  source: string;
  month_key: string;
  overall_net: number | string;
  total_assets_and_income: number | string;
  portfolio_value: number | string;
  monthly_income_value: number | string;
  pending_future_income: number | string;
  total_all_debts: number | string;
  remaining_debt: number | string;
  unpaid_recurring_this_month: number | string;
  details: SnapshotDetails | null;
}

export async function fetchDailySnapshotsFromSupabase(
  config: SupabaseConfig,
  userId: string
): Promise<DailyBalanceSnapshot[]> {
  const client = createDynamicSupabaseClient(config);
  if (!client) return [];
  const { data, error } = await client
    .from('daily_balance_snapshots')
    .select('*')
    .eq('user_id', userId)
    .order('snapshot_date', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as SupabaseDailySnapshotRow[]).map((row) => ({
    id: row.id,
    snapshotDate: row.snapshot_date,
    takenAt: row.taken_at,
    source: row.source === 'cron' ? 'cron' : 'manual',
    monthKey: row.month_key,
    overallNet: Number(row.overall_net) || 0,
    totalAssetsAndIncome: Number(row.total_assets_and_income) || 0,
    portfolioValue: Number(row.portfolio_value) || 0,
    monthlyIncomeValue: Number(row.monthly_income_value) || 0,
    pendingFutureIncome: Number(row.pending_future_income) || 0,
    totalAllDebts: Number(row.total_all_debts) || 0,
    remainingDebt: Number(row.remaining_debt) || 0,
    unpaidRecurringThisMonth: Number(row.unpaid_recurring_this_month) || 0,
    details: row.details ?? { debts: [], incomes: [], holdings: [] },
  }));
}

export async function upsertDailySnapshotToSupabase(
  config: SupabaseConfig,
  userId: string,
  snapshot: DailyBalanceSnapshot
): Promise<void> {
  const client = createDynamicSupabaseClient(config);
  if (!client) return;
  const { error } = await client.from('daily_balance_snapshots').upsert(
    {
      user_id: userId,
      snapshot_date: snapshot.snapshotDate,
      taken_at: snapshot.takenAt,
      source: snapshot.source,
      month_key: snapshot.monthKey,
      overall_net: snapshot.overallNet,
      total_assets_and_income: snapshot.totalAssetsAndIncome,
      portfolio_value: snapshot.portfolioValue,
      monthly_income_value: snapshot.monthlyIncomeValue,
      pending_future_income: snapshot.pendingFutureIncome,
      total_all_debts: snapshot.totalAllDebts,
      remaining_debt: snapshot.remainingDebt,
      unpaid_recurring_this_month: snapshot.unpaidRecurringThisMonth,
      details: snapshot.details,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,snapshot_date' }
  );

  if (error) {
    throw new Error(error.message);
  }
}
