import React from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useFinance } from '../context/FinanceContext';
import { getThemeColors } from '../theme/colors';
import { formatCurrency, formatMonthLabel } from '../utils/installmentMath';
import { formatWholeTry } from '../utils/portfolioApi';

interface LiveOverallBalanceCardProps {
  variant?: 'compact' | 'full';
  onOpenHistory: () => void;
}

/**
 * Live Genel Bilanço card — always anchored to the real current month & all-time
 * assets/debts via `useFinance().liveOverallPosition`, completely invariant when
 * the user navigates across months.
 *
 * Assets = Portfolio (TEFAS + BIST) + Current Cash Balance (`mevcut_bakiye`)
 *        + Unreceived pending incomes/receivables (current + other months).
 */
export const LiveOverallBalanceCard: React.FC<LiveOverallBalanceCardProps> = ({
  variant = 'full',
  onOpenHistory,
}) => {
  const { width } = useWindowDimensions();
  const isWide = width >= 900;
  const { themeMode, liveOverallPosition, setActiveScreen } = useFinance();
  const colors = getThemeColors(themeMode);

  const isPositive = liveOverallPosition.overallNet > 0;
  const isNegative = liveOverallPosition.overallNet < 0;
  const netColor = isPositive
    ? colors.success
    : isNegative
      ? colors.danger
      : colors.text;
  const statusBg = isPositive
    ? colors.successSoft
    : isNegative
      ? colors.dangerSoft
      : colors.surfaceElevated;
  const statusLabel = isPositive
    ? '✨ Genel Net Artıdasın'
    : isNegative
      ? '⚠️ Toplam Borç Fazlası'
      : '⚖️ Genel Durum Dengede';

  const formattedNet = isPositive
    ? `+${formatCurrency(liveOverallPosition.overallNet)}`
    : formatCurrency(liveOverallPosition.overallNet);

  const refMonthShort = formatMonthLabel(liveOverallPosition.referenceMonth, true);

  if (variant === 'compact') {
    return (
      <View
        style={[
          styles.cardBase,
          styles.compactContent,
          { backgroundColor: colors.surface, borderColor: colors.borderStrong },
        ]}
      >
        <View style={styles.compactTopRow}>
          <View style={styles.pillRow}>
            <View style={[styles.eyebrowPill, { backgroundColor: colors.primarySoft }]}>
              <Text style={[styles.eyebrowText, { color: colors.primary }]}>
                🌐 GENEL BİLANÇO • ANLIK
              </Text>
            </View>
            <Pressable
              onPress={onOpenHistory}
              style={({ pressed }) => [
                styles.eyebrowPill,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderWidth: 1,
                  borderColor: colors.borderStrong,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <Text style={[styles.eyebrowText, { color: colors.text }]}>
                🕒 Geçmiş &amp; Değişimler
              </Text>
            </Pressable>
          </View>

          <View style={[styles.statusBadge, { backgroundColor: statusBg }]}>
            <Text style={[styles.statusText, { color: netColor }]}>{statusLabel}</Text>
          </View>
        </View>

        <View style={styles.compactMainRow}>
          <View style={styles.compactTitleWrap}>
            <Text style={[styles.compactTitle, { color: colors.text }]}>
              🏛️ Genel Finansal Durum
            </Text>
            <Text style={[styles.compactSub, { color: colors.textMuted }]}>
              Ay seçiminden bağımsız anlık son durum: Portföy + mevcut nakit + bekleyen alacaklar ve
              tüm kalan borçlar
            </Text>
          </View>
          <Text style={[styles.compactNetAmount, { color: netColor }]}>{formattedNet}</Text>
        </View>

        <View style={styles.compactSplitRow}>
          <Pressable
            onPress={() => setActiveScreen('incomes')}
            style={({ pressed }) => [
              styles.compactStatPill,
              {
                backgroundColor: colors.successSoft,
                borderColor: colors.success,
                opacity: pressed ? 0.82 : 1,
              },
            ]}
          >
            <Text style={[styles.compactStatLabel, { color: colors.success }]}>
              ➕ Artılar (Varlık + Alacak)
            </Text>
            <Text style={[styles.compactStatVal, { color: colors.success }]}>
              +{formatCurrency(liveOverallPosition.totalAssetsAndIncome)}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setActiveScreen('installments')}
            style={({ pressed }) => [
              styles.compactStatPill,
              {
                backgroundColor: colors.dangerSoft,
                borderColor: colors.danger,
                opacity: pressed ? 0.82 : 1,
              },
            ]}
          >
            <Text style={[styles.compactStatLabel, { color: colors.danger }]}>
              ➖ Eksiler (Tüm Kalan Borçlar)
            </Text>
            <Text style={[styles.compactStatVal, { color: colors.danger }]}>
              −{formatCurrency(liveOverallPosition.totalAllDebts)}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.cardBase,
        styles.fullContent,
        { backgroundColor: colors.surface, borderColor: colors.borderStrong },
      ]}
    >
      <View style={styles.fullTopRow}>
        <View style={styles.fullHeadlineBlock}>
          <View style={styles.pillRow}>
            <View style={[styles.eyebrowPill, { backgroundColor: colors.primarySoft }]}>
              <Text style={[styles.eyebrowText, { color: colors.primary }]}>
                🌐 GENEL BİLANÇO • ANLIK
              </Text>
            </View>
            <Pressable
              onPress={onOpenHistory}
              style={({ pressed }) => [
                styles.eyebrowPill,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderWidth: 1,
                  borderColor: colors.borderStrong,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <Text style={[styles.eyebrowText, { color: colors.text }]}>
                🕒 Geçmiş &amp; Değişimler
              </Text>
            </Pressable>
          </View>
          <Text style={[styles.fullTitle, { color: colors.text }]}>
            🏛️ Genel Finansal Durum (Tüm Varlıklar &amp; Borçlar)
          </Text>
          <Text style={[styles.fullSubtitle, { color: colors.textMuted }]}>
            Ay seçiminden bağımsız anlık son durum: Portföy + mevcut nakit + henüz gelmemiş
            alacakların ile tüm kalan taksit, kredi ve ödemelerinin toplam net sonucu
          </Text>
        </View>

        <View style={styles.fullNetRight}>
          <Text style={[styles.fullNetAmount, { color: netColor }]}>{formattedNet}</Text>
          <View style={[styles.statusBadge, { backgroundColor: statusBg }]}>
            <Text style={[styles.statusText, { color: netColor }]}>{statusLabel}</Text>
          </View>
        </View>
      </View>

      <View style={[styles.columns, isWide && styles.columnsWide]}>
        {/* Plus Column */}
        <View
          style={[
            styles.colCard,
            { backgroundColor: colors.successSoft, borderColor: colors.success },
          ]}
        >
          <View style={styles.colHeader}>
            <Text style={[styles.colTitle, { color: colors.success }]}>
              ➕ Artılar (Varlık + Alacak)
            </Text>
            <Text style={[styles.colTotal, { color: colors.success }]}>
              +{formatCurrency(liveOverallPosition.totalAssetsAndIncome)}
            </Text>
          </View>

          <Pressable
            onPress={() => setActiveScreen('portfolio')}
            style={({ pressed }) => [
              styles.itemRow,
              { backgroundColor: colors.surface, opacity: pressed ? 0.8 : 1 },
            ]}
          >
            <Text style={[styles.itemLabel, { color: colors.textSecondary }]}>
              📈 Toplam Portföy (TEFAS + BIST) →
            </Text>
            <Text style={[styles.itemValue, { color: colors.success }]}>
              +{formatWholeTry(liveOverallPosition.portfolioValue)}
            </Text>
          </Pressable>

          {liveOverallPosition.currentCashBalance > 0 && (
            <View style={[styles.itemRow, { backgroundColor: colors.surface }]}>
              <Text style={[styles.itemLabel, { color: colors.textSecondary }]}>
                💰 Mevcut Bakiye (Nakit)
              </Text>
              <Text style={[styles.itemValue, { color: colors.success }]}>
                +{formatCurrency(liveOverallPosition.currentCashBalance)}
              </Text>
            </View>
          )}

          {liveOverallPosition.totalPendingIncome > 0 && (
            <View style={[styles.itemRow, { backgroundColor: colors.surface }]}>
              <Text style={[styles.itemLabel, { color: colors.textSecondary }]}>
                ⏳ Henüz Gelmemiş Gelir &amp; Alacaklar
              </Text>
              <Text style={[styles.itemValue, { color: colors.success }]}>
                +{formatCurrency(liveOverallPosition.totalPendingIncome)}
              </Text>
            </View>
          )}
        </View>

        {/* Minus Column */}
        <View
          style={[
            styles.colCard,
            { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
          ]}
        >
          <View style={styles.colHeader}>
            <Text style={[styles.colTitle, { color: colors.danger }]}>
              ➖ Eksiler (Tüm Kalan Borçlar)
            </Text>
            <Text style={[styles.colTotal, { color: colors.danger }]}>
              −{formatCurrency(liveOverallPosition.totalAllDebts)}
            </Text>
          </View>

          <Pressable
            onPress={() => setActiveScreen('installments')}
            style={({ pressed }) => [
              styles.itemRow,
              { backgroundColor: colors.surface, opacity: pressed ? 0.8 : 1 },
            ]}
          >
            <Text style={[styles.itemLabel, { color: colors.textSecondary }]}>
              🧾 Tüm Kalan Borçlar (Taksit, Kredi &amp; Tekil) →
            </Text>
            <Text style={[styles.itemValue, { color: colors.danger }]}>
              −{formatCurrency(liveOverallPosition.remainingInstallmentAndLoanDebt)}
            </Text>
          </Pressable>

          {liveOverallPosition.unpaidNonInstallmentCurrentMonth > 0 && (
            <View style={[styles.itemRow, { backgroundColor: colors.surface }]}>
              <Text style={[styles.itemLabel, { color: colors.textSecondary }]}>
                🔄 {refMonthShort} Ödenmemiş Sabit Ödemeler
              </Text>
              <Text style={[styles.itemValue, { color: colors.danger }]}>
                −{formatCurrency(liveOverallPosition.unpaidNonInstallmentCurrentMonth)}
              </Text>
            </View>
          )}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  cardBase: {
    width: '100%',
    borderWidth: 1,
    borderRadius: 20,
  },
  compactContent: {
    padding: 18,
    gap: 14,
  },
  compactTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  compactMainRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  compactTitleWrap: {
    flex: 1,
    minWidth: 190,
    gap: 3,
  },
  compactTitle: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  compactSub: {
    fontSize: 12,
    lineHeight: 17,
  },
  compactNetAmount: {
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
  },
  compactSplitRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  compactStatPill: {
    flex: 1,
    minWidth: 145,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 3,
  },
  compactStatLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  compactStatVal: {
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  fullContent: {
    padding: 20,
    gap: 16,
  },
  fullTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  fullHeadlineBlock: {
    flex: 1,
    minWidth: 220,
    gap: 6,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  eyebrowPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  eyebrowText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  fullTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  fullSubtitle: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  fullNetRight: {
    alignItems: 'flex-end',
    gap: 6,
  },
  fullNetAmount: {
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.7,
    fontVariant: ['tabular-nums'],
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  columns: {
    gap: 12,
  },
  columnsWide: {
    flexDirection: 'row',
  },
  colCard: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 8,
  },
  colHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 2,
  },
  colTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  colTotal: {
    fontSize: 14,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
  },
  itemLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  itemValue: {
    fontSize: 13.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
});
