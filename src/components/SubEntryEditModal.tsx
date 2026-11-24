import React, { useState } from 'react';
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
import {
  SubEntryApplyScope,
  UpdateSubEntryInput,
  useFinance,
} from '../context/FinanceContext';
import { getLiquidGlassStyle, getThemeColors } from '../theme/colors';
import { PaymentItem, SubPaymentEntry } from '../types/finance';
import {
  addMonths,
  formatCurrency,
  formatMonthLabel,
  getCardDueMonthShift,
} from '../utils/installmentMath';

interface SubEntryEditModalProps {
  visible: boolean;
  item: PaymentItem | null;
  subEntry: SubPaymentEntry | null;
  selectedMonth: string;
  onClose: () => void;
  onSave: (
    cardId: string,
    subEntryId: string,
    input: UpdateSubEntryInput
  ) => Promise<void>;
}

function parseAmountInput(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return NaN;
  const normalized = cleaned.includes(',')
    ? cleaned.replace(/\./g, '').replace(',', '.')
    : cleaned;
  return Number(normalized);
}

const SubEntryEditContent: React.FC<{
  item: PaymentItem;
  subEntry: SubPaymentEntry;
  selectedMonth: string;
  onClose: () => void;
  onSave: (
    cardId: string,
    subEntryId: string,
    input: UpdateSubEntryInput
  ) => Promise<void>;
}> = ({ item, subEntry, selectedMonth, onClose, onSave }) => {
  const { themeMode } = useFinance();
  const colors = getThemeColors(themeMode);

  const shift = getCardDueMonthShift(item);
  const storageSelectedMonth =
    shift > 0 ? addMonths(selectedMonth, -shift) : selectedMonth;
  const initialAmount =
    subEntry.months?.[storageSelectedMonth] ?? subEntry.monthlyAmount ?? 0;

  const [title, setTitle] = useState(subEntry.title);
  const [amountInput, setAmountInput] = useState(
    String(initialAmount).replace('.', ',')
  );
  const [installmentsInput, setInstallmentsInput] = useState(
    String(Math.max(1, subEntry.totalInstallments || Object.keys(subEntry.months ?? {}).length || 1))
  );
  const [displayStartMonth, setDisplayStartMonth] = useState(
    shift > 0 ? addMonths(subEntry.startMonth, shift) : subEntry.startMonth
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showScopePrompt, setShowScopePrompt] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const monthKeysCount = Object.keys(subEntry.months ?? {}).length;
  const parsedInstallments = Math.max(
    1,
    Math.min(60, Math.round(Number(installmentsInput) || 1))
  );
  const isContinuingInstallment =
    monthKeysCount > 1 || subEntry.totalInstallments > 1 || parsedInstallments > 1;

  const validateInputs = (): { cleanTitle: string; cleanAmount: number } | null => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMsg('Lütfen harcama veya taksit adını yazın.');
      return null;
    }
    const parsedAmt = parseAmountInput(amountInput);
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
      setErrorMsg('Lütfen 0’dan büyük geçerli bir aylık tutar girin.');
      return null;
    }
    setErrorMsg(null);
    return {
      cleanTitle,
      cleanAmount: Math.round(parsedAmt * 100) / 100,
    };
  };

  const commitSave = async (applyScope: SubEntryApplyScope) => {
    const valid = validateInputs();
    if (!valid) return;

    const storageStartMonth =
      shift > 0 ? addMonths(displayStartMonth, -shift) : displayStartMonth;

    setIsSaving(true);
    try {
      await onSave(item.id, subEntry.id, {
        title: valid.cleanTitle,
        monthlyAmount: valid.cleanAmount,
        totalInstallments: parsedInstallments,
        startMonth: storageStartMonth,
        targetMonth: selectedMonth,
        applyScope,
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handlePrimarySavePress = () => {
    const valid = validateInputs();
    if (!valid) return;

    if (isContinuingInstallment) {
      setShowScopePrompt(true);
      return;
    }

    void commitSave('all_months');
  };

  const parsedPreviewAmt = parseAmountInput(amountInput);
  const previewTotal =
    Number.isFinite(parsedPreviewAmt) && parsedPreviewAmt > 0
      ? Math.round(parsedPreviewAmt * parsedInstallments * 100) / 100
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
          getLiquidGlassStyle(themeMode, true),
          { backgroundColor: colors.surface, borderColor: colors.glassBorder },
        ]}
      >
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <View style={styles.headerTextWrap}>
            <Text style={[styles.title, { color: colors.text }]}>
              {showScopePrompt
                ? '🔄 Diğer Aylara da Uygulansın mı?'
                : '✏️ Harcama / Taksit Düzenle'}
            </Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>
              {item.cardName} • Seçili dönem: {formatMonthLabel(selectedMonth, false)}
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
          style={styles.scroll}
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {errorMsg && (
            <View style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}>
              <Text style={[styles.errorText, { color: colors.danger }]}>⚠️ {errorMsg}</Text>
            </View>
          )}

          {showScopePrompt ? (
            <View style={styles.promptWrap}>
              <View
                style={[
                  styles.promptSummaryBox,
                  { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.promptSummaryTitle, { color: colors.text }]}>
                  🏷️ {title.trim()}
                </Text>
                <Text style={[styles.promptSummarySub, { color: colors.textSecondary }]}>
                  Yeni aylık tutar:{' '}
                  <Text style={{ fontWeight: '800', color: colors.primary }}>
                    {formatCurrency(Number.isFinite(parsedPreviewAmt) ? parsedPreviewAmt : 0)}
                  </Text>{' '}
                  • {parsedInstallments} Ay
                </Text>
                <Text style={[styles.promptDesc, { color: colors.textMuted }]}>
                  Bu devam eden bir taksit olduğu için çıkmadan önce değişikliğin hangi aylara
                  uygulanacağını seç:
                </Text>
              </View>

              <Pressable
                onPress={() => void commitSave('this_and_future')}
                disabled={isSaving}
                style={({ pressed }) => [
                  styles.scopeOptionBtn,
                  {
                    backgroundColor: colors.primary,
                    borderColor: colors.primary,
                    opacity: isSaving ? 0.65 : pressed ? 0.88 : 1,
                  },
                ]}
              >
                <Text style={[styles.scopeOptionTitle, { color: '#FFFFFF' }]}>
                  📅 Bu Ay ve Gelecek Aylar İçin Uygula (Önerilen)
                </Text>
                <Text style={[styles.scopeOptionDesc, { color: 'rgba(255,255,255,0.86)' }]}>
                  {formatMonthLabel(selectedMonth, false)} ve sonraki tüm taksitleri günceller;
                  geçmiş aylara dokunmaz.
                </Text>
              </Pressable>

              <Pressable
                onPress={() => void commitSave('all_months')}
                disabled={isSaving}
                style={({ pressed }) => [
                  styles.scopeOptionBtn,
                  {
                    backgroundColor: colors.primarySoft,
                    borderColor: colors.primary,
                    opacity: isSaving ? 0.65 : pressed ? 0.88 : 1,
                  },
                ]}
              >
                <Text style={[styles.scopeOptionTitle, { color: colors.primary }]}>
                  🔁 Tüm Taksit Aylarına Uygula ({parsedInstallments} Ay)
                </Text>
                <Text style={[styles.scopeOptionDesc, { color: colors.textSecondary }]}>
                  Başlangıç ayından ({formatMonthLabel(displayStartMonth, false)}) itibaren
                  tüm taksit planını baştan günceller.
                </Text>
              </Pressable>

              <Pressable
                onPress={() => void commitSave('single_month')}
                disabled={isSaving}
                style={({ pressed }) => [
                  styles.scopeOptionBtn,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.borderStrong,
                    opacity: isSaving ? 0.65 : pressed ? 0.88 : 1,
                  },
                ]}
              >
                <Text style={[styles.scopeOptionTitle, { color: colors.text }]}>
                  1️⃣ Sadece {formatMonthLabel(selectedMonth, false)} İçin Uygula
                </Text>
                <Text style={[styles.scopeOptionDesc, { color: colors.textMuted }]}>
                  Yalnızca seçili aydaki tutarı değiştirir; diğer aylardaki taksitler aynı kalır.
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setShowScopePrompt(false)}
                disabled={isSaving}
                style={[
                  styles.backBtn,
                  { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.backBtnText, { color: colors.textSecondary }]}>
                  ← Düzenlemeye Geri Dön
                </Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                  Harcama / Taksit Adı *
                </Text>
                <TextInput
                  value={title}
                  onChangeText={setTitle}
                  placeholder="Örn: Anakart, Telefon, Market"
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

              <View style={styles.twoColRow}>
                <View style={[styles.fieldGroup, styles.halfCol]}>
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    Aylık Tutar (₺) *
                  </Text>
                  <TextInput
                    value={amountInput}
                    onChangeText={setAmountInput}
                    keyboardType="decimal-pad"
                    placeholder="0,00"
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

                <View style={[styles.fieldGroup, styles.halfCol]}>
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    Taksit Sayısı (Ay)
                  </Text>
                  <TextInput
                    value={installmentsInput}
                    onChangeText={(txt) => setInstallmentsInput(txt.replace(/\D/g, ''))}
                    keyboardType="number-pad"
                    maxLength={2}
                    placeholder="1"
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

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                  Başlangıç Ödeme Ayı
                </Text>
                <View
                  style={[
                    styles.monthPickerRow,
                    { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                  ]}
                >
                  <Pressable
                    onPress={() => setDisplayStartMonth((m) => addMonths(m, -1))}
                    style={[styles.monthStepBtn, { backgroundColor: colors.surface }]}
                  >
                    <Text style={[styles.monthStepText, { color: colors.text }]}>‹</Text>
                  </Pressable>
                  <Text style={[styles.monthValueText, { color: colors.text }]}>
                    📅 {formatMonthLabel(displayStartMonth, false)}
                  </Text>
                  <Pressable
                    onPress={() => setDisplayStartMonth((m) => addMonths(m, 1))}
                    style={[styles.monthStepBtn, { backgroundColor: colors.surface }]}
                  >
                    <Text style={[styles.monthStepText, { color: colors.text }]}>›</Text>
                  </Pressable>
                </View>
              </View>

              {previewTotal > 0 && (
                <View
                  style={[
                    styles.previewBox,
                    { backgroundColor: colors.primarySoft, borderColor: colors.primary },
                  ]}
                >
                  <Text style={[styles.previewText, { color: colors.primary }]}>
                    Toplam: {formatCurrency(previewTotal)} ({parsedInstallments} taksit)
                  </Text>
                  {isContinuingInstallment && (
                    <Text style={[styles.previewHint, { color: colors.textSecondary }]}>
                      Kaydet&apos;e bastığında bu değişikliği diğer aylar için de uygulama
                      seçeneği sorulacak.
                    </Text>
                  )}
                </View>
              )}

              <View style={styles.footerRow}>
                <Pressable
                  onPress={onClose}
                  style={[
                    styles.cancelBtn,
                    { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>
                    İptal
                  </Text>
                </Pressable>

                <Pressable
                  onPress={handlePrimarySavePress}
                  disabled={isSaving}
                  style={({ pressed }) => [
                    styles.saveBtn,
                    {
                      backgroundColor: colors.primary,
                      opacity: isSaving ? 0.65 : pressed ? 0.88 : 1,
                    },
                  ]}
                >
                  <Text style={styles.saveBtnText}>
                    {isContinuingInstallment ? '💾 Devam Et / Kaydet →' : '💾 Kaydet'}
                  </Text>
                </Pressable>
              </View>
            </>
          )}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
};

export const SubEntryEditModal: React.FC<SubEntryEditModalProps> = ({
  visible,
  item,
  subEntry,
  selectedMonth,
  onClose,
  onSave,
}) => {
  return (
    <Modal
      visible={Boolean(visible && item && subEntry)}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      {visible && item && subEntry ? (
        <SubEntryEditContent
          key={`${item.id}_${subEntry.id}_${selectedMonth}`}
          item={item}
          subEntry={subEntry}
          selectedMonth={selectedMonth}
          onClose={onClose}
          onSave={onSave}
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
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 500,
    maxHeight: '90%',
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerTextWrap: {
    flex: 1,
  },
  title: {
    fontSize: 16,
    fontWeight: '900',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 15,
    fontWeight: '700',
  },
  scroll: {
    flexGrow: 0,
  },
  body: {
    padding: 18,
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
    gap: 6,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '600',
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 10,
  },
  halfCol: {
    flex: 1,
  },
  monthPickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    borderWidth: 1,
    padding: 6,
  },
  monthStepBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthStepText: {
    fontSize: 18,
    fontWeight: '800',
  },
  monthValueText: {
    fontSize: 13,
    fontWeight: '800',
  },
  previewBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  previewText: {
    fontSize: 13,
    fontWeight: '800',
  },
  previewHint: {
    fontSize: 11.5,
    fontWeight: '600',
    lineHeight: 16,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    paddingTop: 4,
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
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  promptWrap: {
    gap: 10,
  },
  promptSummaryBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 4,
  },
  promptSummaryTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  promptSummarySub: {
    fontSize: 13,
    fontWeight: '600',
  },
  promptDesc: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
  },
  scopeOptionBtn: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 4,
  },
  scopeOptionTitle: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  scopeOptionDesc: {
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '600',
  },
  backBtn: {
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 2,
  },
  backBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
});
