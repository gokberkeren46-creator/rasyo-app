import {
  DailyBalanceSnapshot,
  ExchangeRatesState,
  IncomeItem,
  MonthlyIncomeSummary,
  MonthlySummary,
  PaymentItem,
  PortfolioHolding,
  PortfolioSummary,
  SnapshotDebtItem,
  SnapshotDiffItem,
  SnapshotDiffResult,
  SnapshotHoldingItem,
  SnapshotIncomeItem,
} from '../types/finance';
import {
  addMonths,
  diffMonths,
  getCurrentMonthKey,
  getIncomeMonthSnapshot,
  getMonthlyIncomeSummary,
  getMonthlySummary,
  getOtherMonthsPendingIncome,
} from './installmentMath';

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function getIstanbulTodayDateKey(date = new Date()): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Istanbul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const parts = formatter.formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to local date
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatSnapshotDateLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const months = [
    'Oca',
    'Şub',
    'Mar',
    'Nis',
    'May',
    'Haz',
    'Tem',
    'Ağu',
    'Eyl',
    'Eki',
    'Kas',
    'Ara',
  ];
  if (!y || !m || !d) return dateKey;
  return `${d} ${months[(m - 1) % 12]} ${y}`;
}

function computeItemRemainingDebt(item: PaymentItem, selectedMonth: string): number {
  if (item.isArchived) return 0;
  if (item.type === 'one_time') {
    const isPaid = item.paidMonths.includes(item.startMonth) || item.paidMonths.length > 0;
    if (isPaid) return 0;
    const amt =
      item.monthlyAmounts && item.startMonth in item.monthlyAmounts
        ? item.monthlyAmounts[item.startMonth] ?? 0
        : item.monthlyAmount || item.totalAmount;
    return round2(amt);
  }
  if (item.type === 'installment') {
    if (item.monthlyAmounts && Object.keys(item.monthlyAmounts).length > 0) {
      let rem = 0;
      for (const [mk, amt] of Object.entries(item.monthlyAmounts)) {
        if (!item.paidMonths.includes(mk)) rem += amt;
      }
      return round2(rem);
    }
    const count = Math.max(1, item.totalInstallments);
    let rem = 0;
    for (let i = 0; i < count; i += 1) {
      const mk = addMonths(item.startMonth, i);
      if (!item.paidMonths.includes(mk)) rem += item.monthlyAmount;
    }
    return round2(rem);
  }
  if (item.type === 'recurring') {
    if (item.paidMonths.includes(selectedMonth)) return 0;
    if (diffMonths(item.startMonth, selectedMonth) < 0) return 0;
    if (item.monthlyAmounts && selectedMonth in item.monthlyAmounts) {
      return round2(item.monthlyAmounts[selectedMonth] ?? 0);
    }
    return round2(item.monthlyAmount);
  }
  return 0;
}

