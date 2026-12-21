import {
  CardBreakdown,
  ExchangeRatesState,
  IncomeItem,
  IncomeMonthSnapshot,
  ItemMonthSnapshot,
  MonthlyIncomeSummary,
  MonthlySummary,
  MonthProjectionPoint,
  PaymentFilterType,
  PaymentItem,
  SubPaymentEntry,
} from '../types/finance';
import {
  convertIncomeAmountToTry,
  DEFAULT_EXCHANGE_RATES,
  getEffectiveCurrencyRate,
} from './exchangeRates';

const TURKISH_MONTHS = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

const TURKISH_MONTHS_SHORT = [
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

export function getCurrentMonthKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function parseMonthKey(monthKey: string): { year: number; month: number } {
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const month = Math.min(12, Math.max(1, Number(mStr) || 1));
  return { year, month };
}

export function addMonths(monthKey: string, delta: number): string {
  const { year, month } = parseMonthKey(monthKey);
  const totalMonths = year * 12 + (month - 1) + delta;
  const newYear = Math.floor(totalMonths / 12);
  const newMonthIndex = ((totalMonths % 12) + 12) % 12;
  return `${newYear}-${String(newMonthIndex + 1).padStart(2, '0')}`;
}

export function diffMonths(startMonth: string, targetMonth: string): number {
  const start = parseMonthKey(startMonth);
  const target = parseMonthKey(targetMonth);
  return (target.year - start.year) * 12 + (target.month - start.month);
}

export function formatMonthLabel(monthKey: string, short = false): string {
  const { year, month } = parseMonthKey(monthKey);
  if (short) {
    return `${TURKISH_MONTHS_SHORT[month - 1]} ${String(year).slice(-2)}`;
  }
  return `${TURKISH_MONTHS[month - 1]} ${year}`;
}

export function formatCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const isNegative = safe < 0;
  const abs = Math.abs(safe);
  const rounded = Math.round(abs * 100) / 100;
  const hasDecimals = Math.abs(rounded - Math.round(rounded)) > 0.001;

  const fixed = hasDecimals ? rounded.toFixed(2) : Math.round(rounded).toString();
  const [intPart, decPart] = fixed.split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  const sign = isNegative ? '-' : '';
  return decPart ? `${sign}${formattedInt},${decPart} ₺` : `${sign}${formattedInt} ₺`;
}

export function getCardDueMonthShift(
  item: Pick<PaymentItem, 'isLoan' | 'statementDay' | 'dueDay'>
): number {
  if (
    !item.isLoan &&
    typeof item.statementDay === 'number' &&
    item.statementDay >= 1 &&
    item.statementDay <= 31 &&
    item.dueDay < item.statementDay
  ) {
    return 1;
  }
  return 0;
}

