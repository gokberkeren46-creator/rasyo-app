const {
  setCorsAndJsonHeaders,
  fetchGoogleFinanceRates,
  fetchTefasQuote,
  fetchBistQuote,
} = require('./_lib/marketProviders');

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function getIstanbulDateParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return {
    snapshotDate: `${y}-${m}-${d}`,
    monthKey: `${y}-${m}`,
  };
}

function parseMonthKey(mk) {
  const [y, m] = String(mk || '2026-01').split('-').map(Number);
  return { y: y || 2026, m: m || 1 };
}

function diffMonths(startMk, targetMk) {
  const s = parseMonthKey(startMk);
  const t = parseMonthKey(targetMk);
  return (t.y - s.y) * 12 + (t.m - s.m);
}

function addMonths(mk, delta) {
  const { y, m } = parseMonthKey(mk);
  const total = y * 12 + (m - 1) + delta;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${ny}-${String(nm).padStart(2, '0')}`;
}

function roundToNearest5(val) {
  if (!Number.isFinite(val) || val === 0) return 0;
  return Math.round(val / 5) * 5;
}

function convertToTry(amount, currency, rates) {
  const val = Number(amount) || 0;
  if (val <= 0) return 0;
  const code = String(currency || 'TRY').toUpperCase();
  if (code === 'TRY' || code === 'TL') return round2(val);
  if (code === 'AZN') {
    return roundToNearest5(val * ((rates.aznToTry || 30.25) * 1.005));
  }
  const map = {
    USD: rates.usdToTry || 51.4,
    EUR: rates.eurToTry || 55.0,
  };
  return roundToNearest5(val * (map[code] || 1));
}

function computePaymentRemaining(item) {
  const paidMonths = Array.isArray(item.paid_months) ? item.paid_months : [];
  if (item.type === 'one_time') {
    const isPaid = paidMonths.includes(item.start_month) || paidMonths.length > 0;
    if (isPaid) return 0;
    const amt =
      item.monthly_amounts && item.start_month in item.monthly_amounts
        ? Number(item.monthly_amounts[item.start_month]) || 0
        : Number(item.monthly_amount) || Number(item.total_amount) || 0;
    return round2(amt);
  }

  if (item.type === 'installment') {
    const map = item.monthly_amounts;
    if (map && typeof map === 'object' && Object.keys(map).length > 0) {
      let rem = 0;
      for (const [mk, raw] of Object.entries(map)) {
        if (!paidMonths.includes(mk)) {
          rem += Number(raw) || 0;
        }
      }
      return round2(rem);
    }
    const totalCount = Math.max(1, Number(item.total_installments) || 1);
    let rem = 0;
    for (let i = 0; i < totalCount; i += 1) {
      const mk = addMonths(item.start_month, i);
      if (!paidMonths.includes(mk)) {
        rem += Number(item.monthly_amount) || 0;
      }
    }
    return round2(rem);
  }

  return 0;
}

function getRecurringAmountInMonth(item, monthKey) {
  if (item.type !== 'recurring') return 0;
  const paidMonths = Array.isArray(item.paid_months) ? item.paid_months : [];
  if (paidMonths.includes(monthKey)) return 0;
  if (diffMonths(item.start_month, monthKey) < 0) return 0;
  if (item.monthly_amounts && monthKey in item.monthly_amounts) {
    return round2(Number(item.monthly_amounts[monthKey]) || 0);
  }
  return round2(Number(item.monthly_amount) || 0);
}

function getIncomeAmountInMonth(item, monthKey, rates) {
  let raw = 0;
  let active = false;
  if (item.monthly_amounts && monthKey in item.monthly_amounts) {
    raw = Number(item.monthly_amounts[monthKey]) || 0;
    active = raw > 0;
  } else if (item.category === 'mevcut_bakiye') {
    const d = diffMonths(item.start_month, monthKey);
    const beforeEnd = !item.end_month || diffMonths(monthKey, item.end_month) >= 0;
    active = d >= 0 && beforeEnd && Number(item.amount) > 0;
    raw = active ? Number(item.amount) : 0;
  } else if (item.frequency === 'one_time') {
    active = monthKey === item.start_month;
    raw = active ? Number(item.amount) : 0;
  } else {
    const d = diffMonths(item.start_month, monthKey);
    const beforeEnd = !item.end_month || diffMonths(monthKey, item.end_month) >= 0;
    active = d >= 0 && beforeEnd;
    raw = active ? Number(item.amount) : 0;
  }
  const paid = Array.isArray(item.received_months) ? item.received_months : [];
  const isReceived = active && (item.category === 'mevcut_bakiye' || paid.includes(monthKey));
  return {
    active,
    amountTry: active ? convertToTry(raw, item.currency, rates) : 0,
    isReceived,
  };
}

async function supaFetch(supabaseUrl, serviceKey, path, options = {}) {
  const resp = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Supabase REST ${resp.status}: ${text}`);
  }
  const text = await resp.text();
  return text ? JSON.parse(text) : null;
}

