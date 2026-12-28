import React from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useFinance } from '../context/FinanceContext';
import { getThemeColors } from '../theme/colors';
import { formatCurrency, formatMonthLabel } from '../utils/installmentMath';
import { formatWholeTry } from '../utils/portfolioApi';
import { AnimatedNumber } from './AnimatedNumber';
import { NavIcon } from './NavIcons';

interface LiveOverallBalanceCardProps {
  variant?: 'compact' | 'full';
  onOpenHistory: () => void;
}

/**
 * Swiss editorial Genel Bilanço card — always anchored to the real current month
 * via `useFinance().liveOverallPosition`, invariant when switching months.
 * Uses `AnimatedNumber` (ola) for smooth tabular-nums transitions, 1px hairline
 * dividers instead of nested card cages, and zero decorative capsule clutter.
 */
export const LiveOverallBalanceCard: React.FC<LiveOverallBalanceCardProps> = ({
  variant = 'full',
  onOpenHistory,
}) => {
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const { themeMode, liveOverallPosition, setActiveScreen } = useFinance();
  const colors = getThemeColors(themeMode);

  const isPositive = liveOverallPosition.overallNet > 0;
  const isNegative = liveOverallPosition.overallNet < 0;
  const netColor = isPositive
    ? colors.success
    : isNegative
      ? colors.danger
      : colors.text;

  const statusLabel = isPositive
    ? 'Net artıda'
    : isNegative
      ? 'Toplam borç fazlası'
      : 'Genel durum dengede';

  const formatSignedNet = (val: number) =>
    val > 0 ? `+${formatCurrency(val)}` : formatCurrency(val);

  const refMonthShort = formatMonthLabel(liveOverallPosition.referenceMonth, true);

  return (
    <View
      style={[
        styles.sheet,
        !isWide && styles.sheetCompactPad,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
      ]}
    >
      {/* Header Row */}
      <View style={styles.headerRow}>
        <View style={styles.titleBlock}>
          <Text style={[styles.heading, { color: colors.text }]}>
            Genel Finansal Durum
          </Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            Ay seçiminden bağımsız anlık net pozisyon: portföy, mevcut nakit, bekleyen alacaklar ve
            tüm kalan borçlar.
          </Text>
        </View>

        <Pressable
          onPress={onOpenHistory}
          style={({ pressed }) => [
            styles.historyBtn,
            {
              backgroundColor: pressed ? colors.surfaceElevated : 'transparent',
              borderColor: colors.borderStrong,
            },
          ]}
        >
          <NavIcon name="history" size={15} color={colors.textSecondary} />
          <Text style={[styles.historyBtnText, { color: colors.text }]}>
            Geçmiş ve Değişimler
          </Text>
        </Pressable>
      </View>

      {/* Primary Net Figure */}
      <View style={[styles.netBand, { borderTopColor: colors.border }]}>
        <View style={styles.netLeft}>
          <AnimatedNumber
            value={liveOverallPosition.overallNet}
            formatter={formatSignedNet}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.68}
            style={[
              variant === 'compact' ? styles.netValueCompact : styles.netValueFull,
              { color: netColor },
            ]}
          />
          <Text style={[styles.netStatus, { color: netColor }]}>{statusLabel}</Text>
        </View>

        {variant === 'compact' && (
          <View style={[styles.compactTotals, !isWide && styles.compactTotalsNarrow]}>
            <Pressable
              onPress={() => setActiveScreen('incomes')}
              style={({ pressed }) => [
                styles.compactMetric,
                isWide
                  ? { borderLeftWidth: 1, borderLeftColor: colors.border, paddingLeft: 16 }
                  : styles.compactMetricNarrow,
                { opacity: pressed ? 0.72 : 1 },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.metricLabel,
                  !isWide && styles.metricLabelCompact,
                  { color: colors.textMuted },
                ]}
              >
                {isWide ? 'Artılar (Varlık ve Alacak)' : 'Artılar (Varlık & Alacak)'}
              </Text>
              <AnimatedNumber
                value={liveOverallPosition.totalAssetsAndIncome}
                formatter={(v) => `+${formatCurrency(v)}`}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
                style={[styles.metricValue, { color: colors.success }]}
              />
            </Pressable>

            <Pressable
              onPress={() => setActiveScreen('installments')}
              style={({ pressed }) => [
                styles.compactMetric,
                isWide
                  ? { borderLeftWidth: 1, borderLeftColor: colors.border, paddingLeft: 16 }
                  : styles.compactMetricNarrow,
                { opacity: pressed ? 0.72 : 1 },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.metricLabel,
                  !isWide && styles.metricLabelCompact,
                  { color: colors.textMuted },
                ]}
              >
                {isWide ? 'Eksiler (Tüm Kalan Borçlar)' : 'Eksiler (Kalan Borçlar)'}
              </Text>
              <AnimatedNumber
                value={liveOverallPosition.totalAllDebts}
                formatter={(v) => `−${formatCurrency(v)}`}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
                style={[styles.metricValue, { color: colors.danger }]}
              />
            </Pressable>
          </View>
        )}
      </View>

      {/* Full Breakdown Table (1px Swiss hairline layout, zero nested card cages) */}
      {variant === 'full' && (
        <View
          style={[
            styles.breakdownGrid,
            isWide && styles.breakdownGridWide,
            { borderTopColor: colors.border },
          ]}
        >
          {/* Assets & Pending Receivables */}
          <View
            style={[
              styles.breakdownCol,
              isWide && { borderRightWidth: 1, borderRightColor: colors.border, paddingRight: 20 },
            ]}
          >
            <View style={styles.colHeaderRow}>
              <Text style={[styles.colHeading, { color: colors.text }]}>
                Artılar (Varlık ve Alacak)
              </Text>
              <AnimatedNumber
                value={liveOverallPosition.totalAssetsAndIncome}
                formatter={(v) => `+${formatCurrency(v)}`}
                style={[styles.colTotal, { color: colors.success }]}
              />
            </View>

            <Pressable
              onPress={() => setActiveScreen('portfolio')}
              style={({ pressed }) => [
                styles.lineItem,
                {
                  borderTopColor: colors.border,
                  backgroundColor: pressed ? colors.surfaceElevated : 'transparent',
                },
              ]}
            >
              <View style={styles.lineLeft}>
                <Text style={[styles.lineLabel, { color: colors.textSecondary }]}>
                  Toplam Portföy (TEFAS + BIST)
                </Text>
                <NavIcon name="arrowRight" size={14} color={colors.textMuted} />
              </View>
              <AnimatedNumber
                value={liveOverallPosition.portfolioValue}
                formatter={(v) => `+${formatWholeTry(Math.round(v))}`}
                style={[styles.lineAmount, { color: colors.success }]}
              />
            </Pressable>

            {liveOverallPosition.currentCashBalance > 0 && (
              <View style={[styles.lineItem, { borderTopColor: colors.border }]}>
                <Text style={[styles.lineLabel, { color: colors.textSecondary }]}>
                  Mevcut Bakiye (Nakit)
                </Text>
                <AnimatedNumber
                  value={liveOverallPosition.currentCashBalance}
                  formatter={(v) => `+${formatCurrency(v)}`}
                  style={[styles.lineAmount, { color: colors.success }]}
                />
              </View>
            )}

            {liveOverallPosition.totalPendingIncome > 0 && (
              <View style={[styles.lineItem, { borderTopColor: colors.border }]}>
                <Text style={[styles.lineLabel, { color: colors.textSecondary }]}>
                  Henüz Gelmemiş Gelir ve Alacaklar
                </Text>
                <AnimatedNumber
                  value={liveOverallPosition.totalPendingIncome}
                  formatter={(v) => `+${formatCurrency(v)}`}
                  style={[styles.lineAmount, { color: colors.success }]}
                />
              </View>
            )}
          </View>

          {/* Remaining Debts */}
          <View
            style={[
              styles.breakdownCol,
              isWide && { paddingLeft: 20 },
              !isWide && { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 16 },
            ]}
          >
            <View style={styles.colHeaderRow}>
              <Text style={[styles.colHeading, { color: colors.text }]}>
                Eksiler (Tüm Kalan Borçlar)
              </Text>
              <AnimatedNumber
                value={liveOverallPosition.totalAllDebts}
                formatter={(v) => `−${formatCurrency(v)}`}
                style={[styles.colTotal, { color: colors.danger }]}
              />
            </View>

            <Pressable
              onPress={() => setActiveScreen('installments')}
              style={({ pressed }) => [
                styles.lineItem,
                {
                  borderTopColor: colors.border,
                  backgroundColor: pressed ? colors.surfaceElevated : 'transparent',
                },
              ]}
            >
              <View style={styles.lineLeft}>
                <Text style={[styles.lineLabel, { color: colors.textSecondary }]}>
                  Tüm Kalan Borçlar (Taksit, Kredi ve Tekil)
                </Text>
                <NavIcon name="arrowRight" size={14} color={colors.textMuted} />
              </View>
              <AnimatedNumber
                value={liveOverallPosition.remainingInstallmentAndLoanDebt}
                formatter={(v) => `−${formatCurrency(v)}`}
                style={[styles.lineAmount, { color: colors.danger }]}
              />
            </Pressable>

            {liveOverallPosition.unpaidNonInstallmentCurrentMonth > 0 && (
              <View style={[styles.lineItem, { borderTopColor: colors.border }]}>
                <Text style={[styles.lineLabel, { color: colors.textSecondary }]}>
                  {refMonthShort} Ödenmemiş Sabit Ödemeler
                </Text>
                <AnimatedNumber
                  value={liveOverallPosition.unpaidNonInstallmentCurrentMonth}
                  formatter={(v) => `−${formatCurrency(v)}`}
                  style={[styles.lineAmount, { color: colors.danger }]}
                />
              </View>
            )}
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  sheet: {
    width: '100%',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 22,
    paddingVertical: 20,
    gap: 16,
    overflow: 'hidden',
  },
  sheetCompactPad: {
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  titleBlock: {
    flex: 1,
    minWidth: 220,
    gap: 4,
  },
  heading: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.35,
  },
  subtitle: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  historyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  historyBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  netBand: {
    borderTopWidth: 1,
    paddingTop: 16,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: 16,
  },
  netLeft: {
    gap: 4,
    flexShrink: 1,
    maxWidth: '100%',
    minWidth: 0,
  },
  netValueCompact: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  netValueFull: {
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.9,
  },
  netStatus: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  compactTotals: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
    maxWidth: '100%',
  },
  compactTotalsNarrow: {
    width: '100%',
    gap: 12,
  },
  compactMetric: {
    gap: 3,
    minWidth: 0,
    flexShrink: 1,
  },
  compactMetricNarrow: {
    flex: 1,
    minWidth: 130,
  },
  metricLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  metricLabelCompact: {
    fontSize: 11.5,
  },
  metricValue: {
    fontSize: 17,
    fontWeight: '700',
  },
  breakdownGrid: {
    borderTopWidth: 1,
    paddingTop: 16,
    gap: 16,
  },
  breakdownGridWide: {
    flexDirection: 'row',
    gap: 0,
  },
  breakdownCol: {
    flex: 1,
    gap: 6,
  },
  colHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 8,
    paddingBottom: 6,
  },
  colHeading: {
    fontSize: 14,
    fontWeight: '700',
  },
  colTotal: {
    fontSize: 15,
    fontWeight: '700',
  },
  lineItem: {
    borderTopWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 4,
    borderRadius: 6,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  lineLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  lineLabel: {
    fontSize: 13.5,
    fontWeight: '500',
    flexShrink: 1,
  },
  lineAmount: {
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 0,
  },
});