export function getItemMonthSnapshot(item: PaymentItem, targetMonth: string): ItemMonthSnapshot {
  const shift = getCardDueMonthShift(item);
  const effectiveMonth = shift > 0 ? addMonths(targetMonth, -shift) : targetMonth;
  const isPaidInTargetMonth = item.paidMonths.includes(effectiveMonth);

  if (item.monthlyAmounts !== undefined) {
    const scheduleMonths = Object.keys(item.monthlyAmounts)
      .filter((m) => (item.monthlyAmounts?.[m] ?? 0) > 0)
      .sort();

    if (scheduleMonths.length === 0) {
      return {
        item,
        targetMonth,
        isActiveInTargetMonth: false,
        amountInTargetMonth: 0,
        installmentIndex: 0,
        isPaidInTargetMonth: false,
        totalPaidInstallments: 0,
        remainingInstallments: 0,
        remainingDebt: 0,
        endMonth: null,
        progressPercent: 0,
        isCompleted: true,
      };
    }

    const amountInTargetMonth = item.monthlyAmounts[effectiveMonth] ?? 0;
    const isActiveInTargetMonth = amountInTargetMonth > 0;
    const idx = scheduleMonths.indexOf(effectiveMonth);

    const paidScheduleMonths = scheduleMonths.filter((m) => item.paidMonths.includes(m));
    const priorPaidMonths = item.paidMonths.filter((m) => !scheduleMonths.includes(m));
    const totalPaidInstallments = paidScheduleMonths.length + priorPaidMonths.length;
    const installmentIndex = idx >= 0 ? idx + 1 + priorPaidMonths.length : 0;

    const unpaidScheduleMonths = scheduleMonths.filter((m) => !item.paidMonths.includes(m));
    const remainingInstallments = unpaidScheduleMonths.length;
    const remainingDebt = unpaidScheduleMonths.reduce(
      (sum, m) => sum + (item.monthlyAmounts?.[m] ?? 0),
      0
    );
    const totalScheduleAmount = scheduleMonths.reduce(
      (sum, m) => sum + (item.monthlyAmounts?.[m] ?? 0),
      0
    );
    const paidScheduleAmount = paidScheduleMonths.reduce(
      (sum, m) => sum + (item.monthlyAmounts?.[m] ?? 0),
      0
    );
    const endMonth = addMonths(scheduleMonths[scheduleMonths.length - 1], shift);
    const effectiveTotal = Math.max(
      item.totalInstallments,
      scheduleMonths.length + priorPaidMonths.length
    );
    const progressPercent =
      priorPaidMonths.length > 0
        ? Math.min(100, Math.round((totalPaidInstallments / Math.max(1, effectiveTotal)) * 100))
        : totalScheduleAmount > 0
          ? Math.min(100, Math.round((paidScheduleAmount / totalScheduleAmount) * 100))
          : 0;

    return {
      item,
      targetMonth,
      isActiveInTargetMonth,
      amountInTargetMonth,
      installmentIndex,
      isPaidInTargetMonth,
      totalPaidInstallments,
      remainingInstallments,
      remainingDebt,
      endMonth,
      progressPercent,
      isCompleted: remainingInstallments === 0,
    };
  }

  const delta = diffMonths(item.startMonth, effectiveMonth);

  if (item.type === 'installment') {
    const totalCount = Math.max(1, item.totalInstallments);
    const installmentIndex = delta + 1;
    const isActiveInTargetMonth = installmentIndex >= 1 && installmentIndex <= totalCount;
    const totalPaidInstallments = item.paidMonths.length;
    const remainingInstallments = Math.max(0, totalCount - totalPaidInstallments);
    const remainingDebt = Math.max(0, remainingInstallments * item.monthlyAmount);
    const endMonth = addMonths(addMonths(item.startMonth, totalCount - 1), shift);
    const progressPercent = Math.min(100, Math.round((totalPaidInstallments / totalCount) * 100));

    return {
      item,
      targetMonth,
      isActiveInTargetMonth,
      amountInTargetMonth: isActiveInTargetMonth ? item.monthlyAmount : 0,
      installmentIndex,
      isPaidInTargetMonth,
      totalPaidInstallments,
      remainingInstallments,
      remainingDebt,
      endMonth,
      progressPercent,
      isCompleted: totalPaidInstallments >= totalCount,
    };
  }

  if (item.type === 'recurring') {
    const isActiveInTargetMonth = delta >= 0;
    return {
      item,
      targetMonth,
      isActiveInTargetMonth,
      amountInTargetMonth: isActiveInTargetMonth ? item.monthlyAmount : 0,
      installmentIndex: 1,
      isPaidInTargetMonth,
      totalPaidInstallments: item.paidMonths.length,
      remainingInstallments: 0,
      remainingDebt: 0,
      endMonth: null,
      progressPercent: isPaidInTargetMonth ? 100 : 0,
      isCompleted: false,
    };
  }

  // one_time
  const isActiveInTargetMonth = item.startMonth === effectiveMonth;
  const isOneTimeCompleted =
    item.paidMonths.includes(item.startMonth) || item.paidMonths.length > 0;
  return {
    item,
    targetMonth,
    isActiveInTargetMonth,
    amountInTargetMonth: isActiveInTargetMonth ? item.monthlyAmount : 0,
    installmentIndex: 1,
    isPaidInTargetMonth,
    totalPaidInstallments: isOneTimeCompleted ? 1 : 0,
    remainingInstallments: isOneTimeCompleted ? 0 : 1,
    remainingDebt: isOneTimeCompleted ? 0 : item.monthlyAmount,
    endMonth: addMonths(item.startMonth, shift),
    progressPercent: isOneTimeCompleted ? 100 : 0,
    isCompleted: isOneTimeCompleted,
  };
}

