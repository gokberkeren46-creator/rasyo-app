import React, { useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFinance } from '../context/FinanceContext';
import { getAccountKindPalette, ThemeColors } from '../theme/colors';
import { PaymentItem, SubPaymentEntry } from '../types/finance';
import {
  addMonths,
  formatCurrency,
  formatMonthLabel,
  getCurrentMonthKey,
  getItemMonthSnapshot,
  getVisibleSubEntriesForMonth,
} from '../utils/installmentMath';
import { BankLogo, CardNetworkBadge, resolveCardBranding } from './BankBrandLogos';
import { MatrixCellModal } from './MatrixCellModal';

interface NextGenPaymentTableProps {
  items: PaymentItem[];
  selectedMonth: string;
  colors: ThemeColors;
  onSelectMonth: (monthKey: string) => void;
  onToggleMonthPaid: (itemId: string, monthKey: string) => Promise<void>;
  onEditItem: (item: PaymentItem) => void;
  onDeleteItem: (id: string) => Promise<void>;
  onRemoveSubEntry: (cardId: string, subEntryId: string) => Promise<void>;
  onEditSubEntry?: (item: PaymentItem, sub: SubPaymentEntry) => void;
  onOpenAddModal: () => void;
}

type TableFilterMode = 'all' | 'cards' | 'loans' | 'unpaid' | 'paid';
type TableSortBy = 'due' | 'monthAmount' | 'remainingDebt';

