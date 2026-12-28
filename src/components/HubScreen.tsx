import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useFinance } from '../context/FinanceContext';
import { getAccountKindPalette, getLiquidGlassStyle, getThemeColors } from '../theme/colors';
import {
  inferBankKeyFromName,
  inferCardNetworkFromNameOrNumber,
  PaymentItem,
} from '../types/finance';
import {
  addMonths,
  formatCurrency,
  formatDayOfMonthTr,
  formatMonthLabel,
  getCurrentMonthKey,
  getMonthProjection,
  getStatementRecency,
  resolveEffectiveDueDate,
} from '../utils/installmentMath';
import { formatPercentChange, formatWholeTry } from '../utils/portfolioApi';
import { AppFooter } from './AppFooter';
import { AnimatedNumber } from './AnimatedNumber';
import { BalanceHistoryModal } from './BalanceHistoryModal';
import { BankLogo, CardNetworkBadge, resolveCardBranding } from './BankBrandLogos';
import { CardQuickViewModal } from './CardQuickViewModal';
import { LiveOverallBalanceCard } from './LiveOverallBalanceCard';
import { AnimatedCollapsible, AnimatedProgressBar, StaggerCard } from './MotionPrimitives';
import { MonthNavigator } from './MonthNavigator';

interface HubScreenProps {
  onOpenAddModal: () => void;
  onEditItem: (item: PaymentItem) => void;
}