export function isItemFinishedBeforeMonth(item: PaymentItem, targetMonth: string): boolean {
  if (item.type === 'recurring') return false;
  const snap = getItemMonthSnapshot(item, targetMonth);
  if (snap.isActiveInTargetMonth) return false;
  if (snap.endMonth && diffMonths(snap.endMonth, targetMonth) > 0) return true;
  if (item.isLoan && !snap.endMonth) return true;
  return false;
}

export function getVisibleSubEntriesForMonth(
  item: PaymentItem,
  targetMonth: string
): SubPaymentEntry[] {
  if (!item.subEntries || item.subEntries.length === 0) return [];
  const shift = getCardDueMonthShift(item);
  const effectiveMonth = shift > 0 ? addMonths(targetMonth, -shift) : targetMonth;

  return item.subEntries.filter((sub) => {
    const activeMonths = Object.keys(sub.months ?? {})
      .filter((m) => (sub.months?.[m] ?? 0) > 0)
      .sort();
    const lastMonth =
      activeMonths.length > 0
        ? activeMonths[activeMonths.length - 1]
        : addMonths(sub.startMonth, Math.max(1, sub.totalInstallments) - 1);
    return diffMonths(lastMonth, effectiveMonth) <= 0;
  });
}

export function getMonthlySummary(items: PaymentItem[], targetMonth: string): MonthlySummary {
  const visibleItems = items.filter((i) => !i.isArchived);

  const activeSnapshots: ItemMonthSnapshot[] = [];
  let overallRemainingInstallmentDebt = 0;
  let activeInstallmentCount = 0;

  const typeCounts: Record<PaymentFilterType, number> = {
    all: 0,
    installment: 0,
    recurring: 0,
    one_time: 0,
  };

  for (const item of visibleItems) {
    const snap = getItemMonthSnapshot(item, targetMonth);

    if (
      (item.type === 'installment' || item.type === 'one_time') &&
      !snap.isCompleted &&
      snap.remainingDebt > 0
    ) {
      overallRemainingInstallmentDebt += snap.remainingDebt;
      activeInstallmentCount += 1;
    }

    if (snap.isActiveInTargetMonth) {
      activeSnapshots.push(snap);
      typeCounts.all += 1;
      typeCounts[item.type] += 1;
    }
  }

  // Sort: unpaid first sorted by dueDay ascending, then paid sorted by dueDay ascending
  activeSnapshots.sort((a, b) => {
    if (a.isPaidInTargetMonth !== b.isPaidInTargetMonth) {
      return a.isPaidInTargetMonth ? 1 : -1;
    }
    if (a.item.dueDay !== b.item.dueDay) {
      return a.item.dueDay - b.item.dueDay;
    }
    return b.amountInTargetMonth - a.amountInTargetMonth;
  });

  let totalDue = 0;
  let totalPaid = 0;
  let paidCount = 0;

  const cardMap = new Map<string, CardBreakdown>();

  for (const snap of activeSnapshots) {
    const amt = snap.amountInTargetMonth;
    totalDue += amt;
    if (snap.isPaidInTargetMonth) {
      totalPaid += amt;
      paidCount += 1;
    }

    const cardKey = snap.item.cardName.trim() || 'Diğer';
    const existing = cardMap.get(cardKey) ?? {
      cardName: cardKey,
      isLoan: snap.item.isLoan,
      statementDay: snap.item.statementDay,
      dueDay: snap.item.dueDay,
      totalAmount: 0,
      paidAmount: 0,
      remainingAmount: 0,
      count: 0,
    };

    existing.totalAmount += amt;
    if (snap.isPaidInTargetMonth) {
      existing.paidAmount += amt;
    } else {
      existing.remainingAmount += amt;
    }
    existing.count += 1;
    cardMap.set(cardKey, existing);
  }

  const isViewingCurrentMonth = targetMonth === getCurrentMonthKey();
  const cardBreakdown = Array.from(cardMap.values()).sort((a, b) => {
    const aPaid = a.remainingAmount <= 0;
    const bPaid = b.remainingAmount <= 0;
    if (aPaid !== bPaid) {
      return aPaid ? 1 : -1;
    }

    const aDue = resolveEffectiveDueDate(a.dueDay ?? 15, targetMonth, !a.isLoan);
    const bDue = resolveEffectiveDueDate(b.dueDay ?? 15, targetMonth, !b.isLoan);
    const dueDiff = isViewingCurrentMonth
      ? aDue.daysUntil - bDue.daysUntil
      : aDue.effectiveUtcMs - bDue.effectiveUtcMs;
    if (dueDiff !== 0) {
      return dueDiff;
    }

    return b.totalAmount - a.totalAmount;
  });

  const remainingToPay = Math.max(0, totalDue - totalPaid);
  const completionPercent = totalDue > 0 ? Math.min(100, Math.round((totalPaid / totalDue) * 100)) : 0;

  return {
    monthKey: targetMonth,
    activeSnapshots,
    totalDue,
    totalPaid,
    remainingToPay,
    activeCount: activeSnapshots.length,
    paidCount,
    unpaidCount: activeSnapshots.length - paidCount,
    completionPercent,
    overallRemainingInstallmentDebt,
    activeInstallmentCount,
    cardBreakdown,
    typeCounts,
  };
}

