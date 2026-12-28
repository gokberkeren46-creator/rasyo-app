import { Platform } from 'react-native';
import {
  PortfolioAssetType,
  PortfolioHolding,
  PortfolioQuoteResult,
  PortfolioSummary,
  TefasFundKind,
} from '../types/finance';

const TEFAS_KINDS: TefasFundKind[] = ['YAT', 'EMK', 'BYF'];
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

interface TefasApiRow {
  fonKodu?: string;
  fonUnvan?: string;
  tarih?: string;
  fiyat?: number | string;
}

interface YahooChartResponse {
  chart?: {
    result?: {
      meta?: {
        regularMarketPrice?: number;
        previousClose?: number;
        chartPreviousClose?: number;
        regularMarketTime?: number;
        longName?: string;
        shortName?: string;
      };
      timestamp?: number[];
      indicators?: {
        quote?: {
          close?: (number | null)[];
        }[];
      };
    }[];
  };
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function groupThousands(intPart: string): string {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function toIstanbulDateParts(date: Date): { compact: string; isoDate: string } {
  const trMs = date.getTime() + 3 * 60 * 60 * 1000;
  const d = new Date(trMs);
  const year = String(d.getUTCFullYear());
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return {
    compact: `${year}${month}${day}`,
    isoDate: `${year}-${month}-${day}`,
  };
}

/** Normalizes user-entered fund/stock codes cleanly for TEFAS & BIST lookups. */
export function normalizePortfolioCode(
  raw: string,
  assetType: PortfolioAssetType
): string {
  const upper = String(raw || '').trim().toUpperCase();
  const withoutSuffix = assetType === 'bist' ? upper.replace(/\.IS$/i, '') : upper;
  return withoutSuffix.replace(/[^A-Z0-9]/g, '');
}

/** Parses numeric quantity strings supporting both comma and dot decimal separators. */
export function parsePortfolioQuantityInput(raw: string): number {
  const cleaned = String(raw || '').replace(/\s+/g, '');
  if (!cleaned) return NaN;
  const normalized = cleaned.includes(',')
    ? cleaned.replace(/\./g, '').replace(',', '.')
    : cleaned;
  return Number(normalized);
}

/** Generates a unique local identifier for a portfolio holding. */
export function generatePortfolioId(): string {
  return `pf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function buildErrorQuote(
  assetType: PortfolioAssetType,
  code: string,
  error: string,
  fundKind?: TefasFundKind
): PortfolioQuoteResult {
  return {
    ok: false,
    assetType,
    fundKind,
    code,
    name: code,
    unitPrice: 0,
    previousClose: null,
    dailyChange: 0,
    dailyChangePercent: 0,
    priceDate: null,
    source: assetType === 'tefas' ? 'TEFAS (Resmi)' : 'BIST / Yahoo Finans',
    fetchedAt: new Date().toISOString(),
    error,
  };
}

async function fetchNativeTefasKind(
  cleanCode: string,
  kind: TefasFundKind,
  basTarih: string,
  bitTarih: string
): Promise<{ status: number; rows?: TefasApiRow[]; error?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch(
      'https://www.tefas.gov.tr/api/funds/fonGnlBlgSiraliGetir',
      {
        method: 'POST',
        signal: controller.signal,
        cache: 'no-store',
        headers: {
          Accept: '*/*',
          'Content-Type': 'application/json',
          Origin: 'https://www.tefas.gov.tr',
          Referer: 'https://www.tefas.gov.tr/tr/fon-verileri',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36',
        },
        body: JSON.stringify({
          fonTipi: kind,
          fonKodu: cleanCode,
          aramaMetni: null,
          fonTurKod: null,
          fonGrubu: null,
          sfonTurKod: null,
          fonTurAciklama: null,
          kurucuKod: null,
          basTarih,
          bitTarih,
          basSira: 1,
          bitSira: 20,
          dil: 'TR',
          sFonTurKod: '',
          fonKod: '',
          fonGrup: '',
          fonUnvanTip: '',
        }),
      }
    );

    if (resp.status === 429) {
      return {
        status: 429,
        error: 'TEFAS istek sınırı aşıldı, lütfen kısa süre sonra tekrar deneyin.',
      };
    }
    if (!resp.ok) {
      return { status: 502, error: `TEFAS sunucusu HTTP ${resp.status} döndürdü.` };
    }

    const text = await resp.text();
    if (!text) return { status: 404, rows: [] };

    const data = JSON.parse(text) as { resultList?: TefasApiRow[] };
    const rawList = Array.isArray(data?.resultList) ? data.resultList : [];
    const seenDates = new Set<string>();
    const rows = rawList
      .filter((row) => row && Number(row.fiyat) > 0)
      .sort((a, b) => String(b.tarih || '').localeCompare(String(a.tarih || '')))
      .filter((row) => {
        const key = String(row.tarih || '');
        if (!key || seenDates.has(key)) return false;
        seenDates.add(key);
        return true;
      });

    return { status: rows.length > 0 ? 200 : 404, rows };
  } catch (err) {
    return {
      status: 502,
      error: err instanceof Error ? err.message : 'TEFAS bağlantısı kurulamadı.',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchNativeTefasQuote(
  cleanCode: string,
  requestedKind?: TefasFundKind | 'AUTO'
): Promise<PortfolioQuoteResult> {
  if (cleanCode.length < 2 || cleanCode.length > 6) {
    return buildErrorQuote(
      'tefas',
      cleanCode,
      'Geçerli bir TEFAS fon kodu girin (2–6 karakter, örn. TCD).'
    );
  }

  const kindsToTry: TefasFundKind[] =
    requestedKind && requestedKind !== 'AUTO'
      ? [requestedKind, ...TEFAS_KINDS.filter((k) => k !== requestedKind)]
      : [...TEFAS_KINDS];

  const now = new Date();
  const basTarih = toIstanbulDateParts(new Date(now.getTime() - 14 * ONE_DAY_MS)).compact;
  const bitTarih = toIstanbulDateParts(new Date(now.getTime() + ONE_DAY_MS)).compact;

  for (let i = 0; i < kindsToTry.length; i += 1) {
    const kind = kindsToTry[i];
    if (i > 0) await sleepMs(200);

    const res = await fetchNativeTefasKind(cleanCode, kind, basTarih, bitTarih);
    if (res.status === 200 && res.rows && res.rows.length > 0) {
      const latest = res.rows[0];
      const prev = res.rows[1] ?? null;
      const unitPrice = Number(latest.fiyat);
      const previousClose = prev ? Number(prev.fiyat) : null;
      const dailyChange = previousClose ? unitPrice - previousClose : 0;
      const dailyChangePercent = previousClose ? (dailyChange / previousClose) * 100 : 0;

      return {
        ok: true,
        assetType: 'tefas',
        fundKind: kind,
        code: String(latest.fonKodu || cleanCode).toUpperCase(),
        name: String(latest.fonUnvan || cleanCode).trim(),
        unitPrice,
        previousClose,
        dailyChange,
        dailyChangePercent,
        priceDate: latest.tarih ? String(latest.tarih) : null,
        source: 'TEFAS (Resmi)',
        fetchedAt: new Date().toISOString(),
      };
    }

    if (res.status === 429 || res.status === 502) {
      return buildErrorQuote(
        'tefas',
        cleanCode,
        res.error || 'TEFAS bağlantısında sorun oluştu.'
      );
    }
  }

  return buildErrorQuote(
    'tefas',
    cleanCode,
    `"${cleanCode}" kodlu TEFAS fonu (YAT/EMK/BYF) bulunamadı.`
  );
}

async function fetchNativeBistQuote(cleanSymbol: string): Promise<PortfolioQuoteResult> {
  if (cleanSymbol.length < 2 || cleanSymbol.length > 10) {
    return buildErrorQuote(
      'bist',
      cleanSymbol,
      'Geçerli bir BIST hisse kodu girin (ör. THYAO, ASELS).'
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      cleanSymbol
    )}.IS?interval=1d&range=5d&_=${Date.now()}`;
    const resp = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36',
      },
    });

    if (resp.status === 404) {
      return buildErrorQuote(
        'bist',
        cleanSymbol,
        `"${cleanSymbol}.IS" BIST hissesi bulunamadı.`
      );
    }
    if (!resp.ok) {
      return buildErrorQuote(
        'bist',
        cleanSymbol,
        `BIST fiyat servisi HTTP ${resp.status} döndürdü.`
      );
    }

    const json = (await resp.json()) as YahooChartResponse;
    const result = json?.chart?.result?.[0];
    const meta = result?.meta;
    const unitPrice = Number(meta?.regularMarketPrice);

    if (!meta || !Number.isFinite(unitPrice) || unitPrice <= 0) {
      return buildErrorQuote(
        'bist',
        cleanSymbol,
        `"${cleanSymbol}" için geçerli BIST hisse fiyatı alınamadı.`
      );
    }

    const priceDate =
      typeof meta.regularMarketTime === 'number' && Number.isFinite(meta.regularMarketTime)
        ? toIstanbulDateParts(new Date(meta.regularMarketTime * 1000)).isoDate
        : toIstanbulDateParts(new Date()).isoDate;

    let previousClose: number | null = null;
    if (Number.isFinite(Number(meta.previousClose)) && Number(meta.previousClose) > 0) {
      previousClose = Number(meta.previousClose);
    } else {
      const timestamps = Array.isArray(result?.timestamp) ? result.timestamp : [];
      const closes = Array.isArray(result?.indicators?.quote?.[0]?.close)
        ? result.indicators.quote[0].close
        : [];

      const byDate = new Map<string, number>();
      for (let i = 0; i < timestamps.length; i += 1) {
        const ts = Number(timestamps[i]);
        const closeVal = Number(closes[i]);
        if (Number.isFinite(ts) && Number.isFinite(closeVal) && closeVal > 0) {
          byDate.set(toIstanbulDateParts(new Date(ts * 1000)).isoDate, closeVal);
        }
      }
      const dailyEntries = Array.from(byDate.entries())
        .map(([date, close]) => ({ date, close }))
        .sort((a, b) => a.date.localeCompare(b.date));

      const earlierEntries = dailyEntries.filter((entry) => entry.date < priceDate);
      if (earlierEntries.length > 0) {
        previousClose = earlierEntries[earlierEntries.length - 1].close;
      } else if (dailyEntries.length >= 2) {
        previousClose = dailyEntries[dailyEntries.length - 2].close;
      } else if (
        Number.isFinite(Number(meta.chartPreviousClose)) &&
        Number(meta.chartPreviousClose) > 0
      ) {
        previousClose = Number(meta.chartPreviousClose);
      }
    }

    const dailyChange = previousClose ? unitPrice - previousClose : 0;
    const dailyChangePercent = previousClose ? (dailyChange / previousClose) * 100 : 0;

    return {
      ok: true,
      assetType: 'bist',
      code: cleanSymbol,
      name: String(meta.longName || meta.shortName || cleanSymbol).trim(),
      unitPrice,
      previousClose,
      dailyChange,
      dailyChangePercent,
      priceDate,
      source: 'BIST / Yahoo Finans',
      fetchedAt: new Date().toISOString(),
    };
  } catch (err) {
    return buildErrorQuote(
      'bist',
      cleanSymbol,
      err instanceof Error ? err.message : 'BIST bağlantısı kurulamadı.'
    );
  } finally {
    clearTimeout(timer);
  }
}

