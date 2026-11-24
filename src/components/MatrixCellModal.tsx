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
import { useFinance } from '../context/FinanceContext';
import { getThemeColors } from '../theme/colors';
import { PaymentItem } from '../types/finance';
import {
  addMonths,
  formatCurrency,
  formatMonthLabel,
  getItemMonthSnapshot,
} from '../utils/installmentMath';

interface MatrixCellModalProps {
  visible: boolean;
  item: PaymentItem | null;
  monthKey: string | null;
  onClose: () => void;
  onEditCard?: (item: PaymentItem) => void;
}

type CellActionMode = 'replace' | 'add' | 'spread';

function parseAmount(raw: string): number {
  const cleaned = raw.replace(/\s+/g, '').replace(',', '.');
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

const MatrixCellModalContent: React.FC<{
  item: PaymentItem;
  monthKey: string;
  onClose: () => void;
  onEditCard?: (item: PaymentItem) => void;
}> = ({ item, monthKey, onClose, onEditCard }) => {
  const {
    themeMode,
    setCellMonthAmount,
    addInstallmentToCard,
    toggleMonthPaid,
  } = useFinance();

  const colors = getThemeColors(themeMode);
  const snap = getItemMonthSnapshot(item, monthKey);
  const currentAmount = snap.isActiveInTargetMonth ? snap.amountInTargetMonth : 0;
  const isPaid = currentAmount > 0 && snap.isPaidInTargetMonth;

  const [mode, setMode] = useState<CellActionMode>(currentAmount > 0 ? 'add' : 'replace');
  const [amountInput, setAmountInput] = useState('');
  const [spreadCalcMode, setSpreadCalcMode] = useState<'monthly' | 'total'>('monthly');
  const [spreadMonthsInput, setSpreadMonthsInput] = useState('3');
  const [noteInput, setNoteInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSelectMode = (nextMode: CellActionMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    if (nextMode === 'replace' && currentAmount > 0 && !amountInput) {
      setAmountInput(String(currentAmount));
    } else if (nextMode !== 'replace' && amountInput === String(currentAmount)) {
      setAmountInput('');
    }
  };

  const parsedInput = parseAmount(amountInput);
  const spreadMonths = Math.max(
    1,
    Math.min(36, Math.round(parseAmount(spreadMonthsInput)) || 1)
  );

  const previewSummary = (() => {
    if (mode === 'replace') {
      return {
        label: 'Yeni Hücre Tutarı',
        value: formatCurrency(parsedInput),
        detail: `${formatMonthLabel(monthKey)} ayı bu kart için ${formatCurrency(parsedInput)} olacak.`,
      };
    }
    if (mode === 'add') {
      const next = currentAmount + parsedInput;
      return {
        label: 'Güncellenecek Hücre Tutarı',
        value: formatCurrency(next),
        detail: `${formatCurrency(currentAmount)} + ${formatCurrency(parsedInput)} = ${formatCurrency(next)}`,
      };
    }

    const monthlyAdd =
      spreadCalcMode === 'monthly'
        ? parsedInput
        : Math.round((parsedInput / spreadMonths) * 100) / 100;
    const totalAdd =
      spreadCalcMode === 'total'
        ? parsedInput
        : Math.round(parsedInput * spreadMonths * 100) / 100;
    const endMonth = addMonths(monthKey, spreadMonths - 1);

    return {
      label: `${spreadMonths} Aya Dağıtılacak Taksit`,
      value: `+${formatCurrency(monthlyAdd)} / ay`,
      detail: `${formatMonthLabel(monthKey, true)} – ${formatMonthLabel(endMonth, true)} arası toplam ${formatCurrency(totalAdd)} bu karta eklenecek.`,
      monthlyAdd,
    };
  })();

  const handleSave = async () => {
    if (parsedInput <= 0) {
      setErrorMsg('Lütfen 0’dan büyük geçerli bir tutar girin.');
      return;
    }

    setIsSaving(true);
    try {
      if (mode === 'spread') {
        const monthlyAdd = previewSummary.monthlyAdd ?? parsedInput;
        await addInstallmentToCard(
          item.id,
          monthKey,
          monthlyAdd,
          spreadMonths,
          noteInput.trim() || undefined
        );
      } else {
        await setCellMonthAmount(
          item.id,
          monthKey,
          parsedInput,
          mode,
          noteInput.trim() || undefined
        );
      }
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearCell = async () => {
    setIsSaving(true);
    try {
      await setCellMonthAmount(item.id, monthKey, 0, 'replace');
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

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
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.borderStrong },
        ]}
      >
        {/* Modal Header */}
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <View style={styles.headerLeft}>
            <View style={styles.badgesRow}>
              <View
                style={[
                  styles.kindBadge,
                  {
                    backgroundColor: item.isLoan ? colors.warningSoft : colors.primarySoft,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.kindBadgeText,
                    { color: item.isLoan ? colors.warning : colors.primary },
                  ]}
                >
                  {item.isLoan
                    ? '🏦 KREDİ'
                    : `💳 KART${item.statementDay ? ` • KESİM: ${item.statementDay}` : ''}`}
                </Text>
              </View>
              <View style={[styles.monthPill, { backgroundColor: colors.accentSoft }]}>
                <Text style={[styles.monthPillText, { color: colors.accent }]}>
                  📅 {formatMonthLabel(monthKey)}
                </Text>
              </View>
            </View>

            <Text style={[styles.title, { color: colors.text }]}>{item.title}</Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>
              {item.dueNote || `${item.isLoan ? 'Ödeme Günü' : 'Son Ödeme'}: Ayın ${item.dueDay}'i`} • Kalan Toplam Borç:{' '}
              {formatCurrency(snap.remainingDebt)}
            </Text>
          </View>

          <View style={styles.headerActions}>
            {onEditCard && (
              <Pressable
                onPress={() => {
                  onClose();
                  onEditCard(item);
                }}
                style={[
                  styles.editCardBtn,
                  { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.editCardBtnText, { color: colors.textSecondary }]}>
                  ⚙️ Kartı Düzenle / Sil
                </Text>
              </Pressable>
            )}
            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: colors.surfaceElevated }]}
            >
              <Text style={[styles.closeText, { color: colors.textSecondary }]}>✕</Text>
            </Pressable>
          </View>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {/* Current Cell Status */}
          <View
            style={[
              styles.statusBox,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: isPaid ? colors.success : colors.border,
              },
            ]}
          >
            <View>
              <Text style={[styles.statusLabel, { color: colors.textMuted }]}>
                Mevcut Hücre Tutarı ({formatMonthLabel(monthKey, true)})
              </Text>
              <Text style={[styles.statusValue, { color: colors.text }]}>
                {formatCurrency(currentAmount)}
              </Text>
            </View>

            {currentAmount > 0 && (
              <Pressable
                onPress={() => void toggleMonthPaid(item.id, monthKey)}
                style={[
                  styles.paidToggleBtn,
                  {
                    backgroundColor: isPaid ? colors.success : colors.successSoft,
                    borderColor: colors.success,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.paidToggleText,
                    { color: isPaid ? '#FFFFFF' : colors.success },
                  ]}
                >
                  {isPaid ? 'Ödendi ✅' : 'Ödendi İşaretle'}
                </Text>
              </Pressable>
            )}
          </View>

          {errorMsg && (
            <View style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}>
              <Text style={[styles.errorText, { color: colors.danger }]}>⚠️ {errorMsg}</Text>
            </View>
          )}

          {/* Action Mode Switcher */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              Ne Yapmak İstiyorsun?
            </Text>
            <View style={styles.modeGrid}>
              <Pressable
                onPress={() => handleSelectMode('replace')}
                style={[
                  styles.modeBtn,
                  {
                    backgroundColor:
                      mode === 'replace' ? colors.primarySoft : colors.surfaceElevated,
                    borderColor: mode === 'replace' ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.modeBtnText,
                    { color: mode === 'replace' ? colors.primary : colors.textSecondary },
                  ]}
                >
                  ✏️ Tutarı Belirle
                </Text>
              </Pressable>

              <Pressable
                onPress={() => handleSelectMode('add')}
                style={[
                  styles.modeBtn,
                  {
                    backgroundColor:
                      mode === 'add' ? colors.primarySoft : colors.surfaceElevated,
                    borderColor: mode === 'add' ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.modeBtnText,
                    { color: mode === 'add' ? colors.primary : colors.textSecondary },
                  ]}
                >
                  ➕ Üzerine Ekle
                </Text>
              </Pressable>

              <Pressable
                onPress={() => handleSelectMode('spread')}
                style={[
                  styles.modeBtn,
                  {
                    backgroundColor:
                      mode === 'spread' ? colors.primarySoft : colors.surfaceElevated,
                    borderColor: mode === 'spread' ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.modeBtnText,
                    { color: mode === 'spread' ? colors.primary : colors.textSecondary },
                  ]}
                >
                  💳 Taksitli Dağıt
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Spread Mode Options */}
          {mode === 'spread' && (
            <View
              style={[
                styles.spreadBox,
                { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
              ]}
            >
              <View style={styles.spreadCalcSwitch}>
                <Pressable
                  onPress={() => setSpreadCalcMode('monthly')}
                  style={[
                    styles.spreadCalcBtn,
                    {
                      backgroundColor:
                        spreadCalcMode === 'monthly' ? colors.primary : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.spreadCalcText,
                      {
                        color:
                          spreadCalcMode === 'monthly' ? '#FFFFFF' : colors.textSecondary,
                      },
                    ]}
                  >
                    Aylık Taksit Tutarı
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => setSpreadCalcMode('total')}
                  style={[
                    styles.spreadCalcBtn,
                    {
                      backgroundColor:
                        spreadCalcMode === 'total' ? colors.primary : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.spreadCalcText,
                      {
                        color:
                          spreadCalcMode === 'total' ? '#FFFFFF' : colors.textSecondary,
                      },
                    ]}
                  >
                    Toplam Harcama Tutarı
                  </Text>
                </Pressable>
              </View>

              <View style={styles.twoCol}>
                <View style={styles.colHalf}>
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    Taksit Sayısı (Ay)
                  </Text>
                  <TextInput
                    value={spreadMonthsInput}
                    onChangeText={setSpreadMonthsInput}
                    keyboardType="number-pad"
                    placeholder="3"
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
                    Hızlı Seçim
                  </Text>
                  <View style={styles.presetRow}>
                    {[2, 3, 4, 6, 9, 12].map((n) => {
                      const active = spreadMonths === n;
                      return (
                        <Pressable
                          key={n}
                          onPress={() => setSpreadMonthsInput(String(n))}
                          style={[
                            styles.presetChip,
                            {
                              backgroundColor: active
                                ? colors.primary
                                : colors.surfaceMuted,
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
                            {n}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </View>
            </View>
          )}

          {/* Amount Input */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              {mode === 'replace'
                ? `${formatMonthLabel(monthKey)} Tutarı (₺) *`
                : mode === 'add'
                  ? `Eklenecek Tutar (₺) *`
                  : spreadCalcMode === 'monthly'
                    ? 'Aylık Eklenecek Taksit (₺) *'
                    : 'Toplam Harcama Tutarı (₺) *'}
            </Text>
            <TextInput
              value={amountInput}
              onChangeText={setAmountInput}
              keyboardType="decimal-pad"
              placeholder="Örn: 3500"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.amountInput,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.borderStrong,
                  color: colors.text,
                },
              ]}
            />
          </View>

          {/* Optional Note */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              Harcama Notu (İsteğe Bağlı)
            </Text>
            <TextInput
              value={noteInput}
              onChangeText={setNoteInput}
              placeholder="Örn: Kasım market/alışveriş eklemesi"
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

          {/* Live Preview */}
          {parsedInput > 0 && (
            <View style={[styles.previewBox, { backgroundColor: colors.primarySoft }]}>
              <View style={styles.previewTop}>
                <Text style={[styles.previewLabel, { color: colors.primary }]}>
                  {previewSummary.label}
                </Text>
                <Text style={[styles.previewValue, { color: colors.text }]}>
                  {previewSummary.value}
                </Text>
              </View>
              <Text style={[styles.previewDetail, { color: colors.textSecondary }]}>
                {previewSummary.detail}
              </Text>
            </View>
          )}
        </ScrollView>

        {/* Footer Actions */}
        <View style={[styles.footer, { borderTopColor: colors.border }]}>
          {currentAmount > 0 ? (
            <Pressable
              onPress={() => void handleClearCell()}
              disabled={isSaving}
              style={[
                styles.clearBtn,
                { backgroundColor: colors.dangerSoft },
              ]}
            >
              <Text style={[styles.clearBtnText, { color: colors.danger }]}>
                Hücreyi Sıfırla (0 ₺ Yap)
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
              onPress={() => void handleSave()}
              disabled={isSaving}
              style={({ pressed }) => [
                styles.saveBtn,
                {
                  backgroundColor: colors.primary,
                  opacity: isSaving || pressed ? 0.85 : 1,
                },
              ]}
            >
              <Text style={styles.saveBtnText}>
                {isSaving ? 'Kaydediliyor...' : 'Kaydet'}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
};

export const MatrixCellModal: React.FC<MatrixCellModalProps> = ({
  visible,
  item,
  monthKey,
  onClose,
  onEditCard,
}) => {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {visible && item && monthKey ? (
        <MatrixCellModalContent
          key={`${item.id}_${monthKey}`}
          item={item}
          monthKey={monthKey}
          onClose={onClose}
          onEditCard={onEditCard}
        />
      ) : null}
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.74)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 14,
  },
  card: {
    width: '100%',
    maxWidth: 540,
    maxHeight: '90%',
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    gap: 12,
  },
  headerLeft: {
    flex: 1,
    gap: 5,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  kindBadge: {
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  kindBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  monthPill: {
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  monthPillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  editCardBtn: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  editCardBtnText: {
    fontSize: 11,
    fontWeight: '700',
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
  scroll: {
    flexGrow: 0,
  },
  content: {
    padding: 18,
    gap: 14,
  },
  statusBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  statusLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  statusValue: {
    fontSize: 20,
    fontWeight: '900',
    marginTop: 2,
  },
  paidToggleBtn: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  paidToggleText: {
    fontSize: 12,
    fontWeight: '800',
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
  modeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  modeBtn: {
    flex: 1,
    minWidth: 130,
    borderRadius: 11,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  modeBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  spreadBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  spreadCalcSwitch: {
    flexDirection: 'row',
    gap: 6,
  },
  spreadCalcBtn: {
    flex: 1,
    borderRadius: 9,
    paddingVertical: 8,
    alignItems: 'center',
  },
  spreadCalcText: {
    fontSize: 12,
    fontWeight: '700',
  },
  twoCol: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  colHalf: {
    flex: 1,
    minWidth: 160,
    gap: 6,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  presetChip: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  presetChipText: {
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
  amountInput: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 18,
    fontWeight: '800',
  },
  previewBox: {
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  previewTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  previewLabel: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  previewValue: {
    fontSize: 16,
    fontWeight: '900',
  },
  previewDetail: {
    fontSize: 12,
    lineHeight: 17,
  },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderTopWidth: 1,
    gap: 10,
  },
  clearBtn: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  clearBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  footerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 'auto',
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
});