export function getMonthProjection(
  items: PaymentItem[],
  baseMonth: string,
  monthCount = 10
): MonthProjectionPoint[] {
  const visibleItems = items.filter((i) => !i.isArchived);
  const points: MonthProjectionPoint[] = [];

  for (let offset = 0; offset < monthCount; offset += 1) {
    const monthKey = addMonths(baseMonth, offset);
    let installmentAmount = 0;
    let otherAmount = 0;
    let activeCount = 0;

    for (const item of visibleItems) {
      const snap = getItemMonthSnapshot(item, monthKey);
      if (!snap.isActiveInTargetMonth) continue;
      activeCount += 1;
      if (item.type === 'installment') {
        installmentAmount += snap.amountInTargetMonth;
      } else {
        otherAmount += snap.amountInTargetMonth;
      }
    }

    points.push({
      monthKey,
      shortLabel: formatMonthLabel(monthKey, true),
      fullLabel: formatMonthLabel(monthKey, false),
      totalAmount: installmentAmount + otherAmount,
      installmentAmount,
      otherAmount,
      activeCount,
    });
  }

  return points;
}

export function getSixMonthProjection(
  items: PaymentItem[],
  baseMonth: string
): MonthProjectionPoint[] {
  return getMonthProjection(items, baseMonth, 6);
}

export function buildMonthlyAmountsMap(item: PaymentItem): Record<string, number> {
  if (item.monthlyAmounts !== undefined) {
    return { ...item.monthlyAmounts };
  }

  const map: Record<string, number> = {};
  if (item.monthlyAmount <= 0) {
    return map;
  }

  if (item.type === 'installment') {
    const count = Math.max(1, item.totalInstallments);
    for (let i = 0; i < count; i += 1) {
      map[addMonths(item.startMonth, i)] = item.monthlyAmount;
    }
    return map;
  }

  map[item.startMonth] = item.monthlyAmount;
  return map;
}