export const HubScreen: React.FC<HubScreenProps> = ({ onOpenAddModal, onEditItem }) => {
  const { width } = useWindowDimensions();
  const isWide = width >= 900;
  const isMedium = width >= 620;

  const {
    items,
    cards,
    themeMode,
    selectedMonth,
    setSelectedMonth,
    shiftSelectedMonth,
    goToCurrentMonth,
    monthlySummary,
    monthlyIncomeSummary,
    portfolioSummary,
    setActiveScreen,
    toggleMonthPaid,
  } = useFinance();

  const colors = getThemeColors(themeMode);
  const cardPalette = getAccountKindPalette(false, themeMode);
  const [chartOffset, setChartOffset] = useState(0);
  const [quickViewCardId, setQuickViewCardId] = useState<string | null>(null);
  const [historyModalVisible, setHistoryModalVisible] = useState(false);
  const [hideMonthSummary, setHideMonthSummary] = useState<boolean>(true);

  useEffect(() => {
    void (async () => {
      try {
        const saved = await AsyncStorage.getItem('@rasyo_hide_hub_month_v1');
        if (saved === '0') setHideMonthSummary(false);
        else if (saved === '1') setHideMonthSummary(true);
      } catch {
        // Ignore storage read error
      }
    })();
  }, []);

  const toggleHideMonthSummary = () => {
    setHideMonthSummary((prev) => {
      const next = !prev;
      void AsyncStorage.setItem('@rasyo_hide_hub_month_v1', next ? '1' : '0').catch(() => {});
      return next;
    });
  };

  const quickViewCard = useMemo(
    () => (quickViewCardId ? cards.find((c) => c.id === quickViewCardId) ?? null : null),
    [cards, quickViewCardId]
  );

  const todayLabel = new Date().toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
  });

  const recentlyClosedCards = useMemo(() => {
    return cards
      .filter(
        (c) =>
          !c.isLoan &&
          typeof c.statementDay === 'number' &&
          c.statementDay >= 1 &&
          c.statementDay <= 31
      )
      .map((card) => ({
        card,
        recency: getStatementRecency(card.statementDay!),
      }))
      .sort((a, b) => {
        const diff = a.recency.daysAgo - b.recency.daysAgo;
        if (diff !== 0) return diff;
        return a.card.name.localeCompare(b.card.name, 'tr');
      });
  }, [cards]);

  const currentMonthKey = getCurrentMonthKey();
  const isViewingCurrentMonth = selectedMonth === currentMonthKey;

  const pendingEntries = useMemo(() => {
    return monthlySummary.activeSnapshots
      .filter((s) => !s.isPaidInTargetMonth)
      .map((snap) => ({
        snap,
        dueInfo: resolveEffectiveDueDate(
          snap.item.dueDay,
          selectedMonth,
          !snap.item.isLoan
        ),
      }))
      .sort((a, b) => {
        const diff = isViewingCurrentMonth
          ? a.dueInfo.daysUntil - b.dueInfo.daysUntil
          : a.dueInfo.effectiveUtcMs - b.dueInfo.effectiveUtcMs;
        if (diff !== 0) return diff;
        return b.snap.amountInTargetMonth - a.snap.amountInTargetMonth;
      });
  }, [monthlySummary.activeSnapshots, selectedMonth, isViewingCurrentMonth]);

  const nearestDays =
    pendingEntries.length > 0 ? pendingEntries[0].dueInfo.daysUntil : null;

  const chartStartMonth = addMonths(currentMonthKey, chartOffset);
  const projection = useMemo(
    () => getMonthProjection(items, chartStartMonth, 10),
    [items, chartStartMonth]
  );

  const maxProjectionAmount = Math.max(
    1,
    ...projection.map((p) => p.totalAmount)
  );

  const peakPoint = projection.reduce(
    (max, p) => (p.totalAmount > max.totalAmount ? p : max),
    projection[0] ?? {
      monthKey: chartStartMonth,
      shortLabel: '',
      fullLabel: '',
      totalAmount: 0,
      installmentAmount: 0,
      otherAmount: 0,
      activeCount: 0,
    }
  );
  const lastPoint = projection[projection.length - 1] ?? peakPoint;
  const loadDropAmount = peakPoint.totalAmount - lastPoint.totalAmount;

  const sharpDrop = useMemo(() => {
    let best: {
      from: (typeof projection)[number];
      to: (typeof projection)[number];
      dropAmount: number;
      dropPercent: number;
    } | null = null;

    for (let i = 1; i < projection.length; i += 1) {
      const prev = projection[i - 1];
      const curr = projection[i];
      if (prev.totalAmount <= 0) continue;
      const dropAmount = prev.totalAmount - curr.totalAmount;
      if (dropAmount <= 0) continue;
      const dropPercent = Math.round((dropAmount / prev.totalAmount) * 100);
      if (dropPercent >= 20) {
        if (!best || dropAmount > best.dropAmount) {
          best = { from: prev, to: curr, dropAmount, dropPercent };
        }
      }
    }
    return best;
  }, [projection]);

  return (
    <>
      <ScrollView
        style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        {
          paddingHorizontal: isWide ? 32 : 16,
          paddingBottom: Platform.OS !== 'web' && !isWide ? 116 : 40,
        },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {/* Top Page Title & Month Navigator */}
      <View style={styles.topRow}>
        <View style={styles.topTitleWrap}>
          <Text style={[styles.pageTitle, { color: colors.text }]}>
            Genel Özet
          </Text>
          <Text style={[styles.pageSubtitle, { color: colors.textMuted }]}>
            {formatMonthLabel(selectedMonth)} ödeme yükün, gelir dengen, portföyün ve alışverişe en uygun kartların
          </Text>
        </View>

        <MonthNavigator
          selectedMonth={selectedMonth}
          onShiftMonth={shiftSelectedMonth}
          onGoToCurrent={goToCurrentMonth}
          colors={colors}
        />
      </View>

      {/* Always-live Genel Bilanço (month-independent) */}
      <StaggerCard index={0}>
        <LiveOverallBalanceCard
          variant="compact"
          onOpenHistory={() => setHistoryModalVisible(true)}
        />
      </StaggerCard>

      {/* Hero Financial Summary Card */}
      <StaggerCard index={1}>
      <View
        style={[
          styles.heroCard,
          getLiquidGlassStyle(themeMode, true),
          {
            backgroundColor: colors.glassBg,
            borderColor: colors.glassBorder,
          },
        ]}
      >
        <View style={styles.heroHeaderBar}>
          <View style={styles.heroTitleCol}>
            <Text style={[styles.heroTagText, { color: colors.text }]}>
              {formatMonthLabel(selectedMonth)} Ödeme Yükü
            </Text>
            <Text numberOfLines={1} style={[styles.heroCountText, { color: colors.textMuted }]}>
              {hideMonthSummary
                ? 'Detaylar gizli (açmak için tiki kaldır)'
                : `${monthlySummary.paidCount}/${monthlySummary.activeCount} ödeme tamamlandı`}
            </Text>
          </View>

          <Pressable
            onPress={toggleHideMonthSummary}
            style={({ pressed }) => [
              styles.monthHideToggle,
              {
                backgroundColor: hideMonthSummary
                  ? colors.primarySoft
                  : colors.surfaceElevated,
                borderColor: hideMonthSummary ? colors.primary : colors.borderStrong,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <View
              style={[
                styles.monthHideCheckbox,
                {
                  backgroundColor: hideMonthSummary ? colors.primary : 'transparent',
                  borderColor: hideMonthSummary ? colors.primary : colors.textMuted,
                },
              ]}
            >
              {hideMonthSummary && (
                <Text style={[styles.monthHideCheckMark, { color: colors.primaryText }]}>✓</Text>
              )}
            </View>
            <Text style={[styles.monthHideText, { color: colors.text }]}>
              {isMedium ? 'Aylık Özeti Gizle' : 'Gizle'}
            </Text>
          </Pressable>
        </View>

        <AnimatedCollapsible expanded={!hideMonthSummary} style={{ gap: 18 }}>
        <View style={[styles.heroTop, isMedium && styles.heroTopWide]}>
          <View style={styles.heroLeft}>
            <AnimatedNumber
              value={monthlySummary.totalDue}
              formatter={(v) => formatCurrency(v)}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              style={[styles.heroMainAmount, { color: colors.text }]}
            />

            <View style={styles.progressTrackWrap}>
              <View
                style={[styles.progressTrack, { backgroundColor: colors.surfaceMuted }]}
              >
                <AnimatedProgressBar
                  percent={monthlySummary.completionPercent}
                  color={
                    monthlySummary.completionPercent === 100
                      ? colors.success
                      : colors.primary
                  }
                />
              </View>
              <Text style={[styles.progressPctText, { color: colors.textSecondary }]}>
                %{monthlySummary.completionPercent}
              </Text>
            </View>
          </View>

          <View style={styles.heroActions}>
            <Pressable
              onPress={() => setActiveScreen('installments')}
              style={({ pressed }) => [
                styles.heroPrimaryBtn,
                { backgroundColor: colors.primary, opacity: pressed ? 0.88 : 1 },
              ]}
            >
              <Text style={styles.heroPrimaryBtnText}>💳 Taksitleri Yönet →</Text>
            </Pressable>

            <Pressable
              onPress={onOpenAddModal}
              style={({ pressed }) => [
                styles.heroSecondaryBtn,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.borderStrong,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Text style={[styles.heroSecondaryBtnText, { color: colors.text }]}>
                ➕ Yeni Ödeme Ekle
              </Text>
            </Pressable>
          </View>
        </View>

        <View
          style={[
            styles.heroMetricsRow,
            { borderTopColor: colors.border },
          ]}
        >
          <View style={styles.metricBox}>
            <Text style={[styles.metricLabel, { color: colors.textMuted }]}>
              ✅ Bu Ay Ödenen
            </Text>
            <Text style={[styles.metricValue, { color: colors.success }]}>
              {formatCurrency(monthlySummary.totalPaid)}
            </Text>
          </View>

          <View style={styles.metricBox}>
            <Text style={[styles.metricLabel, { color: colors.textMuted }]}>
              ⏳ Kalan Ödenecek
            </Text>
            <Text style={[styles.metricValue, { color: colors.warning }]}>
              {formatCurrency(monthlySummary.remainingToPay)}
            </Text>
          </View>

          <View style={styles.metricBox}>
            <Text style={[styles.metricLabel, { color: colors.textMuted }]}>
              🧾 Toplam Kalan Borç
            </Text>
            <Text style={[styles.metricValue, { color: colors.accent }]}>
              {formatCurrency(monthlySummary.overallRemainingInstallmentDebt)}
            </Text>
          </View>

          <View style={styles.metricBox}>
            <Text style={[styles.metricLabel, { color: colors.textMuted }]}>
              💵 Bu Ay Gelir
            </Text>
            <Text style={[styles.metricValue, { color: colors.success }]}>
              {formatCurrency(monthlyIncomeSummary.totalIncome)}
            </Text>
          </View>

          <View style={styles.metricBox}>
            <Text style={[styles.metricLabel, { color: colors.textMuted }]}>
              ⚖️ Net Bakiye (Gelir − Yük)
            </Text>
            <Text
              style={[
                styles.metricValue,
                {
                  color:
                    monthlyIncomeSummary.netBalance < 0
                      ? colors.danger
                      : colors.success,
                },
              ]}
            >
              {monthlyIncomeSummary.netBalance > 0
                ? `+${formatCurrency(monthlyIncomeSummary.netBalance)}`
                : formatCurrency(monthlyIncomeSummary.netBalance)}
            </Text>
          </View>

          <Pressable
            onPress={() => setActiveScreen('portfolio')}
            style={({ pressed }) => [styles.metricBox, { opacity: pressed ? 0.78 : 1 }]}
          >
            <Text style={[styles.metricLabel, { color: colors.textMuted }]}>
              📈 Toplam Portföy
            </Text>
            <Text style={[styles.metricValue, { color: colors.primary }]}>
              {formatWholeTry(portfolioSummary.totalValue)}
            </Text>
            {portfolioSummary.holdingsCount > 0 && (
              <Text
                style={[
                  styles.metricSub,
                  {
                    color:
                      portfolioSummary.totalDailyChangePercent > 0
                        ? colors.success
                        : portfolioSummary.totalDailyChangePercent < 0
                          ? colors.danger
                          : colors.textMuted,
                  },
                ]}
              >
                {formatPercentChange(portfolioSummary.totalDailyChangePercent)} günlük •{' '}
                {portfolioSummary.holdingsCount} varlık
              </Text>
            )}
          </Pressable>
        </View>
        </AnimatedCollapsible>
      </View>
      </StaggerCard>

      {/* Two-Column Bottom Section on Wide Screens: 10-Month Projection + Pending Payments */}
      <View style={[styles.bottomColumns, isWide && styles.bottomColumnsWide]}>
        {/* 10-Month Projection Chart */}
        <View
          style={[
            styles.panelCard,
            isWide && styles.panelHalf,
            getLiquidGlassStyle(themeMode),
            {
              backgroundColor: colors.glassBg,
              borderColor: colors.glassBorder,
            },
          ]}
        >
          <View style={styles.panelHeader}>
            <View style={styles.panelHeaderLeft}>
              <Text style={[styles.panelTitle, { color: colors.text }]}>
                📊 10 Aylık Ödeme Yükü Projeksiyonu
              </Text>
              <Text style={[styles.panelSubtitle, { color: colors.textMuted }]}>
                {projection[0]?.shortLabel} – {projection[projection.length - 1]?.shortLabel} • Aya dokunarak detayına geçebilirsin
              </Text>
            </View>

            <View style={styles.chartNavGroup}>
              <Pressable
                onPress={() => setChartOffset((v) => v - 5)}
                style={[
                  styles.chartNavBtn,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={[styles.chartNavBtnText, { color: colors.textSecondary }]}>
                  ◀ Önceki
                </Text>
              </Pressable>

              {(chartOffset !== 0 || selectedMonth !== currentMonthKey) && (
                <Pressable
                  onPress={() => {
                    setChartOffset(0);
                    goToCurrentMonth();
                  }}
                  style={[
                    styles.chartNavBtn,
                    {
                      backgroundColor: colors.primarySoft,
                      borderColor: colors.primary,
                    },
                  ]}
                >
                  <Text style={[styles.chartNavBtnText, { color: colors.primary }]}>
                    📍 Bugün
                  </Text>
                </Pressable>
              )}

              <Pressable
                onPress={() => setChartOffset((v) => v + 5)}
                style={[
                  styles.chartNavBtn,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={[styles.chartNavBtnText, { color: colors.textSecondary }]}>
                  Sonraki ▶
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.chartArea}>
            {projection.map((point) => {
              const ratio = point.totalAmount / maxProjectionAmount;
              const barHeight = Math.max(8, Math.round(ratio * 116));
              const isSelected = point.monthKey === selectedMonth;
              const isSharpDropTarget = sharpDrop?.to.monthKey === point.monthKey;

              return (
                <Pressable
                  key={point.monthKey}
                  onPress={() => setSelectedMonth(point.monthKey)}
                  style={styles.chartCol}
                >
                  <Text
                    style={[
                      styles.chartValueText,
                      {
                        color: isSelected
                          ? colors.primary
                          : isSharpDropTarget
                            ? colors.success
                            : colors.textMuted,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {point.totalAmount >= 1000
                      ? `${Math.round(point.totalAmount / 100) / 10}k`
                      : Math.round(point.totalAmount)}
                  </Text>

                  <View
                    style={[
                      styles.barTrack,
                      { backgroundColor: colors.surfaceMuted },
                    ]}
                  >
                    <View
                      style={[
                        styles.barFill,
                        {
                          height: barHeight,
                          backgroundColor: isSelected
                            ? colors.primary
                            : isSharpDropTarget
                              ? colors.success
                              : colors.accent,
                        },
                      ]}
                    />
                  </View>

                  <Text
                    style={[
                      styles.chartMonthLabel,
                      {
                        color: isSelected
                          ? colors.text
                          : isSharpDropTarget
                            ? colors.success
                            : colors.textMuted,
                        fontWeight: isSelected || isSharpDropTarget ? '800' : '600',
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {point.shortLabel}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {peakPoint.totalAmount > 0 && (
            <View style={styles.insightsStack}>
              <View style={[styles.insightBanner, { backgroundColor: colors.primarySoft }]}>
                <Text style={[styles.insightText, { color: colors.primary }]}>
                  📈 En fazla ödeme: {peakPoint.fullLabel} ({formatCurrency(peakPoint.totalAmount)})
                  {loadDropAmount > 0
                    ? ` • ${lastPoint.fullLabel} itibarıyla ${formatCurrency(lastPoint.totalAmount)} seviyesine iniyor.`
                    : ''}
                </Text>
              </View>

              {sharpDrop && (
                <View style={[styles.insightBanner, { backgroundColor: colors.successSoft }]}>
                  <Text style={[styles.insightText, { color: colors.success }]}>
                    📉 Keskin düşüş: {sharpDrop.to.fullLabel} ayında yükün{' '}
                    {formatCurrency(sharpDrop.from.totalAmount)} →{' '}
                    {formatCurrency(sharpDrop.to.totalAmount)} seviyesine düşüyor (-
                    {formatCurrency(sharpDrop.dropAmount)} / %{sharpDrop.dropPercent} rahatlama).
                  </Text>
                </View>
              )}
            </View>
          )}
        </View>

        {/* Pending Payments for Selected Month */}
        <View
          style={[
            styles.panelCard,
            isWide && styles.panelHalf,
            getLiquidGlassStyle(themeMode),
            {
              backgroundColor: colors.glassBg,
              borderColor: colors.glassBorder,
            },
          ]}
        >
          <View style={styles.panelHeader}>
            <View>
              <Text style={[styles.panelTitle, { color: colors.text }]}>
                🔔 Bu Ay Bekleyen Ödemeler
              </Text>
              <Text style={[styles.panelSubtitle, { color: colors.textMuted }]}>
                {formatMonthLabel(selectedMonth)} • {pendingEntries.length} bekleyen
              </Text>
            </View>

            <Pressable onPress={() => setActiveScreen('installments')}>
              <Text style={[styles.linkText, { color: colors.primary }]}>📋 Tümü →</Text>
            </Pressable>
          </View>

          {pendingEntries.length === 0 ? (
            <View style={[styles.allPaidBox, { backgroundColor: colors.successSoft }]}>
              <Text style={styles.allPaidEmoji}>🎉</Text>
              <Text style={[styles.allPaidTitle, { color: colors.success }]}>
                {monthlySummary.activeCount > 0
                  ? 'Bu ayki tüm ödemeler tamamlandı!'
                  : 'Bu ay için kayıtlı ödeme yok.'}
              </Text>
              <Text style={[styles.allPaidDesc, { color: colors.textSecondary }]}>
                {monthlySummary.activeCount > 0
                  ? 'Harika! Üstteki ay gezginiyle gelecek ayları kontrol edebilirsin.'
                  : 'Yeni taksit veya sabit ödeme eklemek için "+ Yeni Ödeme Ekle" butonunu kullan.'}
              </Text>
            </View>
          ) : (
            <View style={styles.pendingList}>
              {pendingEntries.map(({ snap, dueInfo }) => {
                const branding = resolveCardBranding(
                  snap.item.cardName || snap.item.title,
                  cards
                );
                const daysLeft = dueInfo.daysUntil;
                const isNearest = nearestDays !== null && daysLeft === nearestDays;
                const isWeekendPostponed = !snap.item.isLoan && dueInfo.wasShifted;
                const urgentBg =
                  themeMode === 'dark'
                    ? 'rgba(239, 68, 68, 0.24)'
                    : 'rgba(239, 68, 68, 0.14)';

                return (
                  <Pressable
                    key={snap.item.id}
                    onPress={() => onEditItem(snap.item)}
                    style={[
                      styles.pendingRow,
                      {
                        backgroundColor: isNearest ? urgentBg : colors.surfaceElevated,
                        borderColor: isNearest ? colors.danger : colors.border,
                        borderWidth: isNearest ? 1.5 : 1,
                      },
                    ]}
                  >
                    <View style={styles.pendingLeft}>
                      <BankLogo
                        bankKey={branding.bankKey}
                        customLogoDomain={branding.customLogoDomain}
                        size={34}
                      />
                      <View style={styles.pendingInfo}>
                        {isNearest && (
                          <View
                            style={[
                              styles.urgentBadge,
                              { backgroundColor: colors.danger },
                            ]}
                          >
                            <Text style={styles.urgentBadgeText}>
                              🚨 EN YAKIN ÖDEME •{' '}
                              {isViewingCurrentMonth
                                ? daysLeft === 0
                                  ? 'BUGÜN SON GÜN!'
                                  : `${daysLeft} GÜN KALDI`
                                : isWeekendPostponed
                                  ? `${dueInfo.formattedEffectiveShort.toUpperCase()} PZT`
                                  : `AYIN ${formatDayOfMonthTr(snap.item.dueDay).toUpperCase()}`}
                            </Text>
                          </View>
                        )}
                        <Text
                          style={[styles.pendingTitle, { color: colors.text }]}
                          numberOfLines={1}
                        >
                          {snap.item.title}
                        </Text>
                        <Text
                          style={[
                            styles.pendingMeta,
                            { color: isNearest ? colors.textSecondary : colors.textMuted },
                          ]}
                          numberOfLines={2}
                        >
                          {snap.item.isLoan ? '🏦 Kredi' : '💳 Kart'}
                          {snap.item.statementDay
                            ? ` • Kesim: ${snap.item.statementDay}`
                            : ''}
                          {' • '}
                          {isWeekendPostponed
                            ? `Son Ödeme: ${dueInfo.formattedEffectiveShort} Pzt`
                            : snap.item.dueNote ||
                              `${snap.item.isLoan ? 'Ödeme Günü' : 'Son Ödeme'}: Ayın ${formatDayOfMonthTr(snap.item.dueDay)}`}
                          {isViewingCurrentMonth && !isNearest
                            ? ` (${daysLeft} gün kaldı)`
                            : ''}
                          {snap.item.type === 'installment' && snap.installmentIndex > 0
                            ? ` • ${snap.installmentIndex}/${snap.item.totalInstallments}`
                            : ''}
                        </Text>
                        {isWeekendPostponed && (
                          <Text
                            style={[styles.weekendShiftNote, { color: colors.accent }]}
                          >
                            ↪ Ayın {formatDayOfMonthTr(dueInfo.originalDay)} ({dueInfo.originalWeekdayLabel}
                            ) hafta sonuna denk geldiği için ilk iş gününe ertelendi
                          </Text>
                        )}
                      </View>
                    </View>

                    <View style={styles.pendingRight}>
                      <Text style={[styles.pendingAmount, { color: colors.text }]}>
                        {formatCurrency(snap.amountInTargetMonth)}
                      </Text>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          void toggleMonthPaid(snap.item.id, selectedMonth);
                        }}
                        style={({ pressed }) => [
                          styles.quickPayBtn,
                          {
                            backgroundColor: colors.successSoft,
                            borderColor: colors.success,
                            opacity: pressed ? 0.8 : 1,
                          },
                        ]}
                      >
                        <Text style={[styles.quickPayText, { color: colors.success }]}>
                          Öde
                        </Text>
                      </Pressable>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      </View>

      {/* Recently Closed Credit Cards (Newest Statement Cut-Off First) */}
      {recentlyClosedCards.length > 0 && (
        <View
          style={[
            styles.panelCard,
            getLiquidGlassStyle(themeMode),
            {
              backgroundColor: colors.glassBg,
              borderColor: colors.glassBorder,
            },
          ]}
        >
          <View style={styles.panelHeader}>
            <View style={styles.panelHeaderLeft}>
              <Text style={[styles.panelTitle, { color: colors.text }]}>
                🛍️ An İtibariyle Alışverişe En Uygun Kart
              </Text>
              <Text style={[styles.panelSubtitle, { color: colors.textMuted }]}>
                Bugün ({todayLabel}) itibarıyla en uzun vade sunan karttan başlayarak sıralı • Karta tıkla, bilgilerini hemen kopyala
              </Text>
            </View>

            <Pressable onPress={() => setActiveScreen('cards')}>
              <Text style={[styles.linkText, { color: colors.primary }]}>🏦 Kartlarım →</Text>
            </Pressable>
          </View>

          <View style={styles.recentCardsGrid}>
            {recentlyClosedCards.map(({ card, recency }, idx) => {
              const isFreshest = idx === 0;
              const effectiveBankKey = card.bankKey ?? inferBankKeyFromName(card.name);
              const effectiveNetwork =
                card.cardNetwork ??
                inferCardNetworkFromNameOrNumber(card.name, card.cardNumber);

              return (
                <Pressable
                  key={card.id}
                  onPress={() => setQuickViewCardId(card.id)}
                  style={({ pressed }) => [
                    styles.recentCardTile,
                    {
                      backgroundColor: isFreshest
                        ? colors.successSoft
                        : cardPalette.cardBg,
                      borderColor: isFreshest
                        ? colors.success
                        : cardPalette.cardBorder,
                      borderLeftWidth: 4,
                      borderLeftColor: isFreshest
                        ? colors.success
                        : cardPalette.accent,
                      opacity: pressed ? 0.86 : 1,
                    },
                  ]}
                >
                  <View style={styles.recentCardTop}>
                    <View
                      style={[
                        styles.recentRankPill,
                        {
                          backgroundColor: isFreshest
                            ? colors.success
                            : cardPalette.badgeBg,
                        },
                      ]}
                    >
                      <Text style={styles.recentRankText}>#{idx + 1}</Text>
                    </View>

                    <BankLogo
                      bankKey={effectiveBankKey}
                      customLogoDomain={card.customLogoDomain}
                      size={30}
                    />

                    <Text
                      style={[styles.recentCardTitle, { color: colors.text }]}
                      numberOfLines={1}
                    >
                      {card.name}
                    </Text>

                    {effectiveNetwork ? (
                      <CardNetworkBadge
                        network={effectiveNetwork}
                        variant={themeMode}
                        compact
                      />
                    ) : null}
                  </View>

                  {isFreshest && (
                    <View
                      style={[
                        styles.freshestBadge,
                        { backgroundColor: colors.success },
                      ]}
                    >
                      <Text style={styles.freshestBadgeText}>🌟 EN YENİ KESİLEN</Text>
                    </View>
                  )}

                  <View
                    style={[
                      styles.recentCutRow,
                      {
                        backgroundColor: isFreshest
                          ? colors.surface
                          : cardPalette.innerBg,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.recentCutDayText,
                        { color: isFreshest ? colors.success : cardPalette.accent },
                      ]}
                    >
                      🧾 Kesim: Ayın {formatDayOfMonthTr(card.statementDay!)}
                    </Text>
                    <View
                      style={[
                        styles.recentDaysAgoPill,
                        {
                          backgroundColor: isFreshest
                            ? colors.successSoft
                            : colors.surface,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.recentDaysAgoText,
                          { color: isFreshest ? colors.success : colors.textSecondary },
                        ]}
                      >
                        {recency.daysAgo === 0
                          ? '🌟 Bugün kesildi!'
                          : `${recency.daysAgo} gün önce kesildi`}
                      </Text>
                    </View>
                  </View>

                  <Text style={[styles.recentCardMeta, { color: colors.textMuted }]}>
                    ⏳ Yeni kesime {recency.nextStatementDaysLeft} gün • 📅 Son Ödeme: Ayın{' '}
                    {formatDayOfMonthTr(card.dueDay)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      <AppFooter />
      </ScrollView>

      <CardQuickViewModal
        visible={Boolean(quickViewCard)}
        card={quickViewCard}
        onClose={() => setQuickViewCardId(null)}
        onEdit={() => {
          setQuickViewCardId(null);
          setActiveScreen('cards');
        }}
        editLabel="Kartlarım'da Düzenle"
      />

      <BalanceHistoryModal
        visible={historyModalVisible}
        onClose={() => setHistoryModalVisible(false)}
      />
    </>
  );
};

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  content: {
    paddingTop: 22,
    gap: 20,
    maxWidth: 1200,
    width: '100%',
    alignSelf: 'center',
  },
  topRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
  },
  topTitleWrap: {
    flexShrink: 1,
    maxWidth: '100%',
  },
  pageTitle: {
    fontSize: 24,
    fontWeight: '800',
  },
  pageSubtitle: {
    fontSize: 13,
    marginTop: 3,
  },
  heroCard: {
    borderRadius: 26,
    borderWidth: 1,
    padding: 20,
    gap: 18,
  },
  heroHeaderBar: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  heroTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  monthHideToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  monthHideCheckbox: {
    width: 16,
    height: 16,
    borderRadius: 4,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthHideCheckMark: {
    fontSize: 11,
    fontWeight: '800',
    lineHeight: 13,
  },
  monthHideText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  heroTop: {
    gap: 16,
  },
  heroTopWide: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroLeft: {
    flex: 1,
    gap: 10,
  },
  heroBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  heroTag: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  heroTagText: {
    fontSize: 12,
    fontWeight: '700',
  },
  heroCountText: {
    fontSize: 12,
    fontWeight: '600',
  },
  heroMainAmount: {
    fontSize: 34,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  progressTrackWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    maxWidth: 420,
  },
  progressTrack: {
    flex: 1,
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  progressPctText: {
    fontSize: 12,
    fontWeight: '700',
    minWidth: 36,
  },
  heroActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  heroPrimaryBtn: {
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  heroPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  heroSecondaryBtn: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  heroSecondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  heroMetricsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderTopWidth: 1,
    paddingTop: 16,
    gap: 16,
  },
  metricBox: {
    minWidth: 150,
    flex: 1,
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  metricValue: {
    fontSize: 18,
    fontWeight: '800',
    marginTop: 4,
  },
  metricSub: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 3,
  },
  bottomColumns: {
    gap: 16,
  },
  bottomColumnsWide: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  panelCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
    gap: 16,
  },
  panelHalf: {
    flex: 1,
  },
  panelHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  panelHeaderLeft: {
    flexShrink: 1,
  },
  chartNavGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chartNavBtn: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  chartNavBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  insightsStack: {
    gap: 8,
  },
  panelTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  panelSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  linkText: {
    fontSize: 13,
    fontWeight: '700',
  },
  chartArea: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 5,
    paddingTop: 10,
  },
  chartCol: {
    minWidth: 0,
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  chartValueText: {
    fontSize: 10,
    fontWeight: '700',
  },
  barTrack: {
    width: '100%',
    maxWidth: 34,
    height: 120,
    borderRadius: 10,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderRadius: 10,
  },
  chartMonthLabel: {
    fontSize: 10,
  },
  insightBanner: {
    borderRadius: 12,
    padding: 12,
  },
  insightText: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 18,
  },
  pendingList: {
    gap: 10,
  },
  pendingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 10,
  },
  pendingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  pendingIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingEmoji: {
    fontSize: 17,
  },
  pendingInfo: {
    flex: 1,
    gap: 2,
  },
  urgentBadge: {
    alignSelf: 'flex-start',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    marginBottom: 2,
  },
  urgentBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  pendingTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  pendingMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  weekendShiftNote: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  pendingRight: {
    alignItems: 'flex-end',
    gap: 6,
  },
  pendingAmount: {
    fontSize: 14,
    fontWeight: '800',
  },
  quickPayBtn: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  quickPayText: {
    fontSize: 11,
    fontWeight: '800',
  },
  allPaidBox: {
    borderRadius: 14,
    padding: 20,
    alignItems: 'center',
    gap: 6,
  },
  allPaidEmoji: {
    fontSize: 28,
  },
  allPaidTitle: {
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
  },
  allPaidDesc: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  recentCardsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  recentCardTile: {
    flexGrow: 1,
    flexBasis: 245,
    minWidth: 220,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  recentCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  recentRankPill: {
    borderRadius: 7,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  recentRankText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
  },
  recentCardTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '800',
  },
  freshestBadge: {
    alignSelf: 'flex-start',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  freshestBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  recentCutRow: {
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  recentCutDayText: {
    fontSize: 12,
    fontWeight: '800',
  },
  recentDaysAgoPill: {
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  recentDaysAgoText: {
    fontSize: 11,
    fontWeight: '800',
  },
  recentCardMeta: {
    fontSize: 11.5,
    fontWeight: '600',
  },
});
