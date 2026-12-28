import { Platform } from 'react-native';
import { ExchangeRatesState, INCOME_CURRENCY_MAP, IncomeCurrency } from '../types/finance';

export const AZN_BONUS_MULTIPLIER = 1.005;
export const FX_AUTO_REFRESH_INTERVAL_MS = 15 * 60 * 1000;

export const DEFAULT_EXCHANGE_RATES: ExchangeRatesState = {
  aznToTry: 29.7,
  usdToTry: 50.5,
  eurToTry: 54.5,
  updatedAt: null,
  source: 'Varsayılan Kur',
  isManualAznRate: false,
};

export function roundToNearest5(value: number): number {
  if (!Number.isFinite(value) || value === 0) return 0;
  return Math.round(value / 5) * 5;
}

export function getEffectiveCurrencyRate(
  currency: IncomeCurrency,
  rates: ExchangeRatesState
): number {
  switch (currency) {
    case 'AZN':
      return rates.aznToTry * AZN_BONUS_MULTIPLIER;
    case 'USD':
      return rates.usdToTry;
    case 'EUR':
      return rates.eurToTry;
    default:
      return 1;
  }
}

export function convertIncomeAmountToTry(
  amount: number,
  currency: IncomeCurrency,
  rates: ExchangeRatesState
): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (currency === 'TRY') {
    return Math.round(amount * 100) / 100;
  }
  const effectiveRate = getEffectiveCurrencyRate(currency, rates);
  return roundToNearest5(amount * effectiveRate);
}

export function formatForeignCurrency(
  amount: number,
  currency: IncomeCurrency
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const isNegative = safe < 0;
  const abs = Math.abs(safe);
  const rounded = Math.round(abs * 100) / 100;
  const [intPart, decPart] = rounded.toFixed(2).split('.');
  const withDots = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const symbol = INCOME_CURRENCY_MAP[currency]?.symbol ?? '₺';
  const sign = isNegative ? '-' : '';
  if (decPart === '00') {
    return `${sign}${withDots} ${symbol}`;
  }
  return `${sign}${withDots},${decPart} ${symbol}`;
}

export function formatRateNumber(rate: number, decimals = 4): string {
  const safe = Number.isFinite(rate) ? rate : 0;
  const [intPart, decPart] = safe.toFixed(decimals).split('.');
  const withDots = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decPart ? `${withDots},${decPart}` : withDots;
}

export function formatTimeHHMMSS(iso: string | null): string {
  if (!iso) return '--:--:--';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '--:--:--';
  return date.toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function parseGoogleFinanceRate(
  html: string,
  base: string,
  quote: string
): number | null {
  if (!html) return null;
  const tupleRegex = new RegExp(
    '"' + base + '\\s*\\/\\s*' + quote + '",\\d+,null,\\[([0-9]+(?:\\.[0-9]+)?),'
  );
  const patterns = [
    tupleRegex,
    /data-last-price="([0-9]+(?:\.[0-9]+)?)"/,
    /class="YMlKec fxKbKc">([0-9]+(?:\.[0-9]+)?)</,
    /class="N6SYTe"><span[^>]*><span>([0-9]+(?:\.[0-9]+)?)<\/span>/,
  ];
  for (const regex of patterns) {
    const match = html.match(regex);
    if (match && match[1]) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > 1) {
        return parsed;
      }
    }
  }
  return null;
}

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs = 7000
): Promise<Record<string, unknown> | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!resp.ok) return null;
    const data = (await resp.json()) as Record<string, unknown>;
    return data;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchNativeGoogleFinancePair(
  base: string,
  quote: string
): Promise<number | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const resp = await fetch(
      `https://www.google.com/finance/quote/${base}-${quote}?hl=en&_=${Date.now()}`,
      { signal: controller.signal, cache: 'no-store' }
    );
    if (!resp.ok) return null;
    const html = await resp.text();
    return parseGoogleFinanceRate(html, base, quote);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function getConfiguredApiBaseUrl(): string | null {
  const raw = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  if (!raw) return null;
  return raw.replace(/\/+$/, '');
}