export function applyMonthlyScheduleUpdate(
  item: PaymentItem,
  rawSchedule: Record<string, number>,
  note?: string
): PaymentItem {
  const cleanSchedule: Record<string, number> = {};
  Object.keys(rawSchedule)
    .sort()
    .forEach((m) => {
      const rounded = Math.round((rawSchedule[m] ?? 0) * 100) / 100;
      if (rounded > 0) {
        cleanSchedule[m] = rounded;
      }
    });

  const activeMonths = Object.keys(cleanSchedule).sort();
  const totalAmount =
    Math.round(activeMonths.reduce((s, m) => s + cleanSchedule[m], 0) * 100) / 100;
  const firstActiveMonth = activeMonths[0];
  const paidMonths = item.paidMonths.filter(
    (m) => (cleanSchedule[m] ?? 0) > 0 || (firstActiveMonth ? diffMonths(m, firstActiveMonth) > 0 : false)
  );
  const priorPaidCount = firstActiveMonth
    ? paidMonths.filter((m) => diffMonths(m, firstActiveMonth) > 0).length
    : 0;
  const totalInstallments = Math.max(1, activeMonths.length + priorPaidCount);
  const startMonth = activeMonths[0] ?? item.startMonth;
  const monthlyAmount = activeMonths.length > 0 ? cleanSchedule[activeMonths[0]] : 0;
  const trimmedNote = note?.trim();
  const nextNotes = trimmedNote
    ? item.notes
      ? item.notes.includes(trimmedNote)
        ? item.notes
        : `${item.notes} • ${trimmedNote}`
      : trimmedNote
    : item.notes;

  return {
    ...item,
    type: 'installment',
    monthlyAmounts: cleanSchedule,
    totalInstallments,
    startMonth,
    totalAmount,
    monthlyAmount,
    paidMonths,
    notes: nextNotes,
    updatedAt: new Date().toISOString(),
  };
}

export function getDaysUntilDue(dueDay: number, targetMonth: string): number {
  const safeDue = Math.min(31, Math.max(1, Math.round(dueDay) || 1));
  if (targetMonth === getCurrentMonthKey()) {
    const now = new Date();
    const todayDay = now.getDate();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    if (safeDue >= todayDay) {
      return safeDue - todayDay;
    }
    return daysInMonth - todayDay + safeDue;
  }
  return safeDue;
}

export interface EffectiveDueDateInfo {
  originalDay: number;
  effectiveDay: number;
  effectiveUtcMs: number;
  wasShifted: boolean;
  originalWeekdayLabel: 'Cmt' | 'Paz' | '';
  formattedEffectiveShort: string;
  daysUntil: number;
}

function computeMonthDueUtc(
  year: number,
  month: number,
  rawDueDay: number,
  shiftWeekendToMonday: boolean
): {
  originalDay: number;
  effectiveDate: Date;
  wasShifted: boolean;
  originalWeekdayLabel: 'Cmt' | 'Paz' | '';
} {
  const safeDue = Math.min(31, Math.max(1, Math.round(rawDueDay) || 1));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const originalDay = Math.min(daysInMonth, safeDue);
  const origDate = new Date(Date.UTC(year, month - 1, originalDay));
  const dow = origDate.getUTCDay();

  let shiftDays = 0;
  let originalWeekdayLabel: 'Cmt' | 'Paz' | '' = '';
  if (shiftWeekendToMonday) {
    if (dow === 6) {
      shiftDays = 2;
      originalWeekdayLabel = 'Cmt';
    } else if (dow === 0) {
      shiftDays = 1;
      originalWeekdayLabel = 'Paz';
    }
  }

  const effectiveDate = new Date(origDate.getTime() + shiftDays * 86400000);
  return {
    originalDay,
    effectiveDate,
    wasShifted: shiftDays > 0,
    originalWeekdayLabel,
  };
}

/**
 * Resolves the due date for a target month, optionally postponing Saturday/Sunday
 * due dates to the first Monday for display/sorting without mutating stored settings.
 */
