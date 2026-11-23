import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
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
import { BankLogo, CardNetworkBadge } from './BankBrandLogos';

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
  const { themeMode } = useFinance();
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

  return (
    <View style={styles.backdrop}>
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
                Alışverişlerde tek tıkla kopyalamak için kart bilgileri
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: colors.surfaceElevated }]}
            >
              <Text style={[styles.closeText, { color: colors.textSecondary }]}>✕</Text>
            </Pressable>
          </View>

          <View style={styles.quickViewBody}>
            {modalToast && (
              <View style={[styles.toastBanner, { backgroundColor: colors.successSoft }]}>
                <Text style={[styles.toastBannerText, { color: colors.success }]}>
                  {modalToast}
                </Text>
              </View>
            )}

            {/* Visual Digital Card */}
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

            {!hasAnyCopyData && (
              <View style={[styles.missingInfoBox, { backgroundColor: colors.warningSoft }]}>
                <Text style={[styles.missingInfoText, { color: colors.warning }]}>
                  🔐 Bu kart için henüz kart numarası / SKT / CVV kaydedilmedi. Aşağıdaki
                  butondan Kartlarım ekranına geçip bilgilerini bir kez ekleyebilirsin.
                </Text>
              </View>
            )}

            {/* 1-Click Checkout Copy Actions */}
            {hasAnyCopyData && (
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
          </View>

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
                  {hasAnyCopyData ? editLabel : '✏️ Kart Bilgilerini Ekle'}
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
    maxWidth: 540,
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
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
