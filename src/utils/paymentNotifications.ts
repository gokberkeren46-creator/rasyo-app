import {
  AndroidImportance,
  cancelAllScheduledNotificationsAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  SchedulableTriggerInputTypes,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';
import { Platform } from 'react-native';
import { CardAccount, PaymentItem, PortfolioHolding } from '../types/finance';
import {
  addMonths,
  formatCurrency,
  getCurrentMonthKey,
  getMonthlySummary,
  resolveEffectiveDueDate,
} from './installmentMath';
import { computePortfolioSummary, getHoldingDailyChangeTry } from './portfolioApi';

const PAYMENT_REMINDER_CHANNEL_ID = 'payment-reminders';
const MAX_HORIZON_DAYS = 45;
const MAX_PAYMENT_NOTIFICATIONS = 30;
const MAX_PORTFOLIO_WEEKDAYS = 10;
const TSI_OFFSET_MS = 3 * 3600000;
const TURKISH_MONTH_SHORT = [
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

let handlerConfigured = false;
let latestSyncToken = 0;

function ensureNotificationHandler(): void {
  if (handlerConfigured || Platform.OS === 'web') return;
  handlerConfigured = true;
  try {
    setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  } catch {
    // Ignore unsupported platform/runtime notification setup errors
  }
}

async function ensurePermissionAndChannel(): Promise<boolean> {
  const { status: existingStatus } = await getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== 'granted') {
    const { status } = await requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== 'granted') return false;

  if (Platform.OS === 'android') {
    await setNotificationChannelAsync(PAYMENT_REMINDER_CHANNEL_ID, {
      name: 'Ödeme & Portföy Hatırlatmaları',
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#0A84FF',
      sound: 'default',
    });
  }

  return true;
}

interface DueReminderEntry {
  cardName: string;
  isLoan: boolean;
  amount: number;
}

interface ScheduledReminderBucket {
  reminderDate: Date;
  dueDateLabel: string;
  dueDateIso: string;
  entries: Map<string, DueReminderEntry>;
}

function collectPaymentBuckets(
  items: PaymentItem[],
  cards: CardAccount[],
  now: Date
): ScheduledReminderBucket[] {
  const nowMs = now.getTime();
  const horizonMs = nowMs + MAX_HORIZON_DAYS * 86400000;

  const cardMetaByName = new Map<string, CardAccount>();
  for (const card of cards) {
    const key = card.name?.trim().toLowerCase();
    if (key) {
      cardMetaByName.set(key, card);
    }
  }

  const baseMonth = getCurrentMonthKey();
  const candidateMonths = [baseMonth, addMonths(baseMonth, 1), addMonths(baseMonth, 2)];
  const bucketsByReminderDay = new Map<string, ScheduledReminderBucket>();

  for (const monthKey of candidateMonths) {
    const summary = getMonthlySummary(items, monthKey);
    for (const breakdown of summary.cardBreakdown) {
      if (breakdown.remainingAmount <= 0.009) continue;

      const normKey = breakdown.cardName.trim().toLowerCase();
      const matchedCard = cardMetaByName.get(normKey);
      const dueDay = matchedCard?.dueDay ?? breakdown.dueDay;
      if (!dueDay || dueDay < 1 || dueDay > 31) continue;

      const isLoan = matchedCard ? matchedCard.isLoan : Boolean(breakdown.isLoan);
      const dueInfo = resolveEffectiveDueDate(dueDay, monthKey, !isLoan, now);
      const dueUtc = new Date(dueInfo.effectiveUtcMs);
      const dueYear = dueUtc.getUTCFullYear();
      const dueMonthIdx = dueUtc.getUTCMonth();
      const dueDayNum = dueUtc.getUTCDate();

      // Schedule for 23:00 local device time on the evening before the due date
      const reminderDate = new Date(dueYear, dueMonthIdx, dueDayNum - 1, 23, 0, 0, 0);
      const reminderMs = reminderDate.getTime();
      if (reminderMs <= nowMs || reminderMs > horizonMs) continue;

      const bucketKey = `${reminderDate.getFullYear()}-${String(
        reminderDate.getMonth() + 1
      ).padStart(2, '0')}-${String(reminderDate.getDate()).padStart(2, '0')}`;
      const dueDateIso = `${dueYear}-${String(dueMonthIdx + 1).padStart(2, '0')}-${String(
        dueDayNum
      ).padStart(2, '0')}`;
      const dueDateLabel = `${dueDayNum} ${TURKISH_MONTH_SHORT[dueMonthIdx]}`;

      let bucket = bucketsByReminderDay.get(bucketKey);
      if (!bucket) {
        bucket = {
          reminderDate,
          dueDateLabel,
          dueDateIso,
          entries: new Map<string, DueReminderEntry>(),
        };
        bucketsByReminderDay.set(bucketKey, bucket);
      }

      const existingEntry = bucket.entries.get(normKey);
      if (existingEntry) {
        existingEntry.amount += breakdown.remainingAmount;
      } else {
        bucket.entries.set(normKey, {
          cardName: breakdown.cardName,
          isLoan,
          amount: breakdown.remainingAmount,
        });
      }
    }
  }

  return Array.from(bucketsByReminderDay.values())
    .sort((a, b) => a.reminderDate.getTime() - b.reminderDate.getTime())
    .slice(0, MAX_PAYMENT_NOTIFICATIONS);
}

function buildPaymentNotificationCopy(bucket: ScheduledReminderBucket): {
  title: string;
  body: string;
} {
  const entries = Array.from(bucket.entries.values()).sort((a, b) => b.amount - a.amount);
  const totalAmount = entries.reduce((sum, item) => sum + item.amount, 0);

  return {
    title: `‼️ Yarın Ödeme: ${formatCurrency(totalAmount)}`,
    body: entries.map((item) => `${item.cardName}: ${formatCurrency(item.amount)}`).join('\n'),
  };
}

function formatSignedCurrency(amount: number): string {
  const sign = amount >= 0 ? '+' : '-';
  return `${sign}${formatCurrency(Math.abs(amount))}`;
}

function formatSignedPercent(percent: number): string {
  const sign = percent >= 0 ? '+' : '-';
  return `${sign}%${Math.abs(percent).toFixed(2).replace('.', ',')}`;
}

function buildTefasNotificationCopy(
  totalValue: number,
  dailyChange: number,
  dailyChangePercent: number,
  perFundRows: { code: string; delta: number }[]
): { title: string; body: string } {
  const arrow = dailyChange >= 0 ? '▲' : '▼';
  const pctFormatted = formatSignedPercent(dailyChangePercent);
  const changeFormatted = formatSignedCurrency(dailyChange);

  const sortedAsc = [...perFundRows].sort((a, b) => a.delta - b.delta);
  const body =
    sortedAsc.length > 0
      ? sortedAsc.map((row) => `${row.code}: ${formatSignedCurrency(row.delta)}`).join('\n')
      : `Fon portföyü günlük değişim: ${pctFormatted} (${changeFormatted})`;

  return {
    title: `${arrow} Fonlar: ${formatCurrency(totalValue)} • ${pctFormatted} (${changeFormatted})`,
    body,
  };
}

function buildBistNotificationCopy(
  totalValue: number,
  dailyChange: number,
  dailyChangePercent: number
): { title: string; body: string } {
  const arrow = dailyChange >= 0 ? '▲' : '▼';
  const pctFormatted = formatSignedPercent(dailyChangePercent);
  const changeFormatted = formatSignedCurrency(dailyChange);

  return {
    title: `${arrow} Hisseler: ${formatCurrency(totalValue)} • ${pctFormatted} (${changeFormatted})`,
    body: `Hisse portföyü günlük değişim: ${pctFormatted} (${changeFormatted})`,
  };
}

function aggregatePerFundChanges(tefasHoldings: PortfolioHolding[]): {
  code: string;
  delta: number;
}[] {
  const byCode = new Map<string, number>();
  for (const h of tefasHoldings) {
    const code = (h.code || h.name || 'FON').trim().toUpperCase();
    const delta = getHoldingDailyChangeTry(h);
    byCode.set(code, (byCode.get(code) ?? 0) + delta);
  }
  return Array.from(byCode.entries()).map(([code, delta]) => ({ code, delta }));
}

function getUpcomingTsi1105Weekdays(now: Date, limit: number): Date[] {
  const nowMs = now.getTime();
  const tsiNow = new Date(nowMs + TSI_OFFSET_MS);
  const baseYear = tsiNow.getUTCFullYear();
  const baseMonth = tsiNow.getUTCMonth();
  const baseDay = tsiNow.getUTCDate();

  const dates: Date[] = [];
  for (let offset = 0; offset < 30 && dates.length < limit; offset += 1) {
    // 11:05 TSİ (UTC+3) === 08:05 UTC (aligned right after the 11:00 TSİ TEFAS update window)
    const fireUtcMs = Date.UTC(baseYear, baseMonth, baseDay + offset, 8, 5, 0, 0);
    if (fireUtcMs <= nowMs) continue;

    const tsiDayCheck = new Date(fireUtcMs + TSI_OFFSET_MS);
    const dow = tsiDayCheck.getUTCDay();
    if (dow === 0 || dow === 6) continue;

    dates.push(new Date(fireUtcMs));
  }
  return dates;
}

/**
 * Schedules:
 * 1) 23:00 device-local reminders on the evening before any unpaid card/loan due date.
 * 2) Weekday 11:05 TSİ (08:05 UTC) daily summaries for TEFAS funds and BIST stocks (aligned after 11:00 TSİ TEFAS update).
 */
export async function syncPaymentReminderNotifications(
  items: PaymentItem[],
  cards: CardAccount[],
  portfolioHoldings: PortfolioHolding[] = []
): Promise<void> {
  if (Platform.OS === 'web') return;
  ensureNotificationHandler();

  const syncToken = ++latestSyncToken;

  try {
    const granted = await ensurePermissionAndChannel();
    if (syncToken !== latestSyncToken || !granted) return;

    await cancelAllScheduledNotificationsAsync();
    if (syncToken !== latestSyncToken) return;

    const now = new Date();
    const sortedBuckets = collectPaymentBuckets(items, cards, now);

    for (const bucket of sortedBuckets) {
      if (syncToken !== latestSyncToken) return;
      if (bucket.entries.size === 0) continue;

      const { title, body } = buildPaymentNotificationCopy(bucket);
      await scheduleNotificationAsync({
        content: {
          title,
          body,
          sound: true,
          data: {
            kind: 'payment_reminder',
            dueDate: bucket.dueDateIso,
            count: bucket.entries.size,
          },
        },
        trigger: {
          type: SchedulableTriggerInputTypes.DATE,
          date: bucket.reminderDate,
          ...(Platform.OS === 'android' ? { channelId: PAYMENT_REMINDER_CHANNEL_ID } : {}),
        },
      });
    }

    const tefasHoldings = portfolioHoldings.filter((h) => h.assetType === 'tefas');
    const bistHoldings = portfolioHoldings.filter((h) => h.assetType === 'bist');

    if (tefasHoldings.length > 0 || bistHoldings.length > 0) {
      const weekdaySlots = getUpcomingTsi1105Weekdays(now, MAX_PORTFOLIO_WEEKDAYS);
      const tefasSummary =
        tefasHoldings.length > 0 ? computePortfolioSummary(tefasHoldings, null) : null;
      const tefasPerFund = tefasHoldings.length > 0 ? aggregatePerFundChanges(tefasHoldings) : [];
      const bistSummary =
        bistHoldings.length > 0 ? computePortfolioSummary(bistHoldings, null) : null;

      for (const slotDate of weekdaySlots) {
        if (syncToken !== latestSyncToken) return;

        if (tefasSummary && tefasSummary.totalValue > 0) {
          const { title, body } = buildTefasNotificationCopy(
            tefasSummary.totalValue,
            tefasSummary.totalDailyChange,
            tefasSummary.totalDailyChangePercent,
            tefasPerFund
          );
          await scheduleNotificationAsync({
            content: {
              title,
              body,
              sound: true,
              data: { kind: 'portfolio_tefas' },
            },
            trigger: {
              type: SchedulableTriggerInputTypes.DATE,
              date: slotDate,
              ...(Platform.OS === 'android' ? { channelId: PAYMENT_REMINDER_CHANNEL_ID } : {}),
            },
          });
        }

        if (bistSummary && bistSummary.totalValue > 0) {
          const { title, body } = buildBistNotificationCopy(
            bistSummary.totalValue,
            bistSummary.totalDailyChange,
            bistSummary.totalDailyChangePercent
          );
          await scheduleNotificationAsync({
            content: {
              title,
              body,
              sound: true,
              data: { kind: 'portfolio_bist' },
            },
            trigger: {
              type: SchedulableTriggerInputTypes.DATE,
              date: slotDate,
              ...(Platform.OS === 'android' ? { channelId: PAYMENT_REMINDER_CHANNEL_ID } : {}),
            },
          });
        }
      }
    }
  } catch {
    // Non-fatal: notification permissions/OS restrictions must never break app flows
  }
}

/**
 * Triggers 3 immediate test notifications (‼️ payment, ▲/▼ TEFAS funds, ▲/▼ BIST stocks)
 * so the user can verify permissions and visual layout on iPhone, Android, or Tablet.
 */
export async function sendTestNotifications(
  items: PaymentItem[],
  cards: CardAccount[],
  portfolioHoldings: PortfolioHolding[] = []
): Promise<{ ok: boolean; msg: string }> {
  if (Platform.OS === 'web') {
    return {
      ok: false,
      msg: 'Bildirim testi yalnızca Android ve iOS mobil uygulamalarında çalışır (tarayıcıda desteklenmez).',
    };
  }

  ensureNotificationHandler();

  try {
    const granted = await ensurePermissionAndChannel();
    if (!granted) {
      return {
        ok: false,
        msg: 'Bildirim izni kapalı. Cihaz ayarlarından Hesap & Kitap bildirimlerine izin verip tekrar deneyin.',
      };
    }

    const now = new Date();
    const upcomingBuckets = collectPaymentBuckets(items, cards, now);
    const paymentCopy =
      upcomingBuckets.length > 0 && upcomingBuckets[0].entries.size > 0
        ? buildPaymentNotificationCopy(upcomingBuckets[0])
        : {
            title: `‼️ Yarın Ödeme: ${formatCurrency(27166.88)}`,
            body: `AxessTroy: ${formatCurrency(9300.88)}\nBabam Enpara: ${formatCurrency(17866)}`,
          };

    const tefasHoldings = portfolioHoldings.filter((h) => h.assetType === 'tefas');
    const tefasSummary =
      tefasHoldings.length > 0 ? computePortfolioSummary(tefasHoldings, null) : null;
    const tefasCopy =
      tefasSummary && tefasSummary.totalValue > 0
        ? buildTefasNotificationCopy(
            tefasSummary.totalValue,
            tefasSummary.totalDailyChange,
            tefasSummary.totalDailyChangePercent,
            aggregatePerFundChanges(tefasHoldings)
          )
        : buildTefasNotificationCopy(125000, 1812.5, 1.45, [
            { code: 'AFT', delta: -120 },
            { code: 'TTE', delta: 340 },
            { code: 'MAC', delta: 1592.5 },
          ]);

    const bistHoldings = portfolioHoldings.filter((h) => h.assetType === 'bist');
    const bistSummary =
      bistHoldings.length > 0 ? computePortfolioSummary(bistHoldings, null) : null;
    const bistCopy =
      bistSummary && bistSummary.totalValue > 0
        ? buildBistNotificationCopy(
            bistSummary.totalValue,
            bistSummary.totalDailyChange,
            bistSummary.totalDailyChangePercent
          )
        : buildBistNotificationCopy(85000, -1105, -1.28);

    const testPayloads = [paymentCopy, tefasCopy, bistCopy];

    for (let idx = 0; idx < testPayloads.length; idx += 1) {
      const payload = testPayloads[idx];
      await scheduleNotificationAsync({
        content: {
          title: payload.title,
          body: payload.body,
          sound: true,
          data: { kind: 'test_notification', order: idx + 1 },
        },
        trigger: {
          type: SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: idx + 1,
          repeats: false,
          ...(Platform.OS === 'android' ? { channelId: PAYMENT_REMINDER_CHANNEL_ID } : {}),
        },
      });
    }

    return {
      ok: true,
      msg: '3 deneme bildirimi (‼️ Ödeme, ▲/▼ Fonlar ve ▲/▼ Hisseler) gönderildi; 1-3 saniye içinde görünecektir.',
    };
  } catch (err) {
    return {
      ok: false,
      msg: `Bildirim gönderilemedi: ${err instanceof Error ? err.message : 'Bilinmeyen hata'}`,
    };
  }
}