export function resolveEffectiveDueDate(
  dueDay: number,
  targetMonth: string,
  shiftWeekendToMonday: boolean,
  referenceDate = new Date()
): EffectiveDueDateInfo {
  const { year, month } = parseMonthKey(targetMonth);
  const current = computeMonthDueUtc(year, month, dueDay, shiftWeekendToMonday);
  const effectiveUtcMs = current.effectiveDate.getTime();
  const effectiveDay = current.effectiveDate.getUTCDate();
  const formattedEffectiveShort = `${effectiveDay} ${
    TURKISH_MONTHS_SHORT[current.effectiveDate.getUTCMonth()]
  }`;

  let daysUntil = effectiveDay;
  if (targetMonth === getCurrentMonthKey()) {
    const todayUtc = Date.UTC(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate()
    );
    if (effectiveUtcMs >= todayUtc) {
      daysUntil = Math.round((effectiveUtcMs - todayUtc) / 86400000);
    } else {
      const nextMonth = parseMonthKey(addMonths(targetMonth, 1));
      const nextInfo = computeMonthDueUtc(
        nextMonth.year,
        nextMonth.month,
        dueDay,
        shiftWeekendToMonday
      );
      daysUntil = Math.max(
        0,
        Math.round((nextInfo.effectiveDate.getTime() - todayUtc) / 86400000)
      );
    }
  }

  return {
    originalDay: current.originalDay,
    effectiveDay,
    effectiveUtcMs,
    wasShifted: current.wasShifted,
    originalWeekdayLabel: current.originalWeekdayLabel,
    formattedEffectiveShort,
    daysUntil,
  };
}

export interface StatementRecencyInfo {
  daysAgo: number;
  nextStatementDaysLeft: number;
}

function makeClampedDayUtc(year: number, monthIndex: number, targetDay: number): number {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const clampedDay = Math.min(daysInMonth, Math.max(1, targetDay));
  return Date.UTC(year, monthIndex, clampedDay);
}

/**
 * Returns how many days ago the card's last statement closed and
 * how many days remain until its next statement cut-off.
 */
/**
 * Formats a Turkish day-of-month with proper vowel harmony suffix:
 * e.g. 1 -> "1'i", 2 -> "2'si", 3 -> "3'ü", 4 -> "4'ü", 6 -> "6'sı", 9 -> "9'u", 30 -> "30'u".
 */
export function formatDayOfMonthTr(day: number): string {
  const safeDay = Math.min(31, Math.max(1, Math.round(day) || 1));
  if (safeDay === 10 || safeDay === 30) return `${safeDay}'u`;
  if (safeDay === 20) return `${safeDay}'si`;
  const ones = safeDay % 10;
  switch (ones) {
    case 1:
    case 5:
    case 8:
      return `${safeDay}'i`;
    case 2:
    case 7:
      return `${safeDay}'si`;
    case 3:
    case 4:
      return `${safeDay}'ü`;
    case 6:
      return `${safeDay}'sı`;
    case 9:
      return `${safeDay}'u`;
    default:
      return `${safeDay}'i`;
  }
}

/**
 * Shifts all stored month keys (`startMonth`, `monthlyAmounts`, `paidMonths`,
 * `subEntries[].months`) by `deltaMonths` when a card's `getCardDueMonthShift`
 * changes (e.g. cutoff moved from 30/due 9 [shift=1] to 3/due 13 [shift=0]),
 * preventing existing due months from jumping by a month.
 */
