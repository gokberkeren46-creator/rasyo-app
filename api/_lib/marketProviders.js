const TEFAS_KINDS = ['YAT', 'EMK', 'BYF'];
const TEFAS_CACHE_TTL_MS = 5 * 60 * 1000;
const TEFAS_MIN_FORCE_AGE_MS = 10 * 1000;
const BIST_CACHE_TTL_MS = 2 * 60 * 1000;
const BIST_MIN_FORCE_AGE_MS = 5 * 1000;

const tefasQuoteCache = new Map();
const bistQuoteCache = new Map();

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function setCorsAndJsonHeaders(res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function parseGoogleFinanceRate(html, base, quote) {
  if (!html || typeof html !== 'string') return null;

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

async function fetchGoogleFinancePair(base, quote) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const url = `https://www.google.com/finance/quote/${base}-${quote}?hl=en&_=${Date.now()}`;
    const resp = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (!resp.ok) return null;
    const html = await resp.text();
    return parseGoogleFinanceRate(html, base, quote);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchGoogleFinanceRates() {
  try {
    const [aznRes, usdRes, eurRes] = await Promise.allSettled([
      fetchGoogleFinancePair('AZN', 'TRY'),
      fetchGoogleFinancePair('USD', 'TRY'),
      fetchGoogleFinancePair('EUR', 'TRY'),
    ]);

    const aznToTry = aznRes.status === 'fulfilled' ? aznRes.value : null;
    const usdToTry = usdRes.status === 'fulfilled' ? usdRes.value : null;
    const eurToTry = eurRes.status === 'fulfilled' ? eurRes.value : null;

    if (!aznToTry) {
      return {
        statusCode: 502,
        payload: {
          ok: false,
          error: 'Google Finans AZN-TRY verisi okunamadı.',
        },
      };
    }

    return {
      statusCode: 200,
      payload: {
        ok: true,
        aznToTry,
        usdToTry,
        eurToTry,
        source: 'Google Finans (Canlı)',
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    return {
      statusCode: 502,
      payload: {
        ok: false,
        error: err instanceof Error ? err.message : 'Google Finans hatası',
      },
    };
  }
}

function toIstanbulDateParts(date) {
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

async function queryTefasKind(cleanCode, kind, basTarih, bitTarih) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch('https://www.tefas.gov.tr/api/funds/fonGnlBlgSiraliGetir', {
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
    });

    if (resp.status === 429) {
      return { status: 429, error: 'TEFAS istek sınırı aşıldı, lütfen kısa süre sonra tekrar deneyin.' };
    }
    if (!resp.ok) {
      return { status: 502, error: `TEFAS sunucusu HTTP ${resp.status} döndürdü.` };
    }

    const text = await resp.text();
    if (!text) {
      return { status: 404, rows: [] };
    }

    const data = JSON.parse(text);
    const rawList = Array.isArray(data && data.resultList) ? data.resultList : [];
    const seenDates = new Set();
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

async function fetchTefasQuote(rawCode, requestedKind, force) {
  const cleanCode = String(rawCode || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

  if (cleanCode.length < 2 || cleanCode.length > 6) {
    return {
      statusCode: 400,
      payload: {
        ok: false,
        assetType: 'tefas',
        code: cleanCode,
        error: 'Geçerli bir TEFAS fon kodu girin (2–6 karakter, örn. TCD).',
      },
    };
  }

  const normalizedKind = String(requestedKind || 'AUTO').trim().toUpperCase();
  const kindsToTry = TEFAS_KINDS.includes(normalizedKind)
    ? [normalizedKind, ...TEFAS_KINDS.filter((k) => k !== normalizedKind)]
    : [...TEFAS_KINDS];

  const cacheKey = `${cleanCode}:${normalizedKind}`;
  const cached = tefasQuoteCache.get(cacheKey) || tefasQuoteCache.get(`${cleanCode}:RESOLVED`);
  if (cached) {
    const ageMs = Date.now() - cached.cachedAt;
    const withinNormalTtl = !force && ageMs < TEFAS_CACHE_TTL_MS;
    const withinForceGuard = force && ageMs < TEFAS_MIN_FORCE_AGE_MS;
    if (withinNormalTtl || withinForceGuard) {
      return { statusCode: 200, payload: cached.payload };
    }
  }

  const now = new Date();
  const start = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
  const end = new Date(now.getTime() + 1 * 24 * 60 * 60 * 1000);
  const basTarih = toIstanbulDateParts(start).compact;
  const bitTarih = toIstanbulDateParts(end).compact;

  let lastUpstreamError = null;
  let lastUpstreamStatus = 404;

  for (let i = 0; i < kindsToTry.length; i += 1) {
    const kind = kindsToTry[i];
    if (i > 0) {
      await sleepMs(200);
    }

    const res = await queryTefasKind(cleanCode, kind, basTarih, bitTarih);
    if (res.status === 200 && res.rows && res.rows.length > 0) {
      const latest = res.rows[0];
      const prev = res.rows[1] || null;
      const unitPrice = Number(latest.fiyat);
      const previousClose = prev ? Number(prev.fiyat) : null;
      const dailyChange = previousClose ? unitPrice - previousClose : 0;
      const dailyChangePercent = previousClose ? (dailyChange / previousClose) * 100 : 0;

      const payload = {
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

      const entry = { cachedAt: Date.now(), payload };
      tefasQuoteCache.set(cacheKey, entry);
      tefasQuoteCache.set(`${cleanCode}:${kind}`, entry);
      tefasQuoteCache.set(`${cleanCode}:RESOLVED`, entry);
      return { statusCode: 200, payload };
    }

    if (res.status === 429 || res.status === 502) {
      lastUpstreamError = res.error || 'TEFAS sunucu hatası.';
      lastUpstreamStatus = res.status === 429 ? 429 : 502;
      break;
    }
  }

  if (lastUpstreamError) {
    return {
      statusCode: lastUpstreamStatus,
      payload: {
        ok: false,
        assetType: 'tefas',
        code: cleanCode,
        error: lastUpstreamError,
      },
    };
  }

  return {
    statusCode: 404,
    payload: {
      ok: false,
      assetType: 'tefas',
      code: cleanCode,
      error: `"${cleanCode}" kodlu TEFAS fonu (YAT/EMK/BYF) bulunamadı.`,
    },
  };
}

async function fetchBistQuote(rawSymbol, force) {
  const cleanSymbol = String(rawSymbol || '')
    .trim()
    .toUpperCase()
    .replace(/\.IS$/i, '')
    .replace(/[^A-Z0-9]/g, '');

  if (cleanSymbol.length < 2 || cleanSymbol.length > 10) {
    return {
      statusCode: 400,
      payload: {
        ok: false,
        assetType: 'bist',
        code: cleanSymbol,
        error: 'Geçerli bir BIST hisse kodu girin (ör. THYAO, ASELS).',
      },
    };
  }

  const cached = bistQuoteCache.get(cleanSymbol);
  if (cached) {
    const ageMs = Date.now() - cached.cachedAt;
    const withinNormalTtl = !force && ageMs < BIST_CACHE_TTL_MS;
    const withinForceGuard = force && ageMs < BIST_MIN_FORCE_AGE_MS;
    if (withinNormalTtl || withinForceGuard) {
      return { statusCode: 200, payload: cached.payload };
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(cleanSymbol)}.IS?interval=1d&range=5d&_=${Date.now()}`;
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
      return {
        statusCode: 404,
        payload: {
          ok: false,
          assetType: 'bist',
          code: cleanSymbol,
          error: `"${cleanSymbol}.IS" BIST hissesi bulunamadı.`,
        },
      };
    }

    if (!resp.ok) {
      return {
        statusCode: 502,
        payload: {
          ok: false,
          assetType: 'bist',
          code: cleanSymbol,
          error: `BIST fiyat servisi HTTP ${resp.status} döndürdü.`,
        },
      };
    }

    const json = await resp.json();
    const result = json && json.chart && json.chart.result && json.chart.result[0];
    const meta = result && result.meta;
    const unitPrice = Number(meta && meta.regularMarketPrice);

    if (!meta || !Number.isFinite(unitPrice) || unitPrice <= 0) {
      return {
        statusCode: 404,
        payload: {
          ok: false,
          assetType: 'bist',
          code: cleanSymbol,
          error: `"${cleanSymbol}" için geçerli BIST hisse fiyatı alınamadı.`,
        },
      };
    }

    const priceDate =
      typeof meta.regularMarketTime === 'number' && Number.isFinite(meta.regularMarketTime)
        ? toIstanbulDateParts(new Date(meta.regularMarketTime * 1000)).isoDate
        : toIstanbulDateParts(new Date()).isoDate;

    let previousClose = null;
    if (Number.isFinite(Number(meta.previousClose)) && Number(meta.previousClose) > 0) {
      previousClose = Number(meta.previousClose);
    } else {
      const timestamps = Array.isArray(result.timestamp) ? result.timestamp : [];
      const closes =
        (result.indicators &&
          result.indicators.quote &&
          result.indicators.quote[0] &&
          Array.isArray(result.indicators.quote[0].close) &&
          result.indicators.quote[0].close) ||
        [];

      const dailyEntries = [];
      const byDate = new Map();
      for (let i = 0; i < timestamps.length; i += 1) {
        const ts = Number(timestamps[i]);
        const closeVal = Number(closes[i]);
        if (Number.isFinite(ts) && Number.isFinite(closeVal) && closeVal > 0) {
          const dStr = toIstanbulDateParts(new Date(ts * 1000)).isoDate;
          byDate.set(dStr, closeVal);
        }
      }
      for (const [dStr, closeVal] of byDate.entries()) {
        dailyEntries.push({ date: dStr, close: closeVal });
      }
      dailyEntries.sort((a, b) => a.date.localeCompare(b.date));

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
    const rawName = meta.longName || meta.shortName || cleanSymbol;

    const payload = {
      ok: true,
      assetType: 'bist',
      code: cleanSymbol,
      name: String(rawName).trim(),
      unitPrice,
      previousClose,
      dailyChange,
      dailyChangePercent,
      priceDate,
      source: 'BIST / Yahoo Finans',
      fetchedAt: new Date().toISOString(),
    };

    bistQuoteCache.set(cleanSymbol, { cachedAt: Date.now(), payload });
    return { statusCode: 200, payload };
  } catch (err) {
    return {
      statusCode: 502,
      payload: {
        ok: false,
        assetType: 'bist',
        code: cleanSymbol,
        error: err instanceof Error ? err.message : 'BIST bağlantısı kurulamadı.',
      },
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  setCorsAndJsonHeaders,
  fetchGoogleFinanceRates,
  fetchTefasQuote,
  fetchBistQuote,
};
