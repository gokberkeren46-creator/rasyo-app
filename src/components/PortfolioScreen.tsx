import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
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
import { getPortfolioAssetPalette, getThemeColors } from '../theme/colors';
import {
  PortfolioAssetType,
  PortfolioHolding,
  PortfolioQuoteResult,
  TefasFundKind,
} from '../types/finance';
import { formatTimeHHMMSS } from '../utils/exchangeRates';
import {
  fetchPortfolioQuote,
  formatPercentChange,
  formatPortfolioQuantity,
  formatPriceDateTr,
  formatSignedWholeTry,
  formatUnitPrice,
  formatWholeTry,
  getHoldingDailyChangeTry,
  getHoldingTotalValue,
  normalizePortfolioCode,
  parsePortfolioQuantityInput,
} from '../utils/portfolioApi';
import { AppFooter } from './AppFooter';

const TEFAS_KIND_OPTIONS: { key: TefasFundKind; label: string }[] = [
  { key: 'YAT', label: 'YAT • Yatırım' },
  { key: 'EMK', label: 'EMK • BES' },
  { key: 'BYF', label: 'BYF • Borsa' },
];

interface PortfolioFormContentProps {
  editingHolding: PortfolioHolding | null;
  onClose: () => void;
}

const PortfolioFormContent: React.FC<PortfolioFormContentProps> = ({
  editingHolding,
  onClose,
}) => {
  const { themeMode, addPortfolioHolding, updatePortfolioHolding } = useFinance();
  const colors = getThemeColors(themeMode);

  const [assetType, setAssetType] = useState<PortfolioAssetType>(
    editingHolding?.assetType ?? 'tefas'
  );
  const [fundKind, setFundKind] = useState<TefasFundKind>(
    editingHolding?.fundKind ?? 'YAT'
  );
  const [codeInput, setCodeInput] = useState(editingHolding?.code ?? '');
  const [quantityInput, setQuantityInput] = useState(
    editingHolding ? String(editingHolding.quantity).replace('.', ',') : ''
  );

  const [verifiedQuote, setVerifiedQuote] = useState<PortfolioQuoteResult | null>(() => {
    if (!editingHolding || editingHolding.unitPrice <= 0) return null;
    const prevClose = editingHolding.previousClose ?? null;
    const dailyChange =
      typeof prevClose === 'number' && prevClose > 0
        ? editingHolding.unitPrice - prevClose
        : 0;
    return {
      ok: true,
      assetType: editingHolding.assetType,
      fundKind: editingHolding.fundKind,
      code: editingHolding.code,
      name: editingHolding.name,
      unitPrice: editingHolding.unitPrice,
      previousClose: prevClose,
      dailyChange,
      dailyChangePercent: editingHolding.dailyChangePercent ?? 0,
      priceDate: editingHolding.priceDate ?? null,
      source:
        editingHolding.source ||
        (editingHolding.assetType === 'tefas'
          ? 'TEFAS (Resmi)'
          : 'BIST / Yahoo Finans'),
      fetchedAt: editingHolding.priceUpdatedAt ?? new Date().toISOString(),
    };
  });

  const [isVerifying, setIsVerifying] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const cleanCode = normalizePortfolioCode(codeInput, assetType);
  const quoteMatchesCurrent =
    Boolean(verifiedQuote?.ok) &&
    verifiedQuote?.assetType === assetType &&
    verifiedQuote?.code === cleanCode;

  const parsedQty = parsePortfolioQuantityInput(quantityInput);
  const qtyValid = Number.isFinite(parsedQty) && parsedQty > 0;
  const activeQuote = quoteMatchesCurrent ? verifiedQuote : null;
  const previewTotal =
    activeQuote && qtyValid ? activeQuote.unitPrice * parsedQty : null;

  const handleSelectAssetType = (nextType: PortfolioAssetType) => {
    if (nextType === assetType) return;
    setAssetType(nextType);
    setErrorMsg(null);
    if (verifiedQuote?.assetType !== nextType) {
      setVerifiedQuote(null);
    }
  };

  const handleChangeCode = (raw: string) => {
    const nextUpper = raw.toUpperCase();
    setCodeInput(nextUpper);
    setErrorMsg(null);
    const nextClean = normalizePortfolioCode(nextUpper, assetType);
    if (verifiedQuote && verifiedQuote.code !== nextClean) {
      setVerifiedQuote(null);
    }
  };

  const handleVerifyCode = async (): Promise<PortfolioQuoteResult | null> => {
    if (!cleanCode) {
      setErrorMsg(
        assetType === 'tefas'
          ? 'Lütfen doğrulamak için TEFAS fon kodunu yazın (ör. TCD).'
          : 'Lütfen doğrulamak için BIST hisse kodunu yazın (ör. THYAO).'
      );
      return null;
    }

    setErrorMsg(null);
    setIsVerifying(true);
    try {
      const quote = await fetchPortfolioQuote(
        assetType,
        cleanCode,
        assetType === 'tefas' ? fundKind : 'AUTO',
        false
      );
      if (!quote.ok || quote.unitPrice <= 0) {
        setVerifiedQuote(null);
        setErrorMsg(quote.error || `"${cleanCode}" kodu için fiyat alınamadı.`);
        return null;
      }

      setVerifiedQuote(quote);
      setCodeInput(quote.code);
      if (assetType === 'tefas' && quote.fundKind) {
        setFundKind(quote.fundKind);
      }
      return quote;
    } finally {
      setIsVerifying(false);
    }
  };

  const handleSave = async () => {
    if (!cleanCode) {
      setErrorMsg(
        assetType === 'tefas'
          ? 'Lütfen TEFAS fon kodunu yazın.'
          : 'Lütfen BIST hisse kodunu yazın.'
      );
      return;
    }

    if (!qtyValid) {
      setErrorMsg('Lütfen 0’dan büyük geçerli bir adet / pay sayısı girin.');
      return;
    }

    setErrorMsg(null);
    setIsSaving(true);
    try {
      let quoteToSave = activeQuote;
      if (!quoteToSave) {
        quoteToSave = await handleVerifyCode();
      }
      if (!quoteToSave || !quoteToSave.ok || quoteToSave.unitPrice <= 0) {
        return;
      }

      const payload = {
        assetType,
        fundKind: assetType === 'tefas' ? quoteToSave.fundKind ?? fundKind : undefined,
        code: quoteToSave.code,
        name: quoteToSave.name,
        quantity: parsedQty,
        unitPrice: quoteToSave.unitPrice,
        previousClose: quoteToSave.previousClose,
        dailyChangePercent: quoteToSave.dailyChangePercent,
        priceDate: quoteToSave.priceDate,
        priceUpdatedAt: quoteToSave.fetchedAt,
        source: quoteToSave.source,
      };

      if (editingHolding) {
        await updatePortfolioHolding(editingHolding.id, payload);
      } else {
        await addPortfolioHolding(payload);
      }
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.modalBackdrop}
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
          <View style={styles.modalHeaderLeft}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {editingHolding ? '✏️ Yatırımı Düzenle' : '📈 Yeni Yatırım Ekle'}
            </Text>
            <Text style={[styles.modalSubtitle, { color: colors.textMuted }]}>
              Sadece tür, kod ve adet gir — resmi fiyat ve unvan otomatik çekilir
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
          style={styles.modalScroll}
          contentContainerStyle={styles.modalBody}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {errorMsg && (
            <View style={[styles.errorBanner, { backgroundColor: colors.dangerSoft }]}>
              <Text style={[styles.errorBannerText, { color: colors.danger }]}>
                ⚠️ {errorMsg}
              </Text>
            </View>
          )}

          {/* Asset Type Toggle */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              Varlık Türü
            </Text>
            <View style={styles.typeToggleRow}>
              <Pressable
                onPress={() => handleSelectAssetType('tefas')}
                style={[
                  styles.typePill,
                  {
                    backgroundColor:
                      assetType === 'tefas'
                        ? colors.primarySoft
                        : colors.surfaceElevated,
                    borderColor: assetType === 'tefas' ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.typePillText,
                    {
                      color:
                        assetType === 'tefas' ? colors.primary : colors.textSecondary,
                    },
                  ]}
                >
                  🏛️ TEFAS Fonu
                </Text>
              </Pressable>

              <Pressable
                onPress={() => handleSelectAssetType('bist')}
                style={[
                  styles.typePill,
                  {
                    backgroundColor:
                      assetType === 'bist' ? colors.warningSoft : colors.surfaceElevated,
                    borderColor: assetType === 'bist' ? colors.warning : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.typePillText,
                    {
                      color:
                        assetType === 'bist' ? colors.warning : colors.textSecondary,
                    },
                  ]}
                >
                  📊 BIST Hissesi
                </Text>
              </Pressable>
            </View>
          </View>

          {/* TEFAS Fund Kind Selector */}
          {assetType === 'tefas' && (
            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                Fon Kategorisi (otomatik algılama destekli)
              </Text>
              <View style={styles.kindRow}>
                {TEFAS_KIND_OPTIONS.map((opt) => {
                  const selected = fundKind === opt.key;
                  return (
                    <Pressable
                      key={opt.key}
                      onPress={() => {
                        setFundKind(opt.key);
                        setErrorMsg(null);
                      }}
                      style={[
                        styles.kindChip,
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
                          styles.kindChipText,
                          { color: selected ? colors.primary : colors.textSecondary },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {/* Asset Code + Live Verify */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              {assetType === 'tefas' ? 'TEFAS Fon Kodu *' : 'BIST Hisse Kodu *'}
            </Text>
            <View style={styles.codeRow}>
              <TextInput
                value={codeInput}
                onChangeText={handleChangeCode}
                autoCapitalize="characters"
                autoCorrect={false}
                placeholder={assetType === 'tefas' ? 'Örn: TCD' : 'Örn: THYAO'}
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  styles.codeInput,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />
              <Pressable
                onPress={() => void handleVerifyCode()}
                disabled={isVerifying || isSaving}
                style={({ pressed }) => [
                  styles.verifyBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity: isVerifying || pressed ? 0.84 : 1,
                  },
                ]}
              >
                {isVerifying ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.verifyBtnText}>🔍 Kodu Doğrula</Text>
                )}
              </Pressable>
            </View>
            <Text style={[styles.helperHint, { color: colors.textMuted }]}>
              {assetType === 'tefas'
                ? 'Örn. TCD, MAC, TI2, AFT • Kaydete basınca da otomatik doğrulanır.'
                : 'Örn. THYAO, ASELS, BIMAS • Kaydete basınca da otomatik doğrulanır.'}
            </Text>
          </View>

          {/* Verified Asset Preview */}
          {activeQuote && (
            <View
              style={[
                styles.verifiedCard,
                {
                  backgroundColor: colors.successSoft,
                  borderColor: colors.success,
                },
              ]}
            >
              <View style={styles.verifiedTop}>
                <Text style={[styles.verifiedTag, { color: colors.success }]}>
                  ✅ Doğrulandı • {activeQuote.source}
                  {activeQuote.assetType === 'tefas' && activeQuote.fundKind
                    ? ` (${activeQuote.fundKind})`
                    : ''}
                </Text>
                <Text style={[styles.verifiedDate, { color: colors.textSecondary }]}>
                  📅 {formatPriceDateTr(activeQuote.priceDate)}
                </Text>
              </View>

              <Text style={[styles.verifiedName, { color: colors.text }]}>
                {activeQuote.name}
              </Text>

              <View style={styles.verifiedPriceRow}>
                <Text style={[styles.verifiedPrice, { color: colors.success }]}>
                  🏷️ {formatUnitPrice(activeQuote.unitPrice, activeQuote.assetType)}
                </Text>
                <Text
                  style={[
                    styles.verifiedPct,
                    {
                      color:
                        activeQuote.dailyChangePercent > 0
                          ? colors.success
                          : activeQuote.dailyChangePercent < 0
                            ? colors.danger
                            : colors.textSecondary,
                    },
                  ]}
                >
                  {formatPercentChange(activeQuote.dailyChangePercent)} (günlük)
                </Text>
              </View>
            </View>
          )}

          {/* Quantity Input */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              Adet / Pay Sayısı *
            </Text>
            <TextInput
              value={quantityInput}
              onChangeText={(txt) => {
                setQuantityInput(txt);
                setErrorMsg(null);
              }}
              keyboardType="decimal-pad"
              placeholder={assetType === 'tefas' ? 'Örn: 1000 veya 250,5' : 'Örn: 50'}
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

          {/* Live Calculated Total Preview */}
          {activeQuote && previewTotal !== null && (
            <View
              style={[
                styles.totalPreviewBox,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.borderStrong,
                },
              ]}
            >
              <Text style={[styles.totalPreviewLabel, { color: colors.textSecondary }]}>
                🧮 Anlık Toplam Değer (kuruşsuz tam TL)
              </Text>
              <Text style={[styles.totalPreviewValue, { color: colors.text }]}>
                {formatWholeTry(previewTotal)}
              </Text>
              <Text style={[styles.totalPreviewSub, { color: colors.textMuted }]}>
                {formatPortfolioQuantity(parsedQty)} adet ×{' '}
                {formatUnitPrice(activeQuote.unitPrice, activeQuote.assetType)}
              </Text>
            </View>
          )}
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
            disabled={isSaving || isVerifying}
            style={({ pressed }) => [
              styles.saveBtn,
              {
                backgroundColor: colors.primary,
                opacity: isSaving || isVerifying || pressed ? 0.85 : 1,
              },
            ]}
          >
            <Text style={styles.saveBtnText}>
              {isSaving
                ? 'Kaydediliyor...'
                : editingHolding
                  ? '💾 Güncelle'
                  : '💾 Yatırımı Kaydet'}
            </Text>
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
};

export const PortfolioScreen: React.FC = () => {
  const { width } = useWindowDimensions();
  const isWideGrid = width >= 980;
  const isMedium = width >= 640;

  const {
    themeMode,
    portfolioHoldings,
    portfolioSummary,
    portfolioLastSyncAt,
    isRefreshingPortfolio,
    deletePortfolioHolding,
    refreshPortfolioPrices,
  } = useFinance();
  const colors = getThemeColors(themeMode);

  const [filterType, setFilterType] = useState<'all' | PortfolioAssetType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingHolding, setEditingHolding] = useState<PortfolioHolding | null>(null);
  const [syncToast, setSyncToast] = useState<{ ok: boolean; text: string } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = (ok: boolean, text: string) => {
    setSyncToast({ ok, text });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setSyncToast(null);
    }, 3600);
  };

  const handleRefreshAll = async () => {
    if (portfolioHoldings.length === 0) {
      showToast(false, 'Önce portföyüne en az bir fon veya hisse ekle.');
      return;
    }
    const res = await refreshPortfolioPrices(true);
    if (res.updated > 0 && res.failed === 0) {
      showToast(true, `✅ ${res.updated} varlık fiyatı canlı güncellendi.`);
    } else if (res.updated > 0 && res.failed > 0) {
      showToast(
        true,
        `⚠️ ${res.updated} varlık güncellendi, ${res.failed} varlık alınamadı.`
      );
    } else {
      showToast(false, '❌ Fiyatlar güncellenemedi, bağlantını kontrol et.');
    }
  };

  const sortedAndFiltered = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    return portfolioHoldings
      .filter((h) => {
        if (filterType !== 'all' && h.assetType !== filterType) return false;
        if (!q) return true;
        return (
          h.code.toLocaleLowerCase('tr-TR').includes(q) ||
          h.name.toLocaleLowerCase('tr-TR').includes(q)
        );
      })
      .slice()
      .sort((a, b) => {
        const diff = getHoldingTotalValue(b) - getHoldingTotalValue(a);
        if (Math.abs(diff) > 0.001) return diff;
        return a.code.localeCompare(b.code, 'tr');
      });
  }, [portfolioHoldings, filterType, searchQuery]);

  const openAddModal = () => {
    setEditingHolding(null);
    setModalVisible(true);
  };

  const openEditModal = (holding: PortfolioHolding) => {
    setEditingHolding(holding);
    setModalVisible(true);
  };

  const totalDailyRounded = Math.round(portfolioSummary.totalDailyChange);
  const dailyTrend: 'up' | 'down' | 'flat' =
    totalDailyRounded > 0
      ? 'up'
      : totalDailyRounded < 0
        ? 'down'
        : Math.abs(portfolioSummary.totalDailyChangePercent) >= 0.005
          ? portfolioSummary.totalDailyChangePercent > 0
            ? 'up'
            : 'down'
          : 'flat';

  const tefasPalette = getPortfolioAssetPalette('tefas', themeMode);
  const bistPalette = getPortfolioAssetPalette('bist', themeMode);
  const effectiveSyncAt = portfolioLastSyncAt ?? portfolioSummary.lastUpdatedAt;

  return (
    <View style={styles.screenRoot}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: isWideGrid ? 32 : 16,
            paddingBottom: Platform.OS !== 'web' && width < 900 ? 116 : 44,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.topRow}>
          <View style={styles.topTitleWrap}>
            <Text style={[styles.pageTitle, { color: colors.text }]}>
              📈 Portföy & Yatırımlar
            </Text>
            <Text style={[styles.pageSubtitle, { color: colors.textMuted }]}>
              🏛️ Fonlar: Hafta içi 11:00 TSİ • 📊 Hisseler: Hafta içi 10:30–18:30 TSİ (saatlik)
            </Text>
          </View>

          <View style={styles.topActions}>
            <Pressable
              onPress={() => void handleRefreshAll()}
              disabled={isRefreshingPortfolio}
              style={({ pressed }) => [
                styles.refreshBtn,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.borderStrong,
                  opacity: isRefreshingPortfolio || pressed ? 0.8 : 1,
                },
              ]}
            >
              {isRefreshingPortfolio ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Text style={[styles.refreshBtnText, { color: colors.text }]}>
                  🔄 Fiyatları Güncelle
                </Text>
              )}
            </Pressable>

            <Pressable
              onPress={openAddModal}
              style={({ pressed }) => [
                styles.addPrimaryBtn,
                { backgroundColor: colors.primary, opacity: pressed ? 0.88 : 1 },
              ]}
            >
              <Text style={styles.addPrimaryBtnText}>➕ Yeni Yatırım Ekle</Text>
            </Pressable>
          </View>
        </View>

        {syncToast && (
          <View
            style={[
              styles.toastBanner,
              {
                backgroundColor: syncToast.ok ? colors.successSoft : colors.dangerSoft,
                borderColor: syncToast.ok ? colors.success : colors.danger,
              },
            ]}
          >
            <Text
              style={[
                styles.toastText,
                { color: syncToast.ok ? colors.success : colors.danger },
              ]}
            >
              {syncToast.text}
            </Text>
          </View>
        )}

        {/* Hero Summary Card */}
        <View
          style={[
            styles.heroCard,
            { backgroundColor: colors.surface, borderColor: colors.borderStrong },
          ]}
        >
          <View style={styles.heroHeaderRow}>
            <View style={[styles.heroBadge, { backgroundColor: colors.primarySoft }]}>
              <Text style={[styles.heroBadgeText, { color: colors.primary }]}>
                📈 Toplam Portföy Değeri
              </Text>
            </View>

            <View style={[styles.syncTimePill, { backgroundColor: colors.surfaceElevated }]}>
              <Text style={[styles.syncTimeText, { color: colors.textMuted }]}>
                {effectiveSyncAt
                  ? `🕒 Son güncelleme: ${formatTimeHHMMSS(effectiveSyncAt)}`
                  : '⏳ Fon: 11:00 • Hisse: 10:30–18:30 TSİ'}
              </Text>
            </View>
          </View>

          <View style={styles.heroAmountRow}>
            <Text style={[styles.heroTotalValue, { color: colors.text }]}>
              {formatWholeTry(portfolioSummary.totalValue)}
            </Text>

            <View
              style={[
                styles.dailyChangePill,
                {
                  backgroundColor:
                    dailyTrend === 'up'
                      ? colors.successSoft
                      : dailyTrend === 'down'
                        ? colors.dangerSoft
                        : colors.surfaceMuted,
                },
              ]}
            >
              <Text
                style={[
                  styles.dailyChangePillText,
                  {
                    color:
                      dailyTrend === 'up'
                        ? colors.success
                        : dailyTrend === 'down'
                          ? colors.danger
                          : colors.textSecondary,
                  },
                ]}
              >
                {dailyTrend === 'up'
                  ? `📈 ${formatSignedWholeTry(portfolioSummary.totalDailyChange)} (${formatPercentChange(
                      portfolioSummary.totalDailyChangePercent
                    )}) Günlük`
                  : dailyTrend === 'down'
                    ? `📉 ${formatSignedWholeTry(portfolioSummary.totalDailyChange)} (${formatPercentChange(
                        portfolioSummary.totalDailyChangePercent
                      )}) Günlük`
                    : '⚖️ 0 ₺ (%0,00) Günlük'}
              </Text>
            </View>
          </View>

          {/* Hero KPI Metrics */}
          <View style={[styles.heroKpiRow, { borderTopColor: colors.border }]}>
            <View style={styles.heroKpiBox}>
              <Text style={[styles.heroKpiLabel, { color: colors.textMuted }]}>
                🏛️ TEFAS Fonları
              </Text>
              <Text style={[styles.heroKpiValue, { color: tefasPalette.accent }]}>
                {formatWholeTry(portfolioSummary.tefasTotalValue)}
              </Text>
              <Text style={[styles.heroKpiSub, { color: colors.textMuted }]}>
                {portfolioSummary.tefasCount} fon • %
                {String(portfolioSummary.tefasPercent).replace('.', ',')}
              </Text>
            </View>

            <View style={styles.heroKpiBox}>
              <Text style={[styles.heroKpiLabel, { color: colors.textMuted }]}>
                📊 BIST Hisseleri
              </Text>
              <Text style={[styles.heroKpiValue, { color: bistPalette.accent }]}>
                {formatWholeTry(portfolioSummary.bistTotalValue)}
              </Text>
              <Text style={[styles.heroKpiSub, { color: colors.textMuted }]}>
                {portfolioSummary.bistCount} hisse • %
                {String(portfolioSummary.bistPercent).replace('.', ',')}
              </Text>
            </View>

            <View style={styles.heroKpiBox}>
              <Text style={[styles.heroKpiLabel, { color: colors.textMuted }]}>
                🗂️ Toplam Varlık
              </Text>
              <Text style={[styles.heroKpiValue, { color: colors.text }]}>
                {portfolioSummary.holdingsCount} kalem
              </Text>
              <Text style={[styles.heroKpiSub, { color: colors.textMuted }]}>
                ⬇️ Değere göre sıralı
              </Text>
            </View>
          </View>

          {/* Allocation Bar */}
          {portfolioSummary.totalValue > 0 && (
            <View style={styles.allocationSection}>
              <View style={[styles.allocTrack, { backgroundColor: colors.surfaceMuted }]}>
                {portfolioSummary.tefasPercent > 0 && (
                  <View
                    style={[
                      styles.allocSegment,
                      {
                        width: `${portfolioSummary.tefasPercent}%`,
                        backgroundColor: tefasPalette.badgeBg,
                      },
                    ]}
                  />
                )}
                {portfolioSummary.bistPercent > 0 && (
                  <View
                    style={[
                      styles.allocSegment,
                      {
                        width: `${portfolioSummary.bistPercent}%`,
                        backgroundColor: bistPalette.badgeBg,
                      },
                    ]}
                  />
                )}
              </View>

              <View style={styles.allocLegendRow}>
                <View style={styles.allocLegendItem}>
                  <View
                    style={[
                      styles.allocDot,
                      { backgroundColor: tefasPalette.badgeBg },
                    ]}
                  />
                  <Text style={[styles.allocLegendText, { color: colors.textSecondary }]}>
                    🏛️ TEFAS Fonları %
                    {String(portfolioSummary.tefasPercent).replace('.', ',')}
                  </Text>
                </View>

                <View style={styles.allocLegendItem}>
                  <View
                    style={[
                      styles.allocDot,
                      { backgroundColor: bistPalette.badgeBg },
                    ]}
                  />
                  <Text style={[styles.allocLegendText, { color: colors.textSecondary }]}>
                    📊 BIST Hisseleri %
                    {String(portfolioSummary.bistPercent).replace('.', ',')}
                  </Text>
                </View>
              </View>
            </View>
          )}
        </View>

        {/* Filter & Search Bar */}
        <View style={styles.filterToolbar}>
          <View style={styles.filterPillsRow}>
            {[
              {
                key: 'all' as const,
                label: `✨ Tümü (${portfolioHoldings.length})`,
              },
              {
                key: 'tefas' as const,
                label: `🏛️ TEFAS Fonları (${portfolioSummary.tefasCount})`,
              },
              {
                key: 'bist' as const,
                label: `📊 BIST Hisseleri (${portfolioSummary.bistCount})`,
              },
            ].map((tab) => {
              const active = filterType === tab.key;
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => setFilterType(tab.key)}
                  style={[
                    styles.filterPill,
                    {
                      backgroundColor: active
                        ? colors.primarySoft
                        : colors.surface,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      { color: active ? colors.primary : colors.textSecondary },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.searchSortGroup}>
            <View
              style={[
                styles.searchWrap,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={styles.searchEmoji}>🔍</Text>
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Kod veya varlık adı ara... (ör. TCD, THYAO)"
                placeholderTextColor={colors.textMuted}
                style={[styles.searchInput, { color: colors.text }]}
              />
              {searchQuery.length > 0 && (
                <Pressable onPress={() => setSearchQuery('')}>
                  <Text style={[styles.clearSearchText, { color: colors.textMuted }]}>
                    ✕
                  </Text>
                </Pressable>
              )}
            </View>

            <View
              style={[
                styles.sortIndicator,
                { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.sortIndicatorText, { color: colors.textMuted }]}>
                ⬇️ Değere Göre (Büyük → Küçük)
              </Text>
            </View>
          </View>
        </View>

        {/* Empty State or Holdings Grid */}
        {portfolioHoldings.length === 0 ? (
          <View
            style={[
              styles.emptyStateCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={styles.emptyEmoji}>📈</Text>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              Portföyün Henüz Boş
            </Text>
            <Text style={[styles.emptyDesc, { color: colors.textMuted }]}>
              Portföyünde henüz yatırım bulunmuyor. TEFAS fonu (ör. TCD) veya BIST hissesi
              (ör. THYAO) ekleyerek günlük değişim ve toplam değer takibine başla.
            </Text>
            <Pressable
              onPress={openAddModal}
              style={({ pressed }) => [
                styles.emptyCtaBtn,
                { backgroundColor: colors.primary, opacity: pressed ? 0.88 : 1 },
              ]}
            >
              <Text style={styles.emptyCtaText}>➕ İlk Yatırımını Ekle</Text>
            </Pressable>
          </View>
        ) : sortedAndFiltered.length === 0 ? (
          <View
            style={[
              styles.emptyStateCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={styles.emptyEmoji}>🔎</Text>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              Eşleşen Yatırım Bulunamadı
            </Text>
            <Text style={[styles.emptyDesc, { color: colors.textMuted }]}>
              Arama veya kategori filtresiyle eşleşen portföy kalemi yok.
            </Text>
            <Pressable
              onPress={() => {
                setFilterType('all');
                setSearchQuery('');
              }}
              style={[
                styles.clearFilterBtn,
                { backgroundColor: colors.surfaceElevated, borderColor: colors.borderStrong },
              ]}
            >
              <Text style={[styles.clearFilterBtnText, { color: colors.text }]}>
                ✨ Filtreleri Temizle
              </Text>
            </Pressable>
          </View>
        ) : (
          <View style={[styles.holdingsGrid, isMedium && styles.holdingsGridWide]}>
            {sortedAndFiltered.map((holding) => {
              const palette = getPortfolioAssetPalette(holding.assetType, themeMode);
              const totalVal = getHoldingTotalValue(holding);
              const dailyDeltaTry = getHoldingDailyChangeTry(holding);
              const dailyPct = holding.dailyChangePercent ?? 0;
              const weightPct =
                portfolioSummary.totalValue > 0
                  ? (totalVal / portfolioSummary.totalValue) * 100
                  : 0;
              const roundedDaily = Math.round(dailyDeltaTry);
              const holdingTrend: 'up' | 'down' | 'flat' =
                roundedDaily > 0
                  ? 'up'
                  : roundedDaily < 0
                    ? 'down'
                    : Math.abs(dailyPct) >= 0.005
                      ? dailyPct > 0
                        ? 'up'
                        : 'down'
                      : 'flat';

              const isConfirmingDelete = confirmDeleteId === holding.id;

              return (
                <View
                  key={holding.id}
                  style={[
                    styles.holdingCard,
                    isWideGrid && styles.holdingCardHalf,
                    {
                      backgroundColor: colors.surface,
                      borderColor: palette.cardBorder,
                      borderLeftWidth: 5,
                      borderLeftColor: palette.accent,
                    },
                  ]}
                >
                  {/* Card Header Row */}
                  <View style={styles.holdingTopRow}>
                    <View style={styles.holdingBadgesLeft}>
                      <View
                        style={[
                          styles.codeBadge,
                          { backgroundColor: palette.badgeBg },
                        ]}
                      >
                        <Text style={styles.codeBadgeText}>{holding.code}</Text>
                      </View>

                      <View
                        style={[
                          styles.kindPill,
                          { backgroundColor: palette.pillSoftBg },
                        ]}
                      >
                        <Text style={[styles.kindPillText, { color: palette.accent }]}>
                          {holding.assetType === 'tefas'
                            ? `🏛️ TEFAS • ${holding.fundKind ?? 'YAT'}`
                            : '📊 BIST HİSSE'}
                        </Text>
                      </View>
                    </View>

                    <View
                      style={[
                        styles.weightPill,
                        { backgroundColor: colors.surfaceElevated },
                      ]}
                    >
                      <Text
                        style={[styles.weightPillText, { color: colors.textSecondary }]}
                      >
                        ⚖️ %{weightPct.toFixed(1).replace('.', ',')}
                      </Text>
                    </View>
                  </View>

                  {/* Official Name */}
                  <Text
                    style={[styles.holdingName, { color: colors.text }]}
                    numberOfLines={2}
                  >
                    {holding.name}
                  </Text>

                  {/* Value & Daily Change */}
                  <View style={styles.holdingValueRow}>
                    <View>
                      <Text
                        style={[styles.holdingValueLabel, { color: colors.textMuted }]}
                      >
                        Güncel Değer
                      </Text>
                      <Text style={[styles.holdingTotalValue, { color: colors.text }]}>
                        {formatWholeTry(totalVal)}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.holdingDailyBadge,
                        {
                          backgroundColor:
                            holdingTrend === 'up'
                              ? colors.successSoft
                              : holdingTrend === 'down'
                                ? colors.dangerSoft
                                : colors.surfaceMuted,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.holdingDailyText,
                          {
                            color:
                              holdingTrend === 'up'
                                ? colors.success
                                : holdingTrend === 'down'
                                  ? colors.danger
                                  : colors.textSecondary,
                          },
                        ]}
                      >
                        {holdingTrend === 'up'
                          ? `📈 ${formatSignedWholeTry(dailyDeltaTry)} (${formatPercentChange(
                              dailyPct
                            )})`
                          : holdingTrend === 'down'
                            ? `📉 ${formatSignedWholeTry(dailyDeltaTry)} (${formatPercentChange(
                                dailyPct
                              )})`
                            : '⚖️ 0 ₺ (%0,00)'}
                      </Text>
                    </View>
                  </View>

                  {/* Compact Detail Strip */}
                  <View
                    style={[
                      styles.metricsStrip,
                      { backgroundColor: palette.innerBg },
                    ]}
                  >
                    <View style={styles.metricCol}>
                      <Text style={[styles.metricColLabel, { color: colors.textMuted }]}>
                        📦 Adet
                      </Text>
                      <Text style={[styles.metricColVal, { color: colors.text }]}>
                        {formatPortfolioQuantity(holding.quantity)}
                      </Text>
                    </View>

                    <View style={styles.metricCol}>
                      <Text style={[styles.metricColLabel, { color: colors.textMuted }]}>
                        🏷️ Birim Fiyat
                      </Text>
                      <Text style={[styles.metricColVal, { color: colors.text }]}>
                        {formatUnitPrice(holding.unitPrice, holding.assetType)}
                      </Text>
                    </View>

                    <View style={styles.metricCol}>
                      <Text style={[styles.metricColLabel, { color: colors.textMuted }]}>
                        📅 Fiyat Tarihi
                      </Text>
                      <Text style={[styles.metricColVal, { color: colors.text }]}>
                        {formatPriceDateTr(holding.priceDate)}
                      </Text>
                    </View>
                  </View>

                  {/* Actions */}
                  <View style={[styles.cardActions, { borderTopColor: colors.border }]}>
                    {isConfirmingDelete ? (
                      <View style={styles.confirmRow}>
                        <Pressable
                          onPress={() => {
                            setConfirmDeleteId(null);
                            void deletePortfolioHolding(holding.id);
                          }}
                          style={[
                            styles.confirmDeleteBtn,
                            { backgroundColor: colors.danger },
                          ]}
                        >
                          <Text style={styles.confirmDeleteText}>✅ Sil Onayla</Text>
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
                          <Text
                            style={[styles.actionBtnText, { color: colors.textSecondary }]}
                          >
                            İptal
                          </Text>
                        </Pressable>
                      </View>
                    ) : (
                      <View style={styles.actionBtnsRow}>
                        <Pressable
                          onPress={() => openEditModal(holding)}
                          style={[
                            styles.actionBtn,
                            {
                              backgroundColor: colors.surfaceElevated,
                              borderColor: colors.border,
                            },
                          ]}
                        >
                          <Text style={[styles.actionBtnText, { color: colors.text }]}>
                            ✏️ Düzenle
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={() => setConfirmDeleteId(holding.id)}
                          style={[
                            styles.actionBtn,
                            {
                              backgroundColor: colors.dangerSoft,
                              borderColor: 'transparent',
                            },
                          ]}
                        >
                          <Text style={[styles.actionBtnText, { color: colors.danger }]}>
                            🗑️ Sil
                          </Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        )}

        <AppFooter />
      </ScrollView>

      {/* Add / Edit Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setModalVisible(false)}
      >
        <PortfolioFormContent
          editingHolding={editingHolding}
          onClose={() => {
            setModalVisible(false);
            setEditingHolding(null);
          }}
        />
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
  },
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
  topRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 14,
  },
  topTitleWrap: {
    flex: 1,
    minWidth: 240,
  },
  pageTitle: {
    fontSize: 24,
    fontWeight: '800',
  },
  pageSubtitle: {
    fontSize: 13,
    marginTop: 3,
  },
  topActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  refreshBtn: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 145,
  },
  refreshBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  addPrimaryBtn: {
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  toastBanner: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  toastText: {
    fontSize: 13,
    fontWeight: '700',
  },
  heroCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 14,
  },
  heroHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  heroBadge: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  heroBadgeText: {
    fontSize: 12,
    fontWeight: '800',
  },
  syncTimePill: {
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  syncTimeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  heroAmountRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 14,
  },
  heroTotalValue: {
    fontSize: 36,
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  dailyChangePill: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  dailyChangePillText: {
    fontSize: 13,
    fontWeight: '800',
  },
  heroKpiRow: {
    borderTopWidth: 1,
    paddingTop: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  heroKpiBox: {
    flex: 1,
    minWidth: 130,
    gap: 3,
  },
  heroKpiLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  heroKpiValue: {
    fontSize: 19,
    fontWeight: '800',
  },
  heroKpiSub: {
    fontSize: 11,
    fontWeight: '600',
  },
  allocationSection: {
    gap: 8,
  },
  allocTrack: {
    height: 10,
    borderRadius: 999,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  allocSegment: {
    height: '100%',
  },
  allocLegendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
  },
  allocLegendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  allocDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  allocLegendText: {
    fontSize: 12,
    fontWeight: '700',
  },
  filterToolbar: {
    gap: 12,
  },
  filterPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  searchSortGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  },
  searchWrap: {
    flex: 1,
    minWidth: 240,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 42,
    gap: 8,
  },
  searchEmoji: {
    fontSize: 14,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
  },
  clearSearchText: {
    fontSize: 14,
    fontWeight: '700',
    paddingHorizontal: 4,
  },
  sortIndicator: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 42,
    justifyContent: 'center',
  },
  sortIndicatorText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyStateCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 32,
    alignItems: 'center',
    gap: 10,
  },
  emptyEmoji: {
    fontSize: 38,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  emptyDesc: {
    fontSize: 13,
    textAlign: 'center',
    maxWidth: 440,
    lineHeight: 19,
  },
  emptyCtaBtn: {
    marginTop: 8,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  emptyCtaText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  clearFilterBtn: {
    marginTop: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  clearFilterBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  holdingsGrid: {
    gap: 14,
  },
  holdingsGridWide: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  holdingCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 12,
    width: '100%',
  },
  holdingCardHalf: {
    width: '48.9%',
  },
  holdingTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  holdingBadgesLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  codeBadge: {
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  codeBadgeText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  kindPill: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  kindPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  weightPill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  weightPillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  holdingName: {
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  holdingValueRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: 10,
  },
  holdingValueLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  holdingTotalValue: {
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  holdingDailyBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  holdingDailyText: {
    fontSize: 12,
    fontWeight: '800',
  },
  metricsStrip: {
    borderRadius: 12,
    padding: 11,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  metricCol: {
    flex: 1,
    minWidth: 96,
    gap: 2,
  },
  metricColLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  metricColVal: {
    fontSize: 13,
    fontWeight: '800',
  },
  cardActions: {
    borderTopWidth: 1,
    paddingTop: 11,
  },
  actionBtnsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  confirmRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  actionBtn: {
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  confirmDeleteBtn: {
    borderRadius: 9,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  confirmDeleteText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '90%',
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
  modalHeaderLeft: {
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
  closeBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
  modalScroll: {
    maxHeight: 520,
  },
  modalBody: {
    padding: 20,
    gap: 16,
  },
  errorBanner: {
    borderRadius: 10,
    padding: 11,
  },
  errorBannerText: {
    fontSize: 13,
    fontWeight: '700',
  },
  fieldGroup: {
    gap: 7,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  typeToggleRow: {
    flexDirection: 'row',
    gap: 10,
  },
  typePill: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 11,
    alignItems: 'center',
  },
  typePillText: {
    fontSize: 13,
    fontWeight: '800',
  },
  kindRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  kindChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  kindChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 13,
    height: 44,
    fontSize: 14,
    fontWeight: '600',
  },
  codeInput: {
    flex: 1,
  },
  verifyBtn: {
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 136,
  },
  verifyBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  helperHint: {
    fontSize: 11,
    fontWeight: '500',
  },
  verifiedCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 6,
  },
  verifiedTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 6,
  },
  verifiedTag: {
    fontSize: 11,
    fontWeight: '800',
  },
  verifiedDate: {
    fontSize: 11,
    fontWeight: '600',
  },
  verifiedName: {
    fontSize: 14,
    fontWeight: '800',
  },
  verifiedPriceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2,
  },
  verifiedPrice: {
    fontSize: 16,
    fontWeight: '900',
  },
  verifiedPct: {
    fontSize: 12,
    fontWeight: '800',
  },
  totalPreviewBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 3,
  },
  totalPreviewLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  totalPreviewValue: {
    fontSize: 22,
    fontWeight: '900',
  },
  totalPreviewSub: {
    fontSize: 11,
    fontWeight: '600',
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