export function shiftPaymentItemMonthKeys(
  item: PaymentItem,
  deltaMonths: number
): PaymentItem {
  if (!deltaMonths) return item;

  const nextStartMonth = addMonths(item.startMonth, deltaMonths);

  let nextMonthlyAmounts: Record<string, number> | undefined = item.monthlyAmounts;
  if (item.monthlyAmounts) {
    const shifted: Record<string, number> = {};
    for (const [mk, val] of Object.entries(item.monthlyAmounts)) {
      const targetMk = addMonths(mk, deltaMonths);
      shifted[targetMk] = (shifted[targetMk] ?? 0) + val;
    }
    nextMonthlyAmounts = shifted;
  }

  const nextPaidMonths = Array.from(
    new Set(item.paidMonths.map((mk) => addMonths(mk, deltaMonths)))
  );

  const nextSubEntries = item.subEntries?.map((sub) => {
    let shiftedMonths: Record<string, number> | undefined = sub.months;
    if (sub.months) {
      const m: Record<string, number> = {};
      for (const [mk, val] of Object.entries(sub.months)) {
        const targetMk = addMonths(mk, deltaMonths);
        m[targetMk] = (m[targetMk] ?? 0) + val;
      }
      shiftedMonths = m;
    }
    return {
      ...sub,
      startMonth: sub.startMonth ? addMonths(sub.startMonth, deltaMonths) : sub.startMonth,
      months: shiftedMonths,
    };
  });

  return {
    ...item,
    startMonth: nextStartMonth,
    monthlyAmounts: nextMonthlyAmounts,
    paidMonths: nextPaidMonths,
    subEntries: nextSubEntries,
  };
}

export function getStatementRecency(
  statementDay: number,
  referenceDate = new Date()
): StatementRecencyInfo {
  const safeDay = Math.min(31, Math.max(1, Math.round(statementDay) || 1));
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();
  const day = referenceDate.getDate();
  const todayUtc = Date.UTC(year, month, day);

  const thisMonthStmtUtc = makeClampedDayUtc(year, month, safeDay);
  const lastStmtUtc =
    thisMonthStmtUtc < todayUtc
      ? thisMonthStmtUtc
      : makeClampedDayUtc(year, month - 1, safeDay);
  const nextStmtUtc =
    thisMonthStmtUtc < todayUtc
      ? makeClampedDayUtc(year, month + 1, safeDay)
      : thisMonthStmtUtc;

  const msPerDay = 86400000;
  return {
    daysAgo: Math.max(0, Math.round((todayUtc - lastStmtUtc) / msPerDay)),
    nextStatementDaysLeft: Math.max(0, Math.round((nextStmtUtc - todayUtc) / msPerDay)),
  };
}

