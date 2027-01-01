import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { createSamplePaymentItems } from '../data/sampleData';
import {
  createDynamicSupabaseClient,
  DirtyIdMap,
  SyncTable,
  deleteCardFromSupabase,
  deleteIncomeFromSupabase,
  deletePaymentFromSupabase,
  deletePortfolioFromSupabase,
  fetchCardsFromSupabase,
  fetchIncomesFromSupabase,
  fetchPaymentsFromSupabase,
  fetchPortfolioFromSupabase,
  getCurrentSupabaseUser,
  getEnvSupabaseConfig,
  fetchRemoteLatestStampMs,
  getMaxRecordsTimestampMs,
  getRecordTimestampMs,
  pushDirtyToSupabase,
  signInWithSupabaseEmail,
  signOutFromSupabase,
  signUpWithSupabaseEmail,
  syncAllModulesWithSupabase,
  testSupabaseConnection,
  toSupabaseUserInfo,
  updateSupabasePassword,
  upsertCardToSupabase,
  upsertIncomeToSupabase,
  upsertPaymentToSupabase,
  upsertPortfolioBatchToSupabase,
  upsertPortfolioToSupabase,
} from '../lib/supabase';
import {
  ActiveScreen,
  BANK_META_MAP,
  BankKey,
  CardAccount,
  CardNetwork,
  createDefaultCardAccounts,
  ExchangeRatesState,
  extractCleanDomain,
  FullBackupPayloadV2,
  IncomeCategory,
  IncomeCurrency,
  IncomeFrequency,
  IncomeItem,
  inferBankKeyFromName,
  inferCardNetworkFromNameOrNumber,
  MonthlyIncomeSummary,
  MonthlySummary,
  MonthProjectionPoint,
  PaymentItem,
  PortfolioAssetType,
  PortfolioHolding,
  PortfolioQuoteResult,
  PortfolioSummary,
  SubPaymentEntry,
  SupabaseConfig,
  SupabaseUserInfo,
  SyncStatus,
  TefasFundKind,
  ThemeMode,
} from '../types/finance';
import { sanitizeCardDigits, sanitizeCvv, sanitizeIban } from '../utils/cardFormat';
import {
  DEFAULT_EXCHANGE_RATES,
  fetchLiveExchangeRates,
  FX_AUTO_REFRESH_INTERVAL_MS,
} from '../utils/exchangeRates';
import {
  addMonths,
  applyMonthlyScheduleUpdate,
  buildMonthlyAmountsMap,
  generateId,
  generateIncomeId,
  getCardDueMonthShift,
  getCurrentMonthKey,
  getItemMonthSnapshot,
  getMonthlyIncomeSummary,
  getMonthlySummary,
  getMonthProjection,
  getOtherMonthsPendingIncome,
  shiftPaymentItemMonthKeys,
} from '../utils/installmentMath';
import {
  computePortfolioSummary,
  fetchPortfolioQuote,
  generatePortfolioId,
  msUntilNextBistSync,
  msUntilNextTefasSync,
  normalizePortfolioCode,
  shouldRunBistSync,
  shouldRunTefasSync,
} from '../utils/portfolioApi';
import { syncPaymentReminderNotifications } from '../utils/paymentNotifications';

const STORAGE_KEYS = {
  ITEMS: '@superapp_payment_items_v3_reset',
  CARDS: '@superapp_cards_v1',
  INCOMES: '@superapp_incomes_v1',
  FX_RATES: '@superapp_fx_rates_v1',
  PORTFOLIO: '@superapp_portfolio_v1',
  PORTFOLIO_LAST_SYNC: '@superapp_portfolio_last_sync_v1',
  PORTFOLIO_LAST_SYNC_TEFAS: '@superapp_portfolio_last_sync_tefas_v1',
  PORTFOLIO_LAST_SYNC_BIST: '@superapp_portfolio_last_sync_bist_v1',
  THEME: '@superapp_theme_mode_v2',
  PIN: '@superapp_pin_code_v1',
  SUPABASE: '@superapp_supabase_config_v1',
  PENDING_DELETES: '@superapp_pending_deletes_v1',
  PENDING_SYNC: '@superapp_pending_sync_v1',
  LOCAL_MODIFIED_AT: '@superapp_local_modified_at_v1',
  GUEST_MODE: '@superapp_guest_mode_v1',
  ONBOARDING_DONE: '@superapp_onboarding_done_v1',
  DIRTY: '@superapp_dirty_records_v1',
};

type DirtyStampMap = Record<PendingDeleteTable, Record<string, number>>;

function createEmptyDirtyMap(): DirtyStampMap {
  return { payment_items: {}, card_accounts: {}, incomes: {}, portfolio_holdings: {} };
}

function cloneDirtyMap(src: DirtyStampMap): DirtyStampMap {
  return {
    payment_items: { ...src.payment_items },
    card_accounts: { ...src.card_accounts },
    incomes: { ...src.incomes },
    portfolio_holdings: { ...src.portfolio_holdings },
  };
}

function countDirty(map: DirtyStampMap): number {
  return (
    Object.keys(map.payment_items).length +
    Object.keys(map.card_accounts).length +
    Object.keys(map.incomes).length +
    Object.keys(map.portfolio_holdings).length
  );
}

function dirtyIdsOf(map: DirtyStampMap): DirtyIdMap {
  return {
    payment_items: Object.keys(map.payment_items),
    card_accounts: Object.keys(map.card_accounts),
    incomes: Object.keys(map.incomes),
    portfolio_holdings: Object.keys(map.portfolio_holdings),
  };
}

function mergeFreshWithDirty<T extends { id: string; createdAt: string; updatedAt?: string }>(
  dirty: Record<string, number>,
  fresh: T[],
  local: T[]
): T[] {
  const map = new Map(fresh.map((f) => [f.id, f]));
  for (const l of local) {
    if (dirty[l.id] === undefined) continue;
    const r = map.get(l.id);
    if (!r || getRecordTimestampMs(l) >= getRecordTimestampMs(r)) {
      map.set(l.id, l);
    }
  }
  return Array.from(map.values());
}

/** Desktop browser = 15 min; apps, tablets and phone browsers = 1 min. */
function getAutoSaveIntervalMs(): number {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return 60 * 1000;
  const ua = navigator.userAgent || '';
  const isMobileUa = /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(ua);
  const isIpadOs = /Macintosh/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1;
  return isMobileUa || isIpadOs ? 60 * 1000 : 15 * 60 * 1000;
}

type PendingDeleteTable = 'payment_items' | 'card_accounts' | 'incomes' | 'portfolio_holdings';
type PendingDeletesMap = Record<PendingDeleteTable, string[]>;

const EMPTY_PENDING_DELETES: PendingDeletesMap = {
  payment_items: [],
  card_accounts: [],
  incomes: [],
  portfolio_holdings: [],
};

export interface CreatePaymentInput {
  title: string;
  type: PaymentItem['type'];
  category: PaymentItem['category'];
  cardName: string;
  isLoan?: boolean;
  statementDay?: number;
  dueNote?: string;
  monthlyAmount: number;
  monthlyAmounts?: Record<string, number>;
  totalAmount: number;
  totalInstallments: number;
  startMonth: string;
  dueDay: number;
  paidMonths: string[];
  notes?: string;
  createNewCardColumn?: boolean;
}

export interface CreateIncomeInput {
  title: string;
  category: IncomeCategory;
  frequency: IncomeFrequency;
  currency?: IncomeCurrency;
  amount: number;
  monthlyAmounts?: Record<string, number>;
  startMonth: string;
  endMonth?: string;
  depositDay: number;
  receivedMonths?: string[];
  notes?: string;
}

export interface CreatePortfolioHoldingInput {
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
}

export type SubEntryApplyScope = 'single_month' | 'this_and_future' | 'all_months';

export interface UpdateSubEntryInput {
  title: string;
  monthlyAmount: number;
  totalInstallments: number;
  startMonth: string; // storage month ('YYYY-MM')
  targetMonth: string; // displayed month ('YYYY-MM')
  applyScope: SubEntryApplyScope;
}

export interface LiveOverallPosition {
  referenceMonth: string;
  portfolioValue: number;
  currentCashBalance: number;
  pendingCurrentMonthIncome: number;
  pendingOtherMonthsIncome: number;
  totalPendingIncome: number;
  totalAssetsAndIncome: number;
  remainingInstallmentAndLoanDebt: number;
  unpaidNonInstallmentCurrentMonth: number;
  totalAllDebts: number;
  overallNet: number;
}

