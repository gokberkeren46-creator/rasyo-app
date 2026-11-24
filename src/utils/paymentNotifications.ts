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
import { CardAccount, PaymentItem } from '../types/finance';
import {
  addMonths,
  formatCurrency,
  getCurrentMonthKey,
  getMonthlySummary,
  resolveEffectiveDueDate,
} from './installmentMath';

const PAYMENT_REMINDER_CHANNEL_ID = 'payment-reminders';
const MAX_HORIZON_DAYS = 45;
const MAX_SCHEDULED_NOTIFICATIONS = 30;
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

/**
 * Schedules local device notifications at 23:00 (device local timezone) on the evening
 * before any unpaid credit card or loan payment due date within the next 45 days.
 */
export async function syncPaymentReminderNotifications(
  items: PaymentItem[],
  cards: CardAccount[]
): Promise<void> {
  if (Platform.OS === 'web') return;
  ensureNotificationHandler();

  const syncToken = ++latestSyncToken;

  try {
    const { status: existingStatus } = await getPermissionsAsync();
    if (syncToken !== latestSyncToken) return;

    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const { status } = await requestPermissionsAsync();
      if (syncToken !== latestSyncToken) return;
      finalStatus = status;
    }
    if (finalStatus !== 'granted') return;

    if (Platform.OS === 'android') {
      await setNotificationChannelAsync(PAYMENT_REMINDER_CHANNEL_ID, {
        name: 'Ödeme Hatırlatmaları',
        importance: AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#0A84FF',
        sound: 'default',
      });
      if (syncToken !== latestSyncToken) return;
    }

    await cancelAllScheduledNotificationsAsync();
    if (syncToken !== latestSyncToken) return;

    const now = new Date();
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

        // Schedule for 23:00 local device time on the calendar evening before the due date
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

    const sortedBuckets = Array.from(bucketsByReminderDay.values())
      .sort((a, b) => a.reminderDate.getTime() - b.reminderDate.getTime())
      .slice(0, MAX_SCHEDULED_NOTIFICATIONS);

    for (const bucket of sortedBuckets) {
      if (syncToken !== latestSyncToken) return;
      const entries = Array.from(bucket.entries.values()).sort((a, b) => b.amount - a.amount);
      if (entries.length === 0) continue;

      let body = '';
      if (entries.length === 1) {
        const single = entries[0];
        body = `Yarın (${bucket.dueDateLabel}) ${single.isLoan ? 'kredi' : 'kart'} ödemen var: ${
          single.cardName
        } (${formatCurrency(single.amount)})`;
      } else {
        const totalAmount = entries.reduce((sum, item) => sum + item.amount, 0);
        const preview = entries
          .slice(0, 3)
          .map((item) => `${item.cardName} (${formatCurrency(item.amount)})`)
          .join(', ');
        const overflow = entries.length > 3 ? ` ve ${entries.length - 3} diğer` : '';
        body = `Yarın (${bucket.dueDateLabel}) ${entries.length} kart/kredi ödemen var: ${preview}${overflow} • Toplam: ${formatCurrency(
          totalAmount
        )}`;
      }

      await scheduleNotificationAsync({
        content: {
          title: '🔔 Yarın Ödeme Günü — Rasyo',
          body,
          sound: true,
          data: {
            dueDate: bucket.dueDateIso,
            count: entries.length,
          },
        },
        trigger: {
          type: SchedulableTriggerInputTypes.DATE,
          date: bucket.reminderDate,
          ...(Platform.OS === 'android' ? { channelId: PAYMENT_REMINDER_CHANNEL_ID } : {}),
        },
      });
    }
  } catch {
    // Non-fatal: notification permissions/OS restrictions must never break app flows
  }
}