export function buildCurrentDailySnapshot(params: {
  selectedMonth?: string;
  items: PaymentItem[];
  incomes: IncomeItem[];
  portfolioHoldings: PortfolioHolding[];
  portfolioSummary: PortfolioSummary;
  monthlySummary?: MonthlySummary;
  monthlyIncomeSummary?: MonthlyIncomeSummary;
  exchangeRates: ExchangeRatesState;
  source?: 'manual' | 'cron';
}): DailyBalanceSnapshot {
  const {
    items,
    incomes,
    portfolioHoldings,
    portfolioSummary,
    exchangeRates,
    source = 'manual',
  } = params;

  // Always anchor daily snapshot to the real current month (independent of UI selectedMonth)
  const referenceMonth = getCurrentMonthKey();
  const currentMonthSummary = getMonthlySummary(items, referenceMonth);
  const currentMonthIncome = getMonthlyIncomeSummary(
    incomes,
    referenceMonth,
    currentMonthSummary,
    exchangeRates
  );

  const portfolioValue = Math.round(portfolioSummary.totalValue);
  // monthlyIncomeValue stores current cash balance (`mevcut_bakiye`)
  const monthlyIncomeValue = round2(
    currentMonthIncome.activeSnapshots
      .filter((s) => s.item.category === 'mevcut_bakiye')
      .reduce((sum, s) => sum + s.amountInTargetMonth, 0)
  );
  // pendingFutureIncome stores ALL unreceived incomes/receivables (current month + other months)
  const pendingCurrentMonth = currentMonthIncome.activeSnapshots
    .filter((s) => s.item.category !== 'mevcut_bakiye' && !s.isReceivedInTargetMonth)
    .reduce((sum, s) => sum + s.amountInTargetMonth, 0);
  const pendingOtherMonths = getOtherMonthsPendingIncome(
    incomes,
    referenceMonth,
    exchangeRates
  );
  const pendingFutureIncome = round2(pendingCurrentMonth + pendingOtherMonths.total);
  const totalAssetsAndIncome = round2(portfolioValue + monthlyIncomeValue + pendingFutureIncome);

  const remainingDebt = round2(currentMonthSummary.overallRemainingInstallmentDebt);
  const unpaidRecurringThisMonth = round2(
    currentMonthSummary.activeSnapshots
      .filter((s) => s.item.type === 'recurring' && !s.isPaidInTargetMonth)
      .reduce((sum, s) => sum + s.amountInTargetMonth, 0)
  );
  const totalAllDebts = round2(remainingDebt + unpaidRecurringThisMonth);
  const overallNet = round2(totalAssetsAndIncome - totalAllDebts);

  const debts: SnapshotDebtItem[] = [];
  for (const item of items) {
    const rem = computeItemRemainingDebt(item, referenceMonth);
    if (rem > 0) {
      debts.push({
        id: item.id,
        title: item.title,
        cardName: item.cardName,
        type: item.type,
        isLoan: Boolean(item.isLoan),
        remaining: rem,
        paidCount: item.paidMonths.length,
        totalInstallments: item.totalInstallments,
      });
    }
  }

  const incomeDetails: SnapshotIncomeItem[] = [];
  for (const inc of incomes) {
    const cur = getIncomeMonthSnapshot(inc, referenceMonth, exchangeRates);
    const otherPending = getOtherMonthsPendingIncome([inc], referenceMonth, exchangeRates).total;
    const isCash = inc.category === 'mevcut_bakiye';
    const curCashAmt = isCash && cur.isActiveInTargetMonth ? cur.amountInTargetMonth : 0;
    const curPendingAmt =
      !isCash && cur.isActiveInTargetMonth && !cur.isReceivedInTargetMonth
        ? cur.amountInTargetMonth
        : 0;
    const totalPendingForItem = round2(curPendingAmt + otherPending);

    if (curCashAmt > 0 || totalPendingForItem > 0) {
      incomeDetails.push({
        id: inc.id,
        title: inc.title,
        category: inc.category,
        frequency: inc.frequency,
        amountTry: round2(curCashAmt),
        pendingFutureTry: totalPendingForItem,
        isReceived: isCash,
      });
    }
  }

  const holdings: SnapshotHoldingItem[] = portfolioHoldings.map((h) => ({
    id: h.id,
    code: h.code,
    name: h.name,
    assetType: h.assetType,
    quantity: h.quantity,
    unitPrice: h.unitPrice,
    totalValue: round2(h.quantity * h.unitPrice),
  }));

  return {
    snapshotDate: getIstanbulTodayDateKey(),
    takenAt: new Date().toISOString(),
    source,
    monthKey: referenceMonth,
    overallNet,
    totalAssetsAndIncome,
    portfolioValue,
    monthlyIncomeValue,
    pendingFutureIncome,
    totalAllDebts,
    remainingDebt,
    unpaidRecurringThisMonth,
    details: {
      debts,
      incomes: incomeDetails,
      holdings,
    },
  };
}