function getConfiguredApiBaseUrl(): string | null {
  const raw = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  if (!raw) return null;
  return raw.replace(/\/+$/, '');
}

async function fetchProxyPortfolioQuote(
  baseUrl: string,
  assetType: PortfolioAssetType,
  cleanCode: string,
  fundKind: TefasFundKind | 'AUTO',
  force: boolean
): Promise<PortfolioQuoteResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const path =
      assetType === 'tefas'
        ? `/api/tefas-quote?code=${encodeURIComponent(cleanCode)}&kind=${encodeURIComponent(
            fundKind
          )}&force=${force ? '1' : '0'}&_=${Date.now()}`
        : `/api/bist-quote?symbol=${encodeURIComponent(cleanCode)}&force=${
            force ? '1' : '0'
          }&_=${Date.now()}`;

    const resp = await fetch(`${baseUrl}${path}`, { signal: controller.signal, cache: 'no-store' });
    const data = (await resp.json()) as Partial<PortfolioQuoteResult>;
    if (data && data.ok === true && typeof data.unitPrice === 'number' && data.unitPrice > 0) {
      return {
        ok: true,
        assetType,
        fundKind: data.fundKind,
        code: data.code || cleanCode,
        name: data.name || cleanCode,
        unitPrice: data.unitPrice,
        previousClose:
          typeof data.previousClose === 'number' ? data.previousClose : null,
        dailyChange: typeof data.dailyChange === 'number' ? data.dailyChange : 0,
        dailyChangePercent:
          typeof data.dailyChangePercent === 'number' ? data.dailyChangePercent : 0,
        priceDate: typeof data.priceDate === 'string' ? data.priceDate : null,
        source:
          data.source ||
          (assetType === 'tefas' ? 'TEFAS (Resmi)' : 'BIST / Yahoo Finans'),
        fetchedAt: data.fetchedAt || new Date().toISOString(),
      };
    }

    return buildErrorQuote(
      assetType,
      cleanCode,
      data?.error || `"${cleanCode}" için fiyat verisi alınamadı.`
    );
  } catch (err) {
    return buildErrorQuote(
      assetType,
      cleanCode,
      err instanceof Error ? err.message : 'Fiyat servisine erişilemedi.'
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches live or end-of-day quote for a TEFAS fund (`YAT`/`EMK`/`BYF`) or BIST stock (`*.IS`).
 * Uses local/Vercel `/api/*` proxy routes on Web and direct HTTPS requests (with optional Vercel fallback) on native builds.
 */
export async function fetchPortfolioQuote(
  assetType: PortfolioAssetType,
  rawCode: string,
  fundKind: TefasFundKind | 'AUTO' = 'AUTO',
  force = false
): Promise<PortfolioQuoteResult> {
  const cleanCode = normalizePortfolioCode(rawCode, assetType);
  if (!cleanCode) {
    return buildErrorQuote(
      assetType,
      cleanCode,
      assetType === 'tefas'
        ? 'Lütfen bir TEFAS fon kodu girin (ör. TCD).'
        : 'Lütfen bir BIST hisse kodu girin (ör. THYAO).'
    );
  }

  if (Platform.OS === 'web') {
    return fetchProxyPortfolioQuote('', assetType, cleanCode, fundKind, force);
  }

  const nativeResult =
    assetType === 'tefas'
      ? await fetchNativeTefasQuote(cleanCode, fundKind)
      : await fetchNativeBistQuote(cleanCode);

  if (nativeResult.ok) {
    return nativeResult;
  }

  const proxyCandidates = Array.from(
    new Set(
      [
        getConfiguredApiBaseUrl(),
        'https://akcera.cloud.run',
        'https://akcera.vercel.app',
        'https://grasyo.vercel.app',
      ].filter((u): u is string => Boolean(u))
    )
  );
  for (const baseUrl of proxyCandidates) {
    const proxyResult = await fetchProxyPortfolioQuote(
      baseUrl,
      assetType,
      cleanCode,
      fundKind,
      force
    );
    if (proxyResult.ok) {
      return proxyResult;
    }
  }

  return nativeResult;
}

/** Formats portfolio totals as whole integer TL with zero decimal kuruş. */
export function formatWholeTry(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  const sign = safe < 0 ? '-' : '';
  const absStr = groupThousands(String(Math.abs(safe)));
  return `${sign}${absStr} ₺`;
}

/** Formats daily TL gain/loss with explicit sign and zero decimal kuruş. */
export function formatSignedWholeTry(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  if (safe > 0) return `+${formatWholeTry(safe)}`;
  return formatWholeTry(safe);
}

/** Formats unit price with TEFAS (4–6 decimals) or BIST (2 decimals) precision. */
export function formatUnitPrice(
  price: number,
  assetType: PortfolioAssetType
): string {
  const safe = Number.isFinite(price) ? Math.max(0, price) : 0;
  if (assetType === 'bist') {
    const [intPart, decPart] = safe.toFixed(2).split('.');
    return `${groupThousands(intPart)},${decPart} ₺`;
  }

  const [intPart, rawDec] = safe.toFixed(6).split('.');
  let decPart = rawDec ?? '0000';
  while (decPart.length > 4 && decPart.endsWith('0')) {
    decPart = decPart.slice(0, -1);
  }
  return `${groupThousands(intPart)},${decPart} ₺`;
}

/** Formats holding units cleanly (integers without decimals, fractional up to 4 decimals). */
export function formatPortfolioQuantity(qty: number): string {
  const safe = Number.isFinite(qty) ? Math.max(0, qty) : 0;
  if (Math.abs(safe - Math.round(safe)) < 1e-6) {
    return groupThousands(String(Math.round(safe)));
  }
  const [intPart, rawDec] = safe.toFixed(4).split('.');
  const decPart = (rawDec ?? '').replace(/0+$/, '');
  if (!decPart) return groupThousands(intPart);
  return `${groupThousands(intPart)},${decPart}`;
}

/** Formats signed percentage change in Turkish notation (e.g. `+%1,70`). */
export function formatPercentChange(pct: number): string {
  const safe = Number.isFinite(pct) ? pct : 0;
  const rounded = Math.round(safe * 100) / 100;
  const sign = rounded > 0 ? '+' : rounded < 0 ? '-' : '';
  const [intPart, decPart] = Math.abs(rounded).toFixed(2).split('.');
  return `${sign}%${intPart},${decPart}`;
}

/** Formats `YYYY-MM-DD` API price date into `DD.MM.YYYY`. */
export function formatPriceDateTr(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return isoDate;
  return `${match[3]}.${match[2]}.${match[1]}`;
}

const TR_OFFSET_MS = 3 * 60 * 60 * 1000;

function getTurkeyCalendarParts(utcMs: number): {
  year: number;
  monthIndex: number;
  day: number;
  dayOfWeek: number;
} {
  const tr = new Date(utcMs + TR_OFFSET_MS);
  return {
    year: tr.getUTCFullYear(),
    monthIndex: tr.getUTCMonth(),
    day: tr.getUTCDate(),
    dayOfWeek: tr.getUTCDay(),
  };
}

interface ScheduleSlot {
  hour: number;
  minute: number;
}

/** TEFAS Fonları: Hafta içi (Pzt–Cuma) 11:00 TSİ'de günde 1 kez güncellenir. */
const TEFAS_SYNC_SLOTS: ScheduleSlot[] = [{ hour: 11, minute: 0 }];

/** BIST Hisseleri: Hafta içi (Pzt–Cuma) 10:30 TSİ'den 18:30 TSİ'ye saatlik güncellenir. */
const BIST_SYNC_SLOTS: ScheduleSlot[] = [
  { hour: 10, minute: 30 },
  { hour: 11, minute: 30 },
  { hour: 12, minute: 30 },
  { hour: 13, minute: 30 },
  { hour: 14, minute: 30 },
  { hour: 15, minute: 30 },
  { hour: 16, minute: 30 },
  { hour: 17, minute: 30 },
  { hour: 18, minute: 30 },
];

function shouldRunWeekdaySlotsSync(
  slots: ScheduleSlot[],
  lastSyncIso: string | null,
  now = new Date()
): boolean {
  if (!lastSyncIso) return true;
  const lastMs = Date.parse(lastSyncIso);
  if (!Number.isFinite(lastMs)) return true;

  const nowMs = now.getTime();
  const today = getTurkeyCalendarParts(nowMs);
  let requiredThreshold = nowMs;

  for (let offset = 0; offset <= 7; offset += 1) {
    const candidateMidUtc = Date.UTC(today.year, today.monthIndex, today.day - offset);
    const dow = new Date(candidateMidUtc).getUTCDay();
    if (dow >= 1 && dow <= 5) {
      let matched = false;
      for (let i = slots.length - 1; i >= 0; i -= 1) {
        const slot = slots[i];
        const slotUtc =
          Date.UTC(
            today.year,
            today.monthIndex,
            today.day - offset,
            slot.hour,
            slot.minute,
            0,
            0
          ) - TR_OFFSET_MS;
        if (slotUtc <= nowMs) {
          requiredThreshold = slotUtc;
          matched = true;
          break;
        }
      }
      if (matched) break;
    }
  }

  return lastMs < requiredThreshold;
}

function msUntilNextWeekdaySlot(slots: ScheduleSlot[], now = new Date()): number {
  const nowMs = now.getTime();
  const today = getTurkeyCalendarParts(nowMs);

  for (let offset = 0; offset <= 7; offset += 1) {
    const candidateMidUtc = Date.UTC(today.year, today.monthIndex, today.day + offset);
    const dow = new Date(candidateMidUtc).getUTCDay();
    if (dow >= 1 && dow <= 5) {
      for (const slot of slots) {
        const slotUtc =
          Date.UTC(
            today.year,
            today.monthIndex,
            today.day + offset,
            slot.hour,
            slot.minute,
            5,
            0
          ) - TR_OFFSET_MS;
        if (slotUtc > nowMs) {
          return Math.max(1000, slotUtc - nowMs);
        }
      }
    }
  }

  return ONE_DAY_MS;
}

/**
 * Returns true if the latest weekday (Mon-Fri) 11:00 TSİ TEFAS sync window has passed
 * since `lastSyncIso` (weekends reference Friday 11:00 TSİ, avoiding weekend polls).
 */
export function shouldRunTefasSync(
  lastSyncIso: string | null,
  now = new Date()
): boolean {
  return shouldRunWeekdaySlotsSync(TEFAS_SYNC_SLOTS, lastSyncIso, now);
}

/** Returns milliseconds until the next weekday (Mon-Fri) 11:00:05 TSİ TEFAS trigger. */
export function msUntilNextTefasSync(now = new Date()): number {
  return msUntilNextWeekdaySlot(TEFAS_SYNC_SLOTS, now);
}

/**
 * Returns true if the latest weekday (Mon-Fri) hourly 10:30–18:30 TSİ BIST sync window has passed
 * since `lastSyncIso` (weekends reference Friday 18:30 TSİ, avoiding weekend polls).
 */
export function shouldRunBistSync(
  lastSyncIso: string | null,
  now = new Date()
): boolean {
  return shouldRunWeekdaySlotsSync(BIST_SYNC_SLOTS, lastSyncIso, now);
}

/** Returns milliseconds until the next weekday (Mon-Fri) 10:30–18:30:05 TSİ BIST trigger. */
export function msUntilNextBistSync(now = new Date()): number {
  return msUntilNextWeekdaySlot(BIST_SYNC_SLOTS, now);
}

/** Computes raw TL market value for a single holding. */
export function getHoldingTotalValue(holding: PortfolioHolding): number {
  if (!Number.isFinite(holding.quantity) || !Number.isFinite(holding.unitPrice)) {
    return 0;
  }
  return Math.max(0, holding.quantity * holding.unitPrice);
}

/** Computes 1-day TL gain/loss for a holding relative to previous business close. */
export function getHoldingDailyChangeTry(holding: PortfolioHolding): number {
  if (!Number.isFinite(holding.quantity) || holding.quantity <= 0) return 0;
  if (
    typeof holding.previousClose === 'number' &&
    Number.isFinite(holding.previousClose) &&
    holding.previousClose > 0 &&
    Number.isFinite(holding.unitPrice)
  ) {
    return (holding.unitPrice - holding.previousClose) * holding.quantity;
  }

  if (
    typeof holding.dailyChangePercent === 'number' &&
    Number.isFinite(holding.dailyChangePercent) &&
    holding.dailyChangePercent > -100
  ) {
    const total = getHoldingTotalValue(holding);
    const prevTotal = total / (1 + holding.dailyChangePercent / 100);
    return total - prevTotal;
  }

  return 0;
}

/** Aggregates portfolio totals, allocation percentages, and daily P&L summary. */
export function computePortfolioSummary(
  holdings: PortfolioHolding[],
  lastSyncAt: string | null
): PortfolioSummary {
  let tefasCount = 0;
  let bistCount = 0;
  let tefasTotalValue = 0;
  let bistTotalValue = 0;
  let totalDailyChange = 0;
  let latestItemUpdateMs = 0;
  let latestItemUpdateIso: string | null = null;

  for (const h of holdings) {
    const val = getHoldingTotalValue(h);
    const dailyDelta = getHoldingDailyChangeTry(h);
    totalDailyChange += dailyDelta;

    if (h.assetType === 'tefas') {
      tefasCount += 1;
      tefasTotalValue += val;
    } else {
      bistCount += 1;
      bistTotalValue += val;
    }

    if (h.priceUpdatedAt) {
      const ms = Date.parse(h.priceUpdatedAt);
      if (Number.isFinite(ms) && ms > latestItemUpdateMs) {
        latestItemUpdateMs = ms;
        latestItemUpdateIso = h.priceUpdatedAt;
      }
    }
  }

  const totalValue = tefasTotalValue + bistTotalValue;
  const tefasPercent =
    totalValue > 0 ? Math.round((tefasTotalValue / totalValue) * 1000) / 10 : 0;
  const bistPercent =
    totalValue > 0 ? Math.max(0, Math.round((100 - tefasPercent) * 10) / 10) : 0;

  const previousTotal = totalValue - totalDailyChange;
  const totalDailyChangePercent =
    previousTotal > 0 ? (totalDailyChange / previousTotal) * 100 : 0;

  return {
    holdingsCount: holdings.length,
    tefasCount,
    bistCount,
    totalValue,
    tefasTotalValue,
    bistTotalValue,
    tefasPercent,
    bistPercent,
    totalDailyChange,
    totalDailyChangePercent,
    lastUpdatedAt: lastSyncAt ?? latestItemUpdateIso,
  };
}
