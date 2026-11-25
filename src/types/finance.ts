export type PaymentType = 'installment' | 'recurring' | 'one_time';

export type PaymentCategory =
  | 'teknoloji'
  | 'kira_aidat'
  | 'fatura'
  | 'abonelik'
  | 'alisveris'
  | 'kredi'
  | 'egitim_saglik'
  | 'diger';

export type ThemeMode = 'dark' | 'light';
export type ActiveScreen = 'hub' | 'installments' | 'cards' | 'incomes' | 'portfolio';
export type PaymentFilterType = 'all' | PaymentType;
export type StatusFilterType = 'all' | 'unpaid' | 'paid';
export type SyncStatus = 'local_only' | 'syncing' | 'synced' | 'error';

export type PortfolioAssetType = 'tefas' | 'bist';
export type TefasFundKind = 'YAT' | 'EMK' | 'BYF';

export interface PortfolioHolding {
  id: string;
  assetType: PortfolioAssetType;
  fundKind?: TefasFundKind;
  code: string;
  name: string;
  quantity: number;
  unitPrice: number;
  previousClose?: number | null;
  dailyChangePercent?: number;
  priceDate?: string | null;
  priceUpdatedAt?: string | null;
  source?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface PortfolioQuoteResult {
  ok: boolean;
  assetType: PortfolioAssetType;
  fundKind?: TefasFundKind;
  code: string;
  name: string;
  unitPrice: number;
  previousClose: number | null;
  dailyChange: number;
  dailyChangePercent: number;
  priceDate: string | null;
  source: string;
  fetchedAt: string;
  error?: string;
}

export interface PortfolioSummary {
  holdingsCount: number;
  tefasCount: number;
  bistCount: number;
  totalValue: number;
  tefasTotalValue: number;
  bistTotalValue: number;
  tefasPercent: number;
  bistPercent: number;
  totalDailyChange: number;
  totalDailyChangePercent: number;
  lastUpdatedAt: string | null;
}

export type IncomeFrequency = 'recurring' | 'one_time';

export type IncomeCurrency = 'TRY' | 'AZN' | 'USD' | 'EUR';

export interface CurrencyMeta {
  code: IncomeCurrency;
  symbol: string;
  label: string;
  shortLabel: string;
  multiplier: number; // 1.005 (+0.5%) for AZN, 1 for others
}

export const INCOME_CURRENCIES: CurrencyMeta[] = [
  { code: 'TRY', symbol: '₺', label: 'Türk Lirası (TL)', shortLabel: '₺ TL', multiplier: 1 },
  { code: 'AZN', symbol: '₼', label: 'Azerbaycan Manatı (AZN • +%0,5)', shortLabel: '₼ AZN (+%0,5)', multiplier: 1.005 },
  { code: 'USD', symbol: '$', label: 'Amerikan Doları (USD)', shortLabel: '$ USD', multiplier: 1 },
  { code: 'EUR', symbol: '€', label: 'Euro (EUR)', shortLabel: '€ EUR', multiplier: 1 },
];

export const INCOME_CURRENCY_MAP: Record<IncomeCurrency, CurrencyMeta> =
  INCOME_CURRENCIES.reduce((acc, c) => {
    acc[c.code] = c;
    return acc;
  }, {} as Record<IncomeCurrency, CurrencyMeta>);

export interface ExchangeRatesState {
  aznToTry: number;
  usdToTry: number;
  eurToTry: number;
  updatedAt: string | null;
  source: string;
  isManualAznRate?: boolean;
}

export type IncomeCategory =
  | 'mevcut_bakiye'
  | 'maas'
  | 'prim_ikramiye'
  | 'freelance'
  | 'kira_geliri'
  | 'yatirim'
  | 'diger_gelir';

export interface IncomeItem {
  id: string;
  title: string;
  category: IncomeCategory;
  frequency: IncomeFrequency; // 'recurring' (her ay düzenli) | 'one_time' (tek seferlik)
  currency?: IncomeCurrency; // Defaults to 'TRY'
  amount: number;
  monthlyAmounts?: Record<string, number>;
  startMonth: string; // 'YYYY-MM'
  endMonth?: string; // İsteğe bağlı 'YYYY-MM'
  depositDay: number; // 1 - 31 (Yatış Günü)
  receivedMonths: string[]; // ['YYYY-MM', ...]
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface IncomeMonthSnapshot {
  item: IncomeItem;
  targetMonth: string;
  isActiveInTargetMonth: boolean;
  currency: IncomeCurrency;
  originalAmountInTargetMonth: number;
  amountInTargetMonth: number;
  effectiveRateUsed: number;
  isReceivedInTargetMonth: boolean;
}

export interface MonthlyIncomeSummary {
  monthKey: string;
  activeSnapshots: IncomeMonthSnapshot[];
  totalIncome: number;
  receivedIncome: number;
  pendingIncome: number;
  activeCount: number;
  receivedCount: number;
  pendingCount: number;
  totalExpenseDue: number;
  netBalance: number; // totalIncome - totalExpenseDue
  realCashOnHand: number; // receivedIncome - totalPaidExpenses
  expenseToIncomeRatio: number; // 0..100+
  savingsRatePercent: number; // 0..100
}

export interface IncomeCategoryMeta {
  key: IncomeCategory;
  label: string;
  icon: string;
  color: string;
}

export const INCOME_CATEGORIES: IncomeCategoryMeta[] = [
  { key: 'mevcut_bakiye', label: 'Hesap / Nakit Bakiye', icon: '🏦', color: '#0EA5E9' },
  { key: 'maas', label: 'Maaş', icon: '💼', color: '#10B981' },
  { key: 'prim_ikramiye', label: 'Prim & İkramiye', icon: '🎁', color: '#6366F1' },
  { key: 'freelance', label: 'Ek İş & Freelance', icon: '💻', color: '#8B5CF6' },
  { key: 'kira_geliri', label: 'Kira Geliri', icon: '🏠', color: '#F59E0B' },
  { key: 'yatirim', label: 'Yatırım & Faiz', icon: '📈', color: '#06B6D4' },
  { key: 'diger_gelir', label: 'Diğer Gelir', icon: '➕', color: '#64748B' },
];

export const INCOME_CATEGORY_MAP: Record<IncomeCategory, IncomeCategoryMeta> =
  INCOME_CATEGORIES.reduce((acc, item) => {
    acc[item.key] = item;
    return acc;
  }, {} as Record<IncomeCategory, IncomeCategoryMeta>);

export type BankKey =
  | 'qnb'
  | 'isbank'
  | 'akbank'
  | 'ziraat'
  | 'garanti'
  | 'yapikredi'
  | 'enpara'
  | 'denizbank'
  | 'halkbank'
  | 'vakifbank'
  | 'ing'
  | 'teb'
  | 'kuveytturk'
  | 'albaraka'
  | 'turkiyefinans'
  | 'ziraatkatilim'
  | 'vakifkatilim'
  | 'fibabanka'
  | 'odeabank'
  | 'sekerbank'
  | 'other';

export type CardNetwork = 'troy' | 'mastercard' | 'visa';

export interface BankMeta {
  key: BankKey;
  label: string;
  shortLabel: string;
  website: string;
  brandColor: string;
  accentColor: string;
}

const ALL_BANK_METAS: BankMeta[] = [
  { key: 'qnb', label: 'QNB Bank', shortLabel: 'QNB', website: 'qnb.com.tr', brandColor: '#521763', accentColor: '#A855F7' },
  { key: 'isbank', label: 'İş Bankası (Maximum)', shortLabel: 'İş Bankası', website: 'isbank.com.tr', brandColor: '#002F6C', accentColor: '#E11D74' },
  { key: 'akbank', label: 'Akbank (Axess / Wings)', shortLabel: 'Akbank', website: 'akbank.com', brandColor: '#E11D2E', accentColor: '#FCA5A5' },
  { key: 'ziraat', label: 'Ziraat Bankası', shortLabel: 'Ziraat', website: 'ziraatbank.com.tr', brandColor: '#E30613', accentColor: '#FACC15' },
  { key: 'garanti', label: 'Garanti BBVA (Bonus)', shortLabel: 'Garanti BBVA', website: 'garantibbva.com.tr', brandColor: '#00854A', accentColor: '#34D399' },
  { key: 'yapikredi', label: 'Yapı Kredi (World)', shortLabel: 'Yapı Kredi', website: 'yapikredi.com.tr', brandColor: '#004990', accentColor: '#FACC15' },
  { key: 'enpara', label: 'Enpara.com', shortLabel: 'Enpara', website: 'enpara.com', brandColor: '#7B2CBF', accentColor: '#DDD6FE' },
  { key: 'denizbank', label: 'DenizBank', shortLabel: 'DenizBank', website: 'denizbank.com', brandColor: '#005BAC', accentColor: '#38BDF8' },
  { key: 'halkbank', label: 'Halkbank (Paraf)', shortLabel: 'Halkbank', website: 'halkbank.com.tr', brandColor: '#0072BC', accentColor: '#7DD3FC' },
  { key: 'vakifbank', label: 'VakıfBank', shortLabel: 'VakıfBank', website: 'vakifbank.com.tr', brandColor: '#1E293B', accentColor: '#F5A623' },
  { key: 'ing', label: 'ING Bank', shortLabel: 'ING', website: 'ing.com.tr', brandColor: '#FF6200', accentColor: '#FED7AA' },
  { key: 'teb', label: 'TEB (CEPTETEB)', shortLabel: 'TEB', website: 'teb.com.tr', brandColor: '#00915A', accentColor: '#6EE7B7' },
  { key: 'kuveytturk', label: 'Kuveyt Türk', shortLabel: 'Kuveyt Türk', website: 'kuveytturk.com.tr', brandColor: '#006847', accentColor: '#6EE7B7' },
  { key: 'albaraka', label: 'Albaraka Türk', shortLabel: 'Albaraka', website: 'albaraka.com.tr', brandColor: '#EA580C', accentColor: '#FED7AA' },
  { key: 'turkiyefinans', label: 'Türkiye Finans', shortLabel: 'Türkiye Finans', website: 'turkiyefinans.com.tr', brandColor: '#0D9488', accentColor: '#99F6E4' },
  { key: 'ziraatkatilim', label: 'Ziraat Katılım', shortLabel: 'Ziraat Katılım', website: 'ziraatkatilim.com.tr', brandColor: '#B91C1C', accentColor: '#FCA5A5' },
  { key: 'vakifkatilim', label: 'Vakıf Katılım', shortLabel: 'Vakıf Katılım', website: 'vakifkatilim.com.tr', brandColor: '#1E3A8A', accentColor: '#F472B6' },
  { key: 'fibabanka', label: 'Fibabanka', shortLabel: 'Fibabanka', website: 'fibabanka.com.tr', brandColor: '#1D4ED8', accentColor: '#84CC16' },
  { key: 'odeabank', label: 'Odeabank (Odea)', shortLabel: 'Odeabank', website: 'odeabank.com.tr', brandColor: '#18181B', accentColor: '#A1A1AA' },
  { key: 'sekerbank', label: 'Şekerbank', shortLabel: 'Şekerbank', website: 'sekerbank.com.tr', brandColor: '#15803D', accentColor: '#86EFAC' },
  { key: 'other', label: 'Diğer / Özel Site', shortLabel: 'Diğer', website: '', brandColor: '#475569', accentColor: '#CBD5E1' },
];

const PICKER_BANK_KEYS: ReadonlySet<BankKey> = new Set([
  'qnb',
  'isbank',
  'akbank',
  'ziraat',
  'garanti',
  'yapikredi',
  'enpara',
  'denizbank',
  'halkbank',
  'vakifbank',
  'other',
]);

export const BANK_OPTIONS: BankMeta[] = ALL_BANK_METAS.filter((item) =>
  PICKER_BANK_KEYS.has(item.key)
);

export const BANK_META_MAP: Record<BankKey, BankMeta> = ALL_BANK_METAS.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<BankKey, BankMeta>
);

export const CARD_NETWORK_OPTIONS: { key: CardNetwork; label: string }[] = [
  { key: 'troy', label: 'Troy' },
  { key: 'mastercard', label: 'Mastercard' },
  { key: 'visa', label: 'Visa' },
];

export function extractCleanDomain(rawUrl: string): string {
  const trimmed = rawUrl.trim().toLowerCase();
  if (!trimmed) return '';
  const noProto = trimmed.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  const host = noProto.split(/[/?#:]/)[0] ?? '';
  return host.replace(/\s+/g, '');
}

function normalizeBankSearch(raw: string): string {
  return raw
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/Ş/g, 's')
    .replace(/ş/g, 's')
    .replace(/Ğ/g, 'g')
    .replace(/ğ/g, 'g')
    .replace(/Ü/g, 'u')
    .replace(/ü/g, 'u')
    .replace(/Ö/g, 'o')
    .replace(/ö/g, 'o')
    .replace(/Ç/g, 'c')
    .replace(/ç/g, 'c')
    .toLowerCase();
}

export function inferBankKeyFromName(name: string): BankKey {
  const s = normalizeBankSearch(name);
  if (s.includes('enpara')) return 'enpara';
  if (s.includes('qnb') || s.includes('finansbank') || s.includes('cardfinans')) return 'qnb';
  if (s.includes('maximum') || s.includes('is bank') || s.includes('isbank')) return 'isbank';
  if (s.includes('axess') || s.includes('akbank') || s.includes('wings')) return 'akbank';
  if (s.includes('ziraat katilim') || s.includes('ziraatkatilim')) return 'ziraatkatilim';
  if (s.includes('ziraat') || s.includes('bankkart')) return 'ziraat';
  if (s.includes('vakif katilim') || s.includes('vakifkatilim')) return 'vakifkatilim';
  if (s.includes('vakif')) return 'vakifbank';
  if (s.includes('kuveyt')) return 'kuveytturk';
  if (s.includes('albaraka')) return 'albaraka';
  if (s.includes('turkiye finans') || s.includes('turkiyefinans')) return 'turkiyefinans';
  if (s.includes('fiba')) return 'fibabanka';
  if (s.includes('odea')) return 'odeabank';
  if (s.includes('seker')) return 'sekerbank';
  if (s.includes('garanti') || s.includes('bonus') || s.includes('bbva')) return 'garanti';
  if (s.includes('yapi kredi') || s.includes('yapikredi') || s.includes('world')) return 'yapikredi';
  if (s.includes('deniz')) return 'denizbank';
  if (s.includes('halk') || s.includes('paraf')) return 'halkbank';
  if (/\bing\b/.test(s)) return 'ing';
  if (/\bteb\b/.test(s) || s.includes('cepteteb')) return 'teb';
  return 'other';
}

export function inferCardNetworkFromNameOrNumber(
  name: string,
  cardNumber?: string
): CardNetwork | undefined {
  const digits = (cardNumber ?? '').replace(/\D/g, '');
  if (/^4/.test(digits)) return 'visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'mastercard';
  if (/^(9792|65)/.test(digits)) return 'troy';

  const s = normalizeBankSearch(name);
  if (s.includes('troy')) return 'troy';
  if (/\bmc\b/.test(s) || s.includes('mastercard') || s.includes('master')) return 'mastercard';
  if (s.includes('visa')) return 'visa';
  return undefined;
}

export interface CardAccount {
  id: string;
  name: string;
  bankKey?: BankKey;
  bankWebsite?: string;
  customLogoDomain?: string;
  cardNetwork?: CardNetwork;
  isLoan: boolean;
  statementDay?: number;
  dueDay: number;
  dueNote?: string;
  cardNumber?: string; // Stored as digits only (e.g. '4543601234567890')
  expiryDate?: string; // 'AA/YY' (e.g. '08/29')
  cvv?: string; // 3-4 digits
  cardHolderName?: string;
  iban?: string;
  cardColor?: string; // Hex color for visual quick-view card
  createdAt: string;
  updatedAt?: string;
}

export interface SubPaymentEntry {
  id: string;
  title: string;
  monthlyAmount: number;
  totalInstallments: number;
  startMonth: string;
  months: Record<string, number>;
  createdAt: string;
}

export interface PaymentItem {
  id: string;
  title: string;
  type: PaymentType;
  category: PaymentCategory;
  cardName: string;
  isLoan?: boolean; // Koyu renkli sütunlar -> Kredi (ödeme günü doğrudan son ödeme günü)
  statementDay?: number; // Parantez içindeki rakam -> Hesap kesim günü (sadece kartlar için)
  dueNote?: string; // Örn: "Ayın 6'sı sonra 8"
  monthlyAmount: number;
  monthlyAmounts?: Record<string, number>; // Ay bazlı değişken tutarlar ('YYYY-MM' -> tutar)
  subEntries?: SubPaymentEntry[]; // Bu karta eklenen alt harcama/taksit detayları
  totalAmount: number;
  totalInstallments: number;
  startMonth: string; // 'YYYY-MM'
  dueDay: number; // 1 - 31 (Son ödeme günü)
  paidMonths: string[]; // ['YYYY-MM', ...]
  notes?: string;
  isArchived?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface ItemMonthSnapshot {
  item: PaymentItem;
  targetMonth: string;
  isActiveInTargetMonth: boolean;
  amountInTargetMonth: number;
  installmentIndex: number; // 1-based index in targetMonth (for installment)
  isPaidInTargetMonth: boolean;
  totalPaidInstallments: number;
  remainingInstallments: number;
  remainingDebt: number;
  endMonth: string | null;
  progressPercent: number;
  isCompleted: boolean;
}

export interface CardBreakdown {
  cardName: string;
  isLoan?: boolean;
  statementDay?: number;
  dueDay?: number;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  count: number;
}

export interface MonthlySummary {
  monthKey: string;
  activeSnapshots: ItemMonthSnapshot[];
  totalDue: number;
  totalPaid: number;
  remainingToPay: number;
  activeCount: number;
  paidCount: number;
  unpaidCount: number;
  completionPercent: number;
  overallRemainingInstallmentDebt: number;
  activeInstallmentCount: number;
  cardBreakdown: CardBreakdown[];
  typeCounts: Record<PaymentFilterType, number>;
}

export interface MonthProjectionPoint {
  monthKey: string;
  shortLabel: string;
  fullLabel: string;
  totalAmount: number;
  installmentAmount: number;
  otherAmount: number;
  activeCount: number;
}

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export interface SupabaseUserInfo {
  id: string;
  email: string | null;
}

export interface FullBackupPayloadV2 {
  version: 2;
  app: string;
  exportedAt: string;
  paymentItems: PaymentItem[];
  cards: CardAccount[];
  incomes: IncomeItem[];
  portfolioHoldings: PortfolioHolding[];
  exchangeRates?: ExchangeRatesState;
}

export interface CategoryMeta {
  key: PaymentCategory;
  label: string;
  icon: string;
  color: string;
}

export const PAYMENT_CATEGORIES: CategoryMeta[] = [
  { key: 'teknoloji', label: 'Teknoloji', icon: '📱', color: '#6366F1' },
  { key: 'kira_aidat', label: 'Kira & Aidat', icon: '🏠', color: '#10B981' },
  { key: 'fatura', label: 'Fatura', icon: '⚡', color: '#F59E0B' },
  { key: 'abonelik', label: 'Abonelik', icon: '📺', color: '#EC4899' },
  { key: 'alisveris', label: 'Alışveriş', icon: '🛍️', color: '#8B5CF6' },
  { key: 'kredi', label: 'Kredi & Finans', icon: '🏦', color: '#EF4444' },
  { key: 'egitim_saglik', label: 'Eğitim & Sağlık', icon: '🩺', color: '#14B8A6' },
  { key: 'diger', label: 'Diğer', icon: '📦', color: '#64748B' },
];

export const CATEGORY_MAP: Record<PaymentCategory, CategoryMeta> = PAYMENT_CATEGORIES.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<PaymentCategory, CategoryMeta>
);

export const PAYMENT_TYPE_LABELS: Record<PaymentType, string> = {
  installment: 'Taksitli',
  recurring: 'Sabit Ödeme',
  one_time: 'Tek Seferlik',
};

export const DEFAULT_CARDS: string[] = [];

export interface CardPresetMeta {
  isLoan: boolean;
  bankKey: BankKey;
  cardNetwork?: CardNetwork;
  statementDay?: number;
  dueDay: number;
  dueNote?: string;
}

export const CARD_PRESET_META: Record<string, CardPresetMeta> = {};

export function createDefaultCardAccounts(): CardAccount[] {
  return [];
}

export const INSTALLMENT_PRESETS = [2, 3, 4, 6, 9, 12];


// -----------------------------------------------------------------------------
// Daily Genel Bilanço Snapshot & Diff Types
// -----------------------------------------------------------------------------

export interface SnapshotDebtItem {
  id: string;
  title: string;
  cardName: string;
  type: PaymentType;
  isLoan: boolean;
  remaining: number;
  paidCount: number;
  totalInstallments: number;
}

export interface SnapshotIncomeItem {
  id: string;
  title: string;
  category: IncomeCategory;
  frequency: IncomeFrequency;
  amountTry: number;
  pendingFutureTry: number;
  isReceived: boolean;
}

export interface SnapshotHoldingItem {
  id: string;
  code: string;
  name: string;
  assetType: PortfolioAssetType;
  quantity: number;
  unitPrice: number;
  totalValue: number;
}

export interface SnapshotDetails {
  debts: SnapshotDebtItem[];
  incomes: SnapshotIncomeItem[];
  holdings: SnapshotHoldingItem[];
}

export interface DailyBalanceSnapshot {
  id?: string;
  snapshotDate: string; // 'YYYY-MM-DD' (Europe/Istanbul)
  takenAt: string; // ISO timestamp
  source: 'cron' | 'manual';
  monthKey: string; // 'YYYY-MM'
  overallNet: number;
  totalAssetsAndIncome: number;
  portfolioValue: number;
  monthlyIncomeValue: number;
  pendingFutureIncome: number;
  totalAllDebts: number;
  remainingDebt: number;
  unpaidRecurringThisMonth: number;
  details: SnapshotDetails;
}

export interface SnapshotDiffItem {
  id: string;
  title: string;
  subtitle: string;
  changeKind: 'added' | 'removed' | 'paid' | 'updated';
  netImpact: number; // positive = improves overall net, negative = worsens overall net
  amountDelta: number; // raw category change
}

export interface SnapshotDiffResult {
  olderDate: string;
  newerDate: string;
  netDelta: number;
  portfolioDelta: number;
  incomeDelta: number;
  debtDelta: number;
  debtChanges: SnapshotDiffItem[];
  incomeChanges: SnapshotDiffItem[];
  holdingChanges: SnapshotDiffItem[];
}
