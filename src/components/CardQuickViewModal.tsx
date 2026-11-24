import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFinance } from '../context/FinanceContext';
import { getThemeColors } from '../theme/colors';
import {
  BANK_META_MAP,
  CardAccount,
  inferBankKeyFromName,
  inferCardNetworkFromNameOrNumber,
} from '../types/finance';
import {
  CARD_COLOR_PRESETS,
  copyTextToClipboard,
  formatCardNumber,
  maskCardNumber,
  sanitizeCardDigits,
} from '../utils/cardFormat';
import {
  addMonths,
  buildMonthlyAmountsMap,
  formatCurrency,
  formatMonthLabel,
  getCardDueMonthShift,
  getCurrentMonthKey,
} from '../utils/installmentMath';
import { BankLogo, CardNetworkBadge } from './BankBrandLogos';

function normalizeAccountLookupKey(raw: string): string {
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

const DEFAULT_CARD_COLOR = CARD_COLOR_PRESETS[0].hex;

interface CardQuickViewModalProps {
  visible: boolean;
  card: CardAccount | null;
  onClose: () => void;
  onEdit?: (card: CardAccount) => void;
  editLabel?: string;
}

/**
 * Reusable digital card modal with masked-by-default PAN/CVV toggle and
 * 1-click clipboard copy for online shopping checkouts.
 */
const CardQuickViewBody: React.FC<{
  card: CardAccount;
  onClose: () => void;
  onEdit?: (card: CardAccount) => void;
  editLabel: string;
}> = ({ card, onClose, onEdit, editLabel }) => {
  const { themeMode, items } = useFinance();
  const colors = getThemeColors(themeMode);

  const [revealed, setRevealed] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [modalToast, setModalToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleCopy = async (key: string, value: string, label: string) => {
    const ok = await copyTextToClipboard(value);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    if (ok) {
      setCopiedKey(key);
      setModalToast(`✅ ${label} kopyalandı!`);
    } else {
      setModalToast('⚠️ Pano erişimi sağlanamadı.');
    }
    toastTimerRef.current = setTimeout(() => {
      setCopiedKey(null);
      setModalToast(null);
    }, 2200);
  };

  const rawDigits = card.cardNumber ? sanitizeCardDigits(card.cardNumber) : '';
  const hasAnyCopyData = Boolean(
    rawDigits || card.expiryDate || card.cvv || card.cardHolderName || card.iban
  );
  const effectiveBankKey = card.bankKey ?? inferBankKeyFromName(card.name);
  const effectiveNetwork = card.isLoan
    ? undefined
    : card.cardNetwork ?? inferCardNetworkFromNameOrNumber(card.name, rawDigits);
  const bgHex =
    card.cardColor || BANK_META_MAP[effectiveBankKey]?.brandColor || DEFAULT_CARD_COLOR;

  const { monthlyRows, totalRemainingUnpaid, unpaidMonthCount, hasRecurringProjection } = useMemo(() => {
    const targetKey = normalizeAccountLookupKey(card.name);
    const currentMonth = getCurrentMonthKey();

    type DetailEntry = { title: string; amount: number; isPaid: boolean };
    const monthMap = new Map<
      string,
      {
        monthKey: string;
        totalAmount: number;
        unpaidAmount: number;
        hasUnpaid: boolean;
        details: DetailEntry[];
      }
    >();
    let recurringDetected = false;

    const addMonthDetail = (displayMonth: string, detail: DetailEntry) => {
      const existing = monthMap.get(displayMonth) ?? {
        monthKey: displayMonth,
        totalAmount: 0,
        unpaidAmount: 0,
        hasUnpaid: false,
        details: [],
      };
      existing.totalAmount = Math.round((existing.totalAmount + detail.amount) * 100) / 100;
      if (!detail.isPaid) {
        existing.unpaidAmount = Math.round((existing.unpaidAmount + detail.amount) * 100) / 100;
        existing.hasUnpaid = true;
      }
      existing.details.push(detail);
      monthMap.set(displayMonth, existing);
    };

    for (const item of items) {
      if (item.isArchived) continue;
      const matches =
        normalizeAccountLookupKey(item.cardName) === targetKey ||
        normalizeAccountLookupKey(item.title) === targetKey;
      if (!matches) continue;

      const shift = getCardDueMonthShift(item);

      if (item.type === 'recurring') {
        if (item.monthlyAmount <= 0) continue;
        recurringDetected = true;
        for (let offset = 0; offset < 12; offset += 1) {
          const displayMonth = addMonths(currentMonth, offset);
          const storageMonth = shift > 0 ? addMonths(displayMonth, -shift) : displayMonth;
          if (storageMonth < item.startMonth) continue;
          const isPaid = item.paidMonths.includes(storageMonth);
          addMonthDetail(displayMonth, {
            title: `${item.title} (Sabit)`,
            amount: item.monthlyAmount,
            isPaid,
          });
        }
        continue;
      }

      const schedule = buildMonthlyAmountsMap(item);
      for (const [storageMonth, amount] of Object.entries(schedule)) {
        if (!Number.isFinite(amount) || amount <= 0) continue;
        const displayMonth = shift > 0 ? addMonths(storageMonth, shift) : storageMonth;
        if (displayMonth < currentMonth) continue;

        const isPaid = item.paidMonths.includes(storageMonth);
        const activeSubs = (item.subEntries ?? []).filter(
          (sub) => (sub.months?.[storageMonth] ?? 0) > 0
        );

        if (activeSubs.length > 0) {
          for (const sub of activeSubs) {
            addMonthDetail(displayMonth, {
              title: sub.title,
              amount: sub.months[storageMonth],
              isPaid,
            });
          }
        } else {
          addMonthDetail(displayMonth, {
            title: item.title,
            amount,
            isPaid,
          });
        }
      }
    }

    const sortedRows = Array.from(monthMap.values())
      .map((row) => ({
        ...row,
        isAllPaid: !row.hasUnpaid,
      }))
      .sort((a, b) => a.monthKey.localeCompare(b.monthKey));

    const remainingSum = sortedRows.reduce((sum, r) => sum + r.unpaidAmount, 0);
    const pendingMonths = sortedRows.filter((r) => r.unpaidAmount > 0).length;

    return {
      monthlyRows: sortedRows,
      totalRemainingUnpaid: Math.round(remainingSum * 100) / 100,
      unpaidMonthCount: pendingMonths,
      hasRecurringProjection: recurringDetected,
    };
  }, [card.name, items]);

  const scheduleSection = (
    <View
      style={[
        styles.scheduleSection,
        { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
      ]}
    >
      <View style={styles.scheduleHeaderRow}>
        <View style={styles.scheduleTitleWrap}>
          <Text style={[styles.scheduleTitle, { color: colors.text }]}>
            📅 Gelecek Aylık Borç Takvimi
          </Text>
          {hasRecurringProjection ? (
            <Text style={[styles.scheduleHint, { color: colors.textMuted }]}>
              Sabit ödemeler önümüzdeki 12 ay üzerinden gösterilir
            </Text>
          ) : null}
        </View>
        <View
          style={[
            styles.scheduleSummaryPill,
            {
              backgroundColor:
                totalRemainingUnpaid > 0 ? colors.primarySoft : colors.successSoft,
            },
          ]}
        >
          <Text
            style={[
              styles.scheduleSummaryText,
              { color: totalRemainingUnpaid > 0 ? colors.primary : colors.success },
            ]}
          >
            {unpaidMonthCount > 0
              ? `${unpaidMonthCount} ay • ${formatCurrency(totalRemainingUnpaid)}`
              : '0 ₺ Kalan'}
          </Text>
        </View>
      </View>

      {monthlyRows.length === 0 ? (
        <View style={[styles.emptyScheduleBox, { backgroundColor: colors.successSoft }]}>
          <Text style={[styles.emptyScheduleText, { color: colors.success }]}>
            🎉 Bu hesap için bu ay ve gelecek aylarda bekleyen borç bulunmuyor.
          </Text>
        </View>
      ) : (
        <View style={styles.scheduleList}>
          {monthlyRows.map((row) => (
            <View
              key={row.monthKey}
              style={[
                styles.scheduleRow,
                {
                  backgroundColor: colors.surface,
                  borderColor: row.isAllPaid ? colors.success : colors.border,
                },
              ]}
            >
              <View style={styles.scheduleRowLeft}>
                <View style={styles.scheduleMonthTop}>
                  <Text style={[styles.scheduleMonthLabel, { color: colors.text }]}>
                    {formatMonthLabel(row.monthKey, false)}
                  </Text>
                  <Text style={[styles.scheduleDueDay, { color: colors.textMuted }]}>
                    • Ayın {card.dueDay}&apos;i
                  </Text>
                </View>

                {row.details.length > 0 && (
                  <View style={styles.scheduleDetailsList}>
                    {row.details.map((d, idx) => (
                      <Text
                        key={`${row.monthKey}_${idx}`}
                        style={[styles.scheduleDetailText, { color: colors.textSecondary }]}
                        numberOfLines={1}
                      >
                        • {d.title}: {formatCurrency(d.amount)}
                      </Text>
                    ))}
                  </View>
                )}
              </View>

              <View style={styles.scheduleRowRight}>
                <Text
                  style={[
                    styles.scheduleAmountText,
                    { color: row.isAllPaid ? colors.success : colors.text },
                  ]}
                >
                  {formatCurrency(row.totalAmount)}
                </Text>
                <View
                  style={[
                    styles.scheduleStatusBadge,
                    {
                      backgroundColor: row.isAllPaid
                        ? colors.successSoft
                        : colors.warningSoft,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.scheduleStatusText,
                      { color: row.isAllPaid ? colors.success : colors.warning },
                    ]}
                  >
                    {row.isAllPaid ? '✅ Ödendi' : '⏳ Bekliyor'}
                  </Text>
                </View>
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );

  return (
    <View style={styles.backdrop}>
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
              <Text style={[styles.modalTitle, { color: colors.text }]}>{card.name}</Text>
              <Text style={[styles.modalSubtitle, { color: colors.textMuted }]}>
                {card.isLoan
                  ? 'Kredi ödeme takvimi ve gelecek aylardaki taksitler'
                  : 'Kart bilgileri ve gelecek aylardaki tüm borç takvimi'}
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
            style={styles.scrollBody}
            contentContainerStyle={styles.quickViewBody}
            showsVerticalScrollIndicator={false}
          >
            {modalToast && (
              <View style={[styles.toastBanner, { backgroundColor: colors.successSoft }]}>
                <Text style={[styles.toastBannerText, { color: colors.success }]}>
                  {modalToast}
                </Text>
              </View>
            )}

            {/* If Loan or Card without PAN/CVV, show monthly schedule right at the top */}
            {(card.isLoan || !hasAnyCopyData) && scheduleSection}

            {/* Visual Digital Card (Credit cards only) */}
            {!card.isLoan && (
              <View style={[styles.visualCard, { backgroundColor: bgHex }]}>
              <View style={styles.visualCardTop}>
                <View style={styles.visualCardBrand}>
                  <BankLogo
                    bankKey={effectiveBankKey}
                    customLogoDomain={card.customLogoDomain}
                    size={30}
                  />
                  <View style={styles.emvChip}>
                    <View style={styles.emvChipInner} />
                  </View>
                  <Text style={styles.visualCardTitle} numberOfLines={1}>
                    {card.name}
                  </Text>
                </View>

                <View style={styles.visualCardTopRight}>
                  {effectiveNetwork ? (
                    <CardNetworkBadge network={effectiveNetwork} variant="dark" />
                  ) : null}
                  <Pressable
                    onPress={() => setRevealed((v) => !v)}
                    style={styles.revealBtn}
                  >
                    <Text style={styles.revealBtnText}>
                      {revealed ? '🙈 Gizle' : '👁️ Göster'}
                    </Text>
                  </Pressable>
                </View>
              </View>

              <Text style={styles.visualCardNumber}>
                {rawDigits
                  ? revealed
                    ? formatCardNumber(rawDigits)
                    : maskCardNumber(rawDigits)
                  : 'Kart numarası eklenmedi'}
              </Text>

              <View style={styles.visualCardBottom}>
                <View style={styles.visualCardHolderWrap}>
                  <Text style={styles.visualMetaLabel}>KART SAHİBİ</Text>
                  <Text style={styles.visualMetaValue} numberOfLines={1}>
                    {card.cardHolderName || 'Belirtilmedi'}
                  </Text>
                </View>

                <View style={styles.visualCardSmallMeta}>
                  <Text style={styles.visualMetaLabel}>SKT</Text>
                  <Text style={styles.visualMetaValue}>{card.expiryDate || '--/--'}</Text>
                </View>

                <View style={styles.visualCardSmallMeta}>
                  <Text style={styles.visualMetaLabel}>CVV</Text>
                  <Text style={styles.visualMetaValue}>
                    {revealed ? card.cvv || '---' : card.cvv ? '•••' : '---'}
                  </Text>
                </View>
              </View>
            </View>
            )}

            {!card.isLoan && !hasAnyCopyData && (
              <View style={[styles.missingInfoBox, { backgroundColor: colors.warningSoft }]}>
                <Text style={[styles.missingInfoText, { color: colors.warning }]}>
                  🔐 Bu kart için henüz kart numarası / SKT / CVV kaydedilmedi. Aşağıdaki
                  butondan Kartlarım ekranına geçip bilgilerini bir kez ekleyebilirsin.
                </Text>
              </View>
            )}

            {/* 1-Click Checkout Copy Actions */}
            {!card.isLoan && hasAnyCopyData && (
              <View style={styles.quickCopyGrid}>
                {rawDigits ? (
                  <Pressable
                    onPress={() =>
                      void handleCopy(
                        'qv_num_' + card.id,
                        rawDigits,
                        `${card.name} kart numarası`
                      )
                    }
                    style={({ pressed }) => [
                      styles.quickCopyPrimaryBtn,
                      {
                        backgroundColor:
                          copiedKey === 'qv_num_' + card.id
                            ? colors.success
                            : colors.primary,
                        opacity: pressed ? 0.85 : 1,
                      },
                    ]}
                  >
                    <Text style={styles.quickCopyPrimaryText}>
                      {copiedKey === 'qv_num_' + card.id
                        ? '✓ Kart Numarası Kopyalandı'
                        : '📋 Kart Numarasını Kopyala'}
                    </Text>
                  </Pressable>
                ) : null}

                <View style={styles.quickCopySecondaryRow}>
                  {card.expiryDate ? (
                    <Pressable
                      onPress={() =>
                        void handleCopy(
                          'qv_exp_' + card.id,
                          card.expiryDate ?? '',
                          'Son kullanma tarihi'
                        )
                      }
                      style={[
                        styles.quickCopyChipBtn,
                        {
                          backgroundColor:
                            copiedKey === 'qv_exp_' + card.id
                              ? colors.successSoft
                              : colors.surfaceElevated,
                          borderColor:
                            copiedKey === 'qv_exp_' + card.id
                              ? colors.success
                              : colors.borderStrong,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.quickCopyChipText,
                          {
                            color:
                              copiedKey === 'qv_exp_' + card.id
                                ? colors.success
                                : colors.text,
                          },
                        ]}
                      >
                        {copiedKey === 'qv_exp_' + card.id
                          ? '✓ SKT Kopyalandı'
                          : `📋 SKT (${card.expiryDate})`}
                      </Text>
                    </Pressable>
                  ) : null}

                  {card.cvv ? (
                    <Pressable
                      onPress={() =>
                        void handleCopy('qv_cvv_' + card.id, card.cvv ?? '', 'CVV kodu')
                      }
                      style={[
                        styles.quickCopyChipBtn,
                        {
                          backgroundColor:
                            copiedKey === 'qv_cvv_' + card.id
                              ? colors.successSoft
                              : colors.surfaceElevated,
                          borderColor:
                            copiedKey === 'qv_cvv_' + card.id
                              ? colors.success
                              : colors.borderStrong,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.quickCopyChipText,
                          {
                            color:
                              copiedKey === 'qv_cvv_' + card.id
                                ? colors.success
                                : colors.text,
                          },
                        ]}
                      >
                        {copiedKey === 'qv_cvv_' + card.id
                          ? '✓ CVV Kopyalandı'
                          : '📋 CVV Kopyala'}
                      </Text>
                    </Pressable>
                  ) : null}

                  {card.cardHolderName ? (
                    <Pressable
                      onPress={() =>
                        void handleCopy(
                          'qv_holder_' + card.id,
                          card.cardHolderName ?? '',
                          'Kart sahibi adı'
                        )
                      }
                      style={[
                        styles.quickCopyChipBtn,
                        {
                          backgroundColor:
                            copiedKey === 'qv_holder_' + card.id
                              ? colors.successSoft
                              : colors.surfaceElevated,
                          borderColor:
                            copiedKey === 'qv_holder_' + card.id
                              ? colors.success
                              : colors.borderStrong,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.quickCopyChipText,
                          {
                            color:
                              copiedKey === 'qv_holder_' + card.id
                                ? colors.success
                                : colors.text,
                          },
                        ]}
                      >
                        {copiedKey === 'qv_holder_' + card.id
                          ? '✓ İsim Kopyalandı'
                          : '📋 İsim Kopyala'}
                      </Text>
                    </Pressable>
                  ) : null}

                  {card.iban ? (
                    <Pressable
                      onPress={() =>
                        void handleCopy('qv_iban_' + card.id, card.iban ?? '', 'IBAN')
                      }
                      style={[
                        styles.quickCopyChipBtn,
                        {
                          backgroundColor:
                            copiedKey === 'qv_iban_' + card.id
                              ? colors.successSoft
                              : colors.surfaceElevated,
                          borderColor:
                            copiedKey === 'qv_iban_' + card.id
                              ? colors.success
                              : colors.borderStrong,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.quickCopyChipText,
                          {
                            color:
                              copiedKey === 'qv_iban_' + card.id
                                ? colors.success
                                : colors.text,
                          },
                        ]}
                      >
                        {copiedKey === 'qv_iban_' + card.id
                          ? '✓ IBAN Kopyalandı'
                          : '📋 IBAN Kopyala'}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            )}

            {card.isLoan && card.iban ? (
              <View style={styles.quickCopySecondaryRow}>
                <Pressable
                  onPress={() =>
                    void handleCopy('qv_iban_' + card.id, card.iban ?? '', 'IBAN')
                  }
                  style={[
                    styles.quickCopyChipBtn,
                    {
                      backgroundColor:
                        copiedKey === 'qv_iban_' + card.id
                          ? colors.successSoft
                          : colors.surfaceElevated,
                      borderColor:
                        copiedKey === 'qv_iban_' + card.id
                          ? colors.success
                          : colors.borderStrong,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.quickCopyChipText,
                      {
                        color:
                          copiedKey === 'qv_iban_' + card.id ? colors.success : colors.text,
                      },
                    ]}
                  >
                    {copiedKey === 'qv_iban_' + card.id
                      ? '✓ IBAN Kopyalandı'
                      : '📋 IBAN Kopyala'}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {/* For credit cards that have vault info, show monthly schedule right below copy actions */}
            {!card.isLoan && hasAnyCopyData && scheduleSection}
          </ScrollView>

          <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
            {onEdit && (
              <Pressable
                onPress={() => {
                  onClose();
                  onEdit(card);
                }}
                style={[
                  styles.cancelBtn,
                  { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>
                  {card.isLoan
                    ? editLabel
                    : hasAnyCopyData
                      ? editLabel
                      : '✏️ Kart Bilgilerini Ekle'}
                </Text>
              </Pressable>
            )}

            <Pressable
              onPress={onClose}
              style={[styles.saveBtn, { backgroundColor: colors.primary }]}
            >
              <Text style={styles.saveBtnText}>Kapat</Text>
            </Pressable>
          </View>
        </View>
      </View>
  );
};

export const CardQuickViewModal: React.FC<CardQuickViewModalProps> = ({
  visible,
  card,
  onClose,
  onEdit,
  editLabel = 'Bilgileri Düzenle',
}) => {
  return (
    <Modal
      visible={Boolean(visible && card)}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      {visible && card ? (
        <CardQuickViewBody
          key={card.id}
          card={card}
          onClose={onClose}
          onEdit={onEdit}
          editLabel={editLabel}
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
    maxWidth: 560,
    maxHeight: '90%',
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
  },
  scrollBody: {
    flexGrow: 0,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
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
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 15,
    fontWeight: '700',
  },
  quickViewBody: {
    padding: 20,
    gap: 16,
  },
  toastBanner: {
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  toastBannerText: {
    fontSize: 12,
    fontWeight: '700',
  },
  visualCard: {
    borderRadius: 18,
    padding: 20,
    gap: 18,
  },
  visualCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  visualCardBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 1,
  },
  emvChip: {
    width: 34,
    height: 24,
    borderRadius: 5,
    backgroundColor: '#FDE68A',
    padding: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emvChipInner: {
    width: '100%',
    height: '100%',
    borderWidth: 1,
    borderColor: '#D97706',
    borderRadius: 2,
  },
  visualCardTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    flexShrink: 1,
  },
  visualCardTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  revealBtn: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  revealBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  visualCardNumber: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  visualCardBottom: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 14,
  },
  visualCardHolderWrap: {
    flex: 1,
  },
  visualCardSmallMeta: {
    minWidth: 52,
  },
  visualMetaLabel: {
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  visualMetaValue: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    marginTop: 2,
  },
  missingInfoBox: {
    borderRadius: 12,
    padding: 12,
  },
  missingInfoText: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 18,
  },
  quickCopyGrid: {
    gap: 10,
  },
  quickCopyPrimaryBtn: {
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  quickCopyPrimaryText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  quickCopySecondaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  quickCopyChipBtn: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  quickCopyChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  scheduleSection: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  scheduleHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  scheduleTitleWrap: {
    flex: 1,
    gap: 2,
  },
  scheduleTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  scheduleHint: {
    fontSize: 11,
    fontWeight: '600',
  },
  scheduleSummaryPill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  scheduleSummaryText: {
    fontSize: 11,
    fontWeight: '800',
  },
  emptyScheduleBox: {
    borderRadius: 12,
    padding: 12,
  },
  emptyScheduleText: {
    fontSize: 12,
    fontWeight: '700',
  },
  scheduleList: {
    gap: 8,
  },
  scheduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  scheduleRowLeft: {
    flex: 1,
    gap: 4,
  },
  scheduleMonthTop: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  scheduleMonthLabel: {
    fontSize: 13,
    fontWeight: '800',
  },
  scheduleDueDay: {
    fontSize: 11,
    fontWeight: '600',
  },
  scheduleDetailsList: {
    gap: 2,
  },
  scheduleDetailText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  scheduleRowRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  scheduleAmountText: {
    fontSize: 14,
    fontWeight: '900',
  },
  scheduleStatusBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  scheduleStatusText: {
    fontSize: 10.5,
    fontWeight: '800',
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
});