async function fetchYahooFinanceChartPrice(symbol: string): Promise<number | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const resp = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
        symbol
      )}?interval=1m&range=1d&_=${Date.now()}`,
      {
        signal: controller.signal,
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          'User-Agent':
            'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
        },
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      chart?: {
        result?: {
          meta?: { regularMarketPrice?: number };
          indicators?: { quote?: { close?: (number | null)[] }[] };
        }[];
      };
    };
    const result = data.chart?.result?.[0];
    if (!result) return null;

    const metaPrice = Number(result.meta?.regularMarketPrice);
    if (Number.isFinite(metaPrice) && metaPrice > 0) {
      return metaPrice;
    }

    const closes = result.indicators?.quote?.[0]?.close ?? [];
    for (let i = closes.length - 1; i >= 0; i -= 1) {
      const val = Number(closes[i]);
      if (Number.isFinite(val) && val > 0) {
        return val;
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function tryYahooFinanceRates(): Promise<{
  aznToTry: number;
  usdToTry: number | null;
  eurToTry: number | null;
  source: string;
  fetchedAt?: string;
} | null> {
  const [usdTryRes, usdAznRes, eurTryRes] = await Promise.allSettled([
    fetchYahooFinanceChartPrice('TRY=X'),
    fetchYahooFinanceChartPrice('AZN=X'),
    fetchYahooFinanceChartPrice('EURTRY=X'),
  ]);

  const usdToTry = usdTryRes.status === 'fulfilled' ? usdTryRes.value : null;
  const usdToAzn = usdAznRes.status === 'fulfilled' ? usdAznRes.value : null;
  const eurToTry = eurTryRes.status === 'fulfilled' ? eurTryRes.value : null;

  if (usdToTry && usdToTry > 1 && usdToAzn && usdToAzn > 0.5) {
    return {
      aznToTry: Math.round((usdToTry / usdToAzn) * 10000) / 10000,
      usdToTry: Math.round(usdToTry * 10000) / 10000,
      eurToTry: eurToTry && eurToTry > 1 ? Math.round(eurToTry * 10000) / 10000 : null,
      source: 'Yahoo Finance (Canlı)',
      fetchedAt: new Date().toISOString(),
    };
  }
  return null;
}

async function fetchGoogleFinanceFromProxy(baseUrl: string): Promise<{
  aznToTry: number;
  usdToTry: number | null;
  eurToTry: number | null;
  source: string;
  fetchedAt?: string;
} | null> {
  const data = await fetchJsonWithTimeout(
    `${baseUrl}/api/google-finance-rates?t=${Date.now()}`,
    8000
  );
  if (data && data.ok === true && typeof data.aznToTry === 'number' && data.aznToTry > 1) {
    return {
      aznToTry: data.aznToTry,
      usdToTry:
        typeof data.usdToTry === 'number' && data.usdToTry > 1 ? data.usdToTry : null,
      eurToTry:
        typeof data.eurToTry === 'number' && data.eurToTry > 1 ? data.eurToTry : null,
      source:
        typeof data.source === 'string' && data.source.trim().length > 0
          ? data.source.trim()
          : 'Yahoo Finance (Canlı)',
      fetchedAt: typeof data.fetchedAt === 'string' ? data.fetchedAt : undefined,
    };
  }
  return null;
}

async function tryPrimaryExchangeRates(): Promise<{
  aznToTry: number;
  usdToTry: number | null;
  eurToTry: number | null;
  source: string;
  fetchedAt?: string;
} | null> {
  if (Platform.OS === 'web') {
    return fetchGoogleFinanceFromProxy('');
  }

  // 1. Native primary: Yahoo Finance live chart JSON
  const yahooRates = await tryYahooFinanceRates();
  if (yahooRates && yahooRates.aznToTry > 1) {
    return yahooRates;
  }

  // 2. Server proxy (Cloud Run akcera.cloud.run -> Vercel akcera.vercel.app fallback)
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
    const proxied = await fetchGoogleFinanceFromProxy(baseUrl);
    if (proxied && proxied.aznToTry > 1) {
      return proxied;
    }
  }

  // 3. Direct Google Finance HTML fallback on native
  const [aznRes, usdRes, eurRes] = await Promise.allSettled([
    fetchNativeGoogleFinancePair('AZN', 'TRY'),
    fetchNativeGoogleFinancePair('USD', 'TRY'),
    fetchNativeGoogleFinancePair('EUR', 'TRY'),
  ]);
  const aznToTry = aznRes.status === 'fulfilled' ? aznRes.value : null;
  if (aznToTry && aznToTry > 1) {
    return {
      aznToTry,
      usdToTry: usdRes.status === 'fulfilled' ? usdRes.value : null,
      eurToTry: eurRes.status === 'fulfilled' ? eurRes.value : null,
      source: 'Google Finans (Yedek)',
      fetchedAt: new Date().toISOString(),
    };
  }

  return null;
}

async function fetchFallbackCrossRates(): Promise<{
  aznToTry: number;
  usdToTry: number;
  eurToTry: number;
  source: string;
} | null> {
  const ts = Date.now();

  const jsdData = await fetchJsonWithTimeout(
    `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/azn.json?t=${ts}`
  );
  if (jsdData && typeof jsdData.azn === 'object' && jsdData.azn !== null) {
    const aznObj = jsdData.azn as Record<string, number>;
    const tryPerAzn = Number(aznObj.try);
    const usdPerAzn = Number(aznObj.usd);
    const eurPerAzn = Number(aznObj.eur);
    if (Number.isFinite(tryPerAzn) && tryPerAzn > 1) {
      return {
        aznToTry: tryPerAzn,
        usdToTry:
          Number.isFinite(usdPerAzn) && usdPerAzn > 0
            ? Math.round((tryPerAzn / usdPerAzn) * 10000) / 10000
            : DEFAULT_EXCHANGE_RATES.usdToTry,
        eurToTry:
          Number.isFinite(eurPerAzn) && eurPerAzn > 0
            ? Math.round((tryPerAzn / eurPerAzn) * 10000) / 10000
            : DEFAULT_EXCHANGE_RATES.eurToTry,
        source: 'FawazAhmed FX (Yedek)',
      };
    }
  }

  const erData = await fetchJsonWithTimeout(`https://open.er-api.com/v6/latest/AZN?t=${ts}`);
  if (erData && typeof erData.rates === 'object' && erData.rates !== null) {
    const ratesObj = erData.rates as Record<string, number>;
    const tryPerAzn = Number(ratesObj.TRY);
    const usdPerAzn = Number(ratesObj.USD);
    const eurPerAzn = Number(ratesObj.EUR);
    if (Number.isFinite(tryPerAzn) && tryPerAzn > 1) {
      return {
        aznToTry: tryPerAzn,
        usdToTry:
          Number.isFinite(usdPerAzn) && usdPerAzn > 0
            ? Math.round((tryPerAzn / usdPerAzn) * 10000) / 10000
            : DEFAULT_EXCHANGE_RATES.usdToTry,
        eurToTry:
          Number.isFinite(eurPerAzn) && eurPerAzn > 0
            ? Math.round((tryPerAzn / eurPerAzn) * 10000) / 10000
            : DEFAULT_EXCHANGE_RATES.eurToTry,
        source: 'Open ER-API (Yedek)',
      };
    }
  }

  const v4Data = await fetchJsonWithTimeout(
    `https://api.exchangerate-api.com/v4/latest/AZN?t=${ts}`
  );
  if (v4Data && typeof v4Data.rates === 'object' && v4Data.rates !== null) {
    const ratesObj = v4Data.rates as Record<string, number>;
    const tryPerAzn = Number(ratesObj.TRY);
    const usdPerAzn = Number(ratesObj.USD);
    const eurPerAzn = Number(ratesObj.EUR);
    if (Number.isFinite(tryPerAzn) && tryPerAzn > 1) {
      return {
        aznToTry: tryPerAzn,
        usdToTry:
          Number.isFinite(usdPerAzn) && usdPerAzn > 0
            ? Math.round((tryPerAzn / usdPerAzn) * 10000) / 10000
            : DEFAULT_EXCHANGE_RATES.usdToTry,
        eurToTry:
          Number.isFinite(eurPerAzn) && eurPerAzn > 0
            ? Math.round((tryPerAzn / eurPerAzn) * 10000) / 10000
            : DEFAULT_EXCHANGE_RATES.eurToTry,
        source: 'ExchangeRate API (Yedek)',
      };
    }
  }

  return null;
}