export function compareDailySnapshots(
  older: DailyBalanceSnapshot,
  newer: DailyBalanceSnapshot
): SnapshotDiffResult {
  const netDelta = round2(newer.overallNet - older.overallNet);
  const portfolioDelta = round2(newer.portfolioValue - older.portfolioValue);
  const incomeDelta = round2(
    newer.monthlyIncomeValue +
      newer.pendingFutureIncome -
      (older.monthlyIncomeValue + older.pendingFutureIncome)
  );
  const debtDelta = round2(newer.totalAllDebts - older.totalAllDebts);

  // 1. Debt changes
  const debtChanges: SnapshotDiffItem[] = [];
  const oldDebts = new Map((older.details?.debts ?? []).map((d) => [d.id, d]));
  const newDebts = new Map((newer.details?.debts ?? []).map((d) => [d.id, d]));

  for (const [id, nd] of newDebts.entries()) {
    const od = oldDebts.get(id);
    const kindLabel = nd.isLoan
      ? 'Kredi'
      : nd.type === 'one_time'
        ? 'Tekil Ödeme'
        : nd.type === 'recurring'
          ? 'Sabit Ödeme'
          : 'Taksit';
    if (!od) {
      debtChanges.push({
        id,
        title: nd.title,
        subtitle: `${nd.cardName} • Yeni ${kindLabel}`,
        changeKind: 'added',
        netImpact: -round2(nd.remaining),
        amountDelta: round2(nd.remaining),
      });
    } else {
      const diff = round2(nd.remaining - od.remaining);
      if (Math.abs(diff) >= 0.01) {
        const isPaidProgress = diff < 0 && nd.paidCount > od.paidCount;
        debtChanges.push({
          id,
          title: nd.title,
          subtitle: isPaidProgress
            ? `${nd.cardName} • Taksit ödendi (${od.paidCount} → ${nd.paidCount})`
            : `${nd.cardName} • ${kindLabel} tutarı güncellendi`,
          changeKind: isPaidProgress ? 'paid' : 'updated',
          netImpact: -diff,
          amountDelta: diff,
        });
      }
    }
  }
  for (const [id, od] of oldDebts.entries()) {
    if (!newDebts.has(id)) {
      debtChanges.push({
        id,
        title: od.title,
        subtitle: `${od.cardName} • Borç kapandı / silindi`,
        changeKind: 'removed',
        netImpact: round2(od.remaining),
        amountDelta: -round2(od.remaining),
      });
    }
  }
  debtChanges.sort((a, b) => Math.abs(b.netImpact) - Math.abs(a.netImpact));

  // 2. Income changes
  const incomeChanges: SnapshotDiffItem[] = [];
  const oldIncomes = new Map((older.details?.incomes ?? []).map((i) => [i.id, i]));
  const newIncomes = new Map((newer.details?.incomes ?? []).map((i) => [i.id, i]));

  for (const [id, ni] of newIncomes.entries()) {
    const oi = oldIncomes.get(id);
    const nTotal = round2(ni.amountTry + ni.pendingFutureTry);
    if (!oi) {
      incomeChanges.push({
        id,
        title: ni.title,
        subtitle: ni.pendingFutureTry > 0 ? 'Yeni gelecek / bekleyen gelir' : 'Yeni gelir eklendi',
        changeKind: 'added',
        netImpact: nTotal,
        amountDelta: nTotal,
      });
    } else {
      const oTotal = round2(oi.amountTry + oi.pendingFutureTry);
      const diff = round2(nTotal - oTotal);
      if (Math.abs(diff) >= 0.01) {
        incomeChanges.push({
          id,
          title: ni.title,
          subtitle: diff > 0 ? 'Gelir / kur artışı' : 'Gelir azaldı veya harcandı',
          changeKind: 'updated',
          netImpact: diff,
          amountDelta: diff,
        });
      }
    }
  }
  for (const [id, oi] of oldIncomes.entries()) {
    if (!newIncomes.has(id)) {
      const oTotal = round2(oi.amountTry + oi.pendingFutureTry);
      incomeChanges.push({
        id,
        title: oi.title,
        subtitle: 'Gelir kaldırıldı / kapandı',
        changeKind: 'removed',
        netImpact: -oTotal,
        amountDelta: -oTotal,
      });
    }
  }
  incomeChanges.sort((a, b) => Math.abs(b.netImpact) - Math.abs(a.netImpact));

  // 3. Portfolio holding changes
  const holdingChanges: SnapshotDiffItem[] = [];
  const oldHoldings = new Map((older.details?.holdings ?? []).map((h) => [h.id, h]));
  const newHoldings = new Map((newer.details?.holdings ?? []).map((h) => [h.id, h]));

  for (const [id, nh] of newHoldings.entries()) {
    const oh = oldHoldings.get(id);
    if (!oh) {
      holdingChanges.push({
        id,
        title: `${nh.code} • ${nh.name}`,
        subtitle: `Yeni varlık (${nh.quantity} adet)`,
        changeKind: 'added',
        netImpact: round2(nh.totalValue),
        amountDelta: round2(nh.totalValue),
      });
    } else {
      const diff = round2(nh.totalValue - oh.totalValue);
      if (Math.abs(diff) >= 1) {
        const qtyChanged = Math.abs(nh.quantity - oh.quantity) > 0.0001;
        holdingChanges.push({
          id,
          title: `${nh.code} • ${nh.name}`,
          subtitle: qtyChanged
            ? `Adet değişti (${oh.quantity} → ${nh.quantity}) & fiyat etkisi`
            : diff > 0
              ? 'Fiyat yükselişi'
              : 'Fiyat düşüşü',
          changeKind: 'updated',
          netImpact: diff,
          amountDelta: diff,
        });
      }
    }
  }
  for (const [id, oh] of oldHoldings.entries()) {
    if (!newHoldings.has(id)) {
      holdingChanges.push({
        id,
        title: `${oh.code} • ${oh.name}`,
        subtitle: 'Portföyden çıkarıldı / satıldı',
        changeKind: 'removed',
        netImpact: -round2(oh.totalValue),
        amountDelta: -round2(oh.totalValue),
      });
    }
  }
  holdingChanges.sort((a, b) => Math.abs(b.netImpact) - Math.abs(a.netImpact));

  return {
    olderDate: older.snapshotDate,
    newerDate: newer.snapshotDate,
    netDelta,
    portfolioDelta,
    incomeDelta,
    debtDelta,
    debtChanges,
    incomeChanges,
    holdingChanges,
  };
}