function formatCompactMoney(amount: number): string {
  const safe = Math.round(amount);
  return safe.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export const NextGenPaymentTable: React.FC<NextGenPaymentTableProps> = ({
  items,
  selectedMonth,
  colors,
  onSelectMonth,
  onToggleMonthPaid,
  onEditItem,
  onDeleteItem,
  onRemoveSubEntry,
  onEditSubEntry,
  onOpenAddModal,
}) => {
  const { cards } = useFinance();
  const [filterMode, setFilterMode] = useState<TableFilterMode>('all');
  const [sortBy, setSortBy] = useState<TableSortBy>('due');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [timelineOffset, setTimelineOffset] = useState(0);
  const [activeCell, setActiveCell] = useState<{
    itemId: string;
    monthKey: string;
  } | null>(null);

  const visibleItems = useMemo(() => items.filter((i) => !i.isArchived), [items]);
  const currentMonthKey = getCurrentMonthKey();
  const timelineStartMonth = addMonths(currentMonthKey, timelineOffset);

  const timelineMonths = useMemo(
    () => Array.from({ length: 8 }, (_, idx) => addMonths(timelineStartMonth, idx)),
    [timelineStartMonth]
  );

  const horizonMonths = useMemo(
    () => Array.from({ length: 6 }, (_, idx) => addMonths(selectedMonth, idx)),
    [selectedMonth]
  );

  const { timelinePoints, maxTimelineDue, debtFreeMonth } = useMemo(() => {
    const points = timelineMonths.map((monthKey) => {
      let totalDue = 0;
      let totalPaid = 0;
      let activeCount = 0;

      for (const item of visibleItems) {
        const snap = getItemMonthSnapshot(item, monthKey);
        if (snap.isActiveInTargetMonth && snap.amountInTargetMonth > 0) {
          activeCount += 1;
          totalDue += snap.amountInTargetMonth;
          if (snap.isPaidInTargetMonth) {
            totalPaid += snap.amountInTargetMonth;
          }
        }
      }

      return {
        monthKey,
        totalDue,
        totalPaid,
        remaining: Math.max(0, totalDue - totalPaid),
        activeCount,
      };
    });

    const maxDue = Math.max(1, ...points.map((p) => p.totalDue));

    let lastActive: string | null = null;
    for (let offset = 0; offset < 36; offset += 1) {
      const mKey = addMonths(selectedMonth, offset);
      let hasDebt = false;
      for (const item of visibleItems) {
        const snap = getItemMonthSnapshot(item, mKey);
        if (snap.isActiveInTargetMonth && snap.amountInTargetMonth > 0 && !snap.isPaidInTargetMonth) {
          hasDebt = true;
          break;
        }
      }
      if (hasDebt) {
        lastActive = mKey;
      }
    }

    return {
      timelinePoints: points,
      maxTimelineDue: maxDue,
      debtFreeMonth: lastActive,
    };
  }, [timelineMonths, visibleItems, selectedMonth]);

  const rowSnapshots = useMemo(() => {
    return visibleItems.map((item) => ({
      item,
      snap: getItemMonthSnapshot(item, selectedMonth),
    }));
  }, [visibleItems, selectedMonth]);

  const counts = useMemo(() => {
    let cards = 0;
    let loans = 0;
    let unpaid = 0;
    let paid = 0;

    for (const { item, snap } of rowSnapshots) {
      if (item.isLoan) loans += 1;
      else cards += 1;

      if (snap.amountInTargetMonth > 0) {
        if (snap.isPaidInTargetMonth) paid += 1;
        else unpaid += 1;
      }
    }

    return {
      all: rowSnapshots.length,
      cards,
      loans,
      unpaid,
      paid,
    };
  }, [rowSnapshots]);

  const sortedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = rowSnapshots.filter(({ item, snap }) => {
      if (filterMode === 'cards' && item.isLoan) return false;
      if (filterMode === 'loans' && !item.isLoan) return false;
      if (filterMode === 'unpaid' && !(snap.amountInTargetMonth > 0 && !snap.isPaidInTargetMonth)) {
        return false;
      }
      if (filterMode === 'paid' && !(snap.amountInTargetMonth > 0 && snap.isPaidInTargetMonth)) {
        return false;
      }

      if (q) {
        const titleMatch = item.title.toLowerCase().includes(q);
        const cardMatch = item.cardName.toLowerCase().includes(q);
        const notesMatch = item.notes?.toLowerCase().includes(q) ?? false;
        const subMatch =
          item.subEntries?.some((s) => s.title.toLowerCase().includes(q)) ?? false;
        if (!titleMatch && !cardMatch && !notesMatch && !subMatch) return false;
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'monthAmount') {
        const diff = b.snap.amountInTargetMonth - a.snap.amountInTargetMonth;
        if (diff !== 0) return diff;
        return b.snap.remainingDebt - a.snap.remainingDebt;
      }

      if (sortBy === 'remainingDebt') {
        const diff = b.snap.remainingDebt - a.snap.remainingDebt;
        if (diff !== 0) return diff;
        return a.item.dueDay - b.item.dueDay;
      }

      // Default 'due': active unpaid payments first, sorted by dueDay ascending
      const aUnpaid = a.snap.amountInTargetMonth > 0 && !a.snap.isPaidInTargetMonth ? 0 : 1;
      const bUnpaid = b.snap.amountInTargetMonth > 0 && !b.snap.isPaidInTargetMonth ? 0 : 1;
      if (aUnpaid !== bUnpaid) return aUnpaid - bUnpaid;
      if (a.item.dueDay !== b.item.dueDay) return a.item.dueDay - b.item.dueDay;
      const remDiff = b.snap.remainingDebt - a.snap.remainingDebt;
      if (remDiff !== 0) return remDiff;
      return a.item.title.localeCompare(b.item.title, 'tr');
    });
  }, [rowSnapshots, filterMode, searchQuery, sortBy]);

  const maxCellAmount = useMemo(() => {
    let maxVal = 1;
    for (const item of visibleItems) {
      for (const mKey of horizonMonths) {
        const mSnap = getItemMonthSnapshot(item, mKey);
        if (mSnap.isActiveInTargetMonth && mSnap.amountInTargetMonth > maxVal) {
          maxVal = mSnap.amountInTargetMonth;
        }
      }
    }
    return maxVal;
  }, [visibleItems, horizonMonths]);

  const footerTotals = useMemo(() => {
    let selectedTotal = 0;
    let selectedPaid = 0;
    let totalRemainingDebt = 0;
    const monthTotals: Record<string, number> = {};
    horizonMonths.forEach((m) => {
      monthTotals[m] = 0;
    });

    for (const { item, snap } of sortedRows) {
      if (snap.isActiveInTargetMonth && snap.amountInTargetMonth > 0) {
        selectedTotal += snap.amountInTargetMonth;
        if (snap.isPaidInTargetMonth) {
          selectedPaid += snap.amountInTargetMonth;
        }
      }
      totalRemainingDebt += snap.remainingDebt;

      for (const mKey of horizonMonths) {
        const mSnap = getItemMonthSnapshot(item, mKey);
        if (mSnap.isActiveInTargetMonth) {
          monthTotals[mKey] += mSnap.amountInTargetMonth;
        }
      }
    }

    return {
      selectedTotal,
      selectedPaid,
      selectedRemaining: Math.max(0, selectedTotal - selectedPaid),
      totalRemainingDebt,
      monthTotals,
    };
  }, [sortedRows, horizonMonths]);

  const activeCellItem = useMemo(() => {
    if (!activeCell) return null;
    return visibleItems.find((i) => i.id === activeCell.itemId) ?? null;
  }, [activeCell, visibleItems]);

  const filterOptions: { key: TableFilterMode; label: string }[] = [
    { key: 'all', label: `✨ Tümü (${counts.all})` },
    { key: 'cards', label: `💳 Kartlar (${counts.cards})` },
    { key: 'loans', label: `🏦 Krediler (${counts.loans})` },
    { key: 'unpaid', label: `⏳ Bekleyen (${counts.unpaid})` },
    { key: 'paid', label: `✅ Ödenen (${counts.paid})` },
  ];

  const sortOptions: { key: TableSortBy; label: string }[] = [
    { key: 'due', label: '📅 Ödeme Günü' },
    { key: 'monthAmount', label: '💰 Bu Ay Tutar' },
    { key: 'remainingDebt', label: '📉 Kalan Borç' },
  ];

  const resetFilters = () => {
    setFilterMode('all');
    setSearchQuery('');
  };

  return (
    <View style={styles.container}>
      {/* 1. Interactive 8-Month Cashflow Timeline & Debt-Free Radar */}
      <View
        style={[
          styles.timelineCard,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.timelineHeader}>
          <View style={styles.timelineHeaderLeft}>
            <Text style={[styles.timelineTitle, { color: colors.text }]}>
              📈 8 Aylık Nakit Akışı & Yük Radarı
            </Text>
            <Text style={[styles.timelineSubtitle, { color: colors.textMuted }]}>
              {formatMonthLabel(timelineMonths[0], true)} –{' '}
              {formatMonthLabel(timelineMonths[timelineMonths.length - 1], true)} • Herhangi
              bir aya dokunarak tablonun odak dönemini değiştirebilirsin
            </Text>
          </View>

          <View style={styles.timelineHeaderRight}>
            <View style={styles.timelineNavGroup}>
              <Pressable
                onPress={() => setTimelineOffset((v) => v - 4)}
                style={[
                  styles.timelineNavBtn,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={[styles.timelineNavBtnText, { color: colors.textSecondary }]}>
                  ◀ Önceki
                </Text>
              </Pressable>

              {(timelineOffset !== 0 || selectedMonth !== currentMonthKey) && (
                <Pressable
                  onPress={() => {
                    setTimelineOffset(0);
                    onSelectMonth(currentMonthKey);
                  }}
                  style={[
                    styles.timelineNavBtn,
                    {
                      backgroundColor: colors.primarySoft,
                      borderColor: colors.primary,
                    },
                  ]}
                >
                  <Text style={[styles.timelineNavBtnText, { color: colors.primary }]}>
                    📍 Bugün
                  </Text>
                </Pressable>
              )}

              <Pressable
                onPress={() => setTimelineOffset((v) => v + 4)}
                style={[
                  styles.timelineNavBtn,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={[styles.timelineNavBtnText, { color: colors.textSecondary }]}>
                  Sonraki ▶
                </Text>
              </Pressable>
            </View>

            <View
              style={[
                styles.radarPill,
                {
                  backgroundColor: debtFreeMonth ? colors.primarySoft : colors.successSoft,
                  borderColor: debtFreeMonth ? colors.primary : colors.success,
                },
              ]}
            >
              <Text
                style={[
                  styles.radarPillText,
                  { color: debtFreeMonth ? colors.primary : colors.success },
                ]}
              >
                {debtFreeMonth
                  ? `🏁 Borç Bitiş Radarı: ${formatMonthLabel(debtFreeMonth, true)}`
                  : '✨ Aktif borç yok'}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.timelineBarsRow}>
          {timelinePoints.map((pt) => {
            const isSelected = pt.monthKey === selectedMonth;
            const totalHeight = Math.round((pt.totalDue / maxTimelineDue) * 52);
            const barH = pt.totalDue > 0 ? Math.max(6, totalHeight) : 4;
            const paidRatio = pt.totalDue > 0 ? pt.totalPaid / pt.totalDue : 0;
            const paidH = Math.round(barH * paidRatio);
            const remH = Math.max(0, barH - paidH);

            return (
              <Pressable
                key={pt.monthKey}
                onPress={() => onSelectMonth(pt.monthKey)}
                style={({ pressed }) => [
                  styles.timelineBarCard,
                  {
                    backgroundColor: isSelected
                      ? colors.primarySoft
                      : colors.surfaceElevated,
                    borderColor: isSelected ? colors.primary : colors.border,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.timelineBarMonth,
                    { color: isSelected ? colors.primary : colors.textSecondary },
                  ]}
                >
                  {formatMonthLabel(pt.monthKey, true)}
                </Text>

                <View style={styles.barTrack}>
                  {pt.totalDue > 0 ? (
                    <View style={styles.stackedBarWrap}>
                      {remH > 0 && (
                        <View
                          style={[
                            styles.barSegment,
                            {
                              height: remH,
                              backgroundColor: isSelected
                                ? colors.primary
                                : colors.warning,
                            },
                          ]}
                        />
                      )}
                      {paidH > 0 && (
                        <View
                          style={[
                            styles.barSegment,
                            { height: paidH, backgroundColor: colors.success },
                          ]}
                        />
                      )}
                    </View>
                  ) : (
                    <View
                      style={[
                        styles.barEmptyStub,
                        { backgroundColor: colors.borderStrong },
                      ]}
                    />
                  )}
                </View>

                <Text
                  style={[
                    styles.timelineBarAmount,
                    { color: pt.totalDue > 0 ? colors.text : colors.textMuted },
                  ]}
                  numberOfLines={1}
                >
                  {pt.totalDue > 0 ? `${formatCompactMoney(pt.totalDue)} ₺` : '0 ₺'}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* 2. Smart Filter, Sort & Search Command Bar */}
      <View
        style={[
          styles.commandBar,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.pillsGroup}>
          {filterOptions.map((opt) => {
            const active = filterMode === opt.key;
            const kindFilterPalette =
              opt.key === 'cards'
                ? getAccountKindPalette(false, colors.mode)
                : opt.key === 'loans'
                  ? getAccountKindPalette(true, colors.mode)
                  : null;
            const activeBg = kindFilterPalette ? kindFilterPalette.badgeBg : colors.primary;
            const activeBorder = kindFilterPalette
              ? kindFilterPalette.accent
              : colors.primary;
            return (
              <Pressable
                key={opt.key}
                onPress={() => setFilterMode(opt.key)}
                style={[
                  styles.pillBtn,
                  {
                    backgroundColor: active ? activeBg : colors.surfaceElevated,
                    borderColor: active ? activeBorder : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.pillBtnText,
                    { color: active ? '#FFFFFF' : colors.textSecondary },
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.sortAndSearchRow}>
          <View style={styles.pillsGroup}>
            <Text style={[styles.sortLabel, { color: colors.textMuted }]}>Sırala:</Text>
            {sortOptions.map((opt) => {
              const active = sortBy === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => setSortBy(opt.key)}
                  style={[
                    styles.sortPill,
                    {
                      backgroundColor: active ? colors.accentSoft : colors.surfaceElevated,
                      borderColor: active ? colors.accent : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.sortPillText,
                      { color: active ? colors.accent : colors.textSecondary },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.searchCtaWrap}>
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
                placeholder="Kart, kredi veya harcama ara..."
                placeholderTextColor={colors.textMuted}
                style={[styles.searchInput, { color: colors.text }]}
              />
              {searchQuery.length > 0 && (
                <Pressable onPress={() => setSearchQuery('')}>
                  <Text style={[styles.clearText, { color: colors.textMuted }]}>✕</Text>
                </Pressable>
              )}
            </View>

            <Pressable
              onPress={onOpenAddModal}
              style={({ pressed }) => [
                styles.quickAddBtn,
                { backgroundColor: colors.primary, opacity: pressed ? 0.88 : 1 },
              ]}
            >
              <Text style={styles.quickAddText}>➕ Yeni Ekle</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* 3. Next-Gen Interactive Ledger Rows + 6-Month Heatmap Mini-Cells */}
      {visibleItems.length === 0 ? (
        <View
          style={[
            styles.emptyCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={styles.emptyEmoji}>✨</Text>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            Henüz kayıtlı taksit veya ödeme bulunmuyor
          </Text>
          <Text style={[styles.emptyDesc, { color: colors.textMuted }]}>
            İlk ödemeni veya taksitini ekleyerek Yeni Nesil akıllı ödeme tablonu ve
            8 aylık nakit akışı radarını anında kullanmaya başlayabilirsin.
          </Text>
          <Pressable
            onPress={onOpenAddModal}
            style={[styles.emptyCtaBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={styles.emptyCtaText}>+ İlk Ödemeyi / Taksiti Ekle</Text>
          </Pressable>
        </View>
      ) : sortedRows.length === 0 ? (
        <View
          style={[
            styles.emptyCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={styles.emptyEmoji}>🔎</Text>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            Arama veya filtreye uygun ödeme bulunamadı
          </Text>
          <Pressable
            onPress={resetFilters}
            style={[styles.emptyCtaBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={styles.emptyCtaText}>Filtreleri Temizle</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.rowsList}>
          {sortedRows.map(({ item, snap }) => {
            const isLoan = Boolean(item.isLoan);
            const isPaidSelected =
              snap.amountInTargetMonth > 0 && snap.isPaidInTargetMonth;
            const isExpanded = expandedItemId === item.id;
            const isConfirmingDelete = confirmDeleteId === item.id;
            const kindPalette = getAccountKindPalette(isLoan, colors.mode);

            const stripeColor = isPaidSelected
              ? colors.success
              : kindPalette.accent;

            const branding = resolveCardBranding(item.cardName || item.title, cards);

            const dateLine = isLoan
              ? `📅 ${item.dueNote || `Ödeme Günü: Ayın ${item.dueDay}'i`}`
              : `🧾 Kesim: ${item.statementDay ?? '-'} • Son Ödeme: ${item.dueDay}. gün`;

            const progressPct = Math.min(100, Math.max(0, Math.round(snap.progressPercent)));

            return (
              <View
                key={item.id}
                style={[
                  styles.ledgerRowCard,
                  {
                    backgroundColor: kindPalette.cardBg,
                    borderColor: isPaidSelected ? colors.success : kindPalette.cardBorder,
                    borderLeftColor: stripeColor,
                  },
                ]}
              >
                {/* Main Info + Actions Row */}
                <View style={styles.ledgerMainRow}>
                  {/* Identity Block */}
                  <View style={styles.identityBlock}>
                    <View style={styles.identityTitleRow}>
                      <BankLogo
                        bankKey={branding.bankKey}
                        customLogoDomain={branding.customLogoDomain}
                        size={30}
                      />
                      <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={1}>
                        {item.title}
                      </Text>
                      {!isLoan && branding.cardNetwork ? (
                        <CardNetworkBadge
                          network={branding.cardNetwork}
                          variant={colors.mode}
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
                          {kindPalette.shortLabel}
                        </Text>
                      </View>
                    </View>

                    <Text style={[styles.rowDateMeta, { color: colors.textMuted }]}>
                      {dateLine}
                    </Text>
                  </View>

                  {/* Selected Month Quick Action Block */}
                  <View style={styles.monthActionBlock}>
                    <Pressable
                      onPress={() =>
                        setActiveCell({ itemId: item.id, monthKey: selectedMonth })
                      }
                      style={({ pressed }) => [
                        styles.selectedAmountPill,
                        {
                          backgroundColor: colors.surfaceElevated,
                          borderColor: colors.borderStrong,
                          opacity: pressed ? 0.85 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.selectedMonthTiny, { color: colors.textMuted }]}>
                        {formatMonthLabel(selectedMonth, true)} • Düzenle
                      </Text>
                      <Text style={[styles.selectedAmountVal, { color: colors.text }]}>
                        {formatCurrency(snap.amountInTargetMonth)}
                      </Text>
                    </Pressable>

                    {snap.amountInTargetMonth > 0 && (
                      <Pressable
                        onPress={() => void onToggleMonthPaid(item.id, selectedMonth)}
                        style={({ pressed }) => [
                          styles.payBtn,
                          {
                            backgroundColor: isPaidSelected
                              ? colors.success
                              : colors.successSoft,
                            borderColor: colors.success,
                            opacity: pressed ? 0.85 : 1,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.payBtnText,
                            { color: isPaidSelected ? '#FFFFFF' : colors.success },
                          ]}
                        >
                          {isPaidSelected ? '✅ Ödendi' : '✓ Öde'}
                        </Text>
                      </Pressable>
                    )}
                  </View>

                  {/* Remaining Debt & Progress Block */}
                  <View style={styles.debtProgressBlock}>
                    <View style={styles.debtHeaderLine}>
                      <Text style={[styles.debtLabel, { color: colors.textMuted }]}>
                        Kalan Borç
                      </Text>
                      <Text style={[styles.debtAmount, { color: colors.accent }]}>
                        {formatCurrency(snap.remainingDebt)}
                      </Text>
                    </View>

                    <View style={[styles.progressTrack, { backgroundColor: colors.surfaceMuted }]}>
                      <View
                        style={[
                          styles.progressFill,
                          {
                            width: `${progressPct}%`,
                            backgroundColor: isPaidSelected
                              ? colors.success
                              : colors.primary,
                          },
                        ]}
                      />
                    </View>

                    <Text style={[styles.progressLabel, { color: colors.textMuted }]}>
                      {item.type === 'installment' && snap.installmentIndex > 0
                        ? `${snap.installmentIndex}/${item.totalInstallments} Taksit (%${progressPct})`
                        : `%${progressPct} tamamlandı`}
                    </Text>
                  </View>

                  {/* Expand Drawer Button */}
                  <Pressable
                    onPress={() =>
                      setExpandedItemId((prev) => (prev === item.id ? null : item.id))
                    }
                    accessibilityLabel={`${item.title} detayları`}
                    style={[
                      styles.expandBtn,
                      {
                        backgroundColor: isExpanded
                          ? colors.primarySoft
                          : colors.surfaceElevated,
                        borderColor: isExpanded ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.expandBtnText,
                        { color: isExpanded ? colors.primary : colors.textSecondary },
                      ]}
                    >
                      {isExpanded ? '▴' : '▾'}
                    </Text>
                  </Pressable>
                </View>

                {/* 6-Month Interactive Heatmap Strip */}
                <View style={styles.heatGrid}>
                  {horizonMonths.map((mKey) => {
                    const mSnap = getItemMonthSnapshot(item, mKey);
                    const amt = mSnap.isActiveInTargetMonth
                      ? mSnap.amountInTargetMonth
                      : 0;
                    const mPaid = amt > 0 && mSnap.isPaidInTargetMonth;
                    const isFocused = mKey === selectedMonth;

                    const ratio = amt > 0 ? amt / maxCellAmount : 0;
                    const alpha = (0.12 + ratio * 0.22).toFixed(2);
                    const cellBg = mPaid
                      ? colors.successSoft
                      : amt > 0
                        ? isLoan
                          ? `rgba(162, 28, 175, ${alpha})`
                          : `rgba(14, 116, 144, ${alpha})`
                        : colors.surfaceMuted;

                    const cellBorder = isFocused
                      ? colors.primary
                      : mPaid
                        ? colors.success
                        : amt > 0
                          ? colors.borderStrong
                          : colors.border;

                    return (
                      <Pressable
                        key={mKey}
                        onPress={() =>
                          setActiveCell({ itemId: item.id, monthKey: mKey })
                        }
                        style={({ pressed }) => [
                          styles.heatCell,
                          {
                            backgroundColor: cellBg,
                            borderColor: cellBorder,
                            borderWidth: isFocused ? 1.5 : 1,
                            opacity: pressed ? 0.8 : 1,
                          },
                        ]}
                      >
                        <View style={styles.heatCellTop}>
                          <Text
                            style={[
                              styles.heatCellMonth,
                              {
                                color: isFocused
                                  ? colors.primary
                                  : colors.textSecondary,
                              },
                            ]}
                          >
                            {formatMonthLabel(mKey, true)}
                          </Text>
                          {mPaid && (
                            <Text
                              style={[styles.heatPaidCheck, { color: colors.success }]}
                            >
                              ✓
                            </Text>
                          )}
                        </View>

                        <Text
                          style={[
                            styles.heatCellAmount,
                            {
                              color: mPaid
                                ? colors.success
                                : amt > 0
                                  ? colors.text
                                  : colors.textMuted,
                            },
                          ]}
                          numberOfLines={1}
                        >
                          {amt > 0 ? `${formatCompactMoney(amt)} ₺` : '+ Ekle'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {/* Expandable Inline Drawer */}
                {isExpanded && (() => {
                  const visibleSubEntries = getVisibleSubEntriesForMonth(item, selectedMonth);
                  return (
                  <View
                    style={[
                      styles.drawerBox,
                      {
                        backgroundColor: colors.surfaceElevated,
                        borderTopColor: colors.border,
                      },
                    ]}
                  >
                    {visibleSubEntries.length > 0 && (
                      <View style={styles.subEntriesWrap}>
                        <Text
                          style={[styles.drawerSectionTitle, { color: colors.textSecondary }]}
                        >
                          Alt Harcama / Taksit Kalemleri
                        </Text>
                        {visibleSubEntries.map((sub) => (
                          <View
                            key={sub.id}
                            style={[
                              styles.subEntryRow,
                              {
                                backgroundColor: colors.surface,
                                borderColor: colors.border,
                              },
                            ]}
                          >
                            <Pressable
                              onPress={() => onEditSubEntry?.(item, sub)}
                              disabled={!onEditSubEntry}
                              style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.72 }]}
                            >
                              <Text
                                style={[styles.subEntryText, { color: colors.text }]}
                                numberOfLines={1}
                              >
                                🏷️ {sub.title} • {formatCurrency(sub.monthlyAmount)} ×{' '}
                                {sub.totalInstallments} Ay
                              </Text>
                            </Pressable>
                            {onEditSubEntry && (
                              <Pressable
                                onPress={() => onEditSubEntry(item, sub)}
                                accessibilityLabel={`${sub.title} düzenle`}
                                style={[
                                  styles.subRemoveBtn,
                                  { backgroundColor: colors.primarySoft },
                                ]}
                              >
                                <Text
                                  style={[styles.subRemoveText, { color: colors.primary }]}
                                >
                                  ✏️
                                </Text>
                              </Pressable>
                            )}
                            <Pressable
                              onPress={() => void onRemoveSubEntry(item.id, sub.id)}
                              accessibilityLabel={`${sub.title} kaldır`}
                              style={[
                                styles.subRemoveBtn,
                                { backgroundColor: colors.dangerSoft },
                              ]}
                            >
                              <Text
                                style={[styles.subRemoveText, { color: colors.danger }]}
                              >
                                🗑️
                              </Text>
                            </Pressable>
                          </View>
                        ))}
                      </View>
                    )}

                    {item.notes ? (
                      <Text style={[styles.drawerNotes, { color: colors.textMuted }]}>
                        📝 {item.notes}
                      </Text>
                    ) : null}

                    <View style={styles.drawerActionsRow}>
                      <Pressable
                        onPress={() =>
                          setActiveCell({ itemId: item.id, monthKey: selectedMonth })
                        }
                        style={[
                          styles.drawerBtn,
                          { backgroundColor: colors.primarySoft, borderColor: 'transparent' },
                        ]}
                      >
                        <Text style={[styles.drawerBtnText, { color: colors.primary }]}>
                          + Borç / Taksit Ekle
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() => onEditItem(item)}
                        style={[
                          styles.drawerBtn,
                          {
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                          },
                        ]}
                      >
                        <Text style={[styles.drawerBtnText, { color: colors.textSecondary }]}>
                          ✏️ Kartı Düzenle
                        </Text>
                      </Pressable>

                      {isConfirmingDelete ? (
                        <View style={styles.confirmRow}>
                          <Pressable
                            onPress={() => {
                              setConfirmDeleteId(null);
                              void onDeleteItem(item.id);
                            }}
                            style={[
                              styles.drawerBtn,
                              { backgroundColor: colors.danger, borderColor: colors.danger },
                            ]}
                          >
                            <Text style={[styles.drawerBtnText, { color: '#FFFFFF' }]}>
                              Sil Onayla
                            </Text>
                          </Pressable>

                          <Pressable
                            onPress={() => setConfirmDeleteId(null)}
                            style={[
                              styles.drawerBtn,
                              { backgroundColor: colors.surface, borderColor: colors.border },
                            ]}
                          >
                            <Text style={[styles.drawerBtnText, { color: colors.textMuted }]}>
                              İptal
                            </Text>
                          </Pressable>
                        </View>
                      ) : (
                        <Pressable
                          onPress={() => setConfirmDeleteId(item.id)}
                          style={[
                            styles.drawerBtn,
                            { backgroundColor: colors.dangerSoft, borderColor: 'transparent' },
                          ]}
                        >
                          <Text style={[styles.drawerBtnText, { color: colors.danger }]}>
                            🗑️ Sil
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                  );
                })()}
              </View>
            );
          })}
        </View>
      )}

      {/* 4. Grand Total Summary Footer */}
      {sortedRows.length > 0 && (
        <View
          style={[
            styles.footerCard,
            { backgroundColor: colors.surface, borderColor: colors.borderStrong },
          ]}
        >
          <View style={styles.footerTopRow}>
            <View>
              <Text style={[styles.footerTitle, { color: colors.text }]}>
                🧮 GENEL TOPLAM ({sortedRows.length} kayıt)
              </Text>
              <Text style={[styles.footerSub, { color: colors.textMuted }]}>
                {formatMonthLabel(selectedMonth)} — Ödenen:{' '}
                <Text style={[styles.boldText, { color: colors.success }]}>
                  {formatCurrency(footerTotals.selectedPaid)}
                </Text>{' '}
                • Kalan:{' '}
                <Text style={[styles.boldText, { color: colors.warning }]}>
                  {formatCurrency(footerTotals.selectedRemaining)}
                </Text>
              </Text>
            </View>

            <View style={styles.footerGrandAmounts}>
              <View style={styles.footerMetric}>
                <Text style={[styles.footerMetricLabel, { color: colors.textMuted }]}>
                  🧾 Seçili Ay Toplamı
                </Text>
                <Text style={[styles.footerMetricVal, { color: colors.primary }]}>
                  {formatCurrency(footerTotals.selectedTotal)}
                </Text>
              </View>

              <View style={styles.footerMetric}>
                <Text style={[styles.footerMetricLabel, { color: colors.textMuted }]}>
                  📉 Toplam Kalan Borç
                </Text>
                <Text style={[styles.footerMetricVal, { color: colors.accent }]}>
                  {formatCurrency(footerTotals.totalRemainingDebt)}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.footerColsRow}>
            {horizonMonths.map((mKey) => (
              <View
                key={mKey}
                style={[
                  styles.footerColChip,
                  {
                    backgroundColor:
                      mKey === selectedMonth
                        ? colors.primarySoft
                        : colors.surfaceElevated,
                    borderColor:
                      mKey === selectedMonth ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.footerColMonth,
                    { color: mKey === selectedMonth ? colors.primary : colors.textMuted },
                  ]}
                >
                  {formatMonthLabel(mKey, true)}
                </Text>
                <Text style={[styles.footerColVal, { color: colors.text }]}>
                  {formatCompactMoney(footerTotals.monthTotals[mKey] ?? 0)} ₺
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* 5. Shared Matrix Cell Modal */}
      <MatrixCellModal
        visible={Boolean(activeCellItem && activeCell)}
        item={activeCellItem}
        monthKey={activeCell?.monthKey ?? null}
        onClose={() => setActiveCell(null)}
        onEditCard={onEditItem}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  timelineCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 14,
  },
  timelineHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  timelineHeaderLeft: {
    flexShrink: 1,
    minWidth: 200,
  },
  timelineHeaderRight: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  timelineNavGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  timelineNavBtn: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  timelineNavBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  timelineTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  timelineSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  radarPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  radarPillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  timelineBarsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  timelineBarCard: {
    flexGrow: 1,
    flexBasis: 92,
    minWidth: 84,
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    alignItems: 'center',
    gap: 6,
  },
  timelineBarMonth: {
    fontSize: 11,
    fontWeight: '800',
  },
  barTrack: {
    height: 54,
    width: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  stackedBarWrap: {
    width: 24,
    borderRadius: 6,
    overflow: 'hidden',
  },
  barSegment: {
    width: '100%',
  },
  barEmptyStub: {
    width: 24,
    height: 4,
    borderRadius: 2,
  },
  timelineBarAmount: {
    fontSize: 11,
    fontWeight: '800',
  },
  commandBar: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  pillsGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 7,
  },
  pillBtn: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  pillBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sortAndSearchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  sortLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  sortPill: {
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  sortPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  searchCtaWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexGrow: 1,
    minWidth: 220,
    justifyContent: 'flex-end',
  },
  searchBox: {
    flex: 1,
    minWidth: 160,
    maxWidth: 320,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 6,
  },
  searchIcon: {
    fontSize: 13,
  },
  searchInput: {
    flex: 1,
    fontSize: 12,
    paddingVertical: 2,
  },
  clearText: {
    fontSize: 13,
    paddingHorizontal: 4,
  },
  quickAddBtn: {
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  quickAddText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  emptyCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 30,
    alignItems: 'center',
    gap: 10,
  },
  emptyEmoji: {
    fontSize: 32,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptyDesc: {
    fontSize: 13,
    textAlign: 'center',
    maxWidth: 480,
    lineHeight: 19,
  },
  emptyCtaBtn: {
    marginTop: 4,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  emptyCtaText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  rowsList: {
    gap: 12,
  },
  ledgerRowCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderLeftWidth: 5,
    padding: 14,
    gap: 12,
  },
  ledgerMainRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  identityBlock: {
    flex: 1,
    minWidth: 190,
    gap: 4,
  },
  identityTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  rowEmoji: {
    fontSize: 18,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '800',
    flexShrink: 1,
  },
  kindBadge: {
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  kindBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  rowDateMeta: {
    fontSize: 12,
    fontWeight: '600',
  },
  monthActionBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  selectedAmountPill: {
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 1,
  },
  selectedMonthTiny: {
    fontSize: 10,
    fontWeight: '700',
  },
  selectedAmountVal: {
    fontSize: 14,
    fontWeight: '800',
  },
  payBtn: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  payBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  debtProgressBlock: {
    minWidth: 155,
    gap: 4,
  },
  debtHeaderLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  debtLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  debtAmount: {
    fontSize: 13,
    fontWeight: '800',
  },
  progressTrack: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
    width: '100%',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  progressLabel: {
    fontSize: 10,
    fontWeight: '600',
  },
  expandBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandBtnText: {
    fontSize: 14,
    fontWeight: '800',
  },
  heatGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  heatCell: {
    flexGrow: 1,
    flexBasis: 96,
    minWidth: 88,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 3,
  },
  heatCellTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heatCellMonth: {
    fontSize: 10,
    fontWeight: '700',
  },
  heatPaidCheck: {
    fontSize: 11,
    fontWeight: '900',
  },
  heatCellAmount: {
    fontSize: 13,
    fontWeight: '800',
  },
  drawerBox: {
    borderTopWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  subEntriesWrap: {
    gap: 6,
  },
  drawerSectionTitle: {
    fontSize: 11,
    fontWeight: '800',
  },
  subEntryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 8,
  },
  subEntryText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  subRemoveBtn: {
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  subRemoveText: {
    fontSize: 12,
  },
  drawerNotes: {
    fontSize: 12,
  },
  drawerActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  drawerBtn: {
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  drawerBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  confirmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  footerCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  footerTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  footerTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  footerSub: {
    fontSize: 12,
    marginTop: 2,
  },
  boldText: {
    fontWeight: '800',
  },
  footerGrandAmounts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
  },
  footerMetric: {
    gap: 2,
  },
  footerMetricLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  footerMetricVal: {
    fontSize: 16,
    fontWeight: '800',
  },
  footerColsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  footerColChip: {
    flexGrow: 1,
    flexBasis: 96,
    minWidth: 88,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 2,
  },
  footerColMonth: {
    fontSize: 10,
    fontWeight: '700',
  },
  footerColVal: {
    fontSize: 13,
    fontWeight: '800',
  },
});