module.exports = async function handler(req, res) {
  setCorsAndJsonHeaders(res);
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.authorization || '';
  const isVercelCron = req.headers['x-vercel-cron'] === '1';
  if (cronSecret && authHeader !== `Bearer ${cronSecret}` && !isVercelCron) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return res.status(503).json({
      ok: false,
      error: 'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.',
    });
  }

  try {
    const { snapshotDate, monthKey } = getIstanbulDateParts(new Date());
    const fxResult = await fetchGoogleFinanceRates();
    const rates = {
      usdToTry: fxResult?.payload?.usdToTry || fxResult?.payload?.rates?.USD || 51.4,
      eurToTry: fxResult?.payload?.eurToTry || fxResult?.payload?.rates?.EUR || 55.0,
      aznToTry: fxResult?.payload?.aznToTry || fxResult?.payload?.rates?.AZN || 30.25,
    };

    const [payments, incomes, holdings] = await Promise.all([
      supaFetch(supabaseUrl, serviceKey, 'payment_items?is_archived=eq.false&select=*'),
      supaFetch(supabaseUrl, serviceKey, 'incomes?select=*'),
      supaFetch(supabaseUrl, serviceKey, 'portfolio_holdings?select=*'),
    ]);

    const userIds = new Set();
    for (const row of [...(payments || []), ...(incomes || []), ...(holdings || [])]) {
      if (row.user_id) userIds.add(row.user_id);
    }

    // Fetch live prices once per unique holding code
    const priceCache = new Map();
    for (const h of holdings || []) {
      const cacheKey = `${h.asset_type}:${String(h.code || '').toUpperCase()}`;
      if (priceCache.has(cacheKey)) continue;
      try {
        if (h.asset_type === 'tefas') {
          const q = await fetchTefasQuote(h.code, h.fund_kind || 'YAT', false);
          if (q?.statusCode === 200 && q?.payload?.ok && q?.payload?.unitPrice > 0) {
            priceCache.set(cacheKey, Number(q.payload.unitPrice));
          }
        } else if (h.asset_type === 'bist') {
          const q = await fetchBistQuote(h.code, false);
          if (q?.statusCode === 200 && q?.payload?.ok && q?.payload?.unitPrice > 0) {
            priceCache.set(cacheKey, Number(q.payload.unitPrice));
          }
        }
      } catch {
        // Fallback to stored unit_price
      }
    }

    const snapshotsToUpsert = [];
    for (const userId of userIds) {
      const userPayments = (payments || []).filter((p) => p.user_id === userId);
      const userIncomes = (incomes || []).filter((i) => i.user_id === userId);
      const userHoldings = (holdings || []).filter((h) => h.user_id === userId);

      // 1. Portfolio
      let portfolioTotal = 0;
      const detailHoldings = userHoldings.map((h) => {
        const cacheKey = `${h.asset_type}:${String(h.code || '').toUpperCase()}`;
        const unitPrice = priceCache.get(cacheKey) ?? (Number(h.unit_price) || 0);
        const qty = Number(h.quantity) || 0;
        const totalValue = round2(qty * unitPrice);
        portfolioTotal += totalValue;
        return {
          id: h.id,
          code: h.code,
          name: h.name,
          assetType: h.asset_type,
          quantity: qty,
          unitPrice,
          totalValue,
        };
      });
      const portfolioValue = Math.round(portfolioTotal);

      // 2. Incomes: only current cash balance (`mevcut_bakiye`) + UNRECEIVED pending incomes/receivables
      let monthlyIncomeValue = 0; // stores current cash balance (`mevcut_bakiye`)
      let pendingFutureIncome = 0; // stores ALL unreceived incomes/receivables (current + other months)
      const detailIncomes = [];

      for (const inc of userIncomes) {
        const cur = getIncomeAmountInMonth(inc, monthKey, rates);
        const isCash = inc.category === 'mevcut_bakiye';
        const curCashAmt = isCash && cur.active && cur.amountTry > 0 ? cur.amountTry : 0;
        const curPendingAmt =
          !isCash && cur.active && cur.amountTry > 0 && !cur.isReceived ? cur.amountTry : 0;

        monthlyIncomeValue += curCashAmt;

        let otherPending = 0;
        if (!isCash) {
          const candidates = new Set();
          if (inc.monthly_amounts && typeof inc.monthly_amounts === 'object') {
            Object.keys(inc.monthly_amounts).forEach((k) => candidates.add(k));
          }
          if (inc.frequency === 'one_time') {
            candidates.add(inc.start_month);
          } else if (inc.end_month) {
            const span = diffMonths(inc.start_month, inc.end_month);
            if (span >= 0) {
              for (let off = 0; off <= Math.min(240, span); off += 1) {
                candidates.add(addMonths(inc.start_month, off));
              }
            }
          }
          for (const mk of candidates) {
            if (mk === monthKey) continue;
            const s = getIncomeAmountInMonth(inc, mk, rates);
            if (s.active && s.amountTry > 0 && !s.isReceived) {
              otherPending += s.amountTry;
            }
          }
        }
        const totalPendingForItem = round2(curPendingAmt + otherPending);
        pendingFutureIncome += totalPendingForItem;

        if (curCashAmt > 0 || totalPendingForItem > 0) {
          detailIncomes.push({
            id: inc.id,
            title: inc.title,
            category: inc.category,
            frequency: inc.frequency || 'recurring',
            amountTry: round2(curCashAmt),
            pendingFutureTry: totalPendingForItem,
            isReceived: isCash,
          });
        }
      }

      monthlyIncomeValue = round2(monthlyIncomeValue);
      pendingFutureIncome = round2(pendingFutureIncome);

      // 3. Debts
      let remainingDebt = 0;
      let unpaidRecurringThisMonth = 0;
      const detailDebts = [];

      for (const p of userPayments) {
        const rem = computePaymentRemaining(p);
        const rec = getRecurringAmountInMonth(p, monthKey);
        remainingDebt += rem;
        unpaidRecurringThisMonth += rec;
        const effectiveDebt = round2(rem + rec);
        if (effectiveDebt > 0) {
          detailDebts.push({
            id: p.id,
            title: p.title,
            cardName: p.card_name,
            type: p.type,
            isLoan: Boolean(p.is_loan),
            remaining: effectiveDebt,
            paidCount: Array.isArray(p.paid_months) ? p.paid_months.length : 0,
            totalInstallments: Number(p.total_installments) || 1,
          });
        }
      }

      remainingDebt = round2(remainingDebt);
      unpaidRecurringThisMonth = round2(unpaidRecurringThisMonth);

      const totalAssetsAndIncome = round2(
        portfolioValue + monthlyIncomeValue + pendingFutureIncome
      );
      const totalAllDebts = round2(remainingDebt + unpaidRecurringThisMonth);
      const overallNet = round2(totalAssetsAndIncome - totalAllDebts);

      snapshotsToUpsert.push({
        user_id: userId,
        snapshot_date: snapshotDate,
        taken_at: new Date().toISOString(),
        source: 'cron',
        month_key: monthKey,
        overall_net: overallNet,
        total_assets_and_income: totalAssetsAndIncome,
        portfolio_value: portfolioValue,
        monthly_income_value: monthlyIncomeValue,
        pending_future_income: pendingFutureIncome,
        total_all_debts: totalAllDebts,
        remaining_debt: remainingDebt,
        unpaid_recurring_this_month: unpaidRecurringThisMonth,
        details: {
          debts: detailDebts,
          incomes: detailIncomes,
          holdings: detailHoldings,
        },
        updated_at: new Date().toISOString(),
      });
    }

    if (snapshotsToUpsert.length > 0) {
      await supaFetch(
        supabaseUrl,
        serviceKey,
        'daily_balance_snapshots?on_conflict=user_id,snapshot_date',
        {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify(snapshotsToUpsert),
        }
      );
    }

    return res.status(200).json({
      ok: true,
      snapshotDate,
      monthKey,
      usersProcessed: snapshotsToUpsert.length,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Snapshot error',
    });
  }
};
