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
import { getAccountKindPalette, getThemeColors } from '../theme/colors';
import {
  BANK_META_MAP,
  BANK_OPTIONS,
  BankKey,
  CARD_NETWORK_OPTIONS,
  CardAccount,
  CardNetwork,
  extractCleanDomain,
  inferBankKeyFromName,
  inferCardNetworkFromNameOrNumber,
} from '../types/finance';
import {
  CARD_COLOR_PRESETS,
  copyTextToClipboard,
  formatCardNumber,
  formatExpiryInput,
  formatIban,
  maskCardNumber,
  sanitizeCardDigits,
  sanitizeCvv,
  sanitizeIban,
} from '../utils/cardFormat';
import { formatCurrency, getItemMonthSnapshot } from '../utils/installmentMath';
import { AppFooter } from './AppFooter';
import { BankLogo, CardNetworkBadge } from './BankBrandLogos';
import { CardQuickViewModal } from './CardQuickViewModal';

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

const CardFormContent: React.FC<{
  editingCard: CardAccount | null;
  onClose: () => void;
}> = ({ editingCard, onClose }) => {
  const { themeMode, addCardAccount, updateCardAccount } = useFinance();
  const colors = getThemeColors(themeMode);
  const formCardPalette = getAccountKindPalette(false, themeMode);
  const formLoanPalette = getAccountKindPalette(true, themeMode);

  const initialBankKey: BankKey =
    editingCard?.bankKey ?? inferBankKeyFromName(editingCard?.name ?? '');
  const [name, setName] = useState(editingCard?.name ?? '');
  const [isLoan, setIsLoan] = useState<boolean>(Boolean(editingCard?.isLoan));
  const [bankKey, setBankKey] = useState<BankKey>(initialBankKey);
  const [bankTouched, setBankTouched] = useState<boolean>(Boolean(editingCard?.bankKey));
  const [bankSearch, setBankSearch] = useState('');
  const [bankWebsiteInput, setBankWebsiteInput] = useState(
    editingCard?.bankWebsite ?? BANK_META_MAP[initialBankKey]?.website ?? ''
  );
  const [websiteTouched, setWebsiteTouched] = useState<boolean>(
    Boolean(editingCard?.bankWebsite)
  );
  const [customLogoDomain, setCustomLogoDomain] = useState<string | undefined>(
    editingCard?.customLogoDomain
  );
  const [cardNetwork, setCardNetwork] = useState<CardNetwork | undefined>(
    editingCard?.cardNetwork ??
      (editingCard && !editingCard.isLoan
        ? inferCardNetworkFromNameOrNumber(editingCard.name, editingCard.cardNumber)
        : undefined)
  );
  const [statementDayInput, setStatementDayInput] = useState(
    editingCard?.statementDay ? String(editingCard.statementDay) : ''
  );
  const [dueDayInput, setDueDayInput] = useState(
    editingCard ? String(editingCard.dueDay) : '15'
  );
  const [dueNoteInput, setDueNoteInput] = useState(editingCard?.dueNote ?? '');
  const [cardNumberInput, setCardNumberInput] = useState(
    editingCard?.cardNumber ? formatCardNumber(editingCard.cardNumber) : ''
  );
  const [expiryInput, setExpiryInput] = useState(editingCard?.expiryDate ?? '');
  const [cvvInput, setCvvInput] = useState(editingCard?.cvv ?? '');
  const [cardHolderInput, setCardHolderInput] = useState(editingCard?.cardHolderName ?? '');
  const [ibanInput, setIbanInput] = useState(
    editingCard?.iban ? formatIban(editingCard.iban) : ''
  );
  const [cardColor, setCardColor] = useState(
    editingCard?.cardColor ??
      BANK_META_MAP[initialBankKey]?.brandColor ??
      DEFAULT_CARD_COLOR
  );
  const [colorTouched, setColorTouched] = useState<boolean>(Boolean(editingCard?.cardColor));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const filteredBankOptions = useMemo(() => {
    const q = bankSearch.trim().toLowerCase();
    if (!q) return BANK_OPTIONS;
    return BANK_OPTIONS.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.shortLabel.toLowerCase().includes(q) ||
        opt.website.toLowerCase().includes(q)
    );
  }, [bankSearch]);

  const handleNameChange = (txt: string) => {
    setName(txt);
    if (!bankTouched) {
      const inferredBank = inferBankKeyFromName(txt);
      setBankKey(inferredBank);
      if (!websiteTouched) {
        setBankWebsiteInput(BANK_META_MAP[inferredBank]?.website ?? '');
      }
      if (!colorTouched) {
        setCardColor(BANK_META_MAP[inferredBank]?.brandColor ?? DEFAULT_CARD_COLOR);
      }
    }
    if (!isLoan && !cardNetwork) {
      const inferredNet = inferCardNetworkFromNameOrNumber(txt, cardNumberInput);
      if (inferredNet) {
        setCardNetwork(inferredNet);
      }
    }
  };

  const handleSelectBank = (selectedBank: BankKey) => {
    setBankKey(selectedBank);
    setBankTouched(true);
    setBankWebsiteInput(BANK_META_MAP[selectedBank]?.website ?? '');
    setWebsiteTouched(false);
    setCustomLogoDomain(undefined);
    if (!colorTouched) {
      setCardColor(BANK_META_MAP[selectedBank]?.brandColor ?? DEFAULT_CARD_COLOR);
    }
  };

  const handleApplyWebsiteLogo = () => {
    const clean = extractCleanDomain(bankWebsiteInput);
    if (!clean) return;
    setBankWebsiteInput(clean);
    setCustomLogoDomain(clean);
  };

  const handleOpenBankWebsite = () => {
    const clean = extractCleanDomain(bankWebsiteInput);
    if (!clean) return;
    void Linking.openURL(`https://${clean}`);
  };

  const handleCardNumberChange = (txt: string) => {
    const formatted = formatCardNumber(txt);
    setCardNumberInput(formatted);
    if (!isLoan && !cardNetwork) {
      const detected = inferCardNetworkFromNameOrNumber('', formatted);
      if (detected) {
        setCardNetwork(detected);
      }
    }
  };

  const handleSave = async () => {
    if (!name.trim()) {
      setErrorMsg('Lütfen kart veya kredi adını yazın.');
      return;
    }

    const cleanDueDay = Math.min(31, Math.max(1, Math.round(Number(dueDayInput) || 15)));
    const rawStatement = Math.round(Number(statementDayInput) || 0);
    const cleanStatementDay =
      !isLoan && rawStatement >= 1 && rawStatement <= 31 ? rawStatement : undefined;

    const cleanCardDigits = !isLoan ? sanitizeCardDigits(cardNumberInput) : '';
    const cleanExpiry = !isLoan ? expiryInput.trim() : '';
    const cleanCvv = !isLoan ? sanitizeCvv(cvvInput) : '';
    const cleanHolder = !isLoan ? cardHolderInput.trim() : '';
    const cleanIban = sanitizeIban(ibanInput);
    const cleanWebsite = extractCleanDomain(bankWebsiteInput) || undefined;
    const cleanCustomLogo = customLogoDomain
      ? extractCleanDomain(customLogoDomain) || undefined
      : undefined;

    let nextDueNote = isLoan ? dueNoteInput.trim() : '';
    if (
      editingCard &&
      isLoan &&
      cleanDueDay !== editingCard.dueDay &&
      nextDueNote &&
      nextDueNote === (editingCard.dueNote ?? '').trim() &&
      new RegExp(`\\b${editingCard.dueDay}\\b`).test(nextDueNote)
    ) {
      nextDueNote = '';
    }

    setIsSaving(true);
    try {
      if (editingCard) {
        await updateCardAccount(editingCard.id, {
          name: name.trim(),
          bankKey,
          bankWebsite: cleanWebsite,
          customLogoDomain: cleanCustomLogo,
          cardNetwork: isLoan ? undefined : cardNetwork,
          isLoan,
          statementDay: cleanStatementDay,
          dueDay: cleanDueDay,
          dueNote: nextDueNote,
          cardNumber: cleanCardDigits,
          expiryDate: cleanExpiry,
          cvv: cleanCvv,
          cardHolderName: cleanHolder,
          iban: cleanIban,
          cardColor,
        });
      } else {
        await addCardAccount({
          name: name.trim(),
          bankKey,
          bankWebsite: cleanWebsite,
          customLogoDomain: cleanCustomLogo,
          cardNetwork: isLoan ? undefined : cardNetwork,
          isLoan,
          statementDay: cleanStatementDay,
          dueDay: cleanDueDay,
          dueNote: nextDueNote || undefined,
          cardNumber: cleanCardDigits || undefined,
          expiryDate: cleanExpiry || undefined,
          cvv: cleanCvv || undefined,
          cardHolderName: cleanHolder || undefined,
          iban: cleanIban || undefined,
          cardColor,
        });
      }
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
          styles.modalCard,
          { backgroundColor: colors.surface, borderColor: colors.borderStrong },
        ]}
      >
        <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
          <View style={styles.headerTitleWrap}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {editingCard ? 'Kart / Kredi Düzenle' : 'Yeni Kart / Kredi Ekle'}
            </Text>
            <Text style={[styles.modalSubtitle, { color: colors.textMuted }]}>
              Ödeme günü ve hızlı alışveriş bilgilerini tek ekrandan yönetebilirsin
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

          {/* Account Type Toggle */}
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
                      ? formCardPalette.badgeBg
                      : colors.surfaceElevated,
                    borderColor: !isLoan ? formCardPalette.accent : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.typePillText,
                    { color: !isLoan ? formCardPalette.badgeText : colors.textSecondary },
                  ]}
                >
                  💳 Kredi Kartı
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setIsLoan(true)}
                style={[
                  styles.typePill,
                  {
                    backgroundColor: isLoan
                      ? formLoanPalette.badgeBg
                      : colors.surfaceElevated,
                    borderColor: isLoan ? formLoanPalette.accent : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.typePillText,
                    { color: isLoan ? formLoanPalette.badgeText : colors.textSecondary },
                  ]}
                >
                  🏦 Kredi
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Card / Loan Name */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              Kart veya Kredi Adı *
            </Text>
            <TextInput
              value={name}
              onChangeText={handleNameChange}
              placeholder={
                isLoan ? 'Örn: QNB İhtiyaç Kredisi' : 'Örn: Enpara Kart, Garanti Bonus'
              }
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

          {/* Bank Selector */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              Banka Seçimi (20 Banka)
            </Text>

            <TextInput
              value={bankSearch}
              onChangeText={setBankSearch}
              placeholder="Banka ara... (Örn: Garanti, Kuveyt Türk, Ziraat)"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.bankSearchInput,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
            />

            <View style={styles.bankGridWrap}>
              {filteredBankOptions.map((opt) => {
                const selected = bankKey === opt.key && !customLogoDomain;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => handleSelectBank(opt.key)}
                    style={[
                      styles.bankChip,
                      {
                        backgroundColor: selected
                          ? colors.primarySoft
                          : colors.surfaceElevated,
                        borderColor: selected ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <BankLogo bankKey={opt.key} size={24} />
                    <View style={styles.bankChipTextWrap}>
                      <Text
                        style={[
                          styles.bankChipText,
                          { color: selected ? colors.primary : colors.textSecondary },
                        ]}
                      >
                        {opt.shortLabel}
                      </Text>
                      {opt.website ? (
                        <Text style={[styles.bankChipSite, { color: colors.textMuted }]}>
                          {opt.website}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Bank Website & Live Logo Picker */}
          <View
            style={[
              styles.websiteBox,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              🌐 Banka Web Sitesi & Canlı Site Logosu
            </Text>

            <View style={styles.websitePreviewRow}>
              <BankLogo
                bankKey={bankKey}
                customLogoDomain={customLogoDomain}
                size={42}
              />
              <TextInput
                value={bankWebsiteInput}
                onChangeText={(txt) => {
                  setBankWebsiteInput(txt);
                  setWebsiteTouched(true);
                }}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="Örn: maximum.com.tr, papara.com, hsbc.com.tr"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.websiteInput,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />
            </View>

            <View style={styles.websiteActionsRow}>
              <Pressable
                onPress={handleApplyWebsiteLogo}
                style={({ pressed }) => [
                  styles.websiteActionBtn,
                  {
                    backgroundColor: colors.primarySoft,
                    borderColor: colors.primary,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Text style={[styles.websiteActionText, { color: colors.primary }]}>
                  🔄 Bu Siteden Logo Al
                </Text>
              </Pressable>

              {extractCleanDomain(bankWebsiteInput) ? (
                <Pressable
                  onPress={handleOpenBankWebsite}
                  style={({ pressed }) => [
                    styles.websiteActionBtn,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[styles.websiteActionText, { color: colors.textSecondary }]}
                  >
                    🔗 Siteye Git
                  </Text>
                </Pressable>
              ) : null}

              {customLogoDomain && bankKey !== 'other' ? (
                <Pressable
                  onPress={() => {
                    setCustomLogoDomain(undefined);
                    setBankWebsiteInput(BANK_META_MAP[bankKey]?.website ?? '');
                    setWebsiteTouched(false);
                  }}
                  style={[
                    styles.websiteActionBtn,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.websiteActionText, { color: colors.textMuted }]}>
                    Varsayılan Logoya Dön
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          {/* Card Network Selector (Troy / Mastercard / Visa) */}
          {!isLoan && (
            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                Kart Altyapısı (Troy / Mastercard / Visa)
              </Text>
              <View style={styles.networkSelectRow}>
                {CARD_NETWORK_OPTIONS.map((net) => {
                  const selected = cardNetwork === net.key;
                  return (
                    <Pressable
                      key={net.key}
                      accessibilityLabel={`Kart altyapısı ${net.label}`}
                      onPress={() =>
                        setCardNetwork((prev) => (prev === net.key ? undefined : net.key))
                      }
                      style={[
                        styles.networkSelectCard,
                        {
                          backgroundColor: selected
                            ? colors.primarySoft
                            : colors.surfaceElevated,
                          borderColor: selected ? colors.primary : colors.border,
                          borderWidth: selected ? 1.5 : 1,
                        },
                      ]}
                    >
                      <CardNetworkBadge
                        network={net.key}
                        variant={colors.mode}
                      />
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {/* Dates */}
          <View style={styles.twoCol}>
            {!isLoan && (
              <View style={styles.colHalf}>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                  Hesap Kesim Günü (1-31)
                </Text>
                <TextInput
                  value={statementDayInput}
                  onChangeText={setStatementDayInput}
                  keyboardType="number-pad"
                  placeholder="Örn: 10"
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
            )}

            <View style={styles.colHalf}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                {isLoan ? 'Ödeme Günü (1-31)' : 'Son Ödeme Günü (1-31)'}
              </Text>
              <TextInput
                value={dueDayInput}
                onChangeText={setDueDayInput}
                keyboardType="number-pad"
                placeholder="Örn: 20"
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

          {isLoan && (
            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                Ödeme Günü Notu (İsteğe Bağlı)
              </Text>
              <TextInput
                value={dueNoteInput}
                onChangeText={setDueNoteInput}
                placeholder="Örn: Ayın 6'sı sonra 8"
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
          )}

          {/* Quick-Checkout Card Details Section */}
          {!isLoan && (
            <View
              style={[
                styles.vaultSection,
                { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.vaultSectionTitle, { color: colors.text }]}>
                💳 Hızlı Alışveriş Bilgileri (İsteğe Bağlı)
              </Text>

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                  Kart Numarası
                </Text>
                <TextInput
                  value={cardNumberInput}
                  onChangeText={handleCardNumberChange}
                  keyboardType="number-pad"
                  placeholder="4543 6012 3456 7890"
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

              <View style={styles.twoCol}>
                <View style={styles.colHalf}>
                  <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                    Son Kullanma (AA/YY)
                  </Text>
                  <TextInput
                    value={expiryInput}
                    onChangeText={(txt) => setExpiryInput(formatExpiryInput(txt))}
                    keyboardType="number-pad"
                    maxLength={5}
                    placeholder="08/29"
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
                    CVV
                  </Text>
                  <TextInput
                    value={cvvInput}
                    onChangeText={(txt) => setCvvInput(sanitizeCvv(txt))}
                    keyboardType="number-pad"
                    maxLength={4}
                    placeholder="421"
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
                  Kart Üzerindeki İsim
                </Text>
                <TextInput
                  value={cardHolderInput}
                  onChangeText={setCardHolderInput}
                  autoCapitalize="characters"
                  placeholder="Örn: GÖKBERK EREN"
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

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                  Kart Rengi
                </Text>
                <View style={styles.colorSwatchesRow}>
                  {CARD_COLOR_PRESETS.map((preset) => {
                    const selected = cardColor === preset.hex;
                    return (
                      <Pressable
                        key={preset.hex}
                        accessibilityLabel={preset.label}
                        onPress={() => {
                          setCardColor(preset.hex);
                          setColorTouched(true);
                        }}
                        style={[
                          styles.colorSwatch,
                          {
                            backgroundColor: preset.hex,
                            borderColor: selected ? '#FFFFFF' : 'transparent',
                            borderWidth: selected ? 2.5 : 0,
                          },
                        ]}
                      >
                        {selected && <Text style={styles.colorSwatchCheck}>✓</Text>}
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>
          )}

          {/* IBAN Optional Field */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              IBAN (İsteğe Bağlı)
            </Text>
            <TextInput
              value={ibanInput}
              onChangeText={(txt) => setIbanInput(formatIban(txt))}
              autoCapitalize="characters"
              placeholder="TR00 0000 0000 0000 0000 0000 00"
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

          <View style={[styles.privacyNoteBox, { backgroundColor: colors.primarySoft }]}>
            <Text style={[styles.privacyNoteText, { color: colors.primary }]}>
              🔒 Kart numarası ve CVV yalnızca bu cihazda yerel olarak saklanır, buluta gönderilmez.
            </Text>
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
              {isSaving ? 'Kaydediliyor...' : editingCard ? 'Güncelle' : 'Kartı Kaydet'}
            </Text>
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
};

export const CardsScreen: React.FC = () => {
  const { width } = useWindowDimensions();
  const isWide = width >= 900;

  const { cards, items, selectedMonth, themeMode, deleteCardAccount } = useFinance();
  const colors = getThemeColors(themeMode);
  const cardPalette = getAccountKindPalette(false, themeMode);
  const loanPalette = getAccountKindPalette(true, themeMode);

  const [filterKind, setFilterKind] = useState<'all' | 'cards' | 'loans'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingCard, setEditingCard] = useState<CardAccount | null>(null);
  const [quickViewCardId, setQuickViewCardId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleQuickCopy = async (key: string, value: string, label: string) => {
    const ok = await copyTextToClipboard(value);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    if (ok) {
      setCopiedKey(key);
      setToastMessage(`✅ ${label} kopyalandı!`);
    } else {
      setToastMessage('⚠️ Pano erişimi sağlanamadı.');
    }
    toastTimerRef.current = setTimeout(() => {
      setCopiedKey(null);
      setToastMessage(null);
    }, 2200);
  };

  const quickViewCard = useMemo(
    () => (quickViewCardId ? cards.find((c) => c.id === quickViewCardId) ?? null : null),
    [cards, quickViewCardId]
  );

  const debtInfoByCardKey = useMemo(() => {
    const map = new Map<
      string,
      { remainingDebt: number; recurringMonthlyAmount: number }
    >();
    items
      .filter((i) => !i.isArchived)
      .forEach((item) => {
        const snap = getItemMonthSnapshot(item, selectedMonth);
        const itemKeys = Array.from(
          new Set(
            [
              normalizeAccountLookupKey(item.cardName || ''),
              normalizeAccountLookupKey(item.title || ''),
            ].filter(Boolean)
          )
        );

        itemKeys.forEach((key) => {
          const entry = map.get(key) ?? {
            remainingDebt: 0,
            recurringMonthlyAmount: 0,
          };
          if (item.type === 'recurring') {
            if (snap.isActiveInTargetMonth && !snap.isPaidInTargetMonth) {
              entry.recurringMonthlyAmount += snap.amountInTargetMonth;
            }
          } else {
            entry.remainingDebt += snap.remainingDebt;
          }
          map.set(key, entry);
        });
      });
    return map;
  }, [items, selectedMonth]);

  const counts = useMemo(() => {
    let creditCards = 0;
    let loans = 0;
    cards.forEach((c) => {
      if (c.isLoan) loans += 1;
      else creditCards += 1;
    });
    return { all: cards.length, creditCards, loans };
  }, [cards]);

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = cards.filter((c) => {
      if (filterKind === 'cards' && c.isLoan) return false;
      if (filterKind === 'loans' && !c.isLoan) return false;
      if (q && !c.name.toLowerCase().includes(q)) return false;
      return true;
    });
    return [...filtered].sort((a, b) => {
      const dueDiff = a.dueDay - b.dueDay;
      if (dueDiff !== 0) return dueDiff;
      return a.name.localeCompare(b.name, 'tr');
    });
  }, [cards, filterKind, searchQuery]);

  const openAddCard = () => {
    setEditingCard(null);
    setModalVisible(true);
  };

  const openEditCard = (card: CardAccount) => {
    setEditingCard(card);
    setModalVisible(true);
  };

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
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Text style={[styles.pageTitle, { color: colors.text }]}>
            🏦 Kartlarım & Kredilerim
          </Text>
          <Text style={[styles.pageSubtitle, { color: colors.textMuted }]}>
            Kart numaralarını güvenle saklayıp tek tıkla kopyalayabilir, hesap kesim ve ödeme
            günlerini yönetebilirsin.
          </Text>
        </View>

        <Pressable
          onPress={openAddCard}
          style={({ pressed }) => [
            styles.addBtn,
            { backgroundColor: colors.primary, opacity: pressed ? 0.88 : 1 },
          ]}
        >
          <Text style={styles.addBtnText}>➕ Yeni Kart / Kredi</Text>
        </Pressable>
      </View>

      {toastMessage && !quickViewCard && (
        <View style={[styles.toastBanner, { backgroundColor: colors.successSoft }]}>
          <Text style={[styles.toastBannerText, { color: colors.success }]}>{toastMessage}</Text>
        </View>
      )}

      {/* Summary Strip */}
      <View style={styles.summaryStrip}>
        <View
          style={[
            styles.summaryBox,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>
            🗂️ Toplam Hesap
          </Text>
          <Text style={[styles.summaryValue, { color: colors.text }]}>{counts.all}</Text>
        </View>

        <View
          style={[
            styles.summaryBox,
            {
              backgroundColor: cardPalette.cardBg,
              borderColor: cardPalette.cardBorder,
              borderLeftWidth: 4,
              borderLeftColor: cardPalette.accent,
            },
          ]}
        >
          <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>
            💳 Kredi Kartları
          </Text>
          <Text style={[styles.summaryValue, { color: cardPalette.accent }]}>
            {counts.creditCards}
          </Text>
        </View>

        <View
          style={[
            styles.summaryBox,
            {
              backgroundColor: loanPalette.cardBg,
              borderColor: loanPalette.cardBorder,
              borderLeftWidth: 4,
              borderLeftColor: loanPalette.accent,
            },
          ]}
        >
          <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>
            🏦 Krediler
          </Text>
          <Text style={[styles.summaryValue, { color: loanPalette.accent }]}>
            {counts.loans}
          </Text>
        </View>
      </View>

      {/* Filter Bar */}
      <View
        style={[
          styles.filterBar,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.filterTopRow}>
          <View style={styles.filterTabsRow}>
            {(
              [
                { key: 'all', label: `✨ Tümü (${counts.all})` },
                { key: 'cards', label: `💳 Kredi Kartları (${counts.creditCards})` },
                { key: 'loans', label: `🏦 Krediler (${counts.loans})` },
              ] as const
            ).map((tab) => {
              const active = filterKind === tab.key;
              const activeBg =
                tab.key === 'cards'
                  ? cardPalette.badgeBg
                  : tab.key === 'loans'
                    ? loanPalette.badgeBg
                    : colors.primary;
              const activeBorder =
                tab.key === 'cards'
                  ? cardPalette.accent
                  : tab.key === 'loans'
                    ? loanPalette.accent
                    : colors.primary;
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => setFilterKind(tab.key)}
                  style={[
                    styles.filterTab,
                    {
                      backgroundColor: active ? activeBg : colors.surfaceElevated,
                      borderColor: active ? activeBorder : colors.border,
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
              styles.sortOrderPill,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.sortOrderPillText, { color: colors.textMuted }]}>
              📅 Ödeme gününe göre sıralı (1 → 31)
            </Text>
          </View>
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
            placeholder="Kart veya kredi adı ara..."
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

      {/* Responsive Cards Grid */}
      {filteredCards.length === 0 ? (
        <View
          style={[
            styles.emptyBox,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={styles.emptyEmoji}>💳</Text>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            Kayıtlı kart veya kredi bulunamadı
          </Text>
          <Text style={[styles.emptyDesc, { color: colors.textMuted }]}>
            Yeni bir kredi kartı veya kredi ekleyerek buradan yönetebilirsin.
          </Text>
          <Pressable
            onPress={openAddCard}
            style={[styles.emptyBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={styles.emptyBtnText}>+ Yeni Kart / Kredi Ekle</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.cardsGrid}>
          {filteredCards.map((card) => {
            const debtInfo = debtInfoByCardKey.get(normalizeAccountLookupKey(card.name)) ?? {
              remainingDebt: 0,
              recurringMonthlyAmount: 0,
            };
            const debt = debtInfo.remainingDebt;
            const recurringDebt = debtInfo.recurringMonthlyAmount;
            const hasAnyActiveObligation = debt > 0 || recurringDebt > 0;
            const isConfirming = confirmDeleteId === card.id;
            const hasCardVault = Boolean(
              card.cardNumber || card.expiryDate || card.cvv || card.cardHolderName
            );
            const rawDigits = card.cardNumber ? sanitizeCardDigits(card.cardNumber) : '';
            const effectiveBankKey = card.bankKey ?? inferBankKeyFromName(card.name);
            const effectiveNetwork = card.isLoan
              ? undefined
              : card.cardNetwork ??
                inferCardNetworkFromNameOrNumber(card.name, rawDigits);
            const bankMeta = BANK_META_MAP[effectiveBankKey];
            const tileCopied = copiedKey === 'tile_' + card.id;
            const ibanCopied = copiedKey === 'iban_' + card.id;
            const kindPalette = getAccountKindPalette(card.isLoan, themeMode);

            return (
              <View
                key={card.id}
                style={[
                  styles.accountCard,
                  {
                    backgroundColor: kindPalette.cardBg,
                    borderColor: kindPalette.cardBorder,
                    borderLeftWidth: 5,
                    borderLeftColor: kindPalette.accent,
                  },
                ]}
              >
                <Pressable
                  onPress={() => setQuickViewCardId(card.id)}
                  style={({ pressed }) => [styles.accountTop, pressed && { opacity: 0.78 }]}
                >
                  <View style={styles.accountTitleWrap}>
                    <BankLogo
                      bankKey={effectiveBankKey}
                      customLogoDomain={card.customLogoDomain}
                      size={36}
                    />
                    <View style={styles.accountTitleTextWrap}>
                      <Text
                        style={[styles.accountName, { color: colors.text }]}
                        numberOfLines={1}
                      >
                        {card.name}
                      </Text>
                      <Text
                        style={[styles.accountBankSub, { color: colors.textMuted }]}
                        numberOfLines={1}
                      >
                        {card.customLogoDomain || bankMeta.shortLabel}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.topBadgesRow}>
                    {!card.isLoan && effectiveNetwork ? (
                      <CardNetworkBadge
                        network={effectiveNetwork}
                        variant={themeMode === 'dark' ? 'dark' : 'light'}
                        compact
                      />
                    ) : null}
                    <View
                      style={[
                        styles.kindBadge,
                        {
                          backgroundColor: kindPalette.badgeBg,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.kindBadgeText,
                          { color: kindPalette.badgeText },
                        ]}
                      >
                        {kindPalette.label}
                      </Text>
                    </View>
                  </View>
                </Pressable>

                {/* Quick-Access Card Number Strip for Credit Cards */}
                {!card.isLoan &&
                  (rawDigits ? (
                    <View
                      style={[
                        styles.quickStrip,
                        {
                          backgroundColor:
                            card.cardColor || bankMeta.brandColor || DEFAULT_CARD_COLOR,
                        },
                      ]}
                    >
                      <Pressable
                        onPress={() => setQuickViewCardId(card.id)}
                        style={styles.quickStripLeft}
                      >
                        <View style={styles.quickStripNetworkRow}>
                          {effectiveNetwork ? (
                            <CardNetworkBadge
                              network={effectiveNetwork}
                              variant="dark"
                              compact
                            />
                          ) : null}
                          {card.expiryDate ? (
                            <Text style={styles.quickStripNetwork}>
                              {card.expiryDate}
                            </Text>
                          ) : null}
                        </View>
                        <Text style={styles.quickStripDigits} numberOfLines={1}>
                          {maskCardNumber(rawDigits)}
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() =>
                          void handleQuickCopy(
                            'tile_' + card.id,
                            rawDigits,
                            `${card.name} kart numarası`
                          )
                        }
                        style={({ pressed }) => [
                          styles.quickCopyBtn,
                          {
                            backgroundColor: tileCopied
                              ? '#10B981'
                              : 'rgba(255, 255, 255, 0.2)',
                            opacity: pressed ? 0.8 : 1,
                          },
                        ]}
                      >
                        <Text style={styles.quickCopyBtnText}>
                          {tileCopied ? '✓ Kopyalandı' : '📋 No Kopyala'}
                        </Text>
                      </Pressable>
                    </View>
                  ) : (
                    <Pressable
                      onPress={() => openEditCard(card)}
                      style={({ pressed }) => [
                        styles.addVaultPrompt,
                        {
                          borderColor: colors.borderStrong,
                          backgroundColor: colors.surfaceMuted,
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.addVaultPromptText, { color: colors.primary }]}>
                        🔐 Kart Numarası / SKT / CVV Ekle
                      </Text>
                    </Pressable>
                  ))}

                {/* Optional Quick IBAN Row */}
                {card.iban ? (
                  <View
                    style={[
                      styles.ibanQuickRow,
                      { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                    ]}
                  >
                    <Text
                      style={[styles.ibanPreviewText, { color: colors.textSecondary }]}
                      numberOfLines={1}
                    >
                      IBAN: {card.iban.slice(0, 6)}•••{card.iban.slice(-4)}
                    </Text>
                    <Pressable
                      onPress={() =>
                        void handleQuickCopy(
                          'iban_' + card.id,
                          card.iban ?? '',
                          `${card.name} IBAN`
                        )
                      }
                      style={[
                        styles.ibanCopyBtn,
                        {
                          backgroundColor: ibanCopied
                            ? colors.successSoft
                            : colors.surfaceElevated,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.ibanCopyBtnText,
                          { color: ibanCopied ? colors.success : colors.primary },
                        ]}
                      >
                        {ibanCopied ? '✓ Kopyalandı' : '📋 IBAN Kopyala'}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}

                <Pressable
                  onPress={() => setQuickViewCardId(card.id)}
                  style={({ pressed }) => [
                    styles.datesBox,
                    { backgroundColor: kindPalette.innerBg, opacity: pressed ? 0.8 : 1 },
                  ]}
                >
                  {card.isLoan ? (
                    <Text style={[styles.dateText, { color: colors.textSecondary }]}>
                      📅 Ödeme Günü:{' '}
                      <Text style={[styles.bold, { color: kindPalette.accent }]}>
                        Ayın {card.dueDay}&apos;i
                      </Text>
                      {card.dueNote &&
                      card.dueNote.trim().toLowerCase() !== `ayın ${card.dueDay}'i` &&
                      card.dueNote.trim().toLowerCase() !== `ayın ${card.dueDay}'ı` &&
                      card.dueNote.trim().toLowerCase() !== `ayın ${card.dueDay}'u` &&
                      card.dueNote.trim().toLowerCase() !== `ayın ${card.dueDay}'ü` &&
                      card.dueNote.trim().toLowerCase() !== `ayın ${card.dueDay}'sı` &&
                      card.dueNote.trim().toLowerCase() !== `ayın ${card.dueDay}'si`
                        ? ` (${card.dueNote.trim()})`
                        : ''}
                    </Text>
                  ) : (
                    <>
                      <Text style={[styles.dateText, { color: colors.textSecondary }]}>
                        🧾 Hesap Kesim:{' '}
                        <Text style={[styles.bold, { color: colors.accent }]}>
                          {card.statementDay ? `Ayın ${card.statementDay}'i` : 'Belirtilmedi'}
                        </Text>
                      </Text>
                      <Text style={[styles.dateText, { color: colors.textSecondary }]}>
                        📅 Son Ödeme:{' '}
                        <Text style={[styles.bold, { color: kindPalette.accent }]}>
                          Ayın {card.dueDay}&apos;i
                        </Text>
                      </Text>
                    </>
                  )}
                </Pressable>

                <Pressable
                  onPress={() => setQuickViewCardId(card.id)}
                  style={({ pressed }) => [styles.debtRow, pressed && { opacity: 0.78 }]}
                >
                  <Text style={[styles.debtLabel, { color: colors.textMuted }]}>
                    {debt > 0 || !hasAnyActiveObligation
                      ? '💳 Kalan Toplam Borç:'
                      : '🔁 Bu Ayki Sabit Ödeme:'}
                  </Text>
                  <Text
                    style={[
                      styles.debtValue,
                      { color: hasAnyActiveObligation ? kindPalette.accent : colors.success },
                    ]}
                  >
                    {debt > 0
                      ? recurringDebt > 0
                        ? `${formatCurrency(debt)} + ${formatCurrency(recurringDebt)}/ay`
                        : formatCurrency(debt)
                      : recurringDebt > 0
                        ? `${formatCurrency(recurringDebt)} / ay`
                        : '🎉 Aktif borç yok (0 ₺)'}
                  </Text>
                </Pressable>

                <View style={[styles.cardFooter, { borderTopColor: colors.border }]}>
                  <View style={styles.footerLeftActions}>
                    <Pressable
                      onPress={() => setQuickViewCardId(card.id)}
                      style={({ pressed }) => [
                        styles.actionBtn,
                        {
                          backgroundColor: colors.primarySoft,
                          borderColor: 'transparent',
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.actionBtnText, { color: colors.primary }]}>
                        {!card.isLoan && hasCardVault ? '👁️ Kart & Borçlar' : '📅 Borç Takvimi'}
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => openEditCard(card)}
                      style={({ pressed }) => [
                        styles.actionBtn,
                        {
                          backgroundColor: colors.surfaceElevated,
                          borderColor: colors.border,
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.actionBtnText, { color: colors.textSecondary }]}>
                        ✏️ Düzenle
                      </Text>
                    </Pressable>
                  </View>

                  {isConfirming ? (
                    <View style={styles.confirmRow}>
                      <Pressable
                        onPress={() => {
                          setConfirmDeleteId(null);
                          void deleteCardAccount(card.id);
                        }}
                        style={[
                          styles.actionBtn,
                          { backgroundColor: colors.danger, borderColor: colors.danger },
                        ]}
                      >
                        <Text style={[styles.actionBtnText, { color: '#FFFFFF' }]}>
                          ✅ Sil Onayla
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => setConfirmDeleteId(null)}
                        style={[
                          styles.actionBtn,
                          {
                            backgroundColor: colors.surfaceElevated,
                            borderColor: colors.border,
                          },
                        ]}
                      >
                        <Text style={[styles.actionBtnText, { color: colors.textMuted }]}>
                          İptal
                        </Text>
                      </Pressable>
                    </View>
                  ) : (
                    <Pressable
                      onPress={() => setConfirmDeleteId(card.id)}
                      style={({ pressed }) => [
                        styles.actionBtn,
                        {
                          backgroundColor: colors.dangerSoft,
                          borderColor: 'transparent',
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.actionBtnText, { color: colors.danger }]}>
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

      {/* Add / Edit Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setModalVisible(false)}
      >
        {modalVisible ? (
          <CardFormContent
            key={editingCard?.id ?? 'new'}
            editingCard={editingCard}
            onClose={() => {
              setModalVisible(false);
              setEditingCard(null);
            }}
          />
        ) : null}
      </Modal>

      {/* Quick-View Digital Card Modal */}
      <CardQuickViewModal
        visible={Boolean(quickViewCard)}
        card={quickViewCard}
        onClose={() => setQuickViewCardId(null)}
        onEdit={(c) => openEditCard(c)}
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
  toastBanner: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  toastBannerText: {
    fontSize: 13,
    fontWeight: '700',
  },
  summaryStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  summaryBox: {
    flex: 1,
    minWidth: 140,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 4,
  },
  summaryLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  summaryValue: {
    fontSize: 20,
    fontWeight: '800',
  },
  filterBar: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  filterTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  filterTabsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  sortOrderPill: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  sortOrderPillText: {
    fontSize: 11.5,
    fontWeight: '700',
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
  cardsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  accountCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    minWidth: 270,
    flexGrow: 1,
    flexBasis: 300,
    gap: 11,
  },
  accountTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  accountTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  accountEmoji: {
    fontSize: 20,
  },
  accountName: {
    fontSize: 16,
    fontWeight: '800',
    flex: 1,
  },
  kindBadge: {
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  kindBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  quickStrip: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  quickStripLeft: {
    flex: 1,
    gap: 2,
  },
  quickStripNetwork: {
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 10,
    fontWeight: '700',
  },
  quickStripDigits: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  quickCopyBtn: {
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  quickCopyBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  addVaultPrompt: {
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  addVaultPromptText: {
    fontSize: 12,
    fontWeight: '700',
  },
  ibanQuickRow: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  ibanPreviewText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
  },
  ibanCopyBtn: {
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  ibanCopyBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  datesBox: {
    borderRadius: 12,
    padding: 10,
    gap: 4,
  },
  dateText: {
    fontSize: 12,
    fontWeight: '600',
  },
  bold: {
    fontWeight: '800',
  },
  debtRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  debtLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  debtValue: {
    fontSize: 13,
    fontWeight: '800',
  },
  cardFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    paddingTop: 12,
    gap: 8,
  },
  footerLeftActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  confirmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionBtn: {
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '700',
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
  typeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  typePill: {
    flex: 1,
    borderRadius: 11,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
  },
  typePillText: {
    fontSize: 13,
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
  vaultSection: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  vaultSectionTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  colorSwatchesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  colorSwatch: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorSwatchCheck: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
  },
  privacyNoteBox: {
    borderRadius: 10,
    padding: 10,
  },
  privacyNoteText: {
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 16,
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
  accountTitleTextWrap: {
    flex: 1,
    gap: 1,
  },
  accountBankSub: {
    fontSize: 11,
    fontWeight: '600',
  },
  topBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
  },
  quickStripNetworkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  bankGridWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  bankChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  bankChipText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  bankChipTextWrap: {
    gap: 1,
  },
  bankChipSite: {
    fontSize: 9.5,
    fontWeight: '600',
  },
  bankSearchInput: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
    fontSize: 12,
  },
  websiteBox: {
    borderRadius: 13,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  websitePreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  websiteInput: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 13,
  },
  websiteActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  websiteActionBtn: {
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  websiteActionText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  networkSelectRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  networkSelectCard: {
    borderRadius: 12,
    padding: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