interface FinanceContextValue {
  items: PaymentItem[];
  cards: CardAccount[];
  incomes: IncomeItem[];
  portfolioHoldings: PortfolioHolding[];
  portfolioSummary: PortfolioSummary;
  portfolioLastSyncAt: string | null;
  isRefreshingPortfolio: boolean;
  exchangeRates: ExchangeRatesState;
  isRefreshingRates: boolean;
  isHydrated: boolean;
  isAuthChecked: boolean;
  isGuestMode: boolean;
  hasCompletedOnboarding: boolean;
  isOnboardingOpen: boolean;
  selectedMonth: string;
  activeScreen: ActiveScreen;
  themeMode: ThemeMode;
  pinCode: string | null;
  isLocked: boolean;
  supabaseConfig: SupabaseConfig | null;
  supabaseUser: SupabaseUserInfo | null;
  isAuthLoading: boolean;
  isEnvSupabaseConfigured: boolean;
  supabaseStatus: SyncStatus;
  hasPendingCloudSync: boolean;
  pendingChangeCount: number;
  saveChangesNow: () => Promise<{ ok: boolean; error?: string }>;
  syncError: string | null;
  lastSyncedAt: string | null;
  lastBackupUpdatedAt: string | null;
  monthlySummary: MonthlySummary;
  monthlyIncomeSummary: MonthlyIncomeSummary;
  liveOverallPosition: LiveOverallPosition;
  tenMonthProjection: MonthProjectionPoint[];
  knownCards: string[];
  setActiveScreen: (screen: ActiveScreen) => void;
  setSelectedMonth: (monthKey: string) => void;
  shiftSelectedMonth: (delta: number) => void;
  goToCurrentMonth: () => void;
  toggleTheme: () => void;
  addPaymentItem: (input: CreatePaymentInput) => Promise<PaymentItem>;
  updatePaymentItem: (id: string, input: Partial<CreatePaymentInput>) => Promise<void>;
  deletePaymentItem: (id: string) => Promise<void>;
  toggleMonthPaid: (itemId: string, monthKey: string) => Promise<void>;
  setCellMonthAmount: (
    itemId: string,
    monthKey: string,
    amount: number,
    mode?: 'replace' | 'add',
    note?: string
  ) => Promise<void>;
  addInstallmentToCard: (
    itemId: string,
    startMonthKey: string,
    monthlyInstallmentAmount: number,
    installmentCount: number,
    note?: string
  ) => Promise<void>;
  removeSubEntry: (cardId: string, subEntryId: string) => Promise<void>;
  updateSubEntry: (
    cardId: string,
    subEntryId: string,
    input: UpdateSubEntryInput
  ) => Promise<void>;
  addCardAccount: (input: {
    name: string;
    bankKey?: BankKey;
    bankWebsite?: string;
    customLogoDomain?: string;
    cardNetwork?: CardNetwork;
    isLoan: boolean;
    statementDay?: number;
    dueDay: number;
    dueNote?: string;
    cardNumber?: string;
    expiryDate?: string;
    cvv?: string;
    cardHolderName?: string;
    iban?: string;
    cardColor?: string;
  }) => Promise<CardAccount>;
  updateCardAccount: (
    id: string,
    input: Partial<Omit<CardAccount, 'id' | 'createdAt'>>
  ) => Promise<void>;
  deleteCardAccount: (id: string) => Promise<void>;
  addIncomeItem: (input: CreateIncomeInput) => Promise<IncomeItem>;
  updateIncomeItem: (id: string, input: Partial<CreateIncomeInput>) => Promise<void>;
  deleteIncomeItem: (id: string) => Promise<void>;
  toggleIncomeMonthReceived: (id: string, monthKey: string) => Promise<void>;
  addPortfolioHolding: (input: CreatePortfolioHoldingInput) => Promise<PortfolioHolding>;
  updatePortfolioHolding: (
    id: string,
    input: Partial<CreatePortfolioHoldingInput>
  ) => Promise<void>;
  deletePortfolioHolding: (id: string) => Promise<void>;
  refreshPortfolioPrices: (
    force?: boolean,
    targetAssetType?: PortfolioAssetType
  ) => Promise<{ updated: number; failed: number }>;
  refreshExchangeRates: () => Promise<boolean>;
  setManualAznRate: (rate: number | null) => Promise<void>;
  clearAllItems: () => Promise<void>;
  loadSampleItems: () => Promise<void>;
  configureSupabase: (config: SupabaseConfig) => Promise<{ ok: boolean; error?: string }>;
  disconnectSupabase: () => Promise<void>;
  signInCloud: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signUpCloud: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; message?: string; error?: string }>;
  signOutCloud: () => Promise<void>;
  updateAccessCode: (newCode: string) => Promise<{ ok: boolean; error?: string }>;
  enterGuestMode: () => Promise<void>;
  exitGuestMode: () => Promise<void>;
  completeOnboarding: () => Promise<void>;
  openOnboardingGuide: () => void;
  closeOnboardingGuide: () => void;
  triggerManualSync: () => Promise<{ ok: boolean; error?: string }>;
  savePinCode: (pin: string | null) => Promise<void>;
  unlockWithPin: (pin: string) => boolean;
  lockApp: () => void;
  exportJsonData: () => string;
  importJsonData: (rawJson: string) => Promise<{
    ok: boolean;
    error?: string;
    count?: number;
    summary?: { payments: number; cards: number; incomes: number; portfolio: number };
  }>;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export const FinanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<PaymentItem[]>([]);
  const [cards, setCards] = useState<CardAccount[]>([]);
  const [incomes, setIncomes] = useState<IncomeItem[]>([]);
  const [portfolioHoldings, setPortfolioHoldings] = useState<PortfolioHolding[]>([]);
  const [portfolioLastSyncAt, setPortfolioLastSyncAt] = useState<string | null>(null);
  const [isRefreshingPortfolio, setIsRefreshingPortfolio] = useState(false);
  const [exchangeRates, setExchangeRates] = useState<ExchangeRatesState>(
    DEFAULT_EXCHANGE_RATES
  );
  const [isRefreshingRates, setIsRefreshingRates] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);
  const [isAuthChecked, setIsAuthChecked] = useState(false);
  const [isGuestMode, setIsGuestMode] = useState(false);
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthKey);
  const [activeScreen, setActiveScreen] = useState<ActiveScreen>('hub');
  const [themeMode, setThemeMode] = useState<ThemeMode>('light');
  const [pinCode, setPinCodeState] = useState<string | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [supabaseConfig, setSupabaseConfig] = useState<SupabaseConfig | null>(null);
  const [supabaseUser, setSupabaseUser] = useState<SupabaseUserInfo | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(false);
  const [supabaseStatus, setSupabaseStatus] = useState<SyncStatus>('local_only');
  const [hasPendingCloudSync, setHasPendingCloudSync] = useState(false);
  const [pendingChangeCount, setPendingChangeCount] = useState(0);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [lastBackupUpdatedAt, setLastBackupUpdatedAt] = useState<string | null>(null);

  const isEnvSupabaseConfigured = useMemo(() => Boolean(getEnvSupabaseConfig()), []);
  const supabaseUserRef = useRef<SupabaseUserInfo | null>(supabaseUser);
  useEffect(() => {
    supabaseUserRef.current = supabaseUser;
  }, [supabaseUser]);

  const hasPendingSyncRef = useRef(false);
  const dirtyRef = useRef<DirtyStampMap>(createEmptyDirtyMap());
  const localModifiedAtRef = useRef<number>(0);
  const pendingDeletesRef = useRef<PendingDeletesMap>({ ...EMPTY_PENDING_DELETES });
  const isSyncingCloudRef = useRef(false);

  const itemsRef = useRef<PaymentItem[]>(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const cardsRef = useRef<CardAccount[]>(cards);
  useEffect(() => {
    cardsRef.current = cards;
  }, [cards]);

  const incomesRef = useRef<IncomeItem[]>(incomes);
  useEffect(() => {
    incomesRef.current = incomes;
  }, [incomes]);

  const portfolioHoldingsRef = useRef<PortfolioHolding[]>(portfolioHoldings);
  useEffect(() => {
    portfolioHoldingsRef.current = portfolioHoldings;
  }, [portfolioHoldings]);

  const portfolioLastSyncRef = useRef<string | null>(portfolioLastSyncAt);
  useEffect(() => {
    portfolioLastSyncRef.current = portfolioLastSyncAt;
  }, [portfolioLastSyncAt]);

  const tefasLastSyncRef = useRef<string | null>(null);
  const bistLastSyncRef = useRef<string | null>(null);
  const isRefreshingPortfolioRef = useRef(false);
  const hasCheckedInitialPortfolioSyncRef = useRef(false);

  const exchangeRatesRef = useRef<ExchangeRatesState>(exchangeRates);
  useEffect(() => {
    exchangeRatesRef.current = exchangeRates;
  }, [exchangeRates]);

  const persistExchangeRatesLocally = useCallback(
    async (nextRates: ExchangeRatesState) => {
      exchangeRatesRef.current = nextRates;
      try {
        await AsyncStorage.setItem(STORAGE_KEYS.FX_RATES, JSON.stringify(nextRates));
      } catch {
        // Ignore storage quota errors gracefully
      }
    },
    []
  );

  const supabaseClient = useMemo(
    () => createDynamicSupabaseClient(supabaseConfig),
    [supabaseConfig]
  );

  const setPendingSyncFlag = useCallback(async (pending: boolean) => {
    hasPendingSyncRef.current = pending;
    setHasPendingCloudSync(pending);
    try {
      if (pending) {
        await AsyncStorage.setItem(STORAGE_KEYS.PENDING_SYNC, '1');
      } else {
        await AsyncStorage.removeItem(STORAGE_KEYS.PENDING_SYNC);
      }
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, []);

  const persistPendingDeletesLocally = useCallback(async (nextMap: PendingDeletesMap) => {
    pendingDeletesRef.current = nextMap;
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.PENDING_DELETES, JSON.stringify(nextMap));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, []);

  const queueOfflineDeletes = useCallback(
    async (deletes: { table: PendingDeleteTable; id: string }[]) => {
      if (deletes.length === 0) return;
      const next: PendingDeletesMap = {
        payment_items: [...pendingDeletesRef.current.payment_items],
        card_accounts: [...pendingDeletesRef.current.card_accounts],
        incomes: [...pendingDeletesRef.current.incomes],
        portfolio_holdings: [...pendingDeletesRef.current.portfolio_holdings],
      };
      for (const d of deletes) {
        if (d.id && !next[d.table].includes(d.id)) {
          next[d.table].push(d.id);
        }
      }
      await persistPendingDeletesLocally(next);
    },
    [persistPendingDeletesLocally]
  );

  const clearOfflineQueue = useCallback(async () => {
    await Promise.all([
      persistPendingDeletesLocally({
        payment_items: [],
        card_accounts: [],
        incomes: [],
        portfolio_holdings: [],
      }),
      setPendingSyncFlag(false),
    ]);
  }, [persistPendingDeletesLocally, setPendingSyncFlag]);

  const flushPendingDeletes = useCallback(
    async (uid: string): Promise<void> => {
      if (!supabaseClient) return;
      const snapshot = pendingDeletesRef.current;
      const tables: PendingDeleteTable[] = [
        'payment_items',
        'card_accounts',
        'incomes',
        'portfolio_holdings',
      ];
      const deleteHandlers: Record<
        PendingDeleteTable,
        (client: NonNullable<typeof supabaseClient>, userId: string, id: string) => Promise<void>
      > = {
        payment_items: deletePaymentFromSupabase,
        card_accounts: deleteCardFromSupabase,
        incomes: deleteIncomeFromSupabase,
        portfolio_holdings: deletePortfolioFromSupabase,
      };

      const nextMap: PendingDeletesMap = {
        payment_items: [...snapshot.payment_items],
        card_accounts: [...snapshot.card_accounts],
        incomes: [...snapshot.incomes],
        portfolio_holdings: [...snapshot.portfolio_holdings],
      };
      let firstError: string | null = null;

      for (const tbl of tables) {
        const ids = snapshot[tbl];
        if (ids.length === 0) continue;
        const settled = await Promise.allSettled(
          ids.map((id) => deleteHandlers[tbl](supabaseClient, uid, id))
        );
        const remaining: string[] = [];
        settled.forEach((res, idx) => {
          if (res.status === 'rejected') {
            remaining.push(ids[idx]);
            if (!firstError) {
              firstError =
                res.reason instanceof Error ? res.reason.message : 'Çevrimdışı silme eşitlenemedi';
            }
          }
        });
        nextMap[tbl] = remaining;
      }

      await persistPendingDeletesLocally(nextMap);
      if (firstError) {
        throw new Error(firstError);
      }
    },
    [supabaseClient, persistPendingDeletesLocally]
  );

  const commitDirtyState = useCallback(async () => {
    setPendingChangeCount(countDirty(dirtyRef.current));
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.DIRTY, JSON.stringify(dirtyRef.current));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, []);

  const markDirty = useCallback(
    (table: PendingDeleteTable, ids: string[]) => {
      if (ids.length === 0) return;
      const stamp = Date.now();
      for (const id of ids) {
        dirtyRef.current[table][id] = stamp;
      }
      void commitDirtyState();
    },
    [commitDirtyState]
  );

  const clearDirtyEntries = useCallback(
    (snapshot: DirtyStampMap) => {
      const tables: PendingDeleteTable[] = [
        'payment_items',
        'card_accounts',
        'incomes',
        'portfolio_holdings',
      ];
      for (const tbl of tables) {
        for (const [id, stamp] of Object.entries(snapshot[tbl])) {
          // Only clear entries that were not modified again after the snapshot was taken
          if (dirtyRef.current[tbl][id] === stamp) {
            delete dirtyRef.current[tbl][id];
          }
        }
      }
      void commitDirtyState();
    },
    [commitDirtyState]
  );

  const runCloudMutation = useCallback(
    async (
      task: (userId: string) => Promise<void>,
      fallbackErr: string,
      offlineDeletes?: { table: PendingDeleteTable; id: string }[]
    ) => {
      const uid = supabaseUserRef.current?.id;
      if (!supabaseClient || !uid) return;
      const dirtySnapshot = cloneDirtyMap(dirtyRef.current);
      setSupabaseStatus('syncing');
      try {
        await task(uid);
        setSupabaseStatus('synced');
        setSyncError(null);
        setLastSyncedAt(new Date().toISOString());
        // If an earlier push failed, only the full save (tick) may clear dirty entries
        if (!hasPendingSyncRef.current) {
          clearDirtyEntries(dirtySnapshot);
        }
      } catch (err) {
        // Keep this mutation's changes marked so the auto-save retries them
        for (const tbl of Object.keys(dirtySnapshot) as PendingDeleteTable[]) {
          for (const [id, stamp] of Object.entries(dirtySnapshot[tbl])) {
            if (dirtyRef.current[tbl][id] === undefined) {
              dirtyRef.current[tbl][id] = stamp;
            }
          }
        }
        void commitDirtyState();
        if (offlineDeletes && offlineDeletes.length > 0) {
          await queueOfflineDeletes(offlineDeletes);
        }
        await setPendingSyncFlag(true);
        setSupabaseStatus('error');
        setSyncError(err instanceof Error ? err.message : fallbackErr);
      }
    },
    [supabaseClient, queueOfflineDeletes, setPendingSyncFlag, clearDirtyEntries, commitDirtyState]
  );

  const persistLocalModifiedAt = useCallback(async (timestampMs: number) => {
    localModifiedAtRef.current = timestampMs;
    if (timestampMs > 0) {
      setLastBackupUpdatedAt(new Date(timestampMs).toISOString());
    }
    try {
      if (timestampMs > 0) {
        await AsyncStorage.setItem(STORAGE_KEYS.LOCAL_MODIFIED_AT, String(timestampMs));
      } else {
        await AsyncStorage.removeItem(STORAGE_KEYS.LOCAL_MODIFIED_AT);
      }
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, []);

  const persistItemsLocally = useCallback(
    async (nextItems: PaymentItem[], touchModified = true) => {
      if (touchModified) {
        const prev = new Map(itemsRef.current.map((i) => [i.id, i]));
        markDirty(
          'payment_items',
          nextItems.filter((i) => prev.get(i.id) !== i).map((i) => i.id)
        );
        void persistLocalModifiedAt(Date.now());
      }
      itemsRef.current = nextItems;
      try {
        await AsyncStorage.setItem(STORAGE_KEYS.ITEMS, JSON.stringify(nextItems));
      } catch {
        // Ignore storage quota errors gracefully
      }
    },
    [persistLocalModifiedAt, markDirty]
  );

  const persistCardsLocally = useCallback(
    async (nextCards: CardAccount[], touchModified = true) => {
      if (touchModified) {
        const prev = new Map(cardsRef.current.map((c) => [c.id, c]));
        markDirty(
          'card_accounts',
          nextCards.filter((c) => prev.get(c.id) !== c).map((c) => c.id)
        );
        void persistLocalModifiedAt(Date.now());
      }
      cardsRef.current = nextCards;
      try {
        await AsyncStorage.setItem(STORAGE_KEYS.CARDS, JSON.stringify(nextCards));
      } catch {
        // Ignore storage quota errors gracefully
      }
    },
    [persistLocalModifiedAt, markDirty]
  );

  const persistIncomesLocally = useCallback(
    async (nextIncomes: IncomeItem[], touchModified = true) => {
      if (touchModified) {
        const prev = new Map(incomesRef.current.map((i) => [i.id, i]));
        markDirty(
          'incomes',
          nextIncomes.filter((i) => prev.get(i.id) !== i).map((i) => i.id)
        );
        void persistLocalModifiedAt(Date.now());
      }
      incomesRef.current = nextIncomes;
      try {
        await AsyncStorage.setItem(STORAGE_KEYS.INCOMES, JSON.stringify(nextIncomes));
      } catch {
        // Ignore storage quota errors gracefully
      }
    },
    [persistLocalModifiedAt, markDirty]
  );

  const persistPortfolioLocally = useCallback(
    async (nextHoldings: PortfolioHolding[], touchModified = true) => {
      if (touchModified) {
        const prev = new Map(portfolioHoldingsRef.current.map((h) => [h.id, h]));
        markDirty(
          'portfolio_holdings',
          nextHoldings.filter((h) => prev.get(h.id) !== h).map((h) => h.id)
        );
        void persistLocalModifiedAt(Date.now());
      }
      portfolioHoldingsRef.current = nextHoldings;
      try {
        await AsyncStorage.setItem(STORAGE_KEYS.PORTFOLIO, JSON.stringify(nextHoldings));
      } catch {
        // Ignore storage quota errors gracefully
      }
    },
    [persistLocalModifiedAt, markDirty]
  );

  const persistPortfolioLastSyncLocally = useCallback(async (isoTimestamp: string | null) => {
    portfolioLastSyncRef.current = isoTimestamp;
    try {
      if (isoTimestamp) {
        await AsyncStorage.setItem(STORAGE_KEYS.PORTFOLIO_LAST_SYNC, isoTimestamp);
      } else {
        await AsyncStorage.removeItem(STORAGE_KEYS.PORTFOLIO_LAST_SYNC);
      }
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, []);

  const persistAssetLastSyncLocally = useCallback(
    async (assetType: PortfolioAssetType, isoTimestamp: string | null) => {
      const storageKey =
        assetType === 'tefas'
          ? STORAGE_KEYS.PORTFOLIO_LAST_SYNC_TEFAS
          : STORAGE_KEYS.PORTFOLIO_LAST_SYNC_BIST;
      if (assetType === 'tefas') {
        tefasLastSyncRef.current = isoTimestamp;
      } else {
        bistLastSyncRef.current = isoTimestamp;
      }
      try {
        if (isoTimestamp) {
          await AsyncStorage.setItem(storageKey, isoTimestamp);
        } else {
          await AsyncStorage.removeItem(storageKey);
        }
      } catch {
        // Ignore storage quota errors gracefully
      }
    },
    []
  );

  const runFullCloudSync = useCallback(
    async (overrideData?: {
      paymentItems?: PaymentItem[];
      cards?: CardAccount[];
      incomes?: IncomeItem[];
      portfolioHoldings?: PortfolioHolding[];
    }): Promise<{ ok: boolean; error?: string }> => {
      const uid = supabaseUserRef.current?.id;
      if (!supabaseClient) {
        return { ok: false, error: 'Önce Supabase sunucu bilgilerini girin.' };
      }
      if (!uid) {
        return { ok: false, error: 'Eşitleme için önce bulut hesabına giriş yapın.' };
      }
      if (isSyncingCloudRef.current) {
        return { ok: true };
      }

      isSyncingCloudRef.current = true;
      setSupabaseStatus('syncing');
      setSyncError(null);
      try {
        await flushPendingDeletes(uid);

        const dirtySnapshot = cloneDirtyMap(dirtyRef.current);
        const forceTables: SyncTable[] = [];
        if (overrideData?.paymentItems) forceTables.push('payment_items');
        if (overrideData?.cards) forceTables.push('card_accounts');
        if (overrideData?.incomes) forceTables.push('incomes');
        if (overrideData?.portfolioHoldings) forceTables.push('portfolio_holdings');

        const merged = await syncAllModulesWithSupabase(
          supabaseClient,
          uid,
          {
            paymentItems: overrideData?.paymentItems ?? itemsRef.current,
            cards: overrideData?.cards ?? cardsRef.current,
            incomes: overrideData?.incomes ?? incomesRef.current,
            portfolioHoldings: overrideData?.portfolioHoldings ?? portfolioHoldingsRef.current,
          },
          dirtyIdsOf(dirtySnapshot),
          forceTables
        );

        setItems(merged.paymentItems);
        setCards(merged.cards);
        setIncomes(merged.incomes);
        setPortfolioHoldings(merged.portfolioHoldings);
        await Promise.all([
          persistItemsLocally(merged.paymentItems, false),
          persistCardsLocally(merged.cards, false),
          persistIncomesLocally(merged.incomes, false),
          persistPortfolioLocally(merged.portfolioHoldings, false),
          persistLocalModifiedAt(Math.max(merged.latestTimestampMs, localModifiedAtRef.current)),
          setPendingSyncFlag(false),
        ]);
        clearDirtyEntries(dirtySnapshot);

        setSupabaseStatus('synced');
        setLastSyncedAt(new Date().toISOString());
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Senkronizasyon başarısız';
        setSupabaseStatus('error');
        setSyncError(msg);
        return { ok: false, error: msg };
      } finally {
        isSyncingCloudRef.current = false;
      }
    },
    [
      supabaseClient,
      flushPendingDeletes,
      persistItemsLocally,
      persistCardsLocally,
      persistIncomesLocally,
      persistPortfolioLocally,
      persistLocalModifiedAt,
      setPendingSyncFlag,
      clearDirtyEntries,
    ]
  );

  /**
   * Auto-save tick: sends ONLY changed records, then does a very light check whether another
   * device saved something newer; only then the cloud changes are pulled.
   */
  const runAutoSyncTick = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    const uid = supabaseUserRef.current?.id;
    if (!supabaseClient || !uid) {
      return { ok: false, error: 'Eşitleme için önce bulut hesabına giriş yapın.' };
    }
    if (isSyncingCloudRef.current) {
      return { ok: true };
    }

    isSyncingCloudRef.current = true;
    let needsPull = false;
    try {
      await flushPendingDeletes(uid);

      const dirtySnapshot = cloneDirtyMap(dirtyRef.current);
      if (countDirty(dirtySnapshot) > 0) {
        setSupabaseStatus('syncing');
        await pushDirtyToSupabase(
          supabaseClient,
          uid,
          {
            paymentItems: itemsRef.current,
            cards: cardsRef.current,
            incomes: incomesRef.current,
            portfolioHoldings: portfolioHoldingsRef.current,
          },
          dirtyIdsOf(dirtySnapshot)
        );
        clearDirtyEntries(dirtySnapshot);
      }
      await setPendingSyncFlag(false);

      const remoteLatest = await fetchRemoteLatestStampMs(supabaseClient, uid);
      needsPull = remoteLatest > localModifiedAtRef.current;

      setSupabaseStatus('synced');
      setSyncError(null);
      setLastSyncedAt(new Date().toISOString());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Otomatik kaydetme başarısız';
      await setPendingSyncFlag(true);
      setSupabaseStatus('error');
      setSyncError(msg);
      isSyncingCloudRef.current = false;
      return { ok: false, error: msg };
    }
    isSyncingCloudRef.current = false;

    if (needsPull) {
      return runFullCloudSync();
    }
    return { ok: true };
  }, [
    supabaseClient,
    flushPendingDeletes,
    clearDirtyEntries,
    setPendingSyncFlag,
    runFullCloudSync,
  ]);

  // Hydrate initial state from AsyncStorage
  useEffect(() => {
    let cancelled = false;

    async function hydrate() {
      try {
        const [
          rawItems,
          rawCards,
          rawIncomes,
          rawPortfolio,
          rawPortfolioLastSync,
          rawTefasLastSync,
          rawBistLastSync,
          rawRates,
          rawTheme,
          rawPin,
          rawSupabase,
          rawPendingDeletes,
          rawPendingSync,
          rawLocalModifiedAt,
          rawGuestMode,
          rawOnboardingDone,
          rawDirty,
        ] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEYS.ITEMS),
          AsyncStorage.getItem(STORAGE_KEYS.CARDS),
          AsyncStorage.getItem(STORAGE_KEYS.INCOMES),
          AsyncStorage.getItem(STORAGE_KEYS.PORTFOLIO),
          AsyncStorage.getItem(STORAGE_KEYS.PORTFOLIO_LAST_SYNC),
          AsyncStorage.getItem(STORAGE_KEYS.PORTFOLIO_LAST_SYNC_TEFAS),
          AsyncStorage.getItem(STORAGE_KEYS.PORTFOLIO_LAST_SYNC_BIST),
          AsyncStorage.getItem(STORAGE_KEYS.FX_RATES),
          AsyncStorage.getItem(STORAGE_KEYS.THEME),
          AsyncStorage.getItem(STORAGE_KEYS.PIN),
          AsyncStorage.getItem(STORAGE_KEYS.SUPABASE),
          AsyncStorage.getItem(STORAGE_KEYS.PENDING_DELETES),
          AsyncStorage.getItem(STORAGE_KEYS.PENDING_SYNC),
          AsyncStorage.getItem(STORAGE_KEYS.LOCAL_MODIFIED_AT),
          AsyncStorage.getItem(STORAGE_KEYS.GUEST_MODE),
          AsyncStorage.getItem(STORAGE_KEYS.ONBOARDING_DONE),
          AsyncStorage.getItem(STORAGE_KEYS.DIRTY),
        ]);

        if (cancelled) return;

        let initialItems: PaymentItem[];
        if (rawItems !== null) {
          const parsed = JSON.parse(rawItems);
          initialItems = Array.isArray(parsed) ? parsed : [];
        } else {
          initialItems = [];
          await AsyncStorage.setItem(STORAGE_KEYS.ITEMS, JSON.stringify(initialItems));
        }
        itemsRef.current = initialItems;
        setItems(initialItems);

        let initialCards: CardAccount[];
        if (rawCards !== null) {
          const parsedCards = JSON.parse(rawCards);
          const rawList: CardAccount[] = Array.isArray(parsedCards) ? parsedCards : [];
          let needsBackfill = false;
          initialCards = rawList.map((c) => {
            const nextBankKey = c.bankKey ?? inferBankKeyFromName(c.name);
            const nextWebsite =
              c.bankWebsite ?? (BANK_META_MAP[nextBankKey]?.website || undefined);
            const nextCustomLogo = c.customLogoDomain
              ? extractCleanDomain(c.customLogoDomain) || undefined
              : undefined;
            const inferredNet = c.isLoan
              ? undefined
              : c.cardNetwork ?? inferCardNetworkFromNameOrNumber(c.name, c.cardNumber);
            if (
              nextBankKey !== c.bankKey ||
              nextWebsite !== c.bankWebsite ||
              nextCustomLogo !== c.customLogoDomain ||
              inferredNet !== c.cardNetwork
            ) {
              needsBackfill = true;
            }
            return {
              ...c,
              bankKey: nextBankKey,
              bankWebsite: nextWebsite,
              customLogoDomain: nextCustomLogo,
              cardNetwork: inferredNet,
            };
          });
          if (needsBackfill) {
            await AsyncStorage.setItem(STORAGE_KEYS.CARDS, JSON.stringify(initialCards));
          }
        } else {
          initialCards = createDefaultCardAccounts();
          await AsyncStorage.setItem(STORAGE_KEYS.CARDS, JSON.stringify(initialCards));
        }
        cardsRef.current = initialCards;
        setCards(initialCards);

        let initialIncomes: IncomeItem[];
        if (rawIncomes !== null) {
          const parsedIncomes = JSON.parse(rawIncomes);
          initialIncomes = Array.isArray(parsedIncomes) ? parsedIncomes : [];
        } else {
          initialIncomes = [];
          await AsyncStorage.setItem(STORAGE_KEYS.INCOMES, JSON.stringify(initialIncomes));
        }
        incomesRef.current = initialIncomes;
        setIncomes(initialIncomes);

        let initialPortfolio: PortfolioHolding[];
        if (rawPortfolio !== null) {
          const parsedPortfolio = JSON.parse(rawPortfolio);
          initialPortfolio = Array.isArray(parsedPortfolio) ? parsedPortfolio : [];
        } else {
          initialPortfolio = [];
          await AsyncStorage.setItem(STORAGE_KEYS.PORTFOLIO, JSON.stringify(initialPortfolio));
        }
        portfolioHoldingsRef.current = initialPortfolio;
        setPortfolioHoldings(initialPortfolio);

        const initialLastSync =
          rawPortfolioLastSync && rawPortfolioLastSync.trim().length > 0
            ? rawPortfolioLastSync.trim()
            : null;
        portfolioLastSyncRef.current = initialLastSync;
        setPortfolioLastSyncAt(initialLastSync);
        tefasLastSyncRef.current =
          rawTefasLastSync && rawTefasLastSync.trim().length > 0
            ? rawTefasLastSync.trim()
            : initialLastSync;
        bistLastSyncRef.current =
          rawBistLastSync && rawBistLastSync.trim().length > 0
            ? rawBistLastSync.trim()
            : initialLastSync;

        let initialRates: ExchangeRatesState = DEFAULT_EXCHANGE_RATES;
        if (rawRates) {
          try {
            const parsedRates = JSON.parse(rawRates) as Partial<ExchangeRatesState>;
            if (parsedRates && Number(parsedRates.aznToTry) > 1) {
              initialRates = {
                ...DEFAULT_EXCHANGE_RATES,
                ...parsedRates,
              };
            }
          } catch {
            // Ignore malformed saved FX rates
          }
        }
        exchangeRatesRef.current = initialRates;
        setExchangeRates(initialRates);

        if (rawTheme === 'light' || rawTheme === 'dark') {
          setThemeMode(rawTheme);
        }

        if (rawPin && rawPin.trim().length >= 4) {
          setPinCodeState(rawPin.trim());
          setIsLocked(true);
        }

        let activeConfig: SupabaseConfig | null = null;
        if (rawSupabase) {
          try {
            const parsedCfg = JSON.parse(rawSupabase) as SupabaseConfig;
            if (parsedCfg?.url && parsedCfg?.anonKey) {
              activeConfig = parsedCfg;
            }
          } catch {
            // Ignore malformed saved config
          }
        }
        if (!activeConfig) {
          activeConfig = getEnvSupabaseConfig();
        }
        setSupabaseConfig(activeConfig);

        if (rawPendingDeletes) {
          try {
            const parsedDeletes = JSON.parse(rawPendingDeletes) as Partial<PendingDeletesMap>;
            pendingDeletesRef.current = {
              payment_items: Array.isArray(parsedDeletes.payment_items)
                ? parsedDeletes.payment_items
                : [],
              card_accounts: Array.isArray(parsedDeletes.card_accounts)
                ? parsedDeletes.card_accounts
                : [],
              incomes: Array.isArray(parsedDeletes.incomes) ? parsedDeletes.incomes : [],
              portfolio_holdings: Array.isArray(parsedDeletes.portfolio_holdings)
                ? parsedDeletes.portfolio_holdings
                : [],
            };
          } catch {
            pendingDeletesRef.current = { ...EMPTY_PENDING_DELETES };
          }
        }
        const hasDeletes = (Object.values(pendingDeletesRef.current) as string[][]).some(
          (arr) => arr.length > 0
        );
        const initialPending = rawPendingSync === '1' || hasDeletes;
        hasPendingSyncRef.current = initialPending;
        setHasPendingCloudSync(initialPending);

        const parsedLocalMod = rawLocalModifiedAt ? Number(rawLocalModifiedAt) : 0;
        if (Number.isFinite(parsedLocalMod) && parsedLocalMod > 0) {
          localModifiedAtRef.current = parsedLocalMod;
          setLastBackupUpdatedAt(new Date(parsedLocalMod).toISOString());
        } else {
          localModifiedAtRef.current = 0;
        }

        if (rawGuestMode === '1') {
          setIsGuestMode(true);
        }
        if (rawOnboardingDone === '1') {
          setHasCompletedOnboarding(true);
        }

        const restoredDirty = createEmptyDirtyMap();
        if (rawDirty) {
          try {
            const parsedDirty = JSON.parse(rawDirty) as Partial<DirtyStampMap>;
            for (const tbl of Object.keys(restoredDirty) as PendingDeleteTable[]) {
              const part = parsedDirty[tbl];
              if (part && typeof part === 'object') {
                for (const [id, stamp] of Object.entries(part)) {
                  restoredDirty[tbl][id] = Number(stamp) || Date.now();
                }
              }
            }
          } catch {
            // Ignore malformed dirty list
          }
        }
        if (rawPendingSync === '1' && countDirty(restoredDirty) === 0) {
          // Older versions queued unsent changes without an id list: resend everything once
          const stamp = Date.now();
          initialItems.forEach((i) => (restoredDirty.payment_items[i.id] = stamp));
          initialCards.forEach((c) => (restoredDirty.card_accounts[c.id] = stamp));
          initialIncomes.forEach((i) => (restoredDirty.incomes[i.id] = stamp));
          initialPortfolio.forEach((h) => (restoredDirty.portfolio_holdings[h.id] = stamp));
        }
        dirtyRef.current = restoredDirty;
        setPendingChangeCount(countDirty(restoredDirty));
      } finally {
        if (!cancelled) {
          setIsHydrated(true);
        }
      }
    }

    hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  // Refresh live FX rates on startup and every 15 minutes unless the user pinned a manual AZN rate
  useEffect(() => {
    if (!isHydrated) return;
    let cancelled = false;

    async function loadLiveRates() {
      if (exchangeRatesRef.current.isManualAznRate) return;
      const live = await fetchLiveExchangeRates();
      if (!cancelled && live && !exchangeRatesRef.current.isManualAznRate) {
        setExchangeRates(live);
        await persistExchangeRatesLocally(live);
      }
    }

    void loadLiveRates();
    const intervalId = setInterval(() => {
      void loadLiveRates();
    }, FX_AUTO_REFRESH_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [isHydrated, persistExchangeRatesLocally]);

  // Listen to Supabase Auth session changes
  useEffect(() => {
    if (!isHydrated) return;
    if (!supabaseClient) {
      supabaseUserRef.current = null;
      return;
    }

    let cancelled = false;
    getCurrentSupabaseUser(supabaseClient)
      .then(async (user) => {
        if (cancelled) return;
        supabaseUserRef.current = user;
        setSupabaseUser(user);
        if (user) {
          await runFullCloudSync();
        } else {
          setSupabaseStatus('local_only');
        }
        if (!cancelled) {
          setIsAuthChecked(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          supabaseUserRef.current = null;
          setSupabaseUser(null);
          setIsAuthChecked(true);
        }
      });

    const { data: authSub } = supabaseClient.auth.onAuthStateChange((_event, session) => {
      if (cancelled) return;
      const nextUser = toSupabaseUserInfo(session?.user);
      supabaseUserRef.current = nextUser;
      setSupabaseUser(nextUser);
      if (!nextUser) {
        setSupabaseStatus('local_only');
      }
    });

    return () => {
      cancelled = true;
      authSub.subscription.unsubscribe();
    };
  }, [isHydrated, supabaseClient, runFullCloudSync]);

  // Two-way sync across all 4 modules, offline-to-online auto reconnect, and realtime updates
  useEffect(() => {
    const activeUserId = supabaseUser?.id;
    if (!isHydrated || !supabaseClient || !activeUserId) return;

    let cancelled = false;

    void runFullCloudSync();

    const triggerSyncIfOnline = () => {
      if (cancelled) return;
      if (
        Platform.OS === 'web' &&
        typeof navigator !== 'undefined' &&
        navigator.onLine === false
      ) {
        return;
      }
      void runAutoSyncTick();
    };

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        triggerSyncIfOnline();
      }
    });

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        triggerSyncIfOnline();
      }
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.addEventListener('online', triggerSyncIfOnline);
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', handleVisibilityChange);
      }
    }

    // Auto-save: desktop browser every 15 min, apps/tablet/phone web every 1 min
    const autoSaveTimer = setInterval(() => {
      triggerSyncIfOnline();
    }, getAutoSaveIntervalMs());

    const filter = `user_id=eq.${activeUserId}`;
    const channel = supabaseClient
      .channel(`finansal_tablo_realtime_${activeUserId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'payment_items', filter },
        async () => {
          try {
            const fresh = mergeFreshWithDirty(
              dirtyRef.current.payment_items,
              (await fetchPaymentsFromSupabase(supabaseClient, activeUserId)).filter(
                (x) => !pendingDeletesRef.current.payment_items.includes(x.id)
              ),
              itemsRef.current
            );
            if (!cancelled) {
              setItems(fresh);
              await persistItemsLocally(fresh, false);
              const maxRemoteMs = getMaxRecordsTimestampMs(fresh);
              if (maxRemoteMs > localModifiedAtRef.current) {
                await persistLocalModifiedAt(maxRemoteMs);
              }
              setSupabaseStatus('synced');
              setLastSyncedAt(new Date().toISOString());
            }
          } catch {
            // Ignore transient realtime fetch error
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'card_accounts', filter },
        async () => {
          try {
            const fresh = mergeFreshWithDirty(
              dirtyRef.current.card_accounts,
              (await fetchCardsFromSupabase(supabaseClient, activeUserId)).filter(
                (c) => !pendingDeletesRef.current.card_accounts.includes(c.id)
              ),
              cardsRef.current
            );
            if (!cancelled) {
              setCards(fresh);
              await persistCardsLocally(fresh, false);
              const maxRemoteMs = getMaxRecordsTimestampMs(fresh);
              if (maxRemoteMs > localModifiedAtRef.current) {
                await persistLocalModifiedAt(maxRemoteMs);
              }
              setSupabaseStatus('synced');
              setLastSyncedAt(new Date().toISOString());
            }
          } catch {
            // Ignore transient realtime fetch error
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'incomes', filter },
        async () => {
          try {
            const fresh = mergeFreshWithDirty(
              dirtyRef.current.incomes,
              (await fetchIncomesFromSupabase(supabaseClient, activeUserId)).filter(
                (inc) => !pendingDeletesRef.current.incomes.includes(inc.id)
              ),
              incomesRef.current
            );
            if (!cancelled) {
              setIncomes(fresh);
              await persistIncomesLocally(fresh, false);
              const maxRemoteMs = getMaxRecordsTimestampMs(fresh);
              if (maxRemoteMs > localModifiedAtRef.current) {
                await persistLocalModifiedAt(maxRemoteMs);
              }
              setSupabaseStatus('synced');
              setLastSyncedAt(new Date().toISOString());
            }
          } catch {
            // Ignore transient realtime fetch error
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'portfolio_holdings', filter },
        async () => {
          try {
            const fresh = mergeFreshWithDirty(
              dirtyRef.current.portfolio_holdings,
              (await fetchPortfolioFromSupabase(supabaseClient, activeUserId)).filter(
                (h) => !pendingDeletesRef.current.portfolio_holdings.includes(h.id)
              ),
              portfolioHoldingsRef.current
            );
            if (!cancelled) {
              setPortfolioHoldings(fresh);
              await persistPortfolioLocally(fresh, false);
              const maxRemoteMs = getMaxRecordsTimestampMs(fresh);
              if (maxRemoteMs > localModifiedAtRef.current) {
                await persistLocalModifiedAt(maxRemoteMs);
              }
              setSupabaseStatus('synced');
              setLastSyncedAt(new Date().toISOString());
            }
          } catch {
            // Ignore transient realtime fetch error
          }
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      appStateSub.remove();
      clearInterval(autoSaveTimer);
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.removeEventListener('online', triggerSyncIfOnline);
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', handleVisibilityChange);
        }
      }
      supabaseClient.removeChannel(channel);
    };
  }, [
    isHydrated,
    supabaseClient,
    supabaseUser?.id,
    runFullCloudSync,
    runAutoSyncTick,
    persistItemsLocally,
    persistCardsLocally,
    persistIncomesLocally,
    persistPortfolioLocally,
    persistLocalModifiedAt,
  ]);

  const shiftSelectedMonth = useCallback((delta: number) => {
    setSelectedMonth((prev) => addMonths(prev, delta));
  }, []);

  const goToCurrentMonth = useCallback(() => {
    setSelectedMonth(getCurrentMonthKey());
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeMode((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      AsyncStorage.setItem(STORAGE_KEYS.THEME, next).catch(() => {});
      return next;
    });
  }, []);

  const pushItemChange = useCallback(
    async (item: PaymentItem) => {
      await runCloudMutation(
        (uid) => upsertPaymentToSupabase(supabaseClient!, uid, item),
        'Kayıt buluta gönderilemedi'
      );
    },
    [runCloudMutation, supabaseClient]
  );

  const addPaymentItem = useCallback(
    async (input: CreatePaymentInput): Promise<PaymentItem> => {
      const nowIso = new Date().toISOString();
      const targetCardKey = (input.cardName || input.title).trim().toLowerCase();

      const existingCard = !input.createNewCardColumn
        ? itemsRef.current.find(
            (i) =>
              !i.isArchived &&
              (i.cardName.trim().toLowerCase() === targetCardKey ||
                i.title.trim().toLowerCase() === targetCardKey)
          )
        : undefined;

      const buildAddedMonthsMap = (): {
        monthsMap: Record<string, number>;
        effectiveStart: string;
        effectiveCount: number;
      } => {
        if (input.monthlyAmounts && Object.keys(input.monthlyAmounts).length > 0) {
          const keys = Object.keys(input.monthlyAmounts).sort();
          return {
            monthsMap: { ...input.monthlyAmounts },
            effectiveStart: keys[0] ?? input.startMonth,
            effectiveCount: keys.length,
          };
        }

        const monthsMap: Record<string, number> = {};
        if (input.type === 'installment') {
          const alreadyPaid = input.paidMonths.length;
          const remainingCount = Math.max(1, Math.round(input.totalInstallments) - alreadyPaid);
          const effectiveStart = addMonths(input.startMonth, alreadyPaid);
          for (let i = 0; i < remainingCount; i += 1) {
            const mKey = addMonths(effectiveStart, i);
            monthsMap[mKey] = Math.round((Number(input.monthlyAmount) || 0) * 100) / 100;
          }
          return { monthsMap, effectiveStart, effectiveCount: remainingCount };
        }

        monthsMap[input.startMonth] = Math.round((Number(input.monthlyAmount) || 0) * 100) / 100;
        return { monthsMap, effectiveStart: input.startMonth, effectiveCount: 1 };
      };

      if (existingCard) {
        const { monthsMap, effectiveStart, effectiveCount } = buildAddedMonthsMap();
        const schedule = buildMonthlyAmountsMap(existingCard);
        Object.keys(monthsMap).forEach((mKey) => {
          schedule[mKey] = Math.round(((schedule[mKey] ?? 0) + monthsMap[mKey]) * 100) / 100;
        });

        const subTitle = input.title.trim() || `${existingCard.title} Harcaması`;
        const newSubEntry: SubPaymentEntry = {
          id: `sub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          title: subTitle,
          monthlyAmount: Number(input.monthlyAmount) || 0,
          totalInstallments: effectiveCount,
          startMonth: effectiveStart,
          months: monthsMap,
          createdAt: nowIso,
        };

        const cleanedCardNotes = existingCard.notes
          ?.replace(/\s*\(Aktif borç yok\)/gi, '')
          .trim();
        const mergedPaidMonths = Array.from(
          new Set([...existingCard.paidMonths, ...input.paidMonths])
        ).sort();
        const cardWithSub: PaymentItem = {
          ...existingCard,
          paidMonths: mergedPaidMonths,
          notes: cleanedCardNotes || undefined,
          subEntries: [...(existingCard.subEntries ?? []), newSubEntry],
        };

        const updatedCard = applyMonthlyScheduleUpdate(
          cardWithSub,
          schedule,
          input.notes?.trim() || undefined
        );

        const nextItems = itemsRef.current.map((item) =>
          item.id === existingCard.id ? updatedCard : item
        );
        setItems(nextItems);
        await persistItemsLocally(nextItems);
        void pushItemChange(updatedCard);
        return updatedCard;
      }

      const { monthsMap: newSchedule, effectiveStart, effectiveCount } = buildAddedMonthsMap();
      const cardTitle = input.cardName.trim() || input.title.trim() || 'Yeni Kart';
      const subTitle = input.title.trim() || `${cardTitle} Harcaması`;
      const newSubEntry: SubPaymentEntry = {
        id: `sub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        title: subTitle,
        monthlyAmount: Number(input.monthlyAmount) || 0,
        totalInstallments: effectiveCount,
        startMonth: effectiveStart,
        months: newSchedule,
        createdAt: nowIso,
      };

      const newItem: PaymentItem = {
        id: generateId(),
        title: cardTitle,
        type: input.type,
        category: input.category,
        cardName: cardTitle,
        isLoan: input.isLoan,
        statementDay: input.isLoan ? undefined : input.statementDay,
        dueNote: input.dueNote?.trim() || undefined,
        monthlyAmount: Number(input.monthlyAmount) || 0,
        monthlyAmounts: input.type === 'recurring' ? undefined : newSchedule,
        subEntries: input.type === 'recurring' ? undefined : [newSubEntry],
        totalAmount: Number(input.totalAmount) || 0,
        totalInstallments: Math.max(1, Math.round(input.totalInstallments) || 1),
        startMonth: input.startMonth,
        dueDay: Math.min(31, Math.max(1, Math.round(input.dueDay) || 15)),
        paidMonths: Array.from(new Set(input.paidMonths)),
        notes: input.notes?.trim() || undefined,
        isArchived: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const nextItems = [newItem, ...itemsRef.current];
      setItems(nextItems);
      await persistItemsLocally(nextItems);
      void pushItemChange(newItem);

      // Register card in Kartlarım & Kredilerim if not already present
      const cardExists = cardsRef.current.some(
        (c) => c.name.trim().toLowerCase() === cardTitle.toLowerCase()
      );
      if (!cardExists) {
        const newCard: CardAccount = {
          id: `card_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          name: cardTitle,
          isLoan: Boolean(input.isLoan),
          statementDay: input.isLoan ? undefined : input.statementDay,
          dueDay: newItem.dueDay,
          dueNote: newItem.dueNote,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const nextCards = [...cardsRef.current, newCard];
        setCards(nextCards);
        await persistCardsLocally(nextCards);
        void runCloudMutation(
          (uid) => upsertCardToSupabase(supabaseClient!, uid, newCard),
          'Kart buluta gönderilemedi'
        );
      }

      return newItem;
    },
    [persistItemsLocally, persistCardsLocally, pushItemChange, runCloudMutation, supabaseClient]
  );

  const updatePaymentItem = useCallback(
    async (id: string, input: Partial<CreatePaymentInput>): Promise<void> => {
      const nowIso = new Date().toISOString();
      let updatedTarget: PaymentItem | null = null;

      const nextItems = itemsRef.current.map((item) => {
        if (item.id !== id) return item;
        const nextMonthlyAmounts =
          'monthlyAmounts' in input ? input.monthlyAmounts : item.monthlyAmounts;
        const nextStartMonth = input.startMonth ?? item.startMonth;
        const nextMonthlyAmount =
          input.monthlyAmount !== undefined ? Number(input.monthlyAmount) || 0 : item.monthlyAmount;
        let nextSubs = item.subEntries;
        if (
          nextSubs &&
          nextSubs.length === 1 &&
          nextMonthlyAmounts &&
          Object.keys(nextMonthlyAmounts).length > 0
        ) {
          const schedKeys = Object.keys(nextMonthlyAmounts).sort();
          nextSubs = [
            {
              ...nextSubs[0],
              title: input.title !== undefined ? input.title.trim() : nextSubs[0].title,
              startMonth: schedKeys[0] ?? nextStartMonth,
              totalInstallments: schedKeys.length,
              monthlyAmount: nextMonthlyAmount,
              months: { ...nextMonthlyAmounts },
            },
          ];
        }
        const merged: PaymentItem = {
          ...item,
          ...input,
          title: input.title !== undefined ? input.title.trim() : item.title,
          cardName: input.cardName !== undefined ? input.cardName.trim() || 'Genel' : item.cardName,
          notes: input.notes !== undefined ? input.notes.trim() || undefined : item.notes,
          paidMonths: input.paidMonths ? Array.from(new Set(input.paidMonths)) : item.paidMonths,
          subEntries: nextSubs,
          updatedAt: nowIso,
        };
        updatedTarget = merged;
        return merged;
      });

      setItems(nextItems);
      await persistItemsLocally(nextItems);
      if (updatedTarget) {
        void pushItemChange(updatedTarget);
      }
    },
    [persistItemsLocally, pushItemChange]
  );

  const deletePaymentItem = useCallback(
    async (id: string): Promise<void> => {
      const nextItems = itemsRef.current.filter((item) => item.id !== id);
      setItems(nextItems);
      await persistItemsLocally(nextItems);
      await runCloudMutation(
        (uid) => deletePaymentFromSupabase(supabaseClient!, uid, id),
        'Silme işlemi buluta yansımadı',
        [{ table: 'payment_items', id }]
      );
    },
    [persistItemsLocally, runCloudMutation, supabaseClient]
  );

  const toggleMonthPaid = useCallback(
    async (itemId: string, monthKey: string): Promise<void> => {
      const nowIso = new Date().toISOString();
      let changedItem: PaymentItem | null = null;

      const nextItems = itemsRef.current.map((item) => {
        if (item.id !== itemId) return item;
        const shift = getCardDueMonthShift(item);
        const storageMonth = shift > 0 ? addMonths(monthKey, -shift) : monthKey;
        const exists = item.paidMonths.includes(storageMonth);
        const nextPaidMonths = exists
          ? item.paidMonths.filter((m) => m !== storageMonth)
          : [...item.paidMonths, storageMonth].sort();

        const updated: PaymentItem = {
          ...item,
          paidMonths: nextPaidMonths,
          updatedAt: nowIso,
        };
        changedItem = updated;
        return updated;
      });

      setItems(nextItems);
      await persistItemsLocally(nextItems);
      if (changedItem) {
        void pushItemChange(changedItem);
      }
    },
    [persistItemsLocally, pushItemChange]
  );

  const mutateItemSchedule = useCallback(
    async (
      itemId: string,
      updater: (schedule: Record<string, number>) => void,
      note?: string
    ): Promise<void> => {
      let changedItem: PaymentItem | null = null;

      const nextItems = itemsRef.current.map((item) => {
        if (item.id !== itemId) return item;
        const schedule = buildMonthlyAmountsMap(item);
        updater(schedule);
        const updated = applyMonthlyScheduleUpdate(item, schedule, note);
        changedItem = updated;
        return updated;
      });

      setItems(nextItems);
      await persistItemsLocally(nextItems);
      if (changedItem) {
        void pushItemChange(changedItem);
      }
    },
    [persistItemsLocally, pushItemChange]
  );

  const setCellMonthAmount = useCallback(
    async (
      itemId: string,
      monthKey: string,
      amount: number,
      mode: 'replace' | 'add' = 'replace',
      note?: string
    ): Promise<void> => {
      const targetItem = itemsRef.current.find((i) => i.id === itemId);
      const shift = targetItem ? getCardDueMonthShift(targetItem) : 0;
      const targetScheduleMonth = shift > 0 ? addMonths(monthKey, -shift) : monthKey;
      await mutateItemSchedule(
        itemId,
        (schedule) => {
          const current = schedule[targetScheduleMonth] ?? 0;
          const nextAmount = mode === 'add' ? current + amount : amount;
          if (nextAmount <= 0) {
            delete schedule[targetScheduleMonth];
          } else {
            schedule[targetScheduleMonth] = Math.round(nextAmount * 100) / 100;
          }
        },
        note
      );
    },
    [mutateItemSchedule]
  );

  const addInstallmentToCard = useCallback(
    async (
      itemId: string,
      startMonthKey: string,
      monthlyInstallmentAmount: number,
      installmentCount: number,
      note?: string
    ): Promise<void> => {
      const safeCount = Math.max(1, Math.min(60, Math.round(installmentCount) || 1));
      const safeAmt = Math.max(0, monthlyInstallmentAmount);
      if (safeAmt <= 0) return;

      const targetItem = itemsRef.current.find((i) => i.id === itemId);
      const shift = targetItem ? getCardDueMonthShift(targetItem) : 0;
      const effectiveStartKey = shift > 0 ? addMonths(startMonthKey, -shift) : startMonthKey;

      await mutateItemSchedule(
        itemId,
        (schedule) => {
          for (let i = 0; i < safeCount; i += 1) {
            const targetM = addMonths(effectiveStartKey, i);
            schedule[targetM] = Math.round(((schedule[targetM] ?? 0) + safeAmt) * 100) / 100;
          }
        },
        note
      );
    },
    [mutateItemSchedule]
  );

  const removeSubEntry = useCallback(
    async (cardId: string, subEntryId: string): Promise<void> => {
      let updatedTarget: PaymentItem | null = null;

      const nextItems = itemsRef.current.map((item) => {
        if (item.id !== cardId) return item;
        const targetSub = item.subEntries?.find((s) => s.id === subEntryId);
        if (!targetSub) return item;

        const schedule = buildMonthlyAmountsMap(item);
        Object.keys(targetSub.months).forEach((mKey) => {
          const nextVal = Math.round(((schedule[mKey] ?? 0) - targetSub.months[mKey]) * 100) / 100;
          if (nextVal <= 0) {
            delete schedule[mKey];
          } else {
            schedule[mKey] = nextVal;
          }
        });

        const nextSubs = (item.subEntries ?? []).filter((s) => s.id !== subEntryId);
        const updated = applyMonthlyScheduleUpdate(
          { ...item, subEntries: nextSubs.length > 0 ? nextSubs : undefined },
          schedule
        );
        updatedTarget = updated;
        return updated;
      });

      setItems(nextItems);
      await persistItemsLocally(nextItems);
      if (updatedTarget) {
        void pushItemChange(updatedTarget);
      }
    },
    [persistItemsLocally, pushItemChange]
  );

  const updateSubEntry = useCallback(
    async (
      cardId: string,
      subEntryId: string,
      input: UpdateSubEntryInput
    ): Promise<void> => {
      let updatedTarget: PaymentItem | null = null;
      const cleanTitle = input.title.trim();
      const cleanAmount = Math.max(0, Math.round((Number(input.monthlyAmount) || 0) * 100) / 100);
      const safeCount = Math.max(1, Math.min(60, Math.round(Number(input.totalInstallments) || 1)));

      const nextItems = itemsRef.current.map((item) => {
        if (item.id !== cardId) return item;
        const targetSub = item.subEntries?.find((s) => s.id === subEntryId);
        if (!targetSub) return item;

        const schedule = buildMonthlyAmountsMap(item);
        Object.keys(targetSub.months).forEach((mKey) => {
          const nextVal = Math.round(((schedule[mKey] ?? 0) - targetSub.months[mKey]) * 100) / 100;
          if (nextVal <= 0) {
            delete schedule[mKey];
          } else {
            schedule[mKey] = nextVal;
          }
        });

        const shift = getCardDueMonthShift(item);
        const storageTargetMonth =
          shift > 0 ? addMonths(input.targetMonth, -shift) : input.targetMonth;

        const nextMonths: Record<string, number> = {};
        if (input.applyScope === 'single_month') {
          Object.entries(targetSub.months).forEach(([mKey, val]) => {
            if (val > 0) nextMonths[mKey] = val;
          });
          if (cleanAmount > 0) {
            nextMonths[storageTargetMonth] = cleanAmount;
          } else {
            delete nextMonths[storageTargetMonth];
          }
        } else if (input.applyScope === 'this_and_future') {
          const existingKeys = Object.keys(targetSub.months).sort();
          const pastKeys = existingKeys.filter((m) => m < storageTargetMonth);
          pastKeys.forEach((m) => {
            const val = targetSub.months[m];
            if (val > 0) nextMonths[m] = val;
          });

          const futureKeys = existingKeys.filter((m) => m >= storageTargetMonth);
          const countChanged = safeCount !== targetSub.totalInstallments;
          if (countChanged) {
            const remainingCount = Math.max(1, safeCount - pastKeys.length);
            if (cleanAmount > 0) {
              for (let i = 0; i < remainingCount; i += 1) {
                nextMonths[addMonths(storageTargetMonth, i)] = cleanAmount;
              }
            }
          } else if (cleanAmount > 0) {
            if (futureKeys.length > 0) {
              futureKeys.forEach((m) => {
                nextMonths[m] = cleanAmount;
              });
            } else {
              nextMonths[storageTargetMonth] = cleanAmount;
            }
          }
        } else {
          // 'all_months'
          if (cleanAmount > 0) {
            for (let i = 0; i < safeCount; i += 1) {
              nextMonths[addMonths(input.startMonth, i)] = cleanAmount;
            }
          }
        }

        Object.entries(nextMonths).forEach(([mKey, val]) => {
          if (val > 0) {
            schedule[mKey] = Math.round(((schedule[mKey] ?? 0) + val) * 100) / 100;
          }
        });

        const sortedNextKeys = Object.keys(nextMonths).sort();
        const nextSubs = (item.subEntries ?? [])
          .map((s) => {
            if (s.id !== subEntryId) return s;
            if (sortedNextKeys.length === 0) return null;
            return {
              ...s,
              title: cleanTitle || s.title,
              monthlyAmount:
                input.applyScope === 'single_month'
                  ? nextMonths[sortedNextKeys[sortedNextKeys.length - 1]] ?? cleanAmount
                  : cleanAmount,
              totalInstallments: sortedNextKeys.length,
              startMonth: sortedNextKeys[0],
              months: nextMonths,
            };
          })
          .filter((s): s is SubPaymentEntry => s !== null);

        const updated = applyMonthlyScheduleUpdate(
          { ...item, subEntries: nextSubs.length > 0 ? nextSubs : undefined },
          schedule
        );
        updatedTarget = updated;
        return updated;
      });

      setItems(nextItems);
      await persistItemsLocally(nextItems);
      if (updatedTarget) {
        void pushItemChange(updatedTarget);
      }
    },
    [persistItemsLocally, pushItemChange]
  );

  const addCardAccount = useCallback(
    async (input: {
      name: string;
      bankKey?: BankKey;
      bankWebsite?: string;
      customLogoDomain?: string;
      cardNetwork?: CardNetwork;
      isLoan: boolean;
      statementDay?: number;
      dueDay: number;
      dueNote?: string;
      cardNumber?: string;
      expiryDate?: string;
      cvv?: string;
      cardHolderName?: string;
      iban?: string;
      cardColor?: string;
    }): Promise<CardAccount> => {
      const cleanName = input.name.trim();
      const existing = cardsRef.current.find(
        (c) => c.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
      if (existing) {
        return existing;
      }

      const cleanDigits = !input.isLoan && input.cardNumber ? sanitizeCardDigits(input.cardNumber) : '';
      const cleanCvv = !input.isLoan && input.cvv ? sanitizeCvv(input.cvv) : '';
      const cleanIban = input.iban ? sanitizeIban(input.iban) : '';
      const resolvedBankKey = input.bankKey ?? inferBankKeyFromName(cleanName);
      const cleanWebsite = input.bankWebsite
        ? extractCleanDomain(input.bankWebsite) || undefined
        : BANK_META_MAP[resolvedBankKey]?.website || undefined;
      const cleanCustomLogo = input.customLogoDomain
        ? extractCleanDomain(input.customLogoDomain) || undefined
        : undefined;
      const resolvedNetwork = input.isLoan
        ? undefined
        : input.cardNetwork ?? inferCardNetworkFromNameOrNumber(cleanName, cleanDigits);

      const nowIso = new Date().toISOString();
      const newCard: CardAccount = {
        id: `card_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        bankKey: resolvedBankKey,
        bankWebsite: cleanWebsite,
        customLogoDomain: cleanCustomLogo,
        cardNetwork: resolvedNetwork,
        isLoan: input.isLoan,
        statementDay: input.isLoan ? undefined : input.statementDay,
        dueDay: Math.min(31, Math.max(1, Math.round(input.dueDay) || 15)),
        dueNote: input.dueNote?.trim() || undefined,
        cardNumber: cleanDigits || undefined,
        expiryDate: !input.isLoan ? input.expiryDate?.trim() || undefined : undefined,
        cvv: cleanCvv || undefined,
        cardHolderName: !input.isLoan ? input.cardHolderName?.trim() || undefined : undefined,
        iban: cleanIban || undefined,
        cardColor: input.cardColor?.trim() || undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const nextCards = [...cardsRef.current, newCard];
      setCards(nextCards);
      await persistCardsLocally(nextCards);
      void runCloudMutation(
        (uid) => upsertCardToSupabase(supabaseClient!, uid, newCard),
        'Kart buluta kaydedilemedi'
      );
      return newCard;
    },
    [persistCardsLocally, runCloudMutation, supabaseClient]
  );

  const updateCardAccount = useCallback(
    async (
      id: string,
      input: Partial<Omit<CardAccount, 'id' | 'createdAt'>>
    ): Promise<void> => {
      const target = cardsRef.current.find((c) => c.id === id);
      if (!target) return;

      const nextIsLoan = input.isLoan !== undefined ? input.isLoan : target.isLoan;
      const nextName =
        input.name !== undefined ? input.name.trim() || target.name : target.name;
      const nextBankKey =
        input.bankKey !== undefined
          ? input.bankKey
          : target.bankKey ?? inferBankKeyFromName(nextName);
      const hasWebsiteProp = Object.prototype.hasOwnProperty.call(input, 'bankWebsite');
      const nextWebsite = hasWebsiteProp
        ? input.bankWebsite
          ? extractCleanDomain(input.bankWebsite) || undefined
          : undefined
        : target.bankWebsite ?? (BANK_META_MAP[nextBankKey]?.website || undefined);
      const hasCustomLogoProp = Object.prototype.hasOwnProperty.call(
        input,
        'customLogoDomain'
      );
      const nextCustomLogo = hasCustomLogoProp
        ? input.customLogoDomain
          ? extractCleanDomain(input.customLogoDomain) || undefined
          : undefined
        : target.customLogoDomain;
      const hasNetworkProp = Object.prototype.hasOwnProperty.call(input, 'cardNetwork');
      const nextCardNetwork = nextIsLoan
        ? undefined
        : hasNetworkProp
          ? input.cardNetwork
          : target.cardNetwork;

      const nowIso = new Date().toISOString();
      const updatedCard: CardAccount = {
        ...target,
        ...input,
        name: nextName,
        bankKey: nextBankKey,
        bankWebsite: nextWebsite,
        customLogoDomain: nextCustomLogo,
        cardNetwork: nextCardNetwork,
        isLoan: nextIsLoan,
        statementDay: nextIsLoan
          ? undefined
          : 'statementDay' in input
            ? input.statementDay
            : target.statementDay,
        dueDay:
          input.dueDay !== undefined
            ? Math.min(31, Math.max(1, Math.round(input.dueDay) || 15))
            : target.dueDay,
        dueNote: !nextIsLoan
          ? undefined
          : 'dueNote' in input
            ? input.dueNote?.trim() || undefined
            : target.dueNote,
        cardNumber: nextIsLoan
          ? undefined
          : input.cardNumber !== undefined
            ? sanitizeCardDigits(input.cardNumber) || undefined
            : target.cardNumber,
        expiryDate: nextIsLoan
          ? undefined
          : input.expiryDate !== undefined
            ? input.expiryDate.trim() || undefined
            : target.expiryDate,
        cvv: nextIsLoan
          ? undefined
          : input.cvv !== undefined
            ? sanitizeCvv(input.cvv) || undefined
            : target.cvv,
        cardHolderName: nextIsLoan
          ? undefined
          : input.cardHolderName !== undefined
            ? input.cardHolderName.trim() || undefined
            : target.cardHolderName,
        iban:
          input.iban !== undefined
            ? sanitizeIban(input.iban) || undefined
            : target.iban,
        cardColor:
          input.cardColor !== undefined
            ? input.cardColor.trim() || undefined
            : target.cardColor,
        updatedAt: nowIso,
      };

      const nextCards = cardsRef.current.map((c) => (c.id === id ? updatedCard : c));
      setCards(nextCards);
      await persistCardsLocally(nextCards);
      void runCloudMutation(
        (uid) => upsertCardToSupabase(supabaseClient!, uid, updatedCard),
        'Kart güncellemesi buluta gönderilemedi'
      );

      // Propagate metadata changes to any matching payment items
      const oldKey = target.name.trim().toLowerCase();
      const oldShift = getCardDueMonthShift({
        isLoan: target.isLoan,
        statementDay: target.statementDay,
        dueDay: target.dueDay,
      });
      const newShift = getCardDueMonthShift({
        isLoan: updatedCard.isLoan,
        statementDay: updatedCard.statementDay,
        dueDay: updatedCard.dueDay,
      });
      const shiftDelta = oldShift - newShift;
      let itemsChanged = false;
      const changedTargets: PaymentItem[] = [];

      const nextItems = itemsRef.current.map((item) => {
        const matches =
          item.cardName.trim().toLowerCase() === oldKey ||
          item.title.trim().toLowerCase() === oldKey;
        if (!matches) return item;

        itemsChanged = true;
        const shiftedBase =
          shiftDelta !== 0 ? shiftPaymentItemMonthKeys(item, shiftDelta) : item;
        const nextItem: PaymentItem = {
          ...shiftedBase,
          title:
            item.title.trim().toLowerCase() === oldKey ? updatedCard.name : item.title,
          cardName: updatedCard.name,
          isLoan: updatedCard.isLoan,
          statementDay: updatedCard.isLoan ? undefined : updatedCard.statementDay,
          dueDay: updatedCard.dueDay,
          dueNote: updatedCard.dueNote,
          updatedAt: nowIso,
        };
        changedTargets.push(nextItem);
        return nextItem;
      });

      if (itemsChanged) {
        setItems(nextItems);
        await persistItemsLocally(nextItems);
        changedTargets.forEach((t) => void pushItemChange(t));
      }
    },
    [persistCardsLocally, persistItemsLocally, pushItemChange, runCloudMutation, supabaseClient]
  );

  const deleteCardAccount = useCallback(
    async (id: string): Promise<void> => {
      const target = cardsRef.current.find((c) => c.id === id);
      const nextCards = cardsRef.current.filter((c) => c.id !== id);
      setCards(nextCards);
      await persistCardsLocally(nextCards);

      const removedIds: string[] = [];
      if (target) {
        const key = target.name.trim().toLowerCase();
        const currentMonth = getCurrentMonthKey();
        const nextItems = itemsRef.current.filter((item) => {
          const matches =
            item.cardName.trim().toLowerCase() === key ||
            item.title.trim().toLowerCase() === key;
          if (!matches) return true;
          const snap = getItemMonthSnapshot(item, currentMonth);
          if (snap.remainingDebt === 0) {
            removedIds.push(item.id);
            return false;
          }
          return true;
        });

        if (removedIds.length > 0) {
          setItems(nextItems);
          await persistItemsLocally(nextItems);
        }
      }

      void runCloudMutation(
        async (uid) => {
          await deleteCardFromSupabase(supabaseClient!, uid, id);
          if (removedIds.length > 0) {
            await Promise.all(
              removedIds.map((rId) => deletePaymentFromSupabase(supabaseClient!, uid, rId))
            );
          }
        },
        'Kart silme işlemi buluta yansımadı',
        [
          { table: 'card_accounts', id },
          ...removedIds.map((rId) => ({ table: 'payment_items' as const, id: rId })),
        ]
      );
    },
    [persistCardsLocally, persistItemsLocally, runCloudMutation, supabaseClient]
  );

  const addIncomeItem = useCallback(
    async (input: CreateIncomeInput): Promise<IncomeItem> => {
      const cleanAmount = Math.max(0, Math.round(input.amount * 100) / 100);
      const cleanDepositDay = Math.min(31, Math.max(1, Math.round(input.depositDay) || 15));
      const nowIso = new Date().toISOString();
      const newIncome: IncomeItem = {
        id: generateIncomeId(),
        title: input.title.trim(),
        category: input.category,
        frequency: input.frequency,
        currency: input.currency ?? 'TRY',
        amount: cleanAmount,
        monthlyAmounts: input.monthlyAmounts,
        startMonth: input.startMonth,
        endMonth: input.endMonth,
        depositDay: cleanDepositDay,
        receivedMonths: Array.isArray(input.receivedMonths) ? input.receivedMonths : [],
        notes: input.notes?.trim() || undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const nextIncomes = [newIncome, ...incomesRef.current];
      setIncomes(nextIncomes);
      await persistIncomesLocally(nextIncomes);
      void runCloudMutation(
        (uid) => upsertIncomeToSupabase(supabaseClient!, uid, newIncome),
        'Gelir buluta kaydedilemedi'
      );
      return newIncome;
    },
    [persistIncomesLocally, runCloudMutation, supabaseClient]
  );

  const updateIncomeItem = useCallback(
    async (id: string, input: Partial<CreateIncomeInput>): Promise<void> => {
      const target = incomesRef.current.find((inc) => inc.id === id);
      if (!target) return;

      const updated: IncomeItem = {
        ...target,
        title: input.title !== undefined ? input.title.trim() || target.title : target.title,
        category: input.category !== undefined ? input.category : target.category,
        frequency: input.frequency !== undefined ? input.frequency : target.frequency,
        currency: input.currency !== undefined ? input.currency : (target.currency ?? 'TRY'),
        amount:
          input.amount !== undefined
            ? Math.max(0, Math.round(input.amount * 100) / 100)
            : target.amount,
        monthlyAmounts:
          'monthlyAmounts' in input ? input.monthlyAmounts : target.monthlyAmounts,
        startMonth: input.startMonth !== undefined ? input.startMonth : target.startMonth,
        endMonth: 'endMonth' in input ? input.endMonth || undefined : target.endMonth,
        depositDay:
          input.depositDay !== undefined
            ? Math.min(31, Math.max(1, Math.round(input.depositDay) || 15))
            : target.depositDay,
        receivedMonths:
          input.receivedMonths !== undefined ? input.receivedMonths : target.receivedMonths,
        notes: input.notes !== undefined ? input.notes.trim() || undefined : target.notes,
        updatedAt: new Date().toISOString(),
      };

      const nextIncomes = incomesRef.current.map((inc) => (inc.id === id ? updated : inc));
      setIncomes(nextIncomes);
      await persistIncomesLocally(nextIncomes);
      void runCloudMutation(
        (uid) => upsertIncomeToSupabase(supabaseClient!, uid, updated),
        'Gelir güncellemesi buluta gönderilemedi'
      );
    },
    [persistIncomesLocally, runCloudMutation, supabaseClient]
  );

  const deleteIncomeItem = useCallback(
    async (id: string): Promise<void> => {
      const nextIncomes = incomesRef.current.filter((inc) => inc.id !== id);
      setIncomes(nextIncomes);
      await persistIncomesLocally(nextIncomes);
      void runCloudMutation(
        (uid) => deleteIncomeFromSupabase(supabaseClient!, uid, id),
        'Gelir silme işlemi buluta yansımadı',
        [{ table: 'incomes', id }]
      );
    },
    [persistIncomesLocally, runCloudMutation, supabaseClient]
  );

  const toggleIncomeMonthReceived = useCallback(
    async (id: string, monthKey: string): Promise<void> => {
      const target = incomesRef.current.find((inc) => inc.id === id);
      if (!target) return;

      const exists = target.receivedMonths.includes(monthKey);
      const nextReceived = exists
        ? target.receivedMonths.filter((m) => m !== monthKey)
        : [...target.receivedMonths, monthKey];

      const updated: IncomeItem = {
        ...target,
        receivedMonths: nextReceived,
        updatedAt: new Date().toISOString(),
      };

      const nextIncomes = incomesRef.current.map((inc) => (inc.id === id ? updated : inc));
      setIncomes(nextIncomes);
      await persistIncomesLocally(nextIncomes);
      void runCloudMutation(
        (uid) => upsertIncomeToSupabase(supabaseClient!, uid, updated),
        'Gelir tahsilat durumu buluta gönderilemedi'
      );
    },
    [persistIncomesLocally, runCloudMutation, supabaseClient]
  );

  const addPortfolioHolding = useCallback(
    async (input: CreatePortfolioHoldingInput): Promise<PortfolioHolding> => {
      const cleanCode = normalizePortfolioCode(input.code, input.assetType);
      const cleanQty = Math.max(0, Math.round(input.quantity * 10000) / 10000);
      const nowIso = new Date().toISOString();
      const newHolding: PortfolioHolding = {
        id: generatePortfolioId(),
        assetType: input.assetType,
        fundKind: input.assetType === 'tefas' ? input.fundKind : undefined,
        code: cleanCode,
        name: input.name.trim() || cleanCode,
        quantity: cleanQty,
        unitPrice: Math.max(0, Number(input.unitPrice) || 0),
        previousClose:
          typeof input.previousClose === 'number' ? input.previousClose : null,
        dailyChangePercent:
          typeof input.dailyChangePercent === 'number' ? input.dailyChangePercent : 0,
        priceDate: input.priceDate ?? null,
        priceUpdatedAt: input.priceUpdatedAt ?? nowIso,
        source: input.source,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const nextHoldings = [newHolding, ...portfolioHoldingsRef.current];
      setPortfolioHoldings(nextHoldings);
      await persistPortfolioLocally(nextHoldings);
      void runCloudMutation(
        (uid) => upsertPortfolioToSupabase(supabaseClient!, uid, newHolding),
        'Portföy varlığı buluta kaydedilemedi'
      );
      return newHolding;
    },
    [persistPortfolioLocally, runCloudMutation, supabaseClient]
  );

  const updatePortfolioHolding = useCallback(
    async (
      id: string,
      input: Partial<CreatePortfolioHoldingInput>
    ): Promise<void> => {
      const target = portfolioHoldingsRef.current.find((h) => h.id === id);
      if (!target) return;

      const nextType = input.assetType ?? target.assetType;
      const nextCode =
        input.code !== undefined
          ? normalizePortfolioCode(input.code, nextType) || target.code
          : target.code;

      const updated: PortfolioHolding = {
        ...target,
        assetType: nextType,
        fundKind:
          nextType === 'tefas'
            ? input.fundKind !== undefined
              ? input.fundKind
              : target.fundKind
            : undefined,
        code: nextCode,
        name:
          input.name !== undefined ? input.name.trim() || nextCode : target.name,
        quantity:
          input.quantity !== undefined
            ? Math.max(0, Math.round(input.quantity * 10000) / 10000)
            : target.quantity,
        unitPrice:
          input.unitPrice !== undefined
            ? Math.max(0, Number(input.unitPrice) || 0)
            : target.unitPrice,
        previousClose:
          input.previousClose !== undefined ? input.previousClose : target.previousClose,
        dailyChangePercent:
          input.dailyChangePercent !== undefined
            ? input.dailyChangePercent
            : target.dailyChangePercent,
        priceDate: input.priceDate !== undefined ? input.priceDate : target.priceDate,
        priceUpdatedAt:
          input.priceUpdatedAt !== undefined
            ? input.priceUpdatedAt
            : target.priceUpdatedAt,
        source: input.source !== undefined ? input.source : target.source,
        updatedAt: new Date().toISOString(),
      };

      const nextHoldings = portfolioHoldingsRef.current.map((h) =>
        h.id === id ? updated : h
      );
      setPortfolioHoldings(nextHoldings);
      await persistPortfolioLocally(nextHoldings);
      void runCloudMutation(
        (uid) => upsertPortfolioToSupabase(supabaseClient!, uid, updated),
        'Portföy güncellemesi buluta gönderilemedi'
      );
    },
    [persistPortfolioLocally, runCloudMutation, supabaseClient]
  );

  const deletePortfolioHolding = useCallback(
    async (id: string): Promise<void> => {
      const nextHoldings = portfolioHoldingsRef.current.filter((h) => h.id !== id);
      setPortfolioHoldings(nextHoldings);
      await persistPortfolioLocally(nextHoldings);
      void runCloudMutation(
        (uid) => deletePortfolioFromSupabase(supabaseClient!, uid, id),
        'Portföy silme işlemi buluta yansımadı',
        [{ table: 'portfolio_holdings', id }]
      );
    },
    [persistPortfolioLocally, runCloudMutation, supabaseClient]
  );

  const refreshPortfolioPrices = useCallback(
    async (
      force = false,
      targetAssetType?: PortfolioAssetType
    ): Promise<{ updated: number; failed: number }> => {
      if (isRefreshingPortfolioRef.current) {
        return { updated: 0, failed: 0 };
      }

      const allHoldings = portfolioHoldingsRef.current;
      const snapshot = targetAssetType
        ? allHoldings.filter((h) => h.assetType === targetAssetType)
        : allHoldings;
      if (snapshot.length === 0) {
        return { updated: 0, failed: 0 };
      }

      isRefreshingPortfolioRef.current = true;
      setIsRefreshingPortfolio(true);

      try {
        const uniqueTargets = new Map<
          string,
          { assetType: PortfolioAssetType; code: string; fundKind?: TefasFundKind }
        >();
        for (const h of snapshot) {
          const cleanCode = normalizePortfolioCode(h.code, h.assetType);
          if (!cleanCode) continue;
          const key = `${h.assetType}:${cleanCode}`;
          if (!uniqueTargets.has(key)) {
            uniqueTargets.set(key, {
              assetType: h.assetType,
              code: cleanCode,
              fundKind: h.fundKind,
            });
          }
        }

        const quoteResults = new Map<string, PortfolioQuoteResult>();
        let updated = 0;
        let failed = 0;
        let tefasUpdated = 0;
        let bistUpdated = 0;
        let tefasFetchedCount = 0;

        for (const [key, target] of uniqueTargets.entries()) {
          if (target.assetType === 'tefas' && tefasFetchedCount > 0) {
            await new Promise<void>((resolve) => setTimeout(resolve, 250));
          }
          if (target.assetType === 'tefas') {
            tefasFetchedCount += 1;
          }

          const quote = await fetchPortfolioQuote(
            target.assetType,
            target.code,
            target.fundKind ?? 'AUTO',
            force
          );
          if (quote.ok && quote.unitPrice > 0) {
            quoteResults.set(key, quote);
            updated += 1;
            if (target.assetType === 'tefas') {
              tefasUpdated += 1;
            } else {
              bistUpdated += 1;
            }
          } else {
            failed += 1;
          }
        }

        if (quoteResults.size > 0) {
          const nowIso = new Date().toISOString();
          const latestHoldings = portfolioHoldingsRef.current;
          const changedHoldings: PortfolioHolding[] = [];
          const nextHoldings = latestHoldings.map((h) => {
            if (targetAssetType && h.assetType !== targetAssetType) return h;
            const key = `${h.assetType}:${normalizePortfolioCode(h.code, h.assetType)}`;
            const q = quoteResults.get(key);
            if (!q) return h;
            const nextItem: PortfolioHolding = {
              ...h,
              fundKind: h.assetType === 'tefas' ? q.fundKind ?? h.fundKind : undefined,
              name: q.name || h.name,
              unitPrice: q.unitPrice,
              previousClose: q.previousClose,
              dailyChangePercent: q.dailyChangePercent,
              priceDate: q.priceDate ?? h.priceDate,
              priceUpdatedAt: q.fetchedAt || nowIso,
              source: q.source || h.source,
              updatedAt: nowIso,
            };
            changedHoldings.push(nextItem);
            return nextItem;
          });

          setPortfolioHoldings(nextHoldings);
          await persistPortfolioLocally(nextHoldings);
          setPortfolioLastSyncAt(nowIso);
          await persistPortfolioLastSyncLocally(nowIso);
          if (tefasUpdated > 0) {
            await persistAssetLastSyncLocally('tefas', nowIso);
          }
          if (bistUpdated > 0) {
            await persistAssetLastSyncLocally('bist', nowIso);
          }
          void runCloudMutation(
            (uid) => upsertPortfolioBatchToSupabase(supabaseClient!, uid, changedHoldings),
            'Portföy fiyatları buluta gönderilemedi'
          );
        }

        return { updated, failed };
      } finally {
        isRefreshingPortfolioRef.current = false;
        setIsRefreshingPortfolio(false);
      }
    },
    [
      persistAssetLastSyncLocally,
      persistPortfolioLastSyncLocally,
      persistPortfolioLocally,
      runCloudMutation,
      supabaseClient,
    ]
  );

  // Independent weekday auto-refresh: TEFAS at 11:00 TSİ, BIST hourly 10:30–18:30 TSİ + foreground catch-up
  useEffect(() => {
    if (!isHydrated) return;
    let cancelled = false;
    let tefasTimer: ReturnType<typeof setTimeout> | null = null;
    let bistTimer: ReturnType<typeof setTimeout> | null = null;

    const runDuePortfolioCatchUp = () => {
      if (cancelled) return;
      if (
        Platform.OS === 'web' &&
        typeof navigator !== 'undefined' &&
        navigator.onLine === false
      ) {
        return;
      }
      const holdings = portfolioHoldingsRef.current;
      if (holdings.length === 0) return;

      const tefasHoldings = holdings.filter((h) => h.assetType === 'tefas');
      const bistHoldings = holdings.filter((h) => h.assetType === 'bist');

      const tefasDue =
        tefasHoldings.length > 0 &&
        (shouldRunTefasSync(tefasLastSyncRef.current) ||
          tefasHoldings.some((h) => h.unitPrice <= 0));
      const bistDue =
        bistHoldings.length > 0 &&
        (shouldRunBistSync(bistLastSyncRef.current) ||
          bistHoldings.some((h) => h.unitPrice <= 0));

      if (tefasDue && bistDue) {
        void refreshPortfolioPrices(false);
      } else if (tefasDue) {
        void refreshPortfolioPrices(false, 'tefas');
      } else if (bistDue) {
        void refreshPortfolioPrices(false, 'bist');
      }
    };

    if (!hasCheckedInitialPortfolioSyncRef.current) {
      hasCheckedInitialPortfolioSyncRef.current = true;
      runDuePortfolioCatchUp();
    }

    const scheduleNextTefasSync = () => {
      if (cancelled) return;
      const delayMs = msUntilNextTefasSync();
      tefasTimer = setTimeout(() => {
        if (cancelled) return;
        if (portfolioHoldingsRef.current.some((h) => h.assetType === 'tefas')) {
          void refreshPortfolioPrices(true, 'tefas');
        }
        scheduleNextTefasSync();
      }, delayMs);
    };

    const scheduleNextBistSync = () => {
      if (cancelled) return;
      const delayMs = msUntilNextBistSync();
      bistTimer = setTimeout(() => {
        if (cancelled) return;
        if (portfolioHoldingsRef.current.some((h) => h.assetType === 'bist')) {
          void refreshPortfolioPrices(true, 'bist');
        }
        scheduleNextBistSync();
      }, delayMs);
    };

    scheduleNextTefasSync();
    scheduleNextBistSync();

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        runDuePortfolioCatchUp();
      }
    });

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        runDuePortfolioCatchUp();
      }
    };

    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      cancelled = true;
      if (tefasTimer) clearTimeout(tefasTimer);
      if (bistTimer) clearTimeout(bistTimer);
      appStateSub.remove();
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [isHydrated, refreshPortfolioPrices]);

  // Schedule local 23:00 device-time payment reminders and weekday 10:30 TSİ portfolio alerts
  useEffect(() => {
    if (!isHydrated || Platform.OS === 'web') return;

    const timer = setTimeout(() => {
      void syncPaymentReminderNotifications(items, cards, portfolioHoldings);
    }, 800);

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void syncPaymentReminderNotifications(items, cards, portfolioHoldings);
      }
    });

    return () => {
      clearTimeout(timer);
      appStateSub.remove();
    };
  }, [isHydrated, items, cards, portfolioHoldings]);

  const refreshExchangeRates = useCallback(async (): Promise<boolean> => {
    setIsRefreshingRates(true);
    try {
      const live = await fetchLiveExchangeRates();
      if (!live) return false;
      const nextRates: ExchangeRatesState = { ...live, isManualAznRate: false };
      setExchangeRates(nextRates);
      await persistExchangeRatesLocally(nextRates);
      return true;
    } finally {
      setIsRefreshingRates(false);
    }
  }, [persistExchangeRatesLocally]);

  const setManualAznRate = useCallback(
    async (rate: number | null): Promise<void> => {
      if (rate === null) {
        const nextRates: ExchangeRatesState = {
          ...exchangeRatesRef.current,
          isManualAznRate: false,
        };
        setExchangeRates(nextRates);
        await persistExchangeRatesLocally(nextRates);
        await refreshExchangeRates();
        return;
      }

      if (!Number.isFinite(rate) || rate <= 0) return;
      const nextRates: ExchangeRatesState = {
        ...exchangeRatesRef.current,
        aznToTry: rate,
        updatedAt: new Date().toISOString(),
        source: 'Manuel AZN Kuru',
        isManualAznRate: true,
      };
      setExchangeRates(nextRates);
      await persistExchangeRatesLocally(nextRates);
    },
    [persistExchangeRatesLocally, refreshExchangeRates]
  );

  const clearAllItems = useCallback(async (): Promise<void> => {
    const previous = itemsRef.current;
    setItems([]);
    await persistItemsLocally([]);

    if (previous.length > 0) {
      await runCloudMutation(
        (uid) =>
          Promise.all(
            previous.map((item) => deletePaymentFromSupabase(supabaseClient!, uid, item.id))
          ).then(() => undefined),
        'Bulut temizleme hatası',
        previous.map((item) => ({ table: 'payment_items' as const, id: item.id }))
      );
    }
  }, [persistItemsLocally, runCloudMutation, supabaseClient]);

  const loadSampleItems = useCallback(async (): Promise<void> => {
    const samples = createSamplePaymentItems();
    setItems(samples);
    await persistItemsLocally(samples);

    if (supabaseClient && supabaseUserRef.current?.id) {
      await runFullCloudSync({ paymentItems: samples });
    }
  }, [persistItemsLocally, runFullCloudSync, supabaseClient]);

  const configureSupabase = useCallback(
    async (config: SupabaseConfig): Promise<{ ok: boolean; error?: string }> => {
      const check = await testSupabaseConnection(config);
      if (!check.ok) {
        return check;
      }

      const cleanConfig: SupabaseConfig = {
        url: config.url.trim(),
        anonKey: config.anonKey.trim(),
      };
      await AsyncStorage.setItem(STORAGE_KEYS.SUPABASE, JSON.stringify(cleanConfig));
      setSupabaseConfig(cleanConfig);
      return { ok: true };
    },
    []
  );

  const disconnectSupabase = useCallback(async (): Promise<void> => {
    if (supabaseClient) {
      await signOutFromSupabase(supabaseClient).catch(() => {});
    }
    await AsyncStorage.removeItem(STORAGE_KEYS.SUPABASE);
    await clearOfflineQueue();
    supabaseUserRef.current = null;
    setSupabaseUser(null);
    setSupabaseConfig(null);
    setSupabaseStatus('local_only');
    setSyncError(null);
  }, [clearOfflineQueue, supabaseClient]);

  const signInCloud = useCallback(
    async (email: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      if (!supabaseClient) {
        return { ok: false, error: 'Önce Supabase bağlantı bilgilerini kaydedin.' };
      }
      if (!email.trim() || !password) {
        return { ok: false, error: 'Lütfen e-posta adresinizi ve şifrenizi girin.' };
      }

      setIsAuthLoading(true);
      setSyncError(null);
      try {
        const res = await signInWithSupabaseEmail(supabaseClient, email, password);
        if (!res.ok || !res.user) {
          return { ok: false, error: res.error || 'Giriş yapılamadı.' };
        }
        supabaseUserRef.current = res.user;
        // Pull directly from cloud backup on login so the user's cloud backup opens immediately
        localModifiedAtRef.current = 0;
        await runFullCloudSync();
        setIsGuestMode(false);
        await AsyncStorage.removeItem(STORAGE_KEYS.GUEST_MODE).catch(() => {});
        setSupabaseUser(res.user);
        return { ok: true };
      } finally {
        setIsAuthLoading(false);
      }
    },
    [supabaseClient, runFullCloudSync]
  );

  const signUpCloud = useCallback(
    async (
      email: string,
      password: string
    ): Promise<{ ok: boolean; message?: string; error?: string }> => {
      if (!supabaseClient) {
        return { ok: false, error: 'Önce Supabase bağlantı bilgilerini kaydedin.' };
      }
      if (!email.trim() || password.length < 6) {
        return { ok: false, error: 'Geçerli bir e-posta ve en az 6 karakterli şifre girin.' };
      }

      setIsAuthLoading(true);
      setSyncError(null);
      try {
        const res = await signUpWithSupabaseEmail(supabaseClient, email, password);
        if (!res.ok) {
          return { ok: false, error: res.error || 'Hesap oluşturulamadı.' };
        }
        if (res.user) {
          supabaseUserRef.current = res.user;
          await runFullCloudSync();
          setIsGuestMode(false);
          await AsyncStorage.removeItem(STORAGE_KEYS.GUEST_MODE).catch(() => {});
          setSupabaseUser(res.user);
        }
        return { ok: true, message: res.message };
      } finally {
        setIsAuthLoading(false);
      }
    },
    [supabaseClient, runFullCloudSync]
  );

  const updateAccessCode = useCallback(
    async (newCode: string): Promise<{ ok: boolean; error?: string }> => {
      if (!supabaseClient) {
        return { ok: false, error: 'Bulut bağlantısı hazır değil.' };
      }
      const trimmed = newCode.trim();
      if (trimmed.length < 6) {
        return { ok: false, error: 'Özel erişim kodu en az 6 karakter olmalıdır.' };
      }
      setIsAuthLoading(true);
      try {
        return await updateSupabasePassword(supabaseClient, trimmed);
      } finally {
        setIsAuthLoading(false);
      }
    },
    [supabaseClient]
  );

  const signOutCloud = useCallback(async (): Promise<void> => {
    if (!supabaseClient) return;
    setIsAuthLoading(true);
    try {
      await signOutFromSupabase(supabaseClient);
      await clearOfflineQueue();
      supabaseUserRef.current = null;
      setSupabaseUser(null);
      setIsGuestMode(false);
      await AsyncStorage.removeItem(STORAGE_KEYS.GUEST_MODE).catch(() => {});
      setSupabaseStatus('local_only');
      setSyncError(null);
    } finally {
      setIsAuthLoading(false);
    }
  }, [clearOfflineQueue, supabaseClient]);

  const enterGuestMode = useCallback(async (): Promise<void> => {
    setIsGuestMode(true);
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.GUEST_MODE, '1');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const exitGuestMode = useCallback(async (): Promise<void> => {
    setIsGuestMode(false);
    try {
      await AsyncStorage.removeItem(STORAGE_KEYS.GUEST_MODE);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const completeOnboarding = useCallback(async (): Promise<void> => {
    setHasCompletedOnboarding(true);
    setIsOnboardingOpen(false);
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.ONBOARDING_DONE, '1');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const openOnboardingGuide = useCallback(() => {
    setIsOnboardingOpen(true);
  }, []);

  const closeOnboardingGuide = useCallback(() => {
    setIsOnboardingOpen(false);
  }, []);

  const triggerManualSync = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    return runFullCloudSync();
  }, [runFullCloudSync]);

  const savePinCode = useCallback(async (pin: string | null): Promise<void> => {
    if (pin && pin.trim().length >= 4) {
      const clean = pin.trim();
      await AsyncStorage.setItem(STORAGE_KEYS.PIN, clean);
      setPinCodeState(clean);
      setIsLocked(false);
    } else {
      await AsyncStorage.removeItem(STORAGE_KEYS.PIN);
      setPinCodeState(null);
      setIsLocked(false);
    }
  }, []);

  const unlockWithPin = useCallback(
    (pin: string): boolean => {
      if (!pinCode || pin.trim() === pinCode) {
        setIsLocked(false);
        return true;
      }
      return false;
    },
    [pinCode]
  );

  const lockApp = useCallback(() => {
    if (pinCode) {
      setIsLocked(true);
    }
  }, [pinCode]);

  const exportJsonData = useCallback(() => {
    const payload: FullBackupPayloadV2 = {
      version: 2,
      app: 'Hesap & Kitap',
      exportedAt: new Date().toISOString(),
      paymentItems: itemsRef.current,
      cards: cardsRef.current,
      incomes: incomesRef.current,
      portfolioHoldings: portfolioHoldingsRef.current,
      exchangeRates: exchangeRatesRef.current,
    };
    return JSON.stringify(payload, null, 2);
  }, []);

  const importJsonData = useCallback(
    async (
      rawJson: string
    ): Promise<{
      ok: boolean;
      error?: string;
      count?: number;
      summary?: { payments: number; cards: number; incomes: number; portfolio: number };
    }> => {
      try {
        const parsed = JSON.parse(rawJson);
        const nowIso = new Date().toISOString();

        const rawPayments = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.paymentItems)
            ? parsed.paymentItems
            : null;
        const rawCards = !Array.isArray(parsed) && Array.isArray(parsed?.cards) ? parsed.cards : null;
        const rawIncomes =
          !Array.isArray(parsed) && Array.isArray(parsed?.incomes) ? parsed.incomes : null;
        const rawPortfolio =
          !Array.isArray(parsed) && Array.isArray(parsed?.portfolioHoldings)
            ? parsed.portfolioHoldings
            : null;

        if (!rawPayments && !rawCards && !rawIncomes && !rawPortfolio) {
          return {
            ok: false,
            error: 'Geçerli bir Hesap & Kitap yedek JSON formatı bulunamadı.',
          };
        }

        let nextPayments = itemsRef.current;
        let nextCards = cardsRef.current;
        let nextIncomes = incomesRef.current;
        let nextPortfolio = portfolioHoldingsRef.current;
        let importedCount = 0;
        const summary = { payments: 0, cards: 0, incomes: 0, portfolio: 0 };

        if (rawPayments) {
          const sanitizedPayments: PaymentItem[] = rawPayments
            .filter((x: unknown): x is PaymentItem =>
              Boolean(x && typeof x === 'object' && 'title' in x)
            )
            .map((x: PaymentItem) => ({
              ...x,
              id: x.id || generateId(),
              paidMonths: Array.isArray(x.paidMonths) ? x.paidMonths : [],
              monthlyAmount: Number(x.monthlyAmount) || 0,
              totalAmount: Number(x.totalAmount) || 0,
              totalInstallments: Math.max(1, Number(x.totalInstallments) || 1),
              dueDay: Math.min(31, Math.max(1, Number(x.dueDay) || 15)),
              createdAt: x.createdAt || nowIso,
              updatedAt: x.updatedAt || nowIso,
            }));
          nextPayments = sanitizedPayments;
          summary.payments = sanitizedPayments.length;
          importedCount += sanitizedPayments.length;
          setItems(sanitizedPayments);
          await persistItemsLocally(sanitizedPayments);
        }

        if (rawCards) {
          const sanitizedCards: CardAccount[] = rawCards
            .filter((c: unknown): c is CardAccount =>
              Boolean(c && typeof c === 'object' && 'name' in c)
            )
            .map((c: CardAccount) => ({
              ...c,
              id: c.id || `card_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
              isLoan: Boolean(c.isLoan),
              dueDay: Math.min(31, Math.max(1, Number(c.dueDay) || 15)),
              createdAt: c.createdAt || nowIso,
              updatedAt: c.updatedAt || nowIso,
            }));
          nextCards = sanitizedCards;
          summary.cards = sanitizedCards.length;
          importedCount += sanitizedCards.length;
          setCards(sanitizedCards);
          await persistCardsLocally(sanitizedCards);
        }

        if (rawIncomes) {
          const sanitizedIncomes: IncomeItem[] = rawIncomes
            .filter((inc: unknown): inc is IncomeItem =>
              Boolean(inc && typeof inc === 'object' && 'title' in inc)
            )
            .map((inc: IncomeItem) => ({
              ...inc,
              id: inc.id || generateIncomeId(),
              frequency: inc.frequency === 'one_time' ? 'one_time' : 'recurring',
              currency: inc.currency || 'TRY',
              amount: Number(inc.amount) || 0,
              depositDay: Math.min(31, Math.max(1, Number(inc.depositDay) || 15)),
              receivedMonths: Array.isArray(inc.receivedMonths) ? inc.receivedMonths : [],
              createdAt: inc.createdAt || nowIso,
              updatedAt: inc.updatedAt || nowIso,
            }));
          nextIncomes = sanitizedIncomes;
          summary.incomes = sanitizedIncomes.length;
          importedCount += sanitizedIncomes.length;
          setIncomes(sanitizedIncomes);
          await persistIncomesLocally(sanitizedIncomes);
        }

        if (rawPortfolio) {
          const sanitizedPortfolio: PortfolioHolding[] = rawPortfolio
            .filter((h: unknown): h is PortfolioHolding =>
              Boolean(h && typeof h === 'object' && 'code' in h)
            )
            .map((h: PortfolioHolding) => ({
              ...h,
              id: h.id || generatePortfolioId(),
              assetType: h.assetType === 'bist' ? 'bist' : 'tefas',
              code: normalizePortfolioCode(h.code, h.assetType === 'bist' ? 'bist' : 'tefas'),
              name: h.name || h.code,
              quantity: Math.max(0, Number(h.quantity) || 0),
              unitPrice: Math.max(0, Number(h.unitPrice) || 0),
              createdAt: h.createdAt || nowIso,
              updatedAt: h.updatedAt || nowIso,
            }));
          nextPortfolio = sanitizedPortfolio;
          summary.portfolio = sanitizedPortfolio.length;
          importedCount += sanitizedPortfolio.length;
          setPortfolioHoldings(sanitizedPortfolio);
          await persistPortfolioLocally(sanitizedPortfolio);
        }

        if (
          !Array.isArray(parsed) &&
          parsed?.exchangeRates &&
          typeof parsed.exchangeRates === 'object' &&
          Number(parsed.exchangeRates.aznToTry) > 1
        ) {
          const nextRates: ExchangeRatesState = {
            ...DEFAULT_EXCHANGE_RATES,
            ...parsed.exchangeRates,
          };
          setExchangeRates(nextRates);
          await persistExchangeRatesLocally(nextRates);
        }

        if (supabaseClient && supabaseUserRef.current?.id) {
          await runFullCloudSync({
            paymentItems: nextPayments,
            cards: nextCards,
            incomes: nextIncomes,
            portfolioHoldings: nextPortfolio,
          });
        }

        return { ok: true, count: importedCount, summary };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'JSON okunamadı',
        };
      }
    },
    [
      persistItemsLocally,
      persistCardsLocally,
      persistIncomesLocally,
      persistPortfolioLocally,
      persistExchangeRatesLocally,
      runFullCloudSync,
      supabaseClient,
    ]
  );

  const monthlySummary = useMemo(
    () => getMonthlySummary(items, selectedMonth),
    [items, selectedMonth]
  );

  const monthlyIncomeSummary = useMemo(
    () => getMonthlyIncomeSummary(incomes, selectedMonth, monthlySummary, exchangeRates),
    [incomes, selectedMonth, monthlySummary, exchangeRates]
  );

  const tenMonthProjection = useMemo(
    () => getMonthProjection(items, selectedMonth, 10),
    [items, selectedMonth]
  );

  const portfolioSummary = useMemo(
    () => computePortfolioSummary(portfolioHoldings, portfolioLastSyncAt),
    [portfolioHoldings, portfolioLastSyncAt]
  );

  // Always anchored to the real current month, completely independent of `selectedMonth`
  // Only counts portfolio + cash balance + UNRECEIVED incomes/receivables (no double-counting)
  const liveOverallPosition = useMemo<LiveOverallPosition>(() => {
    const referenceMonth = getCurrentMonthKey();
    const currentMonthSummary = getMonthlySummary(items, referenceMonth);
    const currentMonthIncome = getMonthlyIncomeSummary(
      incomes,
      referenceMonth,
      currentMonthSummary,
      exchangeRates
    );
    const portfolioValue = Math.round(portfolioSummary.totalValue);
    const currentCashBalance = currentMonthIncome.activeSnapshots
      .filter((s) => s.item.category === 'mevcut_bakiye')
      .reduce((sum, s) => sum + s.amountInTargetMonth, 0);
    const pendingCurrentMonthIncome = currentMonthIncome.activeSnapshots
      .filter((s) => s.item.category !== 'mevcut_bakiye' && !s.isReceivedInTargetMonth)
      .reduce((sum, s) => sum + s.amountInTargetMonth, 0);
    const pendingOtherMonths = getOtherMonthsPendingIncome(
      incomes,
      referenceMonth,
      exchangeRates
    );
    const pendingOtherMonthsIncome = pendingOtherMonths.total;
    const totalPendingIncome =
      Math.round((pendingCurrentMonthIncome + pendingOtherMonthsIncome) * 100) / 100;
    const totalAssetsAndIncome =
      Math.round((portfolioValue + currentCashBalance + totalPendingIncome) * 100) / 100;

    const remainingInstallmentAndLoanDebt =
      currentMonthSummary.overallRemainingInstallmentDebt;
    const unpaidNonInstallmentCurrentMonth = currentMonthSummary.activeSnapshots
      .filter((s) => s.item.type === 'recurring' && !s.isPaidInTargetMonth)
      .reduce((sum, s) => sum + s.amountInTargetMonth, 0);

    const totalAllDebts =
      Math.round((remainingInstallmentAndLoanDebt + unpaidNonInstallmentCurrentMonth) * 100) /
      100;
    const overallNet = Math.round((totalAssetsAndIncome - totalAllDebts) * 100) / 100;

    return {
      referenceMonth,
      portfolioValue,
      currentCashBalance,
      pendingCurrentMonthIncome,
      pendingOtherMonthsIncome,
      totalPendingIncome,
      totalAssetsAndIncome,
      remainingInstallmentAndLoanDebt,
      unpaidNonInstallmentCurrentMonth,
      totalAllDebts,
      overallNet,
    };
  }, [items, incomes, exchangeRates, portfolioSummary.totalValue]);

  const knownCards = useMemo(() => {
    const set = new Set<string>();
    cards.forEach((c) => {
      if (c.name?.trim()) set.add(c.name.trim());
    });
    items.forEach((i) => {
      if (i.cardName?.trim()) set.add(i.cardName.trim());
    });
    return Array.from(set);
  }, [cards, items]);

  const value: FinanceContextValue = {
    items,
    cards,
    incomes,
    portfolioHoldings,
    portfolioSummary,
    portfolioLastSyncAt,
    isRefreshingPortfolio,
    exchangeRates,
    isRefreshingRates,
    isHydrated,
    isAuthChecked: !supabaseClient || isAuthChecked,
    isGuestMode,
    hasCompletedOnboarding,
    isOnboardingOpen,
    selectedMonth,
    activeScreen,
    themeMode,
    pinCode,
    isLocked,
    supabaseConfig,
    supabaseUser,
    isAuthLoading,
    isEnvSupabaseConfigured,
    supabaseStatus,
    hasPendingCloudSync,
    pendingChangeCount,
    saveChangesNow: runAutoSyncTick,
    syncError,
    lastSyncedAt,
    lastBackupUpdatedAt,
    monthlySummary,
    monthlyIncomeSummary,
    liveOverallPosition,
    tenMonthProjection,
    knownCards,
    setActiveScreen,
    setSelectedMonth,
    shiftSelectedMonth,
    goToCurrentMonth,
    toggleTheme,
    addPaymentItem,
    updatePaymentItem,
    deletePaymentItem,
    toggleMonthPaid,
    setCellMonthAmount,
    addInstallmentToCard,
    removeSubEntry,
    updateSubEntry,
    addCardAccount,
    updateCardAccount,
    deleteCardAccount,
    addIncomeItem,
    updateIncomeItem,
    deleteIncomeItem,
    toggleIncomeMonthReceived,
    addPortfolioHolding,
    updatePortfolioHolding,
    deletePortfolioHolding,
    refreshPortfolioPrices,
    refreshExchangeRates,
    setManualAznRate,
    clearAllItems,
    loadSampleItems,
    configureSupabase,
    disconnectSupabase,
    signInCloud,
    signUpCloud,
    signOutCloud,
    updateAccessCode,
    enterGuestMode,
    exitGuestMode,
    completeOnboarding,
    openOnboardingGuide,
    closeOnboardingGuide,
    triggerManualSync,
    savePinCode,
    unlockWithPin,
    lockApp,
    exportJsonData,
    importJsonData,
  };

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
};

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) {
    throw new Error('useFinance must be used inside FinanceProvider');
  }
  return ctx;
}
