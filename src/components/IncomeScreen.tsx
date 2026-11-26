import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useFinance } from '../context/FinanceContext';
import { getThemeColors } from '../theme/colors';
import {
  INCOME_CATEGORIES,
  INCOME_CATEGORY_MAP,
  INCOME_CURRENCIES,
  INCOME_CURRENCY_MAP,
  IncomeCategory,
  IncomeCurrency,
  IncomeFrequency,
  IncomeItem,
} from '../types/finance';
import {
  convertIncomeAmountToTry,
  formatForeignCurrency,
  formatRateNumber,
  formatTimeHHMMSS,
  getEffectiveCurrencyRate,
} from '../utils/exchangeRates';
import {
  addMonths,
  diffMonths,
  formatCurrency,
  formatMonthLabel,
  getIncomeMonthSnapshot,
  getMonthlyIncomeSummary,
  getMonthlySummary,
  getOtherMonthsPendingIncome,
} from '../utils/installmentMath';
import { formatWholeTry } from '../utils/portfolioApi';
import { AppFooter } from './AppFooter';
import { AppIcon } from './AppIcon';
import { BalanceHistoryModal } from './BalanceHistoryModal';
import { CurrencyFlagIcon } from './CurrencyFlagIcon';
import { MonthNavigator } from './MonthNavigator';

type ForecastSpan = 2 | 3 | 6 | 9 | 12;
type IncomeScheduleMode = 'recurring' | 'limited' | 'one_time';

const FORECAST_SPANS: ForecastSpan[] = [2, 3, 6, 9, 12];
const DURATION_PRESETS = [2, 3, 4, 6, 9, 12];

const QUICK_INCOME_TEMPLATES: {
  title: string;
  label: string;
  category: IncomeCategory;
  frequency: IncomeFrequency;
  durationMonths?: number;
}[] = [
  {
    title: 'Hesaptaki Nakit',
    label: '🏦 Hesap / Nakit Bakiye',
    category: 'mevcut_bakiye',
    frequency: 'one_time',
  },
  {
    title: '3 Aylık Alacak',
    label: '📅 3 Aylık Alacak',
    category: 'diger_gelir',
    frequency: 'recurring',
    durationMonths: 3,
  },
  { title: 'Aylık Maaş', label: '💼 Aylık Maaş', category: 'maas', frequency: 'recurring' },
  {
    title: 'Kira Geliri',
    label: '🏠 Kira Geliri',
    category: 'kira_geliri',
    frequency: 'recurring',
  },
  {
    title: 'Prim / İkramiye',
    label: '🎁 Prim / İkramiye',
    category: 'prim_ikramiye',
    frequency: 'one_time',
  },
  {
    title: 'Anlık Ek Gelir',
    label: '⚡ Anlık Ek Gelir',
    category: 'diger_gelir',
    frequency: 'one_time',
  },
];