export function generateId(): string {
  return `pay_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function generateIncomeId(): string {
  return `inc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getIncomeMonthSnapshot(
  item: IncomeItem,
  targetMonth: string,
  rates: ExchangeRatesState = DEFAULT_EXCHANGE_RATES
): IncomeMonthSnapshot {
  let originalAmountInTargetMonth = 0;
  let isActiveInTargetMonth = false;

  if (item.monthlyAmounts && targetMonth in item.monthlyAmounts) {
    originalAmountInTargetMonth = item.monthlyAmounts[targetMonth] ?? 0;
    isActiveInTargetMonth = originalAmountInTargetMonth > 0;
  } else if (item.category === 'mevcut_bakiye') {
    const diff = diffMonths(item.startMonth, targetMonth);
    const beforeEnd = !item.endMonth || diffMonths(targetMonth, item.endMonth) >= 0;
    isActiveInTargetMonth = diff >= 0 && beforeEnd && item.amount > 0;
    originalAmountInTargetMonth = isActiveInTargetMonth ? item.amount : 0;
  } else if (item.frequency === 'one_time') {
    isActiveInTargetMonth = targetMonth === item.startMonth;
    originalAmountInTargetMonth = isActiveInTargetMonth ? item.amount : 0;
  } else {
    const diff = diffMonths(item.startMonth, targetMonth);
    const beforeEnd = !item.endMonth || diffMonths(targetMonth, item.endMonth) >= 0;
    isActiveInTargetMonth = diff >= 0 && beforeEnd;
    originalAmountInTargetMonth = isActiveInTargetMonth ? item.amount : 0;
  }

  const currency = item.currency ?? 'TRY';
  const effectiveRateUsed = getEffectiveCurrencyRate(currency, rates);
  const amountInTargetMonth = isActiveInTargetMonth
    ? convertIncomeAmountToTry(originalAmountInTargetMonth, currency, rates)
    : 0;

  const isReceivedInTargetMonth =
    isActiveInTargetMonth &&
    (item.category === 'mevcut_bakiye' || item.receivedMonths.includes(targetMonth));

  return {
    item,
    targetMonth,
    isActiveInTargetMonth,
    currency,
    originalAmountInTargetMonth,
    amountInTargetMonth,
    effectiveRateUsed,
    isReceivedInTargetMonth,
  };
}

export function getMonthlyIncomeSummary(
  incomes: IncomeItem[],
  monthKey: string,
  expenseSummary: MonthlySummary,
  rates: ExchangeRatesState = DEFAULT_EXCHANGE_RATES
): MonthlyIncomeSummary {
  const activeSnapshots: IncomeMonthSnapshot[] = [];
  let totalIncome = 0;
  let receivedIncome = 0;
  let receivedCount = 0;

  for (const item of incomes) {
    const snap = getIncomeMonthSnapshot(item, monthKey, rates);
    if (snap.isActiveInTargetMonth && snap.amountInTargetMonth > 0) {
      activeSnapshots.push(snap);
      totalIncome += snap.amountInTargetMonth;
      if (snap.isReceivedInTargetMonth) {
        receivedIncome += snap.amountInTargetMonth;
        receivedCount += 1;
      }
    }
  }

  const pendingIncome = Math.max(0, totalIncome - receivedIncome);
  const activeCount = activeSnapshots.length;
  const pendingCount = activeCount - receivedCount;
  const totalExpenseDue = expenseSummary.totalDue;
  const netBalance = totalIncome - totalExpenseDue;
  const realCashOnHand = receivedIncome - expenseSummary.totalPaid;

  const expenseToIncomeRatio =
    totalIncome > 0
      ? Math.round((totalExpenseDue / totalIncome) * 100)
      : totalExpenseDue > 0
        ? 100
        : 0;

  const savingsRatePercent =
    totalIncome > 0 && netBalance > 0
      ? Math.round((netBalance / totalIncome) * 100)
      : 0;

  return {
    monthKey,
    activeSnapshots,
    totalIncome,
    receivedIncome,
    pendingIncome,
    activeCount,
    receivedCount,
    pendingCount,
    totalExpenseDue,
    netBalance,
    realCashOnHand,
    expenseToIncomeRatio,
    savingsRatePercent,
  };
}

/**
 * Sums unreceived bounded incomes (one-time or limited-duration/per-month scheduled)
 * across all months other than the currently selected month.
 */
export function getOtherMonthsPendingIncome(
  incomes: IncomeItem[],
  selectedMonth: string,
  rates: ExchangeRatesState = DEFAULT_EXCHANGE_RATES
): { total: number; count: number } {
  let total = 0;
  let count = 0;

  for (const item of incomes) {
    if (item.category === 'mevcut_bakiye') continue;

    const candidateMonths = new Set<string>();
    if (item.monthlyAmounts) {
      for (const monthKey of Object.keys(item.monthlyAmounts)) {
        candidateMonths.add(monthKey);
      }
    }

    if (item.frequency === 'one_time') {
      candidateMonths.add(item.startMonth);
    } else if (item.endMonth) {
      const span = diffMonths(item.startMonth, item.endMonth);
      if (span >= 0) {
        const cappedSpan = Math.min(240, span);
        for (let offset = 0; offset <= cappedSpan; offset += 1) {
          candidateMonths.add(addMonths(item.startMonth, offset));
        }
      }
    }

    for (const monthKey of candidateMonths) {
      if (monthKey === selectedMonth) continue;
      const snap = getIncomeMonthSnapshot(item, monthKey, rates);
      if (
        snap.isActiveInTargetMonth &&
        snap.amountInTargetMonth > 0 &&
        !snap.isReceivedInTargetMonth
      ) {
        total += snap.amountInTargetMonth;
        count += 1;
      }
    }
  }

  return {
    total: Math.round(total * 100) / 100,
    count,
  };
}
