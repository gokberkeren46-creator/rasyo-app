import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { CreatePaymentInput, useFinance } from '../context/FinanceContext';
import { getAccountKindPalette, getThemeColors } from '../theme/colors';
import {
  BANK_OPTIONS,
  BankKey,
  CARD_PRESET_META,
  INSTALLMENT_PRESETS,
  PAYMENT_CATEGORIES,
  PaymentCategory,
  PaymentItem,
  PaymentType,
  inferBankKeyFromName,
} from '../types/finance';
import { addMonths, formatCurrency, formatMonthLabel } from '../utils/installmentMath';
import { BankLogo, resolveCardBranding } from './BankBrandLogos';

interface PaymentFormModalProps {
  visible: boolean;
  editingItem: PaymentItem | null;
  onClose: () => void;
}

type FormPaymentMode =
  | 'one_time'
  | 'interest_free'
  | 'with_interest'
  | 'recurring_legacy';

type TargetInstrument = 'card' | 'loan';

const LOAN_EXTENDED_PRESETS = [2, 3, 4, 6, 9, 12, 18, 24, 36];

function parseNumericInput(raw: string): number {
  const cleaned = String(raw || '').replace(/\s+/g, '').replace(',', '.');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function normalizeAccountKey(raw: string): string {
  return raw
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/Ş/g, 's')
    .replace(/ş/g, 's')
    .replace(/Ğ/g, 'g')
    .replace(/ğ/g, 'g')
    .replace(/Ü/g, 'u')
    .replace(/ü/g, 'u')
    .replace(/Ö/g, 'o')
    .replace(/ö/g, 'o')
    .replace(/Ç/g, 'c')
    .replace(/ç/g, 'c')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function detectInitialMode(editingItem: PaymentItem | null): FormPaymentMode {
  if (!editingItem) return 'interest_free';
  if (editingItem.type === 'one_time') return 'one_time';
  if (editingItem.type === 'recurring') return 'recurring_legacy';
  const schedule = editingItem.monthlyAmounts;
  if (schedule) {
    const positiveVals = Object.keys(schedule)
      .sort()
      .map((m) => schedule[m] ?? 0)
      .filter((v) => v > 0);
    if (positiveVals.length >= 2) {
      const first = positiveVals[0];
      const hasVariance = positiveVals.some((v) => Math.abs(v - first) > 0.02);
      if (hasVariance) return 'with_interest';
    }
  }
  return 'interest_free';
}

function buildInitialManualAmounts(editingItem: PaymentItem | null): string[] {
  if (!editingItem?.monthlyAmounts) return [];
  const sortedKeys = Object.keys(editingItem.monthlyAmounts).sort();
  if (sortedKeys.length === 0) return [];
  return sortedKeys.map((m) => {
    const val = editingItem.monthlyAmounts?.[m] ?? 0;
    return val > 0 ? String(val) : '';
  });
}

const PaymentFormContent: React.FC<{
  editingItem: PaymentItem | null;
  onClose: () => void;
}> = ({ editingItem, onClose }) => {
  const {
    items,
    cards,
    themeMode,
    selectedMonth,
    setActiveScreen,
    addCardAccount,
    addPaymentItem,
    updatePaymentItem,
    deletePaymentItem,
  } = useFinance();

  const colors = getThemeColors(themeMode);
  const cardPalette = getAccountKindPalette(false, themeMode);
  const loanPalette = getAccountKindPalette(true, themeMode);

  // Build Credit-Card-ONLY list (excludes all loans!)
  const creditCardOptions = useMemo(() => {
    const cardRecordByNorm = new Map<string, (typeof cards)[number]>();
    cards.forEach((c) => {
      cardRecordByNorm.set(normalizeAccountKey(c.name), c);
    });

    const displayByNorm = new Map<string, string>();
    cards
      .filter((c) => !c.isLoan && c.name.trim())
      .forEach((c) => {
        const key = normalizeAccountKey(c.name);
        if (!displayByNorm.has(key)) {
          displayByNorm.set(key, c.name.trim());
        }
      });

    items
      .filter((i) => !i.isArchived && !i.isLoan && i.cardName?.trim())
      .forEach((i) => {
        const key = normalizeAccountKey(i.cardName);
        const registered = cardRecordByNorm.get(key);
        if (registered?.isLoan) return;
        if (!displayByNorm.has(key)) {
          displayByNorm.set(key, i.cardName.trim());
        }
      });

    const getDueDay = (name: string): number => {
      const rec = cardRecordByNorm.get(normalizeAccountKey(name));
      if (rec) return rec.dueDay;
      return CARD_PRESET_META[name]?.dueDay ?? 99;
    };

    return Array.from(displayByNorm.values()).sort((a, b) => {
      const diff = getDueDay(a) - getDueDay(b);
      if (diff !== 0) return diff;
      return a.localeCompare(b, 'tr');
    });
  }, [cards, items]);

  const initialCardName = editingItem?.cardName ?? creditCardOptions[0] ?? '';
  const initialCardRec = cards.find(
    (c) => normalizeAccountKey(c.name) === normalizeAccountKey(initialCardName)
  );
  const initialPreset = initialCardRec
    ? {
        statementDay: initialCardRec.statementDay,
        dueDay: initialCardRec.dueDay,
        isLoan: initialCardRec.isLoan,
      }
    : CARD_PRESET_META[initialCardName];

  const [targetKind, setTargetKind] = useState<TargetInstrument>(
    editingItem?.isLoan ? 'loan' : 'card'
  );
  const [paymentMode, setPaymentMode] = useState<FormPaymentMode>(() =>
    detectInitialMode(editingItem)
  );
  const [title, setTitle] = useState(editingItem?.title ?? '');
  const [category, setCategory] = useState<PaymentCategory>(
    editingItem?.category ?? 'teknoloji'
  );
  const [cardName, setCardName] = useState(initialCardName);
  const [customCardMode, setCustomCardMode] = useState(
    editingItem
      ? !editingItem.isLoan && !creditCardOptions.includes(editingItem.cardName)
      : creditCardOptions.length === 0
  );

  // New standalone loan state (used when targetKind === 'loan' & !editingItem)
  const [loanNameInput, setLoanNameInput] = useState('');
  const [loanBankKey, setLoanBankKey] = useState<BankKey>('qnb');
  const [loanBankTouched, setLoanBankTouched] = useState(false);

  const [isLoan, setIsLoan] = useState<boolean>(
    editingItem ? Boolean(editingItem.isLoan) : false
  );
  const [statementDayInput, setStatementDayInput] = useState(
    editingItem?.statementDay
      ? String(editingItem.statementDay)
      : initialPreset?.statementDay
        ? String(initialPreset.statementDay)
        : ''
  );
  const [dueDayInput, setDueDayInput] = useState(
    editingItem
      ? String(editingItem.dueDay)
      : initialPreset
        ? String(initialPreset.dueDay)
        : '15'
  );

  const [calcMode, setCalcMode] = useState<'monthly' | 'total'>('monthly');
  const [amountInput, setAmountInput] = useState(
    editingItem && editingItem.monthlyAmount > 0 ? String(editingItem.monthlyAmount) : ''
  );
  const [installmentCountInput, setInstallmentCountInput] = useState(
    editingItem ? String(Math.max(1, editingItem.totalInstallments)) : '6'
  );
  const [alreadyPaidInput, setAlreadyPaidInput] = useState(
    editingItem ? String(editingItem.paidMonths.length) : '0'
  );
  const [anchorMonth, setAnchorMonth] = useState(
    editingItem?.startMonth ?? selectedMonth
  );
  const [manualAmounts, setManualAmounts] = useState<string[]>(() =>
    buildInitialManualAmounts(editingItem)
  );
  const [notes, setNotes] = useState(
    editingItem?.notes?.replace(/\s*\(Aktif borç yok\)/gi, '') ?? ''
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const effectiveIsLoan = !editingItem ? targetKind === 'loan' : isLoan;

  const parsedCount = Math.max(
    1,
    Math.min(120, Math.round(parseNumericInput(installmentCountInput)) || 1)
  );

  const handleSelectInstrument = (next: TargetInstrument) => {
    setTargetKind(next);
    setErrorMsg(null);
    if (next === 'loan') {
      setIsLoan(true);
      setCategory('kredi');
      if (paymentMode === 'one_time') {
        setPaymentMode('with_interest');
      }
    } else {
      setIsLoan(false);
      if (category === 'kredi') {
        setCategory('teknoloji');
      }
      const nextCard = creditCardOptions[0] ?? '';
      if (!cardName || !creditCardOptions.includes(cardName)) {
        setCardName(nextCard);
        const rec = cards.find(
          (c) => normalizeAccountKey(c.name) === normalizeAccountKey(nextCard)
        );
        if (rec) {
          setStatementDayInput(rec.statementDay ? String(rec.statementDay) : '');
          setDueDayInput(String(rec.dueDay));
        }
      }
    }
  };

  const handleSelectExistingCard = (selectedName: string) => {
    setCardName(selectedName);
    setErrorMsg(null);
    const cardRecord = cards.find(
      (c) => normalizeAccountKey(c.name) === normalizeAccountKey(selectedName)
    );
    const found = items.find(
      (i) =>
        !i.isArchived &&
        !i.isLoan &&
        (normalizeAccountKey(i.cardName) === normalizeAccountKey(selectedName) ||
          normalizeAccountKey(i.title) === normalizeAccountKey(selectedName))
    );
    const preset = cardRecord
      ? {
          statementDay: cardRecord.statementDay,
          dueDay: cardRecord.dueDay,
          isLoan: cardRecord.isLoan,
        }
      : found
        ? {
            statementDay: found.statementDay,
            dueDay: found.dueDay,
            isLoan: Boolean(found.isLoan),
          }
        : CARD_PRESET_META[selectedName];

    if (preset && !editingItem) {
      setIsLoan(false);
      setStatementDayInput(preset.statementDay ? String(preset.statementDay) : '');
      setDueDayInput(String(preset.dueDay));
    }
  };

  const handleLoanNameChange = (txt: string) => {
    setLoanNameInput(txt);
    setErrorMsg(null);
    if (!loanBankTouched) {
      const inferred = inferBankKeyFromName(txt);
      if (inferred !== 'other') {
        setLoanBankKey(inferred);
      }
    }
  };

  const handleManualAmountChange = (idx: number, raw: string) => {
    setErrorMsg(null);
    setManualAmounts((prev) => {
      const next = [...prev];
      while (next.length <= idx) next.push('');
      next[idx] = raw;
      return next;
    });
  };

  const handleApplyFirstToAll = () => {
    const firstVal = manualAmounts[0]?.trim() ?? '';
    if (parseNumericInput(firstVal) <= 0) {
      setErrorMsg('Önce 1. taksit tutarını girin, ardından tüm aylara uygulayabilirsiniz.');
      return;
    }
    setErrorMsg(null);
    setManualAmounts(Array.from({ length: parsedCount }, () => firstVal));
  };

  const matchingExistingCard =
    !editingItem && targetKind === 'card' && !customCardMode
      ? items.find(
          (i) =>
            !i.isArchived &&
            !i.isLoan &&
            (normalizeAccountKey(i.cardName) === normalizeAccountKey(cardName) ||
              normalizeAccountKey(i.title) === normalizeAccountKey(cardName))
        )
      : undefined;

  const parsedAmount = parseNumericInput(amountInput);
  const parsedAlreadyPaid = Math.max(
    0,
    Math.min(
      Math.max(0, parsedCount - 1),
      Math.round(Number(alreadyPaidInput.replace(/\D/g, '')) || 0)
    )
  );

  // Live preview for Interest-Free & One-Time / Legacy Recurring
  const computedEqualPreview = useMemo(() => {
    if (paymentMode === 'one_time' || paymentMode === 'recurring_legacy') {
      return {
        monthlyAmount: parsedAmount,
        totalAmount: parsedAmount,
        startMonth: anchorMonth,
        endMonth: anchorMonth,
        remainingInstallments: 1,
        remainingDebt: parsedAmount,
      };
    }

    const monthlyAmount =
      calcMode === 'monthly'
        ? parsedAmount
        : Math.round((parsedAmount / parsedCount) * 100) / 100;
    const totalAmount =
      calcMode === 'total'
        ? parsedAmount
        : Math.round(parsedAmount * parsedCount * 100) / 100;

    const startMonth = editingItem
      ? anchorMonth
      : addMonths(anchorMonth, -parsedAlreadyPaid);
    const endMonth = addMonths(startMonth, parsedCount - 1);
    const paidCount = editingItem ? editingItem.paidMonths.length : parsedAlreadyPaid;
    const remainingInstallments = Math.max(0, parsedCount - paidCount);
    const remainingDebt = Math.max(0, remainingInstallments * monthlyAmount);

    return {
      monthlyAmount,
      totalAmount,
      startMonth,
      endMonth,
      remainingInstallments,
      remainingDebt,
    };
  }, [
    paymentMode,
    parsedAmount,
    parsedCount,
    parsedAlreadyPaid,
    calcMode,
    anchorMonth,
    editingItem,
  ]);

  // Manual row list + totals for With-Interest Installments
  const manualScheduleRows = useMemo(() => {
    return Array.from({ length: parsedCount }, (_, idx) => {
      const monthKey = addMonths(anchorMonth, idx);
      const rawText = manualAmounts[idx] ?? '';
      const numeric = parseNumericInput(rawText);
      return { idx, monthKey, rawText, numeric };
    });
  }, [parsedCount, anchorMonth, manualAmounts]);

  const manualSummary = useMemo(() => {
    let totalAmount = 0;
    let filledCount = 0;
    for (const row of manualScheduleRows) {
      if (row.numeric > 0) {
        totalAmount += row.numeric;
        filledCount += 1;
      }
    }
    totalAmount = Math.round(totalAmount * 100) / 100;
    const firstAmount = manualScheduleRows[0]?.numeric ?? 0;
    const endMonth =
      manualScheduleRows[manualScheduleRows.length - 1]?.monthKey ?? anchorMonth;
    return { totalAmount, filledCount, firstAmount, endMonth };
  }, [manualScheduleRows, anchorMonth]);

  const handleSubmit = async () => {
    if (!editingItem && targetKind === 'loan') {
      if (!loanNameInput.trim()) {
        setErrorMsg('Lütfen oluşturacağınız kredinin adını yazın (ör. Garanti Kredi).');
        return;
      }
    } else if (!editingItem && targetKind === 'card') {
      if (customCardMode && !cardName.trim()) {
        setErrorMsg('Lütfen yeni kredi kartı adını yazın.');
        return;
      }
      if (!customCardMode && !cardName.trim() && !title.trim()) {
        setErrorMsg('Lütfen bir kredi kartı seçin.');
        return;
      }
    } else if (editingItem && !title.trim()) {
      setErrorMsg('Lütfen harcama veya kredi adını yazın.');
      return;
    }

    const cleanDueDay = Math.min(31, Math.max(1, Math.round(Number(dueDayInput) || 15)));
    const rawStatement = Math.round(Number(statementDayInput) || 0);
    const cleanStatementDay =
      !effectiveIsLoan && rawStatement >= 1 && rawStatement <= 31
        ? rawStatement
        : undefined;

    let resolvedType: PaymentType = 'installment';
    let finalMonthlyAmount = computedEqualPreview.monthlyAmount;
    let finalTotalAmount = computedEqualPreview.totalAmount;
    let finalTotalInstallments = 1;
    let finalStartMonth = computedEqualPreview.startMonth;
    let finalPaidMonths: string[] = editingItem ? editingItem.paidMonths : [];
    let finalMonthlyAmounts: Record<string, number> | undefined =
      editingItem?.monthlyAmounts;

    if (paymentMode === 'with_interest') {
      const missingRow = manualScheduleRows.find((r) => r.numeric <= 0);
      if (missingRow) {
        setErrorMsg(
          `Lütfen ${missingRow.idx + 1}. taksit (${formatMonthLabel(
            missingRow.monthKey,
            true
          )}) için geçerli bir tutar girin.`
        );
        return;
      }

      const scheduleMap: Record<string, number> = {};
      manualScheduleRows.forEach((r) => {
        scheduleMap[r.monthKey] = Math.round(r.numeric * 100) / 100;
      });

      resolvedType = 'installment';
      finalMonthlyAmounts = scheduleMap;
      finalMonthlyAmount = Math.round(manualSummary.firstAmount * 100) / 100;
      finalTotalAmount = manualSummary.totalAmount;
      finalTotalInstallments = parsedCount;
      finalStartMonth = anchorMonth;
      if (editingItem) {
        finalPaidMonths = editingItem.paidMonths.filter((m) => (scheduleMap[m] ?? 0) > 0);
      } else {
        finalPaidMonths = [];
      }
    } else if (paymentMode === 'interest_free') {
      if (computedEqualPreview.monthlyAmount <= 0) {
        setErrorMsg('Lütfen 0’dan büyük geçerli bir tutar girin.');
        return;
      }
      resolvedType = 'installment';
      finalTotalInstallments = parsedCount;

      if (!editingItem && parsedAlreadyPaid > 0) {
        finalPaidMonths = [];
        for (let i = 0; i < parsedAlreadyPaid; i += 1) {
          finalPaidMonths.push(addMonths(computedEqualPreview.startMonth, i));
        }
      }

      if (editingItem) {
        const existingSchedule = editingItem.monthlyAmounts ?? {};
        const keys = Object.keys(existingSchedule);
        const rebuilt: Record<string, number> = {};
        for (let i = 0; i < parsedCount; i += 1) {
          rebuilt[addMonths(anchorMonth, i)] = computedEqualPreview.monthlyAmount;
        }
        const uniqueAmounts = new Set(Object.values(existingSchedule));
        const shouldRebuild =
          keys.length === 0 ||
          editingItem.totalAmount === 0 ||
          uniqueAmounts.size <= 1 ||
          parsedCount !== editingItem.totalInstallments ||
          Math.abs(computedEqualPreview.monthlyAmount - editingItem.monthlyAmount) > 0.01;
        if (shouldRebuild) {
          finalMonthlyAmounts = rebuilt;
        }
      } else {
        finalMonthlyAmounts = undefined;
      }
    } else if (paymentMode === 'one_time') {
      if (parsedAmount <= 0) {
        setErrorMsg('Lütfen 0’dan büyük geçerli bir ödeme tutarı girin.');
        return;
      }
      resolvedType = 'one_time';
      finalMonthlyAmount = Math.round(parsedAmount * 100) / 100;
      finalTotalAmount = finalMonthlyAmount;
      finalTotalInstallments = 1;
      finalStartMonth = anchorMonth;
      if (editingItem) {
        finalMonthlyAmounts = { [anchorMonth]: finalMonthlyAmount };
      } else {
        finalMonthlyAmounts = undefined;
      }
    } else {
      // legacy recurring edit preservation
      if (parsedAmount <= 0) {
        setErrorMsg('Lütfen 0’dan büyük geçerli bir aylık tutar girin.');
        return;
      }
      resolvedType = 'recurring';
      finalMonthlyAmount = Math.round(parsedAmount * 100) / 100;
      finalTotalAmount = finalMonthlyAmount;
      finalTotalInstallments = 1;
      finalStartMonth = anchorMonth;
      finalMonthlyAmounts = undefined;
    }

    const cleanedNotes = notes.replace(/\s*\(Aktif borç yok\)/gi, '').trim();

    let effectiveCardName = cardName.trim() || title.trim() || 'Genel';
    let effectiveTitle = title.trim() || `${effectiveCardName} Harcaması`;
    let forceCreateNewColumn = !editingItem && customCardMode;

    if (!editingItem && targetKind === 'loan') {
      effectiveCardName = loanNameInput.trim();
      effectiveTitle = title.trim() || effectiveCardName;
      forceCreateNewColumn = true;
    }

    const presetMeta =
      !effectiveIsLoan && !customCardMode ? CARD_PRESET_META[effectiveCardName] : undefined;

    const payload: CreatePaymentInput = {
      title: effectiveTitle,
      type: resolvedType,
      category: effectiveIsLoan ? 'kredi' : category,
      cardName: effectiveCardName,
      isLoan: effectiveIsLoan,
      statementDay: cleanStatementDay,
      dueNote: editingItem?.dueNote ?? presetMeta?.dueNote,
      monthlyAmount: finalMonthlyAmount,
      monthlyAmounts: finalMonthlyAmounts,
      totalAmount: finalMonthlyAmounts
        ? Object.values(finalMonthlyAmounts).reduce((s, v) => s + v, 0)
        : finalTotalAmount,
      totalInstallments: finalTotalInstallments,
      startMonth: finalStartMonth,
      dueDay: cleanDueDay,
      paidMonths: finalPaidMonths,
      notes: cleanedNotes || undefined,
      createNewCardColumn: forceCreateNewColumn,
    };

    setIsSaving(true);
    try {
      if (editingItem) {
        await updatePaymentItem(editingItem.id, payload);
      } else {
        if (targetKind === 'loan') {
          const alreadyHasCard = cards.some(
            (c) => normalizeAccountKey(c.name) === normalizeAccountKey(effectiveCardName)
          );
          if (!alreadyHasCard) {
            await addCardAccount({
              name: effectiveCardName,
              bankKey: loanBankKey,
              isLoan: true,
              dueDay: cleanDueDay,
            });
          }
        } else if (customCardMode) {
          const alreadyHasCard = cards.some(
            (c) => normalizeAccountKey(c.name) === normalizeAccountKey(effectiveCardName)
          );
          if (!alreadyHasCard) {
            await addCardAccount({
              name: effectiveCardName,
              bankKey: inferBankKeyFromName(effectiveCardName),
              isLoan: false,
              statementDay: cleanStatementDay,
              dueDay: cleanDueDay,
            });
          }
        }
        await addPaymentItem(payload);
      }
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const presetChips = effectiveIsLoan ? LOAN_EXTENDED_PRESETS : INSTALLMENT_PRESETS;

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
          {
            backgroundColor: colors.surface,
            borderColor: colors.borderStrong,
          },
        ]}
      >
        {/* Modal Header */}
        <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
          <View style={styles.modalHeaderTextWrap}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {editingItem ? '✏️ Ödemeyi / Krediyi Düzenle' : '➕ Yeni Taksit / Ödeme Ekle'}
            </Text>
            <Text style={[styles.modalSubtitle, { color: colors.textMuted }]}>
              {paymentMode === 'with_interest'
                ? 'Taksit tutarlarını her ay için elle gir — toplam geri ödeme anlık hesaplanır'
                : paymentMode === 'interest_free'
                  ? 'Aylık eşit vade farksız taksit ve bitiş ayı otomatik hesaplanır'
                  : 'Sadece seçili ayda görünecek tekil ödeme'}
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            style={[styles.closeBtn, { backgroundColor: colors.surfaceElevated }]}
          >
            <Text style={[styles.closeBtnText, { color: colors.textSecondary }]}>✕</Text>
          </Pressable>
        </View>

        <ScrollView
          style={styles.formScroll}
          contentContainerStyle={styles.formContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {errorMsg && (
            <View style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}>
              <Text style={[styles.errorText, { color: colors.danger }]}>⚠️ {errorMsg}</Text>
            </View>
          )}

          {/* Top Destination Switch when Adding: Credit Card vs New Standalone Loan */}
          {!editingItem && (
            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                Nereye Eklensin?
              </Text>
              <View style={styles.destToggleRow}>
                <Pressable
                  onPress={() => handleSelectInstrument('card')}
                  style={[
                    styles.destPill,
                    {
                      backgroundColor:
                        targetKind === 'card'
                          ? cardPalette.badgeBg
                          : colors.surfaceElevated,
                      borderColor:
                        targetKind === 'card' ? cardPalette.accent : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.destPillText,
                      {
                        color:
                          targetKind === 'card'
                            ? cardPalette.badgeText
                            : colors.textSecondary,
                      },
                    ]}
                  >
                    💳 Kredi Kartına Ekle
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => handleSelectInstrument('loan')}
                  style={[
                    styles.destPill,
                    {
                      backgroundColor:
                        targetKind === 'loan'
                          ? loanPalette.badgeBg
                          : colors.surfaceElevated,
                      borderColor:
                        targetKind === 'loan' ? loanPalette.accent : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.destPillText,
                      {
                        color:
                          targetKind === 'loan'
                            ? loanPalette.badgeText
                            : colors.textSecondary,
                      },
                    ]}
                  >
                    🏦 Yeni Kredi Oluştur
                  </Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* Payment Type Selector (Strictly 3 modes on creation) */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              Ödeme Tipi
            </Text>
            <View style={styles.typeRow}>
              {(
                [
                  { key: 'one_time', label: '⚡ Tekil Ödeme' },
                  { key: 'interest_free', label: '💳 Vade Farksız Taksitli' },
                  { key: 'with_interest', label: '📈 Vadeli Taksitli' },
                  ...(editingItem?.type === 'recurring'
                    ? ([{ key: 'recurring_legacy', label: '🔁 Sabit Ödeme' }] as const)
                    : []),
                ] as const
              ).map((opt) => {
                const active = paymentMode === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => {
                      setPaymentMode(opt.key);
                      setErrorMsg(null);
                    }}
                    style={[
                      styles.typePill,
                      {
                        backgroundColor: active
                          ? colors.primarySoft
                          : colors.surfaceElevated,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.typePillText,
                        { color: active ? colors.primary : colors.textSecondary },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Card Selection OR Standalone Loan Setup (When Adding) */}
          {!editingItem && targetKind === 'card' && (
            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                  Hangi Kredi Kartına Eklensin? (Yalnızca Kredi Kartları)
                </Text>
                <View style={styles.cardHeaderActions}>
                  <Pressable
                    onPress={() => {
                      onClose();
                      setActiveScreen('cards');
                    }}
                  >
                    <Text style={[styles.toggleCustomCard, { color: colors.textMuted }]}>
                      Kartları Yönet →
                    </Text>
                  </Pressable>
                  <Pressable onPress={() => setCustomCardMode((v) => !v)}>
                    <Text style={[styles.toggleCustomCard, { color: colors.primary }]}>
                      {customCardMode ? 'Kayıtlı Kart Seç' : '+ Yeni Kart Ekle'}
                    </Text>
                  </Pressable>
                </View>
              </View>

              {customCardMode ? (
                <TextInput
                  value={cardName}
                  onChangeText={setCardName}
                  placeholder="Örn: DenizBank Bonus, Enpara Kart"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.textInput,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      color: colors.text,
                    },
                  ]}
                />
              ) : (
                <View style={styles.chipsWrap}>
                  {creditCardOptions.map((c) => {
                    const active = cardName === c;
                    const branding = resolveCardBranding(c, cards);
                    return (
                      <Pressable
                        key={c}
                        onPress={() => handleSelectExistingCard(c)}
                        style={[
                          styles.selectChip,
                          {
                            backgroundColor: active
                              ? cardPalette.badgeBg
                              : cardPalette.cardBg,
                            borderColor: active
                              ? cardPalette.accent
                              : cardPalette.cardBorder,
                          },
                        ]}
                      >
                        <BankLogo
                          bankKey={branding.bankKey}
                          customLogoDomain={branding.customLogoDomain}
                          size={20}
                        />
                        <Text
                          style={[
                            styles.selectChipText,
                            { color: active ? '#FFFFFF' : colors.text },
                          ]}
                        >
                          {c}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}

              {!customCardMode && matchingExistingCard && (
                <View style={[styles.matchHintBox, { backgroundColor: colors.successSoft }]}>
                  <Text style={[styles.matchHintText, { color: colors.success }]}>
                    ✅ {matchingExistingCard.title} kartının üzerine eklenecek (Kesim:{' '}
                    {matchingExistingCard.statementDay ?? '-'} • Son Ödeme:{' '}
                    {matchingExistingCard.dueDay}. gün)
                    {typeof matchingExistingCard.statementDay === 'number' &&
                    matchingExistingCard.dueDay < matchingExistingCard.statementDay
                      ? ' • Son ödeme bir sonraki aya düştüğü için +1 ay sonraki ödeme takviminde gösterilir.'
                      : ''}
                  </Text>
                </View>
              )}
            </View>
          )}

          {!editingItem && targetKind === 'loan' && (
            <View
              style={[
                styles.loanSetupBox,
                {
                  backgroundColor: loanPalette.cardBg,
                  borderColor: loanPalette.cardBorder,
                },
              ]}
            >
              <Text style={[styles.loanSetupTitle, { color: loanPalette.accent }]}>
                🏦 Sıfırdan Bağımsız Kredi Tanımı
              </Text>
              <Text style={[styles.loanSetupDesc, { color: colors.textMuted }]}>
                Mevcut kredilerin üzerine eklenmez; ayrı bir kredi olarak hem Taksitler&apos;e hem
                Kartlarım &amp; Kredilerim&apos;e kaydedilir.
              </Text>

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                  Kredi Adı *
                </Text>
                <TextInput
                  value={loanNameInput}
                  onChangeText={handleLoanNameChange}
                  placeholder="Örn: QNB İhtiyaç Kredisi, Garanti Taşıt Kredisi"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.textInput,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      color: colors.text,
                    },
                  ]}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                  Banka Logosu Seç
                </Text>
                <View style={styles.chipsWrap}>
                  {BANK_OPTIONS.map((bank) => {
                    const active = loanBankKey === bank.key;
                    return (
                      <Pressable
                        key={bank.key}
                        onPress={() => {
                          setLoanBankKey(bank.key);
                          setLoanBankTouched(true);
                        }}
                        style={[
                          styles.bankChip,
                          {
                            backgroundColor: active ? loanPalette.badgeBg : colors.surface,
                            borderColor: active ? loanPalette.accent : colors.border,
                          },
                        ]}
                      >
                        <BankLogo bankKey={bank.key} size={18} />
                        <Text
                          style={[
                            styles.selectChipText,
                            { color: active ? '#FFFFFF' : colors.text },
                          ]}
                        >
                          {bank.shortLabel}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>
          )}

          {/* Expense Title */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              {editingItem
                ? 'Harcama / Kredi Adı *'
                : targetKind === 'loan'
                  ? 'Kredi Harcama Notu / Alt Başlık (İsteğe Bağlı)'
                  : !customCardMode
                    ? 'Harcama / Taksit Açıklaması (İsteğe Bağlı)'
                    : 'Harcama / Ödeme Adı *'}
            </Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder={
                targetKind === 'loan' && !editingItem
                  ? `Boş bırakılırsa "${loanNameInput.trim() || 'Kredi'}" olarak açılır`
                  : !editingItem && !customCardMode
                    ? `Boş bırakılırsa "${cardName} Harcaması" olarak eklenir`
                    : 'Örn: MacBook Air, Telefon Taksiti'
              }
              placeholderTextColor={colors.textMuted}
              style={[
                styles.textInput,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
            />
          </View>

          {/* Amount & Schedule Settings by Mode */}
          {paymentMode === 'with_interest' ? (
            <View
              style={[
                styles.calcCard,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={styles.twoColRow}>
                <View style={styles.colHalf}>
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    Toplam Taksit Sayısı
                  </Text>
                  <TextInput
                    value={installmentCountInput}
                    onChangeText={(txt) => {
                      setInstallmentCountInput(txt);
                      setErrorMsg(null);
                    }}
                    keyboardType="number-pad"
                    placeholder="6"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.textInput,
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
                    Başlangıç Ayı
                  </Text>
                  <View
                    style={[
                      styles.monthStepper,
                      { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                    ]}
                  >
                    <Pressable
                      onPress={() => setAnchorMonth((m) => addMonths(m, -1))}
                      style={styles.stepBtn}
                    >
                      <Text style={[styles.stepBtnText, { color: colors.text }]}>‹</Text>
                    </Pressable>
                    <Text style={[styles.stepMonthLabel, { color: colors.text }]}>
                      {formatMonthLabel(anchorMonth, true)}
                    </Text>
                    <Pressable
                      onPress={() => setAnchorMonth((m) => addMonths(m, 1))}
                      style={styles.stepBtn}
                    >
                      <Text style={[styles.stepBtnText, { color: colors.text }]}>›</Text>
                    </Pressable>
                  </View>
                </View>
              </View>

              {/* Quick Presets */}
              <View style={styles.chipsWrap}>
                {presetChips.map((num) => {
                  const active = parsedCount === num;
                  return (
                    <Pressable
                      key={num}
                      onPress={() => setInstallmentCountInput(String(num))}
                      style={[
                        styles.presetChip,
                        {
                          backgroundColor: active ? colors.primary : colors.surfaceMuted,
                          borderColor: active ? colors.primary : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.presetChipText,
                          { color: active ? '#FFFFFF' : colors.textSecondary },
                        ]}
                      >
                        {num} Ay
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.manualHeaderRow}>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                  Ay Ay Taksit Tutarları (Elle Giriş)
                </Text>
                <Pressable
                  onPress={handleApplyFirstToAll}
                  style={[
                    styles.copyAllBtn,
                    { backgroundColor: colors.primarySoft, borderColor: colors.primary },
                  ]}
                >
                  <Text style={[styles.copyAllBtnText, { color: colors.primary }]}>
                    ✨ İlk Tutarı Tümüne Uygula
                  </Text>
                </Pressable>
              </View>

              <View style={styles.manualRowsList}>
                {manualScheduleRows.map((row) => {
                  const isPaid = Boolean(editingItem?.paidMonths.includes(row.monthKey));
                  return (
                    <View
                      key={row.monthKey}
                      style={[
                        styles.manualMonthRow,
                        { backgroundColor: colors.surface, borderColor: colors.border },
                      ]}
                    >
                      <View style={styles.manualMonthLeft}>
                        <Text style={[styles.manualMonthIdx, { color: colors.primary }]}>
                          {row.idx + 1}. Taksit
                        </Text>
                        <Text style={[styles.manualMonthLabel, { color: colors.text }]}>
                          {formatMonthLabel(row.monthKey, true)}
                          {isPaid ? ' ✅' : ''}
                        </Text>
                      </View>

                      <View style={styles.manualAmountInputWrap}>
                        <TextInput
                          value={row.rawText}
                          onChangeText={(txt) => handleManualAmountChange(row.idx, txt)}
                          keyboardType="decimal-pad"
                          placeholder="0,00"
                          placeholderTextColor={colors.textMuted}
                          style={[
                            styles.manualAmountInput,
                            {
                              backgroundColor: colors.surfaceMuted,
                              borderColor:
                                row.numeric > 0 ? colors.success : colors.border,
                              color: colors.text,
                            },
                          ]}
                        />
                        <Text style={[styles.manualTryUnit, { color: colors.textMuted }]}>
                          ₺
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>

              <View style={[styles.previewBox, { backgroundColor: colors.primarySoft }]}>
                <Text style={[styles.previewTitle, { color: colors.primary }]}>
                  📈 Vadeli Taksit Özeti
                </Text>
                <Text style={[styles.previewLine, { color: colors.text }]}>
                  Toplam Geri Ödeme:{' '}
                  <Text style={styles.bold}>{formatCurrency(manualSummary.totalAmount)}</Text>
                  {'  •  '}
                  Girilen: <Text style={styles.bold}>{manualSummary.filledCount}/{parsedCount}</Text>
                </Text>
                <Text style={[styles.previewLine, { color: colors.textSecondary }]}>
                  Vade: {formatMonthLabel(anchorMonth, true)} –{' '}
                  {formatMonthLabel(manualSummary.endMonth, true)}
                </Text>
              </View>
            </View>
          ) : paymentMode === 'interest_free' ? (
            <View
              style={[
                styles.calcCard,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={styles.calcModeRow}>
                <Pressable
                  onPress={() => setCalcMode('monthly')}
                  style={[
                    styles.calcModeBtn,
                    {
                      backgroundColor:
                        calcMode === 'monthly' ? colors.primary : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.calcModeText,
                      { color: calcMode === 'monthly' ? '#FFFFFF' : colors.textSecondary },
                    ]}
                  >
                    Aylık Taksit Tutarı Gir
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => setCalcMode('total')}
                  style={[
                    styles.calcModeBtn,
                    {
                      backgroundColor:
                        calcMode === 'total' ? colors.primary : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.calcModeText,
                      { color: calcMode === 'total' ? '#FFFFFF' : colors.textSecondary },
                    ]}
                  >
                    Toplam Tutarı Gir
                  </Text>
                </Pressable>
              </View>

              <View style={styles.twoColRow}>
                <View style={styles.colHalf}>
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    {calcMode === 'monthly' ? 'Aylık Taksit (₺) *' : 'Toplam Tutar (₺) *'}
                  </Text>
                  <TextInput
                    value={amountInput}
                    onChangeText={setAmountInput}
                    keyboardType="decimal-pad"
                    placeholder="Örn: 4500"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.textInput,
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
                    Toplam Taksit Sayısı
                  </Text>
                  <TextInput
                    value={installmentCountInput}
                    onChangeText={setInstallmentCountInput}
                    keyboardType="number-pad"
                    placeholder="12"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.textInput,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
                  />
                </View>
              </View>

              <View style={styles.chipsWrap}>
                {presetChips.map((num) => {
                  const active = parsedCount === num;
                  return (
                    <Pressable
                      key={num}
                      onPress={() => setInstallmentCountInput(String(num))}
                      style={[
                        styles.presetChip,
                        {
                          backgroundColor: active ? colors.primary : colors.surfaceMuted,
                          borderColor: active ? colors.primary : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.presetChipText,
                          { color: active ? '#FFFFFF' : colors.textSecondary },
                        ]}
                      >
                        {num} Ay
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.twoColRow}>
                {!editingItem ? (
                  <View style={styles.colHalf}>
                    <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                      Daha önce kaç taksiti ödendi?
                    </Text>
                    <TextInput
                      value={alreadyPaidInput}
                      onChangeText={setAlreadyPaidInput}
                      keyboardType="number-pad"
                      placeholder="0"
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.textInput,
                        {
                          backgroundColor: colors.surfaceMuted,
                          borderColor: colors.border,
                          color: colors.text,
                        },
                      ]}
                    />
                  </View>
                ) : (
                  <View style={styles.colHalf}>
                    <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                      Ödenen Taksit Sayısı
                    </Text>
                    <View
                      style={[
                        styles.readonlyBox,
                        { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                      ]}
                    >
                      <Text style={[styles.readonlyText, { color: colors.success }]}>
                        {editingItem.paidMonths.length} / {parsedCount} ödendi
                      </Text>
                    </View>
                  </View>
                )}

                <View style={styles.colHalf}>
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    {editingItem ? 'Başlangıç Ayı' : 'Aktif Olduğu Ay'}
                  </Text>
                  <View
                    style={[
                      styles.monthStepper,
                      { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                    ]}
                  >
                    <Pressable
                      onPress={() => setAnchorMonth((m) => addMonths(m, -1))}
                      style={styles.stepBtn}
                    >
                      <Text style={[styles.stepBtnText, { color: colors.text }]}>‹</Text>
                    </Pressable>
                    <Text style={[styles.stepMonthLabel, { color: colors.text }]}>
                      {formatMonthLabel(anchorMonth, true)}
                    </Text>
                    <Pressable
                      onPress={() => setAnchorMonth((m) => addMonths(m, 1))}
                      style={styles.stepBtn}
                    >
                      <Text style={[styles.stepBtnText, { color: colors.text }]}>›</Text>
                    </Pressable>
                  </View>
                </View>
              </View>

              {computedEqualPreview.monthlyAmount > 0 && (
                <View style={[styles.previewBox, { backgroundColor: colors.primarySoft }]}>
                  <Text style={[styles.previewTitle, { color: colors.primary }]}>
                    Canlı Vade Farksız Taksit Özeti
                  </Text>
                  <Text style={[styles.previewLine, { color: colors.text }]}>
                    Aylık:{' '}
                    <Text style={styles.bold}>
                      {formatCurrency(computedEqualPreview.monthlyAmount)}
                    </Text>
                    {'  •  '}
                    Toplam:{' '}
                    <Text style={styles.bold}>
                      {formatCurrency(computedEqualPreview.totalAmount)}
                    </Text>
                  </Text>
                  <Text style={[styles.previewLine, { color: colors.textSecondary }]}>
                    Kalan Borç:{' '}
                    <Text style={styles.bold}>
                      {formatCurrency(computedEqualPreview.remainingDebt)}
                    </Text>
                    {'  •  '}
                    Bitiş:{' '}
                    <Text style={styles.bold}>
                      {formatMonthLabel(computedEqualPreview.endMonth)}
                    </Text>
                  </Text>
                </View>
              )}
            </View>
          ) : (
            <View style={styles.twoColRow}>
              <View style={styles.colHalf}>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                  {paymentMode === 'recurring_legacy'
                    ? 'Aylık Tutar (₺) *'
                    : 'Ödeme Tutarı (₺) *'}
                </Text>
                <TextInput
                  value={amountInput}
                  onChangeText={setAmountInput}
                  keyboardType="decimal-pad"
                  placeholder="Örn: 1250"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.textInput,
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
                  {paymentMode === 'recurring_legacy' ? 'Başlangıç Ayı' : 'Ödeme Ayı'}
                </Text>
                <View
                  style={[
                    styles.monthStepper,
                    { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                  ]}
                >
                  <Pressable
                    onPress={() => setAnchorMonth((m) => addMonths(m, -1))}
                    style={styles.stepBtn}
                  >
                    <Text style={[styles.stepBtnText, { color: colors.text }]}>‹</Text>
                  </Pressable>
                  <Text style={[styles.stepMonthLabel, { color: colors.text }]}>
                    {formatMonthLabel(anchorMonth, true)}
                  </Text>
                  <Pressable
                    onPress={() => setAnchorMonth((m) => addMonths(m, 1))}
                    style={styles.stepBtn}
                  >
                    <Text style={[styles.stepBtnText, { color: colors.text }]}>›</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          )}

          {/* Category */}
          {!effectiveIsLoan && (
            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                Kategori
              </Text>
              <View style={styles.chipsWrap}>
                {PAYMENT_CATEGORIES.map((cat) => {
                  const active = category === cat.key;
                  return (
                    <Pressable
                      key={cat.key}
                      onPress={() => setCategory(cat.key)}
                      style={[
                        styles.selectChip,
                        {
                          backgroundColor: active
                            ? colors.primarySoft
                            : colors.surfaceElevated,
                          borderColor: active ? colors.primary : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.selectChipText,
                          { color: active ? colors.primary : colors.textSecondary },
                        ]}
                      >
                        {cat.icon} {cat.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {/* Schedule Day Settings (New Loan, New Custom Card, First Card Use, or Editing) */}
          {(editingItem ||
            targetKind === 'loan' ||
            customCardMode ||
            !matchingExistingCard) && (
            <>
              {editingItem && (
                <View style={styles.fieldGroup}>
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    Kart / Kredi Hesabı
                  </Text>
                  <TextInput
                    value={cardName}
                    onChangeText={setCardName}
                    placeholder="Kart veya kredi adı"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.textInput,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
                  />
                </View>
              )}

              {editingItem && (
                <View style={styles.fieldGroup}>
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    Hesap Türü
                  </Text>
                  <View style={styles.typeRow}>
                    <Pressable
                      onPress={() => setIsLoan(false)}
                      style={[
                        styles.typePill,
                        {
                          backgroundColor: !isLoan
                            ? cardPalette.badgeBg
                            : colors.surfaceElevated,
                          borderColor: !isLoan ? cardPalette.accent : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.typePillText,
                          { color: !isLoan ? '#FFFFFF' : colors.textSecondary },
                        ]}
                      >
                        💳 Kredi Kartı
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        setIsLoan(true);
                        setCategory('kredi');
                      }}
                      style={[
                        styles.typePill,
                        {
                          backgroundColor: isLoan
                            ? loanPalette.badgeBg
                            : colors.surfaceElevated,
                          borderColor: isLoan ? loanPalette.accent : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.typePillText,
                          { color: isLoan ? '#FFFFFF' : colors.textSecondary },
                        ]}
                      >
                        🏦 Kredi
                      </Text>
                    </Pressable>
                  </View>
                </View>
              )}

              <View style={styles.twoColRow}>
                {!effectiveIsLoan && (
                  <View style={styles.colHalf}>
                    <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                      Hesap Kesim Günü (1-31)
                    </Text>
                    <TextInput
                      value={statementDayInput}
                      onChangeText={setStatementDayInput}
                      keyboardType="number-pad"
                      placeholder="Örn: 8"
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.textInput,
                        {
                          backgroundColor: colors.surfaceMuted,
                          borderColor: colors.border,
                          color: colors.text,
                        },
                      ]}
                    />
                  </View>
                )}

                <View style={effectiveIsLoan ? styles.colSmall : styles.colHalf}>
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    {effectiveIsLoan ? 'Kredi Ödeme Günü (1-31)' : 'Son Ödeme Günü (1-31)'}
                  </Text>
                  <TextInput
                    value={dueDayInput}
                    onChangeText={setDueDayInput}
                    keyboardType="number-pad"
                    placeholder="15"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.textInput,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
                  />
                </View>
              </View>

              {!effectiveIsLoan &&
                Number(statementDayInput) >= 1 &&
                Number(dueDayInput) >= 1 &&
                Number(dueDayInput) < Number(statementDayInput) && (
                  <View style={[styles.matchHintBox, { backgroundColor: colors.primarySoft }]}>
                    <Text style={[styles.matchHintText, { color: colors.primary }]}>
                      📅 Hesap kesimi ({statementDayInput}. gün) son ödemeden ({dueDayInput}. gün) sonraki güne denk geldiği için kart ödemeleri otomatik olarak +1 ay sonraki ayın son ödeme takviminde gösterilir.
                    </Text>
                  </View>
                )}
            </>
          )}

          {/* Notes */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              Not (İsteğe Bağlı)
            </Text>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="Ek detay..."
              placeholderTextColor={colors.textMuted}
              style={[
                styles.textInput,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
            />
          </View>
        </ScrollView>

        {/* Modal Footer */}
        <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
          {editingItem ? (
            <Pressable
              onPress={() => {
                setIsSaving(true);
                void deletePaymentItem(editingItem.id).finally(() => {
                  setIsSaving(false);
                  onClose();
                });
              }}
              disabled={isSaving}
              style={({ pressed }) => [
                styles.deleteBtn,
                { backgroundColor: colors.dangerSoft, opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <Text style={[styles.deleteBtnText, { color: colors.danger }]}>
                🗑️ Bu Kaydı Sil
              </Text>
            </Pressable>
          ) : (
            <View />
          )}

          <View style={styles.footerRight}>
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
              onPress={() => void handleSubmit()}
              disabled={isSaving}
              style={({ pressed }) => [
                styles.saveBtn,
                {
                  backgroundColor: colors.primary,
                  opacity: isSaving || pressed ? 0.8 : 1,
                },
              ]}
            >
              <Text style={styles.saveBtnText}>
                {isSaving
                  ? 'Kaydediliyor...'
                  : editingItem
                    ? 'Değişiklikleri Kaydet'
                    : targetKind === 'loan'
                      ? '🏦 Krediyi Oluştur'
                      : '💾 Kaydet'}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
};

export const PaymentFormModal: React.FC<PaymentFormModalProps> = ({
  visible,
  editingItem,
  onClose,
}) => {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      {visible ? (
        <PaymentFormContent
          key={editingItem?.id ?? 'new'}
          editingItem={editingItem}
          onClose={onClose}
        />
      ) : null}
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 14,
  },
  modalCard: {
    width: '100%',
    maxWidth: 640,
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
  modalHeaderTextWrap: {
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
  closeBtnText: {
    fontSize: 16,
    fontWeight: '700',
  },
  formScroll: {
    flexGrow: 0,
  },
  formContent: {
    padding: 20,
    gap: 16,
  },
  errorBox: {
    borderRadius: 12,
    padding: 12,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '700',
  },
  fieldGroup: {
    gap: 8,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  destToggleRow: {
    flexDirection: 'row',
    gap: 10,
  },
  destPill: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  destPillText: {
    fontSize: 13,
    fontWeight: '800',
  },
  loanSetupBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  loanSetupTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  loanSetupDesc: {
    fontSize: 12,
    lineHeight: 17,
  },
  bankChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  cardHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flexWrap: 'wrap',
  },
  toggleCustomCard: {
    fontSize: 12,
    fontWeight: '700',
  },
  typeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  typePill: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  typePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  textInput: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
  },
  calcCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  calcModeRow: {
    flexDirection: 'row',
    borderRadius: 10,
    gap: 6,
  },
  calcModeBtn: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  calcModeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  twoColRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  colHalf: {
    flex: 1,
    minWidth: 150,
    gap: 6,
  },
  colSmall: {
    width: 170,
    gap: 6,
  },
  chipsScroll: {
    gap: 8,
  },
  presetChip: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  presetChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  manualHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  copyAllBtn: {
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  copyAllBtnText: {
    fontSize: 11,
    fontWeight: '800',
  },
  manualRowsList: {
    gap: 8,
  },
  manualMonthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 10,
  },
  manualMonthLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  manualMonthIdx: {
    fontSize: 12,
    fontWeight: '800',
    minWidth: 66,
  },
  manualMonthLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  manualAmountInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  manualAmountInput: {
    width: 118,
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'right',
  },
  manualTryUnit: {
    fontSize: 13,
    fontWeight: '800',
  },
  readonlyBox: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
    justifyContent: 'center',
  },
  readonlyText: {
    fontSize: 13,
    fontWeight: '700',
  },
  monthStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 5,
  },
  stepBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: {
    fontSize: 20,
    fontWeight: '700',
  },
  stepMonthLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  previewBox: {
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  matchHintBox: {
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  matchHintText: {
    fontSize: 12,
    fontWeight: '700',
  },
  previewTitle: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  previewLine: {
    fontSize: 13,
  },
  bold: {
    fontWeight: '800',
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  selectChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  selectChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  modalFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderTopWidth: 1,
  },
  footerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginLeft: 'auto',
  },
  deleteBtn: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  deleteBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  cancelBtn: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  saveBtn: {
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 11,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
});