const IncomeFormContent: React.FC<{
  editingIncome: IncomeItem | null;
  onClose: () => void;
}> = ({ editingIncome, onClose }) => {
  const { themeMode, selectedMonth, exchangeRates, addIncomeItem, updateIncomeItem } =
    useFinance();
  const colors = getThemeColors(themeMode);

  const [scheduleMode, setScheduleMode] = useState<IncomeScheduleMode>(() => {
    if (editingIncome?.frequency === 'one_time') return 'one_time';
    if (editingIncome?.endMonth) return 'limited';
    return 'recurring';
  });
  const [durationMonthsInput, setDurationMonthsInput] = useState<string>(() =>
    editingIncome?.endMonth
      ? String(Math.max(1, diffMonths(editingIncome.startMonth, editingIncome.endMonth) + 1))
      : '3'
  );
  const [currency, setCurrency] = useState<IncomeCurrency>(
    editingIncome?.currency ?? 'TRY'
  );
  const [title, setTitle] = useState(editingIncome?.title ?? '');
  const [category, setCategory] = useState<IncomeCategory>(
    editingIncome?.category ?? 'maas'
  );
  const [amountInput, setAmountInput] = useState(
    editingIncome ? String(editingIncome.amount) : ''
  );
  const [depositDayInput, setDepositDayInput] = useState(
    editingIncome ? String(editingIncome.depositDay) : '15'
  );
  const [startMonth, setStartMonth] = useState(
    editingIncome?.startMonth ?? selectedMonth
  );
  const [markReceivedThisMonth, setMarkReceivedThisMonth] = useState<boolean>(
    editingIncome ? editingIncome.receivedMonths.includes(selectedMonth) : false
  );
  const [notes, setNotes] = useState(editingIncome?.notes ?? '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const parsedDuration = Math.min(
    60,
    Math.max(1, Math.round(Number(durationMonthsInput.replace(/\D/g, '')) || 3))
  );
  const computedEndMonth = addMonths(startMonth, parsedDuration - 1);
  const frequency: IncomeFrequency = scheduleMode === 'one_time' ? 'one_time' : 'recurring';

  const handleApplyTemplate = (tpl: (typeof QUICK_INCOME_TEMPLATES)[number]) => {
    setCategory(tpl.category);
    if (tpl.durationMonths) {
      setScheduleMode('limited');
      setDurationMonthsInput(String(tpl.durationMonths));
    } else {
      setScheduleMode(tpl.frequency);
    }
    if (!editingIncome && tpl.category === 'mevcut_bakiye') {
      setMarkReceivedThisMonth(true);
    }
    if (!title.trim()) {
      setTitle(tpl.title);
    }
  };

  const handleSelectCategory = (catKey: IncomeCategory) => {
    setCategory(catKey);
    if (!editingIncome && catKey === 'mevcut_bakiye') {
      setScheduleMode('one_time');
      setMarkReceivedThisMonth(true);
    }
  };

  const handleSave = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMsg('Lütfen gelir başlığını yazın.');
      return;
    }

    const parsedAmount = Number(amountInput.replace(/\s+/g, '').replace(',', '.'));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMsg('Lütfen 0’dan büyük geçerli bir tutar girin.');
      return;
    }

    const cleanDepositDay = Math.min(
      31,
      Math.max(1, Math.round(Number(depositDayInput) || 15))
    );

    const existingReceived = editingIncome?.receivedMonths ?? [];
    const nextReceived = markReceivedThisMonth
      ? Array.from(new Set([...existingReceived, selectedMonth]))
      : existingReceived.filter((m) => m !== selectedMonth);

    const resolvedEndMonth =
      scheduleMode === 'limited' ? addMonths(startMonth, parsedDuration - 1) : undefined;

    setIsSaving(true);
    try {
      if (editingIncome) {
        await updateIncomeItem(editingIncome.id, {
          title: cleanTitle,
          category,
          frequency,
          currency,
          amount: parsedAmount,
          startMonth,
          endMonth: resolvedEndMonth,
          depositDay: cleanDepositDay,
          receivedMonths: nextReceived,
          notes: notes.trim() || undefined,
        });
      } else {
        await addIncomeItem({
          title: cleanTitle,
          category,
          frequency,
          currency,
          amount: parsedAmount,
          startMonth,
          endMonth: resolvedEndMonth,
          depositDay: cleanDepositDay,
          receivedMonths: nextReceived,
          notes: notes.trim() || undefined,
        });
      }
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const currMeta = INCOME_CURRENCY_MAP[currency] ?? INCOME_CURRENCY_MAP.TRY;
  const displayCode = currMeta.code === 'TRY' ? 'TL' : currMeta.code;
  const parsedPreviewAmount = Number(amountInput.replace(/\s+/g, '').replace(',', '.'));
  const previewValid = Number.isFinite(parsedPreviewAmount) && parsedPreviewAmount > 0;
  const effectivePreviewRate = getEffectiveCurrencyRate(currency, exchangeRates);
  const convertedPreviewTry = previewValid
    ? convertIncomeAmountToTry(parsedPreviewAmount, currency, exchangeRates)
    : 0;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.backdrop}
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessibilityLabel="Kapat"
      />
      <View
        style={[
          styles.modalCard,
          { backgroundColor: colors.surface, borderColor: colors.borderStrong },
        ]}
      >
        <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
          <View style={styles.headerTitleWrap}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {editingIncome ? 'Geliri Düzenle' : 'Yeni Gelir Ekle'}
            </Text>
            <Text style={[styles.modalSubtitle, { color: colors.textMuted }]}>
              Gelirlerin otomatik olarak taksit ve ödemelerinle netleştirilir
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            style={[styles.closeBtn, { backgroundColor: colors.surfaceElevated }]}
          >
            <Text style={[styles.closeText, { color: colors.textSecondary }]}>✕</Text>
          </Pressable>
        </View>

        <ScrollView
          style={styles.formScroll}
          contentContainerStyle={styles.modalBody}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {errorMsg && (
            <View style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}>
              <Text style={[styles.errorText, { color: colors.danger }]}>⚠️ {errorMsg}</Text>
            </View>
          )}

          {/* Frequency Toggle */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              Gelir Sıklığı
            </Text>
            <View style={styles.freqRow}>
              <Pressable
                onPress={() => setScheduleMode('recurring')}
                style={[
                  styles.freqPill,
                  {
                    backgroundColor:
                      scheduleMode === 'recurring'
                        ? colors.successSoft
                        : colors.surfaceElevated,
                    borderColor:
                      scheduleMode === 'recurring' ? colors.success : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.freqPillText,
                    {
                      color:
                        scheduleMode === 'recurring'
                          ? colors.success
                          : colors.textSecondary,
                    },
                  ]}
                >
                  🔄 Düzenli (Her Ay)
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setScheduleMode('limited')}
                style={[
                  styles.freqPill,
                  {
                    backgroundColor:
                      scheduleMode === 'limited'
                        ? colors.warningSoft
                        : colors.surfaceElevated,
                    borderColor:
                      scheduleMode === 'limited' ? colors.warning : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.freqPillText,
                    {
                      color:
                        scheduleMode === 'limited'
                          ? colors.warning
                          : colors.textSecondary,
                    },
                  ]}
                >
                  📅 Belirli Süre (Örn: 3 Ay)
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setScheduleMode('one_time')}
                style={[
                  styles.freqPill,
                  {
                    backgroundColor:
                      scheduleMode === 'one_time'
                        ? colors.primarySoft
                        : colors.surfaceElevated,
                    borderColor:
                      scheduleMode === 'one_time' ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.freqPillText,
                    {
                      color:
                        scheduleMode === 'one_time'
                          ? colors.primary
                          : colors.textSecondary,
                    },
                  ]}
                >
                  ⚡ Tek Seferlik (1 Ay)
                </Text>
              </Pressable>
            </View>

            {scheduleMode === 'limited' && (
              <View style={styles.durationSection}>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                  Kaç Ay Boyunca Alınacak?
                </Text>
                <View style={styles.durationInputRow}>
                  <View style={styles.chipsWrap}>
                    {DURATION_PRESETS.map((mCount) => {
                      const activePreset = parsedDuration === mCount;
                      return (
                        <Pressable
                          key={mCount}
                          onPress={() => setDurationMonthsInput(String(mCount))}
                          style={[
                            styles.templateChip,
                            {
                              backgroundColor: activePreset
                                ? colors.warningSoft
                                : colors.surfaceElevated,
                              borderColor: activePreset ? colors.warning : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.templateChipText,
                              {
                                color: activePreset ? colors.warning : colors.textSecondary,
                              },
                            ]}
                          >
                            {mCount} Ay
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <TextInput
                    value={durationMonthsInput}
                    onChangeText={setDurationMonthsInput}
                    keyboardType="number-pad"
                    placeholder="3"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.durationInput,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
                  />
                </View>
                <View style={[styles.oneTimeHintBox, { backgroundColor: colors.warningSoft }]}>
                  <Text style={[styles.oneTimeHintText, { color: colors.warning }]}>
                    📅 {formatMonthLabel(startMonth, true)} – {formatMonthLabel(computedEndMonth, true)} arası toplam {parsedDuration} ay boyunca gelirlerine eklenir, sonra otomatik biter.
                  </Text>
                </View>
              </View>
            )}

            {category === 'mevcut_bakiye' ? (
              <View style={[styles.oneTimeHintBox, { backgroundColor: colors.accentSoft }]}>
                <Text style={[styles.oneTimeHintText, { color: colors.accent }]}>
                  🏦 Bu hesap / nakit bakiyesi harcama düşmediğin veya silmediğin sürece{' '}
                  {formatMonthLabel(startMonth)} ayından itibaren sonraki aylara otomatik devreder (tekrar girmen gerekmez).
                </Text>
              </View>
            ) : scheduleMode === 'one_time' ? (
              <View style={[styles.oneTimeHintBox, { backgroundColor: colors.primarySoft }]}>
                <Text style={[styles.oneTimeHintText, { color: colors.primary }]}>
                  ⚡ Bu anlık gelir yalnızca {formatMonthLabel(startMonth)} ayına eklenir; diğer aylarda görünmez.
                </Text>
              </View>
            ) : null}
          </View>

          {/* Quick Templates */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              Hızlı Şablonlar
            </Text>
            <View style={styles.chipsWrap}>
              {QUICK_INCOME_TEMPLATES.map((tpl) => (
                <Pressable
                  key={tpl.title}
                  onPress={() => handleApplyTemplate(tpl)}
                  style={[
                    styles.templateChip,
                    {
                      backgroundColor: colors.surfaceElevated,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.templateChipText, { color: colors.textSecondary }]}>
                    {tpl.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          {/* Title */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              Gelir Başlığı *
            </Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Örn: Aylık Maaş, Yılsonu Primi"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
            />
          </View>

          {/* Category Pills */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              Kategori
            </Text>
            <View style={styles.chipsWrap}>
              {INCOME_CATEGORIES.map((cat) => {
                const selected = category === cat.key;
                return (
                  <Pressable
                    key={cat.key}
                    onPress={() => handleSelectCategory(cat.key)}
                    style={[
                      styles.catChip,
                      {
                        backgroundColor: selected
                          ? colors.primarySoft
                          : colors.surfaceElevated,
                        borderColor: selected ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.catChipText,
                        { color: selected ? colors.primary : colors.textSecondary },
                      ]}
                    >
                      {cat.icon} {cat.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Currency Selector */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              Para Birimi
            </Text>
            <View style={styles.chipsWrap}>
              {INCOME_CURRENCIES.map((cur) => {
                const selected = currency === cur.code;
                return (
                  <Pressable
                    key={cur.code}
                    onPress={() => setCurrency(cur.code)}
                    style={[
                      styles.catChip,
                      styles.currencyChipInner,
                      {
                        backgroundColor: selected
                          ? colors.successSoft
                          : colors.surfaceElevated,
                        borderColor: selected ? colors.success : colors.border,
                      },
                    ]}
                  >
                    <CurrencyFlagIcon currency={cur.code} width={18} height={12} />
                    <Text
                      style={[
                        styles.catChipText,
                        { color: selected ? colors.success : colors.textSecondary },
                      ]}
                    >
                      {cur.shortLabel}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Amount & Deposit Day */}
          <View style={styles.twoCol}>
            <View style={styles.colHalf}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                {frequency === 'recurring'
                  ? `Aylık Tutar (${currMeta.symbol} ${displayCode}) *`
                  : `Tutar (${currMeta.symbol} ${displayCode}) *`}
              </Text>
              <TextInput
                value={amountInput}
                onChangeText={setAmountInput}
                keyboardType="decimal-pad"
                placeholder={currency === 'AZN' ? 'Örn: 1000' : 'Örn: 85000'}
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />
            </View>

            <View style={styles.colHalf}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                Yatış Günü (1-31)
              </Text>
              <TextInput
                value={depositDayInput}
                onChangeText={setDepositDayInput}
                keyboardType="number-pad"
                placeholder="15"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />
            </View>
          </View>

          {currency !== 'TRY' && previewValid && (
            <View
              style={[
                styles.fxPreviewBox,
                styles.fxPreviewRow,
                { backgroundColor: colors.successSoft },
              ]}
            >
              <CurrencyFlagIcon currency={currency} width={18} height={12} />
              <Text style={[styles.fxPreviewText, { color: colors.success, flex: 1 }]}>
                {currency === 'AZN'
                  ? `${formatForeignCurrency(parsedPreviewAmount, 'AZN')} × ${formatRateNumber(exchangeRates.aznToTry, 4)} × 1,005 (+%0,5) ≈ ${formatCurrency(convertedPreviewTry)} (5 ₺'ye yuvarlandı) ana bakiyene eklenecek`
                  : `${formatForeignCurrency(parsedPreviewAmount, currency)} × ${formatRateNumber(effectivePreviewRate, 4)} ≈ ${formatCurrency(convertedPreviewTry)} (5 ₺'ye yuvarlandı) ana bakiyene eklenecek`}
              </Text>
            </View>
          )}

          {/* Start Month Stepper */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              {frequency === 'recurring' ? 'Başlangıç Dönemi' : 'Geçerli Olduğu Ay'}
            </Text>
            <View
              style={[
                styles.monthStepper,
                { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
              ]}
            >
              <Pressable
                onPress={() => setStartMonth((m) => addMonths(m, -1))}
                style={[styles.stepBtn, { backgroundColor: colors.surfaceMuted }]}
              >
                <Text style={[styles.stepBtnText, { color: colors.text }]}>‹</Text>
              </Pressable>
              <Text style={[styles.stepMonthLabel, { color: colors.text }]}>
                {formatMonthLabel(startMonth)}
              </Text>
              <Pressable
                onPress={() => setStartMonth((m) => addMonths(m, 1))}
                style={[styles.stepBtn, { backgroundColor: colors.surfaceMuted }]}
              >
                <Text style={[styles.stepBtnText, { color: colors.text }]}>›</Text>
              </Pressable>
            </View>
          </View>

          {/* Received Toggle */}
          <Pressable
            onPress={() => setMarkReceivedThisMonth((v) => !v)}
            style={[
              styles.receivedTogglePill,
              {
                backgroundColor: markReceivedThisMonth
                  ? colors.successSoft
                  : colors.surfaceElevated,
                borderColor: markReceivedThisMonth ? colors.success : colors.border,
              },
            ]}
          >
            <Text
              style={[
                styles.receivedToggleText,
                {
                  color: markReceivedThisMonth ? colors.success : colors.textSecondary,
                },
              ]}
            >
              {markReceivedThisMonth ? '✅' : '○'} Bu ay ({formatMonthLabel(selectedMonth, true)}) hesaba yattı olarak işaretle
            </Text>
          </Pressable>

          {/* Notes */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              Not (İsteğe Bağlı)
            </Text>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="Örn: Yan haklar dahil net tutar"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
            />
          </View>
        </ScrollView>

        <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
          <Pressable
            onPress={onClose}
            style={[
              styles.cancelBtn,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>
              Vazgeç
            </Text>
          </Pressable>

          <Pressable
            onPress={() => void handleSave()}
            disabled={isSaving}
            style={({ pressed }) => [
              styles.saveBtn,
              { backgroundColor: colors.primary, opacity: isSaving || pressed ? 0.85 : 1 },
            ]}
          >
            <Text style={styles.saveBtnText}>
              {isSaving ? 'Kaydediliyor...' : editingIncome ? 'Güncelle' : 'Geliri Kaydet'}
            </Text>
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
};

export const IncomeScreen: React.FC = () => {
  const { width } = useWindowDimensions();
  const isWide = width >= 900;

  const {
    incomes,
    items,
    exchangeRates,
    isRefreshingRates,
    selectedMonth,
    setSelectedMonth,
    shiftSelectedMonth,
    goToCurrentMonth,
    themeMode,
    monthlySummary,
    monthlyIncomeSummary,
    portfolioSummary,
    setActiveScreen,
    updateIncomeItem,
    deleteIncomeItem,
    toggleIncomeMonthReceived,
    refreshExchangeRates,
    setManualAznRate,
  } = useFinance();

  const colors = getThemeColors(themeMode);

  const [filterMode, setFilterMode] = useState<
    'all' | 'recurring' | 'one_time' | 'pending' | 'received'
  >('all');
  const [forecastMode, setForecastMode] = useState<'preset' | 'custom'>('preset');
  const [forecastSpan, setForecastSpan] = useState<ForecastSpan>(6);
  const [forecastOffset, setForecastOffset] = useState<number>(0);
  const [customStartMonth, setCustomStartMonth] = useState<string>(selectedMonth);
  const [customEndMonth, setCustomEndMonth] = useState<string>(
    addMonths(selectedMonth, 3)
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [adjustingId, setAdjustingId] = useState<string | null>(null);
  const [adjustAmountInput, setAdjustAmountInput] = useState('');
  const [isAdjusting, setIsAdjusting] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [historyModalVisible, setHistoryModalVisible] = useState(false);
  const [editingIncome, setEditingIncome] = useState<IncomeItem | null>(null);
  const [manualEditOpen, setManualEditOpen] = useState(false);
  const [manualRateInput, setManualRateInput] = useState('');
  const [fxFeedback, setFxFeedback] = useState<'ok' | 'err' | null>(null);
  const fxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (fxTimerRef.current) {
        clearTimeout(fxTimerRef.current);
      }
    };
  }, []);

  const handleRefreshRates = async () => {
    setFxFeedback(null);
    const ok = await refreshExchangeRates();
    setFxFeedback(ok ? 'ok' : 'err');
    if (fxTimerRef.current) {
      clearTimeout(fxTimerRef.current);
    }
    fxTimerRef.current = setTimeout(() => {
      setFxFeedback(null);
    }, 3200);
  };

  const shiftCustomStart = (delta: number) => {
    const nextStart = addMonths(customStartMonth, delta);
    setCustomStartMonth(nextStart);
    if (nextStart > customEndMonth) {
      setCustomEndMonth(nextStart);
    } else if (diffMonths(nextStart, customEndMonth) >= 24) {
      setCustomEndMonth(addMonths(nextStart, 23));
    }
  };

  const shiftCustomEnd = (delta: number) => {
    const nextEnd = addMonths(customEndMonth, delta);
    setCustomEndMonth(nextEnd);
    if (nextEnd < customStartMonth) {
      setCustomStartMonth(nextEnd);
    } else if (diffMonths(customStartMonth, nextEnd) >= 24) {
      setCustomStartMonth(addMonths(nextEnd, -23));
    }
  };

  const forecastWindow = useMemo(() => {
    let windowStartMonth = addMonths(selectedMonth, forecastOffset);
    let count: number = forecastSpan;

    if (forecastMode === 'custom') {
      const start =
        customStartMonth <= customEndMonth ? customStartMonth : customEndMonth;
      const end =
        customStartMonth <= customEndMonth ? customEndMonth : customStartMonth;
      windowStartMonth = start;
      count = Math.min(24, Math.max(1, diffMonths(start, end) + 1));
    }

    const points = Array.from({ length: count }, (_, idx) =>
      addMonths(windowStartMonth, idx)
    ).map((mKey) => {
      const exp = getMonthlySummary(items, mKey);
      const inc = getMonthlyIncomeSummary(incomes, mKey, exp, exchangeRates);
      return {
        monthKey: mKey,
        totalIncome: inc.totalIncome,
        totalExpense: inc.totalExpenseDue,
        netBalance: inc.netBalance,
      };
    });

    const periodTotals = points.reduce(
      (acc, pt) => {
        acc.totalIncome += pt.totalIncome;
        acc.totalExpense += pt.totalExpense;
        acc.netBalance += pt.netBalance;
        return acc;
      },
      { totalIncome: 0, totalExpense: 0, netBalance: 0 }
    );

    return {
      points,
      monthCount: count,
      firstMonth: points[0]?.monthKey ?? windowStartMonth,
      lastMonth: points[points.length - 1]?.monthKey ?? windowStartMonth,
      periodTotals,
    };
  }, [
    incomes,
    items,
    selectedMonth,
    forecastMode,
    forecastOffset,
    forecastSpan,
    customStartMonth,
    customEndMonth,
    exchangeRates,
  ]);

  const activeMonthSnapshots = useMemo(
    () =>
      incomes
        .map((inc) => getIncomeMonthSnapshot(inc, selectedMonth, exchangeRates))
        .filter((snap) => snap.isActiveInTargetMonth && snap.amountInTargetMonth > 0),
    [incomes, selectedMonth, exchangeRates]
  );

  const counts = useMemo(() => {
    let recurring = 0;
    let oneTime = 0;
    let pending = 0;
    let received = 0;

    for (const snap of activeMonthSnapshots) {
      if (snap.item.frequency === 'recurring') recurring += 1;
      else oneTime += 1;

      if (snap.isReceivedInTargetMonth) received += 1;
      else pending += 1;
    }

    return {
      all: activeMonthSnapshots.length,
      recurring,
      one_time: oneTime,
      pending,
      received,
    };
  }, [activeMonthSnapshots]);

  const filteredSnapshots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeMonthSnapshots.filter((snap) => {
      if (filterMode === 'recurring' && snap.item.frequency !== 'recurring') return false;
      if (filterMode === 'one_time' && snap.item.frequency !== 'one_time') return false;
      if (filterMode === 'pending' && snap.isReceivedInTargetMonth) return false;
      if (filterMode === 'received' && !snap.isReceivedInTargetMonth) return false;

      if (q) {
        const tMatch = snap.item.title.toLowerCase().includes(q);
        const nMatch = snap.item.notes?.toLowerCase().includes(q) ?? false;
        if (!tMatch && !nMatch) return false;
      }

      return true;
    });
  }, [activeMonthSnapshots, filterMode, searchQuery]);

  const overallPosition = useMemo(() => {
    const portfolioValue = Math.round(portfolioSummary.totalValue);
    const monthlyIncomeValue = monthlyIncomeSummary.totalIncome;
    const pendingFutureIncome = getOtherMonthsPendingIncome(incomes, selectedMonth, exchangeRates);
    const totalAssetsAndIncome = portfolioValue + monthlyIncomeValue + pendingFutureIncome.total;

    const remainingInstallmentAndLoanDebt = monthlySummary.overallRemainingInstallmentDebt;
    const unpaidNonInstallmentThisMonth = monthlySummary.activeSnapshots
      .filter((s) => s.item.type === 'recurring' && !s.isPaidInTargetMonth)
      .reduce((sum, s) => sum + s.amountInTargetMonth, 0);

    const totalAllDebts = remainingInstallmentAndLoanDebt + unpaidNonInstallmentThisMonth;
    const overallNet = totalAssetsAndIncome - totalAllDebts;

    return {
      portfolioValue,
      monthlyIncomeValue,
      pendingFutureIncomeTotal: pendingFutureIncome.total,
      pendingFutureIncomeCount: pendingFutureIncome.count,
      totalAssetsAndIncome,
      remainingInstallmentAndLoanDebt,
      unpaidNonInstallmentThisMonth,
      totalAllDebts,
      overallNet,
    };
  }, [
    portfolioSummary.totalValue,
    monthlyIncomeSummary.totalIncome,
    incomes,
    selectedMonth,
    exchangeRates,
    monthlySummary,
  ]);

  const openAddIncome = () => {
    setEditingIncome(null);
    setModalVisible(true);
  };

  const openEditIncome = (inc: IncomeItem) => {
    setEditingIncome(inc);
    setModalVisible(true);
  };

  const handleApplyBalanceAdjust = async (
    item: IncomeItem,
    currentOriginalAmount: number,
    sign: -1 | 1
  ) => {
    const raw = Number(adjustAmountInput.replace(/\s+/g, '').replace(',', '.'));
    if (!Number.isFinite(raw) || raw <= 0) return;

    const delta = Math.round(raw * 100) / 100;
    const nextAmt = Math.max(0, Math.round((currentOriginalAmount + sign * delta) * 100) / 100);
    setIsAdjusting(true);
    try {
      if (item.category === 'mevcut_bakiye' || item.frequency === 'one_time') {
        if (nextAmt <= 0) {
          await deleteIncomeItem(item.id);
        } else {
          await updateIncomeItem(item.id, { amount: nextAmt });
        }
      } else {
        const nextMonthly = { ...(item.monthlyAmounts ?? {}), [selectedMonth]: nextAmt };
        await updateIncomeItem(item.id, { monthlyAmounts: nextMonthly });
      }
      setAdjustingId(null);
      setAdjustAmountInput('');
    } finally {
      setIsAdjusting(false);
    }
  };

  const net = monthlyIncomeSummary.netBalance;
  const netColor =
    net > 0 ? colors.success : net < 0 ? colors.danger : colors.text;

  const expenseBarPct = Math.min(100, Math.max(0, monthlyIncomeSummary.expenseToIncomeRatio));
  const netBarPct = Math.min(100 - expenseBarPct, Math.max(0, monthlyIncomeSummary.savingsRatePercent));

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        {
          paddingHorizontal: isWide ? 32 : 16,
          paddingBottom: Platform.OS !== 'web' && !isWide ? 116 : 44,
        },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {/* Top Header & Month Navigator */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Text style={[styles.pageTitle, { color: colors.text }]}>
            💰 Gelir Yönetimi & Net Denge
          </Text>
          <Text style={[styles.pageSubtitle, { color: colors.textMuted }]}>
            {formatMonthLabel(selectedMonth)} gelirlerin, taksit yükün ve cebine kalan net bakiye
          </Text>
        </View>

        <View style={styles.headerControls}>
          <MonthNavigator
            selectedMonth={selectedMonth}
            onShiftMonth={shiftSelectedMonth}
            onGoToCurrent={goToCurrentMonth}
            colors={colors}
          />

          <Pressable
            onPress={openAddIncome}
            style={({ pressed }) => [
              styles.addBtn,
              { backgroundColor: colors.primary, opacity: pressed ? 0.88 : 1 },
            ]}
          >
            <Text style={styles.addBtnText}>➕ Yeni Gelir Ekle</Text>
          </Pressable>
        </View>
      </View>

      {/* Hero "Net Finansal Denge" Card */}
      <View
        style={[
          styles.heroCard,
          { backgroundColor: colors.surface, borderColor: colors.borderStrong },
        ]}
      >
        <View style={styles.heroTopRow}>
          <View style={styles.heroBalanceBlock}>
            <Text style={[styles.heroLabel, { color: colors.textMuted }]}>
              ⚖️ Net Aylık Denge (Gelir − Ödeme Yükü)
            </Text>
            <Text style={[styles.heroNetAmount, { color: netColor }]}>
              {net > 0 ? `+${formatCurrency(net)}` : formatCurrency(net)}
            </Text>
          </View>

          <View
            style={[
              styles.statusPill,
              {
                backgroundColor:
                  net > 0
                    ? colors.successSoft
                    : net < 0
                      ? colors.dangerSoft
                      : colors.surfaceElevated,
              },
            ]}
          >
            <Text
              style={[
                styles.statusPillText,
                {
                  color:
                    net > 0
                      ? colors.success
                      : net < 0
                        ? colors.danger
                        : colors.textSecondary,
                },
              ]}
            >
              {net > 0
                ? `✨ +${formatCurrency(net)} Net Fazla (%${monthlyIncomeSummary.savingsRatePercent} Tasarruf)`
                : net < 0
                  ? `⚠️ ${formatCurrency(net)} Bütçe Açığı`
                  : '⚖️ Gelir ve Gider Dengede (0 ₺)'}
            </Text>
          </View>
        </View>

        {/* Income vs Expense Allocation Bar */}
        <View style={styles.allocationBlock}>
          <View style={[styles.allocTrack, { backgroundColor: colors.surfaceMuted }]}>
            {expenseBarPct > 0 && (
              <View
                style={[
                  styles.allocSegment,
                  {
                    width: `${expenseBarPct}%`,
                    backgroundColor:
                      monthlyIncomeSummary.expenseToIncomeRatio > 100
                        ? colors.danger
                        : colors.warning,
                  },
                ]}
              />
            )}
            {netBarPct > 0 && (
              <View
                style={[
                  styles.allocSegment,
                  {
                    width: `${netBarPct}%`,
                    backgroundColor: colors.success,
                  },
                ]}
              />
            )}
          </View>

          <View style={styles.allocLabelsRow}>
            <Text style={[styles.allocLabelText, { color: colors.textSecondary }]}>
              💸 Taksit & Ödemeler: %{monthlyIncomeSummary.expenseToIncomeRatio}
            </Text>
            <Text style={[styles.allocLabelText, { color: colors.success }]}>
              🏦 Cebe Kalan Net: %{monthlyIncomeSummary.savingsRatePercent}
            </Text>
          </View>
        </View>

        {/* 4-Box KPI Strip */}
        <View style={[styles.kpiStrip, { borderTopColor: colors.border }]}>
          <View style={styles.kpiBox}>
            <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>
              💵 Bu Ay Toplam Gelir
            </Text>
            <Text style={[styles.kpiValue, { color: colors.success }]}>
              {formatCurrency(monthlyIncomeSummary.totalIncome)}
            </Text>
          </View>

          <View style={styles.kpiBox}>
            <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>
              ✅ Hesaba Yatan Gelir
            </Text>
            <Text style={[styles.kpiValue, { color: colors.text }]}>
              {formatCurrency(monthlyIncomeSummary.receivedIncome)}
            </Text>
            <Text style={[styles.kpiSub, { color: colors.textMuted }]}>
              {monthlyIncomeSummary.receivedCount}/{monthlyIncomeSummary.activeCount} yattı
            </Text>
          </View>

          <View style={styles.kpiBox}>
            <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>
              🧾 Bu Ay Ödeme Yükü
            </Text>
            <Text style={[styles.kpiValue, { color: colors.warning }]}>
              {formatCurrency(monthlySummary.totalDue)}
            </Text>
          </View>

          <View style={styles.kpiBox}>
            <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>
              💎 Eldeki Gerçek Nakit (Yatan − Ödenen)
            </Text>
            <Text style={[styles.kpiValue, { color: colors.accent }]}>
              {formatCurrency(monthlyIncomeSummary.realCashOnHand)}
            </Text>
          </View>
        </View>
      </View>

      {/* Live AZN / TRY Exchange Rate Strip */}
      <View
        style={[
          styles.fxStripCard,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.fxStripTopRow}>
          <View style={styles.fxRatesInfo}>
            <View style={styles.fxRateHeadlineRow}>
              <View style={styles.fxFlagTitleRow}>
                <CurrencyFlagIcon currency="AZN" width={24} height={16} />
                <Text style={[styles.fxRateTitle, { color: colors.text }]}>
                  Canlı Manat Kuru: 1 AZN = {formatRateNumber(exchangeRates.aznToTry, 4)} ₺
                </Text>
              </View>
              <View style={[styles.fxBonusPill, { backgroundColor: colors.successSoft }]}>
                <Text style={[styles.fxBonusPillText, { color: colors.success }]}>
                  +%0,5 Çarpanlı Kur: 1 AZN ={' '}
                  {formatRateNumber(exchangeRates.aznToTry * 1.005, 4)} ₺
                </Text>
              </View>
            </View>
            <Text style={[styles.fxRateSub, { color: colors.textMuted }]}>
              Kaynak: {exchangeRates.source} • Her 15 dk otomatik güncellenir • Son güncelleme:{' '}
              {formatTimeHHMMSS(exchangeRates.updatedAt)}
              {isRefreshingRates
                ? ' • Güncelleniyor...'
                : fxFeedback === 'ok'
                  ? ' • ✅ Güncellendi'
                  : fxFeedback === 'err'
                    ? ' • ⚠️ Canlı kur alınamadı'
                    : ''}
              {' • '}Döviz gelirlerin en yakın 5 ₺&apos;ye yuvarlanarak ana bakiyeye eklenir
            </Text>
          </View>

          <View style={styles.fxButtonsRow}>
            <Pressable
              onPress={() => void handleRefreshRates()}
              disabled={isRefreshingRates}
              style={[
                styles.fxActionBtn,
                {
                  backgroundColor: colors.primarySoft,
                  borderColor: colors.primary,
                  opacity: isRefreshingRates ? 0.6 : 1,
                },
              ]}
            >
              <Text style={[styles.fxActionBtnText, { color: colors.primary }]}>
                {isRefreshingRates ? '⏳ Güncelleniyor...' : '🔄 Kuru Güncelle'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() =>
                void Linking.openURL('https://www.google.com/finance/quote/AZN-TRY')
              }
              style={[
                styles.fxActionBtn,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.fxActionBtnText, { color: colors.textSecondary }]}>
                🔗 Google Finans
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setManualRateInput(String(exchangeRates.aznToTry));
                setManualEditOpen((v) => !v);
              }}
              style={[
                styles.fxActionBtn,
                {
                  backgroundColor: manualEditOpen
                    ? colors.warningSoft
                    : colors.surfaceElevated,
                  borderColor: manualEditOpen ? colors.warning : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.fxActionBtnText,
                  { color: manualEditOpen ? colors.warning : colors.textSecondary },
                ]}
              >
                ✏️ Manuel Kur
              </Text>
            </Pressable>
          </View>
        </View>

        {manualEditOpen && (
          <View style={[styles.manualRateRow, { borderTopColor: colors.border }]}>
            <TextInput
              value={manualRateInput}
              onChangeText={setManualRateInput}
              keyboardType="decimal-pad"
              placeholder="Örn: 29.7"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.manualRateInput,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
            />
            <Pressable
              onPress={() => {
                const v = Number(manualRateInput.replace(/\s+/g, '').replace(',', '.'));
                if (Number.isFinite(v) && v > 0) {
                  void setManualAznRate(v);
                  setManualEditOpen(false);
                }
              }}
              style={[styles.fxActionBtn, { backgroundColor: colors.primary, borderColor: colors.primary }]}
            >
              <Text style={[styles.fxActionBtnText, { color: '#FFFFFF' }]}>
                Uygula
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setManualEditOpen(false);
                void setManualAznRate(null);
              }}
              style={[
                styles.fxActionBtn,
                { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.fxActionBtnText, { color: colors.textMuted }]}>
                Otomatik Kura Dön
              </Text>
            </Pressable>
          </View>
        )}
      </View>

      {/* Overall Balance Sheet Card (All Assets + Monthly Income vs All Remaining Debts) */}
      <View
        style={[
          styles.overallCard,
          { backgroundColor: colors.surface, borderColor: colors.borderStrong },
        ]}
      >
        <View style={styles.overallTopRow}>
          <View style={styles.overallHeadlineBlock}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <View
                style={[
                  styles.overallEyebrowPill,
                  {
                    backgroundColor: colors.primarySoft,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                  },
                ]}
              >
                <AppIcon name="sparkles" size={12} color={colors.primary} />
                <Text style={[styles.overallEyebrowText, { color: colors.primary }]}>
                  GENEL BİLANÇO
                </Text>
              </View>
              <Pressable
                onPress={() => setHistoryModalVisible(true)}
                style={({ pressed }) => [
                  styles.overallEyebrowPill,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderWidth: 1,
                    borderColor: colors.borderStrong,
                    opacity: pressed ? 0.8 : 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                  },
                ]}
              >
                <AppIcon name="history" size={12} color={colors.text} />
                <Text style={[styles.overallEyebrowText, { color: colors.text }]}>
                  Geçmiş &amp; Değişimler
                </Text>
              </Pressable>
            </View>
            <Text style={[styles.overallTitle, { color: colors.text }]}>
              Genel Finansal Durum (Tüm Varlıklar &amp; Borçlar)
            </Text>
            <Text style={[styles.overallSubtitle, { color: colors.textMuted }]}>
              Portföy bakiyen + {formatMonthLabel(selectedMonth, true)} gelirlerin ile tüm kalan
              taksit, kredi ve ödemelerinin toplam net sonucu
            </Text>
          </View>

          <View style={styles.overallNetRight}>
            <Text
              style={[
                styles.overallNetAmount,
                {
                  color:
                    overallPosition.overallNet > 0
                      ? colors.success
                      : overallPosition.overallNet < 0
                        ? colors.danger
                        : colors.text,
                },
              ]}
            >
              {overallPosition.overallNet > 0
                ? `+${formatCurrency(overallPosition.overallNet)}`
                : formatCurrency(overallPosition.overallNet)}
            </Text>

            <View
              style={[
                styles.overallStatusBadge,
                {
                  backgroundColor:
                    overallPosition.overallNet > 0
                      ? colors.successSoft
                      : overallPosition.overallNet < 0
                        ? colors.dangerSoft
                        : colors.surfaceElevated,
                },
              ]}
            >
              <Text
                style={[
                  styles.overallStatusText,
                  {
                    color:
                      overallPosition.overallNet > 0
                        ? colors.success
                        : overallPosition.overallNet < 0
                          ? colors.danger
                          : colors.textSecondary,
                  },
                ]}
              >
                {overallPosition.overallNet > 0
                  ? '✨ Genel Net Artıdasın'
                  : overallPosition.overallNet < 0
                    ? '⚠️ Toplam Borç Fazlası'
                    : '⚖️ Genel Durum Dengede'}
              </Text>
            </View>
          </View>
        </View>

        <View style={[styles.overallColumns, isWide && styles.overallColumnsWide]}>
          {/* Plus Column */}
          <View
            style={[
              styles.overallColCard,
              { backgroundColor: colors.successSoft, borderColor: colors.success },
            ]}
          >
            <View style={styles.overallColHeader}>
              <Text style={[styles.overallColTitle, { color: colors.success }]}>
                ➕ Artılar (Varlık + Gelir)
              </Text>
              <Text style={[styles.overallColTotal, { color: colors.success }]}>
                +{formatCurrency(overallPosition.totalAssetsAndIncome)}
              </Text>
            </View>

            <Pressable
              onPress={() => setActiveScreen('portfolio')}
              style={({ pressed }) => [
                styles.overallItemRow,
                { backgroundColor: colors.surface, opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <Text style={[styles.overallItemLabel, { color: colors.textSecondary }]}>
                📈 Toplam Portföy (TEFAS + BIST) →
              </Text>
              <Text style={[styles.overallItemVal, { color: colors.success }]}>
                +{formatWholeTry(overallPosition.portfolioValue)}
              </Text>
            </Pressable>

            <View style={[styles.overallItemRow, { backgroundColor: colors.surface }]}>
              <Text style={[styles.overallItemLabel, { color: colors.textSecondary }]}>
                💵 {formatMonthLabel(selectedMonth, true)} Gelirleri
              </Text>
              <Text style={[styles.overallItemVal, { color: colors.success }]}>
                +{formatCurrency(overallPosition.monthlyIncomeValue)}
              </Text>
            </View>

            {overallPosition.pendingFutureIncomeTotal > 0 && (
              <View style={[styles.overallItemRow, { backgroundColor: colors.surface }]}>
                <Text style={[styles.overallItemLabel, { color: colors.textSecondary }]}>
                  ⏳ Hesaba Henüz Gelmemiş Ödemeler
                </Text>
                <Text style={[styles.overallItemVal, { color: colors.success }]}>
                  +{formatCurrency(overallPosition.pendingFutureIncomeTotal)}
                </Text>
              </View>
            )}
          </View>

          {/* Minus Column */}
          <View
            style={[
              styles.overallColCard,
              { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
            ]}
          >
            <View style={styles.overallColHeader}>
              <Text style={[styles.overallColTitle, { color: colors.danger }]}>
                ➖ Eksiler (Tüm Kalan Borçlar)
              </Text>
              <Text style={[styles.overallColTotal, { color: colors.danger }]}>
                −{formatCurrency(overallPosition.totalAllDebts)}
              </Text>
            </View>

            <Pressable
              onPress={() => setActiveScreen('installments')}
              style={({ pressed }) => [
                styles.overallItemRow,
                { backgroundColor: colors.surface, opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <Text style={[styles.overallItemLabel, { color: colors.textSecondary }]}>
                🧾 Tüm Kalan Borçlar (Taksit, Kredi &amp; Tekil) →
              </Text>
              <Text style={[styles.overallItemVal, { color: colors.danger }]}>
                −{formatCurrency(overallPosition.remainingInstallmentAndLoanDebt)}
              </Text>
            </Pressable>

            {overallPosition.unpaidNonInstallmentThisMonth > 0 && (
              <View style={[styles.overallItemRow, { backgroundColor: colors.surface }]}>
                <Text style={[styles.overallItemLabel, { color: colors.textSecondary }]}>
                  ⏳ Bu Ay Kalan Düzenli Ödemeler
                </Text>
                <Text style={[styles.overallItemVal, { color: colors.danger }]}>
                  −{formatCurrency(overallPosition.unpaidNonInstallmentThisMonth)}
                </Text>
              </View>
            )}
          </View>
        </View>
      </View>

      {/* Sliding Multi-Month & Custom Range Cashflow Forecast Panel */}
      <View
        style={[
          styles.forecastPanel,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.forecastHeader}>
          <View style={styles.forecastTitleBlock}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {forecastMode === 'custom'
                ? `📆 Özel Aralık (${forecastWindow.monthCount} Ay) Gelir − Gider = Net Bakiye`
                : `📊 ${forecastSpan} Aylık Gelir − Gider = Net Bakiye Tahmini`}
            </Text>
            <Text style={[styles.sectionHint, { color: colors.textMuted }]}>
              {formatMonthLabel(forecastWindow.firstMonth, true)} –{' '}
              {formatMonthLabel(forecastWindow.lastMonth, true)} • Aya dokunarak dönemi seçebilirsin
            </Text>
          </View>

          <View style={styles.forecastControlsRow}>
            {/* Horizon Span Selector (2 / 3 / 6 / 9 / 12 Ay + Özel Aralık) */}
            <View style={styles.spanPillsGroup}>
              {FORECAST_SPANS.map((spanVal) => {
                const active = forecastMode === 'preset' && forecastSpan === spanVal;
                return (
                  <Pressable
                    key={spanVal}
                    onPress={() => {
                      setForecastMode('preset');
                      setForecastSpan(spanVal);
                    }}
                    style={[
                      styles.spanPillBtn,
                      {
                        backgroundColor: active
                          ? colors.primary
                          : colors.surfaceElevated,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.spanPillText,
                        { color: active ? '#FFFFFF' : colors.textSecondary },
                      ]}
                    >
                      {spanVal} Ay
                    </Text>
                  </Pressable>
                );
              })}

              <Pressable
                onPress={() => setForecastMode('custom')}
                style={[
                  styles.spanPillBtn,
                  {
                    backgroundColor:
                      forecastMode === 'custom' ? colors.primary : colors.surfaceElevated,
                    borderColor:
                      forecastMode === 'custom' ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.spanPillText,
                    {
                      color:
                        forecastMode === 'custom' ? '#FFFFFF' : colors.textSecondary,
                    },
                  ]}
                >
                  🗓️ Özel Aralık
                </Text>
              </Pressable>
            </View>

            {/* Sliding Navigation Controls (Preset Mode Only) */}
            {forecastMode === 'preset' && (
              <View style={styles.navBtnsGroup}>
                <Pressable
                  onPress={() =>
                    setForecastOffset((v) => v - (forecastSpan <= 6 ? forecastSpan : 6))
                  }
                  style={[
                    styles.navStepBtn,
                    {
                      backgroundColor: colors.surfaceElevated,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.navStepBtnText, { color: colors.textSecondary }]}>
                    ◀ Önceki
                  </Text>
                </Pressable>

                {forecastOffset !== 0 && (
                  <Pressable
                    onPress={() => setForecastOffset(0)}
                    style={[
                      styles.navStepBtn,
                      {
                        backgroundColor: colors.primarySoft,
                        borderColor: colors.primary,
                      },
                    ]}
                  >
                    <Text style={[styles.navStepBtnText, { color: colors.primary }]}>
                      Seçili Aya Dön
                    </Text>
                  </Pressable>
                )}

                <Pressable
                  onPress={() =>
                    setForecastOffset((v) => v + (forecastSpan <= 6 ? forecastSpan : 6))
                  }
                  style={[
                    styles.navStepBtn,
                    {
                      backgroundColor: colors.surfaceElevated,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.navStepBtnText, { color: colors.textSecondary }]}>
                    Sonraki ▶
                  </Text>
                </Pressable>
              </View>
            )}
          </View>
        </View>

        {/* Custom Start -> End Month Range Bar */}
        {forecastMode === 'custom' && (
          <View
            style={[
              styles.customRangeBar,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
            ]}
          >
            <View style={styles.rangeStepperGroup}>
              <Text style={[styles.rangeStepperLabel, { color: colors.textMuted }]}>
                🟢 Başlangıç Ayı
              </Text>
              <View
                style={[
                  styles.rangeStepperBox,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <Pressable
                  accessibilityLabel="Başlangıç ayı önceki"
                  onPress={() => shiftCustomStart(-1)}
                  style={[styles.rangeStepBtn, { backgroundColor: colors.surfaceMuted }]}
                >
                  <Text style={[styles.rangeStepBtnText, { color: colors.text }]}>‹</Text>
                </Pressable>
                <Text style={[styles.rangeStepMonthText, { color: colors.text }]}>
                  {formatMonthLabel(forecastWindow.firstMonth)}
                </Text>
                <Pressable
                  accessibilityLabel="Başlangıç ayı sonraki"
                  onPress={() => shiftCustomStart(1)}
                  style={[styles.rangeStepBtn, { backgroundColor: colors.surfaceMuted }]}
                >
                  <Text style={[styles.rangeStepBtnText, { color: colors.text }]}>›</Text>
                </Pressable>
              </View>
            </View>

            <Text style={[styles.rangeArrow, { color: colors.textMuted }]}>→</Text>

            <View style={styles.rangeStepperGroup}>
              <Text style={[styles.rangeStepperLabel, { color: colors.textMuted }]}>
                🏁 Bitiş Ayı
              </Text>
              <View
                style={[
                  styles.rangeStepperBox,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <Pressable
                  accessibilityLabel="Bitiş ayı önceki"
                  onPress={() => shiftCustomEnd(-1)}
                  style={[styles.rangeStepBtn, { backgroundColor: colors.surfaceMuted }]}
                >
                  <Text style={[styles.rangeStepBtnText, { color: colors.text }]}>‹</Text>
                </Pressable>
                <Text style={[styles.rangeStepMonthText, { color: colors.text }]}>
                  {formatMonthLabel(forecastWindow.lastMonth)}
                </Text>
                <Pressable
                  accessibilityLabel="Bitiş ayı sonraki"
                  onPress={() => shiftCustomEnd(1)}
                  style={[styles.rangeStepBtn, { backgroundColor: colors.surfaceMuted }]}
                >
                  <Text style={[styles.rangeStepBtnText, { color: colors.text }]}>›</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.rangeMetaActions}>
              <View style={[styles.rangeCountPill, { backgroundColor: colors.primarySoft }]}>
                <Text style={[styles.rangeCountText, { color: colors.primary }]}>
                  ✨ {forecastWindow.monthCount} Ay Seçili
                </Text>
              </View>

              <Pressable
                onPress={() => {
                  setCustomStartMonth(selectedMonth);
                  setCustomEndMonth(addMonths(selectedMonth, 3));
                }}
                style={[
                  styles.navStepBtn,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={[styles.navStepBtnText, { color: colors.textSecondary }]}>
                  ↩️ Seçili Aya Sıfırla
                </Text>
              </Pressable>
            </View>
          </View>
        )}

        <View style={styles.forecastGrid}>
          {forecastWindow.points.map((pt) => {
            const isSelected = pt.monthKey === selectedMonth;
            const netPos = pt.netBalance >= 0;

            return (
              <Pressable
                key={pt.monthKey}
                onPress={() => {
                  if (forecastMode === 'preset') {
                    const delta = diffMonths(selectedMonth, pt.monthKey);
                    setSelectedMonth(pt.monthKey);
                    setForecastOffset((prev) => prev - delta);
                  } else {
                    setSelectedMonth(pt.monthKey);
                  }
                }}
                style={({ pressed }) => [
                  styles.forecastCard,
                  {
                    backgroundColor: isSelected
                      ? colors.primarySoft
                      : colors.surfaceElevated,
                    borderColor: isSelected ? colors.primary : colors.border,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.forecastMonth,
                    { color: isSelected ? colors.primary : colors.text },
                  ]}
                >
                  {formatMonthLabel(pt.monthKey, true)}
                </Text>

                <Text style={[styles.forecastLine, { color: colors.success }]}>
                  ➕ Gelir: {formatCurrency(pt.totalIncome)}
                </Text>
                <Text style={[styles.forecastLine, { color: colors.warning }]}>
                  ➖ Gider: {formatCurrency(pt.totalExpense)}
                </Text>
                <Text
                  style={[
                    styles.forecastNet,
                    { color: netPos ? colors.success : colors.danger },
                  ]}
                >
                  🟰 Net: {formatCurrency(pt.netBalance)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Period Cumulative Total Strip */}
        <View
          style={[
            styles.periodSummaryStrip,
            { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.periodSummaryLabel, { color: colors.text }]}>
            {forecastMode === 'custom'
              ? `🧮 Seçili Aralık Toplamı (${formatMonthLabel(forecastWindow.firstMonth, true)} – ${formatMonthLabel(forecastWindow.lastMonth, true)} • ${forecastWindow.monthCount} Ay):`
              : `🧮 ${forecastSpan} Aylık Toplam:`}
          </Text>
          <View style={styles.periodMetricsRow}>
            <Text style={[styles.periodMetricText, { color: colors.success }]}>
              💵 Gelir: {formatCurrency(forecastWindow.periodTotals.totalIncome)}
            </Text>
            <Text style={[styles.periodMetricSep, { color: colors.textMuted }]}>•</Text>
            <Text style={[styles.periodMetricText, { color: colors.warning }]}>
              💸 Ödemeler (Gider): {formatCurrency(forecastWindow.periodTotals.totalExpense)}
            </Text>
            <Text style={[styles.periodMetricSep, { color: colors.textMuted }]}>•</Text>
            <Text
              style={[
                styles.periodMetricText,
                {
                  color:
                    forecastWindow.periodTotals.netBalance >= 0
                      ? colors.success
                      : colors.danger,
                },
              ]}
            >
              ⚖️ Net: {formatCurrency(forecastWindow.periodTotals.netBalance)}
            </Text>
          </View>
        </View>
      </View>

      {/* Filter & Search Bar */}
      <View
        style={[
          styles.filterBar,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.filterTabsRow}>
          {(
            [
              { key: 'all', label: `✨ Tümü (${counts.all})` },
              { key: 'recurring', label: `🔄 Düzenli Gelir (${counts.recurring})` },
              { key: 'one_time', label: `⚡ Anlık Gelir (${counts.one_time})` },
              { key: 'pending', label: `⏳ Bekleyen (${counts.pending})` },
              { key: 'received', label: `✅ Yatan (${counts.received})` },
            ] as const
          ).map((tab) => {
            const active = filterMode === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setFilterMode(tab.key)}
                style={[
                  styles.filterTab,
                  {
                    backgroundColor: active ? colors.primary : colors.surfaceElevated,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterTabText,
                    { color: active ? '#FFFFFF' : colors.textSecondary },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View
          style={[
            styles.searchBox,
            { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
          ]}
        >
          <Text style={styles.searchIcon}>🔍</Text>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Gelir adı veya not ara..."
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, { color: colors.text }]}
          />
          {searchQuery.length > 0 && (
            <Pressable onPress={() => setSearchQuery('')}>
              <Text style={[styles.clearSearch, { color: colors.textMuted }]}>✕</Text>
            </Pressable>
          )}
        </View>
      </View>

      {/* Income Cards Grid */}
      {filteredSnapshots.length === 0 ? (
        <View
          style={[
            styles.emptyBox,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={styles.emptyEmoji}>💰</Text>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            {formatMonthLabel(selectedMonth)} için kayıtlı gelir bulunmuyor
          </Text>
          <Text style={[styles.emptyDesc, { color: colors.textMuted }]}>
            Düzenli maaş/kira veya sadece bu aya özel anlık ek gelir ekleyerek hem aylık
            dengeni hem genel bilançonu anlık takip edebilirsin.
          </Text>
          <Pressable
            onPress={openAddIncome}
            style={[styles.emptyBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={styles.emptyBtnText}>+ İlk Gelirini Ekle (Maaş / Ek İş)</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.incomeGrid}>
          {filteredSnapshots.map((snap) => {
            const { item } = snap;
            const catMeta = INCOME_CATEGORY_MAP[item.category] ?? INCOME_CATEGORY_MAP.diger_gelir;
            const isConfirming = confirmDeleteId === item.id;
            const isAdjustOpen = adjustingId === item.id;
            const isCashBalance = item.category === 'mevcut_bakiye';
            const isRecurring = item.frequency === 'recurring';
            const isLimited = !isCashBalance && isRecurring && Boolean(item.endMonth);
            const limitedDurationCount = item.endMonth
              ? Math.max(1, diffMonths(item.startMonth, item.endMonth) + 1)
              : 0;

            return (
              <View
                key={item.id}
                style={[
                  styles.incomeCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: snap.isReceivedInTargetMonth
                      ? colors.success
                      : colors.borderStrong,
                  },
                ]}
              >
                <View style={styles.incomeCardTop}>
                  <View style={[styles.catBadge, { backgroundColor: colors.surfaceElevated }]}>
                    <Text style={[styles.catBadgeText, { color: colors.textSecondary }]}>
                      {catMeta.icon} {catMeta.label}
                    </Text>
                  </View>

                  <View style={styles.badgesRightRow}>
                    <View
                      style={[
                        styles.freqBadge,
                        styles.currencyCardBadge,
                        {
                          backgroundColor:
                            snap.currency === 'TRY'
                              ? colors.surfaceElevated
                              : colors.accentSoft,
                        },
                      ]}
                    >
                      <CurrencyFlagIcon currency={snap.currency} width={15} height={10} />
                      <Text
                        style={[
                          styles.freqBadgeText,
                          {
                            color:
                              snap.currency === 'TRY'
                                ? colors.textSecondary
                                : colors.accent,
                          },
                        ]}
                      >
                        {INCOME_CURRENCY_MAP[snap.currency].shortLabel}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.freqBadge,
                        {
                          backgroundColor: isCashBalance
                            ? colors.accentSoft
                            : isLimited
                              ? colors.warningSoft
                              : isRecurring
                                ? colors.successSoft
                                : colors.primarySoft,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.freqBadgeText,
                          {
                            color: isCashBalance
                              ? colors.accent
                              : isLimited
                                ? colors.warning
                                : isRecurring
                                  ? colors.success
                                  : colors.primary,
                          },
                        ]}
                      >
                        {isCashBalance
                          ? '🏦 DEVREDEN BAKİYE'
                          : isLimited
                            ? `📅 SÜRELİ (${limitedDurationCount} AY)`
                            : isRecurring
                              ? '🔄 DÜZENLİ GELİR'
                              : '⚡ ANLIK GELİR (BU AY)'}
                      </Text>
                    </View>
                  </View>
                </View>

                <View style={styles.incomeTitleBlock}>
                  <Text style={[styles.incomeTitle, { color: colors.text }]} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={[styles.incomeDateLine, { color: colors.textMuted }]}>
                    {isCashBalance
                      ? `🏦 Hesap / Nakit Bakiyesi • ${formatMonthLabel(item.startMonth, true)} itibarıyla devreder`
                      : `📅 Yatış Günü: Ayın ${item.depositDay}'i${
                          isLimited && item.endMonth
                            ? ` • ${formatMonthLabel(item.startMonth, true)} – ${formatMonthLabel(item.endMonth, true)} (${limitedDurationCount} Ay)`
                            : !snap.isActiveInTargetMonth
                              ? ` • Başlangıç: ${formatMonthLabel(item.startMonth, true)}`
                              : ''
                        }`}
                  </Text>
                </View>

                <View
                  style={[
                    styles.amountBox,
                    { backgroundColor: colors.surfaceMuted },
                  ]}
                >
                  <View style={styles.amountBoxLeft}>
                    <Text style={[styles.amountBoxLabel, { color: colors.textMuted }]}>
                      {formatMonthLabel(selectedMonth, true)} Tutarı
                    </Text>
                    {snap.currency !== 'TRY' && snap.isActiveInTargetMonth && (
                      <Text style={[styles.fxCardHint, { color: colors.textMuted }]}>
                        {formatForeignCurrency(snap.originalAmountInTargetMonth, snap.currency)} • Kur: {formatRateNumber(snap.effectiveRateUsed, 4)} ₺
                      </Text>
                    )}
                  </View>
                  <Text style={[styles.amountBoxValue, { color: colors.success }]}>
                    {snap.isActiveInTargetMonth
                      ? formatCurrency(snap.amountInTargetMonth)
                      : '0 ₺ (Bu ay yok)'}
                  </Text>
                </View>

                {snap.isActiveInTargetMonth && snap.amountInTargetMonth > 0 && (
                  <Pressable
                    onPress={() => void toggleIncomeMonthReceived(item.id, selectedMonth)}
                    style={({ pressed }) => [
                      styles.receivedBtn,
                      {
                        backgroundColor: snap.isReceivedInTargetMonth
                          ? colors.success
                          : colors.successSoft,
                        borderColor: colors.success,
                        opacity: pressed ? 0.85 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.receivedBtnText,
                        {
                          color: snap.isReceivedInTargetMonth
                            ? '#FFFFFF'
                            : colors.success,
                        },
                      ]}
                    >
                      {snap.isReceivedInTargetMonth
                        ? '✅ Hesaba Yattı'
                        : '✓ Hesaba Yattı İşaretle'}
                    </Text>
                  </Pressable>
                )}

                {item.notes ? (
                  <Text style={[styles.notesText, { color: colors.textMuted }]} numberOfLines={2}>
                    📝 {item.notes}
                  </Text>
                ) : null}

                {isAdjustOpen && (
                  <View
                    style={[
                      styles.adjustBox,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.borderStrong,
                      },
                    ]}
                  >
                    <Text style={[styles.adjustTitle, { color: colors.textSecondary }]}>
                      💸 Bakiye Güncelle / Harcama Düş ({formatMonthLabel(selectedMonth, true)})
                    </Text>
                    <TextInput
                      value={adjustAmountInput}
                      onChangeText={setAdjustAmountInput}
                      keyboardType="decimal-pad"
                      placeholder="Tutar (ör. 35)"
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.adjustInput,
                        {
                          backgroundColor: colors.surface,
                          borderColor: colors.border,
                          color: colors.text,
                        },
                      ]}
                    />
                    <View style={styles.adjustActionsRow}>
                      <Pressable
                        disabled={isAdjusting}
                        onPress={() =>
                          void handleApplyBalanceAdjust(item, snap.originalAmountInTargetMonth, -1)
                        }
                        style={[
                          styles.adjustBtn,
                          { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
                        ]}
                      >
                        <Text style={[styles.adjustBtnText, { color: colors.danger }]}>
                          − Düş (Harcadım)
                        </Text>
                      </Pressable>

                      <Pressable
                        disabled={isAdjusting}
                        onPress={() =>
                          void handleApplyBalanceAdjust(item, snap.originalAmountInTargetMonth, 1)
                        }
                        style={[
                          styles.adjustBtn,
                          { backgroundColor: colors.successSoft, borderColor: colors.success },
                        ]}
                      >
                        <Text style={[styles.adjustBtnText, { color: colors.success }]}>
                          + Ekle
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() => {
                          setAdjustingId(null);
                          setAdjustAmountInput('');
                        }}
                        style={[
                          styles.adjustBtn,
                          { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                        ]}
                      >
                        <Text style={[styles.adjustBtnText, { color: colors.textMuted }]}>
                          İptal
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                )}

                <View style={[styles.cardFooter, { borderTopColor: colors.border }]}>
                  {snap.isActiveInTargetMonth && snap.amountInTargetMonth > 0 && !isConfirming && (
                    <Pressable
                      onPress={() => {
                        setAdjustingId(isAdjustOpen ? null : item.id);
                        setAdjustAmountInput('');
                      }}
                      style={({ pressed }) => [
                        styles.footerBtn,
                        {
                          backgroundColor: isAdjustOpen ? colors.warningSoft : colors.primarySoft,
                          borderColor: isAdjustOpen ? colors.warning : 'transparent',
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.footerBtnText,
                          { color: isAdjustOpen ? colors.warning : colors.primary },
                        ]}
                      >
                        💸 Harcadım / Güncelle
                      </Text>
                    </Pressable>
                  )}

                  <Pressable
                    onPress={() => openEditIncome(item)}
                    style={({ pressed }) => [
                      styles.footerBtn,
                      {
                        backgroundColor: colors.surfaceElevated,
                        borderColor: colors.border,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}
                  >
                    <Text style={[styles.footerBtnText, { color: colors.textSecondary }]}>
                      ✏️ Düzenle
                    </Text>
                  </Pressable>

                  {isConfirming ? (
                    <View style={styles.confirmRow}>
                      <Pressable
                        onPress={() => {
                          setConfirmDeleteId(null);
                          void deleteIncomeItem(item.id);
                        }}
                        style={[
                          styles.footerBtn,
                          { backgroundColor: colors.danger, borderColor: colors.danger },
                        ]}
                      >
                        <Text style={[styles.footerBtnText, { color: '#FFFFFF' }]}>
                          ✅ Sil Onayla
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => setConfirmDeleteId(null)}
                        style={[
                          styles.footerBtn,
                          {
                            backgroundColor: colors.surfaceElevated,
                            borderColor: colors.border,
                          },
                        ]}
                      >
                        <Text style={[styles.footerBtnText, { color: colors.textMuted }]}>
                          İptal
                        </Text>
                      </Pressable>
                    </View>
                  ) : (
                    <Pressable
                      onPress={() => setConfirmDeleteId(item.id)}
                      style={({ pressed }) => [
                        styles.footerBtn,
                        {
                          backgroundColor: colors.dangerSoft,
                          borderColor: 'transparent',
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.footerBtnText, { color: colors.danger }]}>
                        🗑️ Sil
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* Add / Edit Income Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setModalVisible(false)}
      >
        {modalVisible ? (
          <IncomeFormContent
            key={editingIncome?.id ?? 'new'}
            editingIncome={editingIncome}
            onClose={() => {
              setModalVisible(false);
              setEditingIncome(null);
            }}
          />
        ) : null}
      </Modal>

      <BalanceHistoryModal
        visible={historyModalVisible}
        onClose={() => setHistoryModalVisible(false)}
      />

      <AppFooter />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  content: {
    paddingTop: 22,
    gap: 18,
    maxWidth: 1200,
    width: '100%',
    alignSelf: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
  },
  headerLeft: {
    flex: 1,
    minWidth: 220,
  },
  pageTitle: {
    fontSize: 24,
    fontWeight: '800',
  },
  pageSubtitle: {
    fontSize: 13,
    marginTop: 3,
    lineHeight: 19,
  },
  headerControls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  },
  addBtn: {
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  heroCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    gap: 16,
  },
  heroTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  heroBalanceBlock: {
    gap: 4,
  },
  heroLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  heroNetAmount: {
    fontSize: 32,
    fontWeight: '900',
  },
  statusPill: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  allocationBlock: {
    gap: 6,
  },
  allocTrack: {
    height: 10,
    borderRadius: 999,
    flexDirection: 'row',
    overflow: 'hidden',
  },
  allocSegment: {
    height: '100%',
  },
  allocLabelsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 8,
  },
  allocLabelText: {
    fontSize: 11,
    fontWeight: '700',
  },
  kpiStrip: {
    borderTopWidth: 1,
    paddingTop: 14,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  kpiBox: {
    flex: 1,
    minWidth: 150,
    gap: 2,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  kpiValue: {
    fontSize: 18,
    fontWeight: '800',
  },
  kpiSub: {
    fontSize: 11,
    fontWeight: '600',
  },
  forecastPanel: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  forecastHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  forecastTitleBlock: {
    gap: 2,
    flexShrink: 1,
  },
  forecastControlsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  spanPillsGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  spanPillBtn: {
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  spanPillText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  navBtnsGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  navStepBtn: {
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  navStepBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  periodSummaryStrip: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  periodSummaryLabel: {
    fontSize: 12,
    fontWeight: '800',
  },
  periodMetricsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  periodMetricText: {
    fontSize: 12,
    fontWeight: '800',
  },
  periodMetricSep: {
    fontSize: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  sectionHint: {
    fontSize: 12,
  },
  forecastGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  forecastCard: {
    flexGrow: 1,
    flexBasis: 160,
    minWidth: 145,
    borderRadius: 13,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  forecastMonth: {
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 2,
  },
  forecastLine: {
    fontSize: 11,
    fontWeight: '700',
  },
  forecastNet: {
    fontSize: 12,
    fontWeight: '800',
    marginTop: 2,
  },
  filterBar: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  filterTabsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterTab: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  filterTabText: {
    fontSize: 12,
    fontWeight: '700',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  searchIcon: {
    fontSize: 14,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 2,
  },
  clearSearch: {
    fontSize: 14,
    paddingHorizontal: 4,
  },
  emptyBox: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 32,
    alignItems: 'center',
    gap: 10,
  },
  emptyEmoji: {
    fontSize: 34,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  emptyDesc: {
    fontSize: 13,
    textAlign: 'center',
    maxWidth: 460,
    lineHeight: 19,
  },
  emptyBtn: {
    marginTop: 4,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  emptyBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  incomeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  incomeCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    minWidth: 270,
    flexGrow: 1,
    flexBasis: 300,
    gap: 12,
    overflow: 'hidden',
  },
  incomeCardTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  catBadge: {
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  catBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  freqBadge: {
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  freqBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  incomeTitleBlock: {
    gap: 3,
  },
  incomeTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  incomeDateLine: {
    fontSize: 12,
    fontWeight: '600',
  },
  amountBox: {
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  amountBoxLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  amountBoxValue: {
    fontSize: 16,
    fontWeight: '800',
  },
  receivedBtn: {
    borderRadius: 11,
    borderWidth: 1,
    paddingVertical: 9,
    alignItems: 'center',
  },
  receivedBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  notesText: {
    fontSize: 12,
  },
  cardFooter: {
    borderTopWidth: 1,
    paddingTop: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  confirmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  footerBtn: {
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  footerBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 14,
  },
  modalCard: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '92%',
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    gap: 12,
  },
  headerTitleWrap: {
    flex: 1,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  modalSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 16,
    fontWeight: '700',
  },
  formScroll: {
    flexGrow: 0,
  },
  modalBody: {
    padding: 20,
    gap: 14,
  },
  errorBox: {
    borderRadius: 10,
    padding: 10,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '700',
  },
  fieldGroup: {
    gap: 7,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  freqRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  freqPill: {
    flex: 1,
    minWidth: 145,
    borderRadius: 11,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  freqPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  templateChip: {
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  templateChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  catChip: {
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  catChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  input: {
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  colHalf: {
    flex: 1,
    gap: 6,
  },
  monthStepper: {
    borderRadius: 11,
    borderWidth: 1,
    padding: 5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: {
    fontSize: 18,
    fontWeight: '800',
  },
  stepMonthLabel: {
    fontSize: 14,
    fontWeight: '800',
  },
  receivedTogglePill: {
    borderRadius: 11,
    borderWidth: 1,
    padding: 12,
  },
  receivedToggleText: {
    fontSize: 12,
    fontWeight: '700',
  },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderTopWidth: 1,
  },
  cancelBtn: {
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  saveBtn: {
    borderRadius: 11,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  fxStripCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  fxStripTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  fxRatesInfo: {
    flex: 1,
    minWidth: 240,
    gap: 4,
  },
  fxRateHeadlineRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  fxRateTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  fxBonusPill: {
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  fxBonusPillText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  fxRateSub: {
    fontSize: 11,
    fontWeight: '600',
  },
  fxButtonsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  fxActionBtn: {
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  fxActionBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  manualRateRow: {
    borderTopWidth: 1,
    paddingTop: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  manualRateInput: {
    width: 120,
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
  },
  fxPreviewBox: {
    borderRadius: 10,
    padding: 10,
  },
  fxPreviewText: {
    fontSize: 12,
    fontWeight: '800',
  },
  badgesRightRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    flexShrink: 1,
    gap: 6,
    justifyContent: 'flex-start',
  },
  amountBoxLeft: {
    gap: 2,
    flex: 1,
  },
  fxCardHint: {
    fontSize: 11,
    fontWeight: '600',
  },
  currencyCardBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  currencyChipInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fxPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fxFlagTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  customRangeBar: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  },
  rangeStepperGroup: {
    gap: 4,
    minWidth: 175,
  },
  rangeStepperLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  rangeStepperBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rangeStepBtn: {
    width: 28,
    height: 28,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rangeStepBtnText: {
    fontSize: 16,
    fontWeight: '800',
  },
  rangeStepMonthText: {
    fontSize: 13,
    fontWeight: '800',
  },
  rangeArrow: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 14,
  },
  rangeMetaActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginLeft: 'auto',
  },
  rangeCountPill: {
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  rangeCountText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  oneTimeHintBox: {
    borderRadius: 10,
    padding: 10,
    marginTop: 2,
  },
  oneTimeHintText: {
    fontSize: 11.5,
    fontWeight: '700',
    lineHeight: 16,
  },
  overallCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    gap: 16,
  },
  overallTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 14,
  },
  overallHeadlineBlock: {
    flex: 1,
    minWidth: 240,
    gap: 4,
  },
  overallEyebrowPill: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 2,
  },
  overallEyebrowText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  overallTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  overallSubtitle: {
    fontSize: 12,
    lineHeight: 17,
  },
  overallNetRight: {
    alignItems: 'flex-end',
    gap: 6,
  },
  overallNetAmount: {
    fontSize: 30,
    fontWeight: '900',
  },
  overallStatusBadge: {
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  overallStatusText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  overallColumns: {
    gap: 12,
  },
  overallColumnsWide: {
    flexDirection: 'row',
  },
  overallColCard: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 9,
  },
  overallColHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 2,
  },
  overallColTitle: {
    fontSize: 13,
    fontWeight: '800',
    flexShrink: 1,
  },
  overallColTotal: {
    fontSize: 15,
    fontWeight: '900',
    flexShrink: 0,
  },
  overallItemRow: {
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  overallItemLabel: {
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
  },
  overallItemVal: {
    fontSize: 13,
    fontWeight: '800',
  },
  durationSection: {
    gap: 8,
    marginTop: 4,
  },
  durationInputRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  durationInput: {
    width: 64,
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  adjustBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 11,
    gap: 8,
  },
  adjustTitle: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  adjustInput: {
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 8,
    fontSize: 13,
    fontWeight: '700',
  },
  adjustActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  adjustBtn: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  adjustBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
});