export async function fetchLiveExchangeRates(): Promise<ExchangeRatesState | null> {
  const primaryRates = await tryPrimaryExchangeRates();

  if (primaryRates) {
    if (primaryRates.usdToTry && primaryRates.eurToTry) {
      return {
        aznToTry: primaryRates.aznToTry,
        usdToTry: primaryRates.usdToTry,
        eurToTry: primaryRates.eurToTry,
        updatedAt: primaryRates.fetchedAt ?? new Date().toISOString(),
        source: primaryRates.source,
        isManualAznRate: false,
      };
    }

    const supplement = await fetchFallbackCrossRates();
    return {
      aznToTry: primaryRates.aznToTry,
      usdToTry:
        primaryRates.usdToTry ?? supplement?.usdToTry ?? DEFAULT_EXCHANGE_RATES.usdToTry,
      eurToTry:
        primaryRates.eurToTry ?? supplement?.eurToTry ?? DEFAULT_EXCHANGE_RATES.eurToTry,
      updatedAt: primaryRates.fetchedAt ?? new Date().toISOString(),
      source: primaryRates.source,
      isManualAznRate: false,
    };
  }

  const fallback = await fetchFallbackCrossRates();
  if (fallback) {
    return {
      aznToTry: fallback.aznToTry,
      usdToTry: fallback.usdToTry,
      eurToTry: fallback.eurToTry,
      updatedAt: new Date().toISOString(),
      source: fallback.source,
      isManualAznRate: false,
    };
  }

  return null;
}
