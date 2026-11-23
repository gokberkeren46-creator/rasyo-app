import React, { ComponentRef, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { getAccountKindPalette, ThemeColors } from '../theme/colors';
import { PaymentItem } from '../types/finance';
import {
  addMonths,
  formatCurrency,
  formatMonthLabel,
  getItemMonthSnapshot,
} from '../utils/installmentMath';
import { MatrixCellModal } from './MatrixCellModal';

interface SheetsMatrixTableProps {
  items: PaymentItem[];
  selectedMonth: string;
  colors: ThemeColors;
  onSelectMonth: (monthKey: string) => void;
  onToggleMonthPaid: (itemId: string, monthKey: string) => Promise<void>;
  onEditItem: (item: PaymentItem) => void;
  onDeleteItem: (id: string) => Promise<void>;
  onOpenAddModal: () => void;
}

type ColumnFilter = 'all' | 'cards' | 'loans' | 'active';

const ROW_HEIGHTS = {
  header: 74,
  due: 46,
  body: 54,
  footer: 52,
};

function formatCompactMoney(amount: number): string {
  const safe = Math.round(amount);
  return safe.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export const SheetsMatrixTable: React.FC<SheetsMatrixTableProps> = ({
  items,
  selectedMonth,
  colors,
  onSelectMonth,
  onToggleMonthPaid,
  onEditItem,
  onDeleteItem,
  onOpenAddModal,
}) => {
  const { width } = useWindowDimensions();
  const isWide = width >= 900;

  const [columnFilter, setColumnFilter] = useState<ColumnFilter>('all');
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [fitToScreen, setFitToScreen] = useState<boolean>(isWide);
  const [extraMonthsCount, setExtraMonthsCount] = useState(0);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [activeCell, setActiveCell] = useState<{
    itemId: string;
    monthKey: string;
  } | null>(null);

  const horizontalScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollOffsetRef = useRef(0);

  const visibleItems = useMemo(() => items.filter((i) => !i.isArchived), [items]);

  const columnRemainingMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of visibleItems) {
      const snap = getItemMonthSnapshot(item, selectedMonth);
      map.set(item.id, snap.remainingDebt);
    }
    return map;
  }, [visibleItems, selectedMonth]);

  const counts = useMemo(() => {
    let cards = 0;
    let loans = 0;
    let active = 0;
    for (const item of visibleItems) {
      if (item.isLoan) loans += 1;
      else cards += 1;
      if ((columnRemainingMap.get(item.id) ?? 0) > 0) active += 1;
    }
    return { all: visibleItems.length, cards, loans, active };
  }, [visibleItems, columnRemainingMap]);

  const sortedVisibleItems = useMemo(() => {
    return [...visibleItems].sort((a, b) => {
      const dueDiff = a.dueDay - b.dueDay;
      if (dueDiff !== 0) return dueDiff;
      return a.title.localeCompare(b.title, 'tr');
    });
  }, [visibleItems]);

  const filteredItems = useMemo(() => {
    return sortedVisibleItems.filter((item) => {
      if (selectedCardIds.length > 0 && !selectedCardIds.includes(item.id)) {
        return false;
      }
      if (columnFilter === 'cards') return !item.isLoan;
      if (columnFilter === 'loans') return Boolean(item.isLoan);
      if (columnFilter === 'active') return (columnRemainingMap.get(item.id) ?? 0) > 0;
      return true;
    });
  }, [sortedVisibleItems, selectedCardIds, columnFilter, columnRemainingMap]);

  const matrixMonths = useMemo(() => {
    const monthSet = new Set<string>();
    const totalBaseMonths = 10 + extraMonthsCount;
    for (let i = 0; i < totalBaseMonths; i += 1) {
      monthSet.add(addMonths('2026-11', i));
    }

    for (const item of visibleItems) {
      if (item.monthlyAmounts) {
        Object.keys(item.monthlyAmounts).forEach((m) => {
          if ((item.monthlyAmounts?.[m] ?? 0) > 0) {
            monthSet.add(m);
          }
        });
      } else if (item.type === 'installment') {
        const count = Math.min(36, Math.max(1, item.totalInstallments));
        for (let i = 0; i < count; i += 1) {
          monthSet.add(addMonths(item.startMonth, i));
        }
      } else if (item.type === 'one_time') {
        monthSet.add(item.startMonth);
      }
    }

    return Array.from(monthSet).sort();
  }, [visibleItems, extraMonthsCount]);

  const overallPortfolioDebt = useMemo(() => {
    let sum = 0;
    columnRemainingMap.forEach((val) => {
      sum += val;
    });
    return sum;
  }, [columnRemainingMap]);

  const filteredRemainingDebt = useMemo(() => {
    return filteredItems.reduce(
      (sum, item) => sum + (columnRemainingMap.get(item.id) ?? 0),
      0
    );
  }, [filteredItems, columnRemainingMap]);

  const activeCellItem = useMemo(() => {
    if (!activeCell) return null;
    return visibleItems.find((i) => i.id === activeCell.itemId) ?? null;
  }, [activeCell, visibleItems]);

  const cardPalette = getAccountKindPalette(false, colors.mode);
  const loanPalette = getAccountKindPalette(true, colors.mode);

  const filterOptions: { key: ColumnFilter; label: string }[] = [
    { key: 'all', label: `Tümü (${counts.all})` },
    { key: 'cards', label: `💳 Kartlar (${counts.cards})` },
    { key: 'loans', label: `🏦 Krediler (${counts.loans})` },
    { key: 'active', label: `🔥 Aktif Borçlular (${counts.active})` },
  ];

  const isAutoFit = isWide && fitToScreen;

  const toggleCardSelection = (id: string) => {
    setSelectedCardIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const scrollByStep = (delta: number) => {
    const nextX = Math.max(0, scrollOffsetRef.current + delta);
    scrollOffsetRef.current = nextX;
    horizontalScrollRef.current?.scrollTo({ x: nextX, animated: true });
  };

  const renderColumnsGrid = () => (
    <View style={isAutoFit ? styles.autoFitGrid : undefined}>
      {/* Header Row */}
      <View
        style={[
          styles.row,
          {
            height: ROW_HEIGHTS.header,
            borderBottomColor: colors.borderStrong,
          },
        ]}
      >
        {filteredItems.map((item) => {
          const isLoan = Boolean(item.isLoan);
          const palette = isLoan ? loanPalette : cardPalette;
          const headerText = item.statementDay
            ? `${item.title} (${item.statementDay})`
            : item.title;
          const isConfirming = confirmDeleteId === item.id;

          return (
            <View
              key={item.id}
              style={[
                isAutoFit ? styles.dataCellFit : styles.dataCell,
                {
                  height: ROW_HEIGHTS.header,
                  backgroundColor: palette.headerBg,
                  borderTopWidth: 4,
                  borderTopColor: palette.accent,
                  borderRightColor: colors.border,
                },
              ]}
            >
              <Pressable
                onPress={() => onEditItem(item)}
                style={styles.headerPressArea}
              >
                <Text
                  style={[
                    isAutoFit ? styles.headerTitleFit : styles.headerTitle,
                    { color: palette.headerText },
                  ]}
                  numberOfLines={2}
                >
                  {headerText}
                </Text>
              </Pressable>

              <View style={styles.headerMetaRow}>
                <View
                  style={[
                    styles.kindBadge,
                    {
                      backgroundColor: palette.badgeBg,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.kindBadgeText,
                      { color: palette.badgeText },
                    ]}
                  >
                    {isLoan ? '🏦 KRD' : `💳 K:${item.statementDay ?? '-'}`}
                  </Text>
                </View>

                {isConfirming ? (
                  <Pressable
                    onPress={() => {
                      setConfirmDeleteId(null);
                      void onDeleteItem(item.id);
                    }}
                    style={[styles.headerDeleteConfirm, { backgroundColor: colors.danger }]}
                  >
                    <Text style={styles.headerDeleteConfirmText}>Sil?</Text>
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={() => setConfirmDeleteId(item.id)}
                    accessibilityLabel={`${item.title} sil`}
                    style={[
                      styles.headerDeleteIcon,
                      {
                        backgroundColor: isLoan
                          ? 'rgba(239, 68, 68, 0.22)'
                          : colors.dangerSoft,
                      },
                    ]}
                  >
                    <Text style={styles.headerDeleteEmoji}>🗑️</Text>
                  </Pressable>
                )}
              </View>
            </View>
          );
        })}

        <View
          style={[
            isAutoFit ? styles.totalColCellFit : styles.totalColCell,
            {
              height: ROW_HEIGHTS.header,
              backgroundColor: colors.primarySoft,
            },
          ]}
        >
          <Text
            style={[
              isAutoFit ? styles.headerTitleFit : styles.headerTitle,
              { color: colors.primary },
            ]}
          >
            TOPLAM
          </Text>
        </View>
      </View>

      {/* Row 2: Due Day Row */}
      <View
        style={[
          styles.row,
          {
            height: ROW_HEIGHTS.due,
            borderBottomColor: colors.borderStrong,
            backgroundColor: colors.surfaceMuted,
          },
        ]}
      >
        {filteredItems.map((item) => {
          const palette = item.isLoan ? loanPalette : cardPalette;
          return (
            <View
              key={item.id}
              style={[
                isAutoFit ? styles.dataCellFit : styles.dataCell,
                {
                  height: ROW_HEIGHTS.due,
                  borderRightColor: colors.border,
                  backgroundColor: palette.columnTint,
                },
              ]}
            >
              <Text
                style={[
                  isAutoFit ? styles.dueCellTextFit : styles.dueCellText,
                  { color: colors.textSecondary },
                ]}
                numberOfLines={2}
              >
                {isAutoFit ? `${item.dueDay}. gün` : item.dueNote || `Ayın ${item.dueDay}'i`}
              </Text>
            </View>
          );
        })}

        <View
          style={[
            isAutoFit ? styles.totalColCellFit : styles.totalColCell,
            { height: ROW_HEIGHTS.due },
          ]}
        >
          <Text
            style={[
              isAutoFit ? styles.dueLabelFit : styles.dueLabel,
              { color: colors.accent },
            ]}
          >
            {isAutoFit
              ? `${formatCompactMoney(filteredRemainingDebt)} ₺`
              : formatCurrency(filteredRemainingDebt)}
          </Text>
        </View>
      </View>

      {/* Month Rows */}
      {matrixMonths.map((monthKey) => {
        const isSelectedRow = monthKey === selectedMonth;
        let rowTotal = 0;
        let rowRemaining = 0;

        const cells = filteredItems.map((item) => {
          const snap = getItemMonthSnapshot(item, monthKey);
          const amt = snap.isActiveInTargetMonth ? snap.amountInTargetMonth : 0;
          rowTotal += amt;
          if (!snap.isPaidInTargetMonth) {
            rowRemaining += amt;
          }
          return { item, snap, amt };
        });

        return (
          <View
            key={monthKey}
            style={[
              styles.row,
              {
                height: ROW_HEIGHTS.body,
                borderBottomColor: colors.border,
                backgroundColor: isSelectedRow ? colors.primarySoft : 'transparent',
              },
            ]}
          >
            {cells.map(({ item, snap, amt }) => {
              const hasAmount = amt > 0;
              const isPaid = hasAmount && snap.isPaidInTargetMonth;
              const palette = item.isLoan ? loanPalette : cardPalette;
              const cellBg = isPaid ? colors.successSoft : palette.columnTint;

              if (!hasAmount) {
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => setActiveCell({ itemId: item.id, monthKey })}
                    accessibilityLabel={`${item.title} ${formatMonthLabel(monthKey)} ekle`}
                    style={({ pressed }) => [
                      isAutoFit ? styles.dataCellFit : styles.dataCell,
                      {
                        height: ROW_HEIGHTS.body,
                        borderRightColor: colors.border,
                        backgroundColor: pressed ? colors.primarySoft : cellBg,
                      },
                    ]}
                  >
                    <View
                      style={[
                        isAutoFit ? styles.emptyAddPillFit : styles.emptyAddPill,
                        { borderColor: colors.borderStrong },
                      ]}
                    >
                      <Text
                        style={[
                          isAutoFit ? styles.emptyAddTextFit : styles.emptyAddText,
                          { color: colors.textMuted },
                        ]}
                      >
                        {isAutoFit ? '+' : '+ Ekle'}
                      </Text>
                    </View>
                  </Pressable>
                );
              }

              return (
                <View
                  key={item.id}
                  style={[
                    isAutoFit ? styles.dataCellFilledFit : styles.dataCellFilled,
                    {
                      height: ROW_HEIGHTS.body,
                      borderRightColor: colors.border,
                      backgroundColor: cellBg,
                    },
                  ]}
                >
                  <Pressable
                    onPress={() => setActiveCell({ itemId: item.id, monthKey })}
                    style={({ pressed }) => [
                      styles.cellAmountBtn,
                      { opacity: pressed ? 0.72 : 1 },
                    ]}
                  >
                    <Text
                      style={[
                        isAutoFit ? styles.amountCellTextFit : styles.amountCellText,
                        {
                          color: isPaid ? colors.success : colors.text,
                          textDecorationLine: isPaid ? 'line-through' : 'none',
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {isAutoFit ? formatCompactMoney(amt) : formatCurrency(amt)}
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => void onToggleMonthPaid(item.id, monthKey)}
                    accessibilityLabel={`${item.title} ${formatMonthLabel(monthKey)} ödendi`}
                    style={({ pressed }) => [
                      isAutoFit ? styles.cellPaidBtnFit : styles.cellPaidBtn,
                      {
                        backgroundColor: isPaid ? colors.success : colors.surfaceElevated,
                        borderColor: isPaid ? colors.success : colors.borderStrong,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.cellPaidBtnText,
                        { color: isPaid ? '#FFFFFF' : colors.textMuted },
                      ]}
                    >
                      {isPaid ? '✓' : '○'}
                    </Text>
                  </Pressable>
                </View>
              );
            })}

            <View
              style={[
                isAutoFit ? styles.totalColCellFit : styles.totalColCell,
                {
                  height: ROW_HEIGHTS.body,
                  backgroundColor: colors.surfaceElevated,
                },
              ]}
            >
              <Text
                style={[
                  isAutoFit ? styles.rowTotalTextFit : styles.rowTotalText,
                  { color: colors.text },
                ]}
                numberOfLines={1}
              >
                {formatCurrency(rowTotal)}
              </Text>
              {rowTotal > 0 && rowRemaining < rowTotal && (
                <Text style={[styles.rowSubText, { color: colors.success }]}>
                  Kalan: {formatCompactMoney(rowRemaining)}
                </Text>
              )}
            </View>
          </View>
        );
      })}

      {/* Footer Row: Remaining Column Totals */}
      <View
        style={[
          styles.row,
          {
            height: ROW_HEIGHTS.footer,
            borderBottomWidth: 0,
            backgroundColor: colors.surfaceElevated,
          },
        ]}
      >
        {filteredItems.map((item) => {
          const rem = columnRemainingMap.get(item.id) ?? 0;
          const palette = item.isLoan ? loanPalette : cardPalette;
          return (
            <View
              key={item.id}
              style={[
                isAutoFit ? styles.dataCellFit : styles.dataCell,
                {
                  height: ROW_HEIGHTS.footer,
                  borderRightColor: colors.border,
                  backgroundColor: palette.columnTint,
                },
              ]}
            >
              <Text
                style={[
                  isAutoFit ? styles.footerCellTextFit : styles.footerCellText,
                  { color: rem === 0 ? colors.success : colors.accent },
                ]}
                numberOfLines={1}
              >
                {isAutoFit ? formatCompactMoney(rem) : formatCurrency(rem)}
              </Text>
            </View>
          );
        })}

        <View
          style={[
            isAutoFit ? styles.totalColCellFit : styles.totalColCell,
            {
              height: ROW_HEIGHTS.footer,
              backgroundColor: colors.primarySoft,
            },
          ]}
        >
          <Text
            style={[
              isAutoFit ? styles.footerTotalTextFit : styles.footerTotalText,
              { color: colors.primary },
            ]}
          >
            {formatCurrency(filteredRemainingDebt)}
          </Text>
        </View>
      </View>
    </View>
  );

  return (
    <View
      style={[
        styles.wrapper,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      {/* Top Bar */}
      <View style={[styles.topBar, { borderBottomColor: colors.border }]}>
        <View style={styles.topBarHeader}>
          <View style={styles.topBarLeft}>
            <Text style={[styles.title, { color: colors.text }]}>
              📊 Google Sheets Matris Görünümü
            </Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>
              Hücreye tıklayıp borç ekle/düzenle • Başlıktaki 🗑️ ile kartı sil • ✓ ile
              ödenmiş işaretle
            </Text>
          </View>

          <View style={[styles.totalBadge, { backgroundColor: colors.primarySoft }]}>
            <Text style={[styles.totalBadgeLabel, { color: colors.textSecondary }]}>
              Genel Kalan Toplam:
            </Text>
            <Text style={[styles.totalBadgeValue, { color: colors.primary }]}>
              {formatCurrency(overallPortfolioDebt)}
            </Text>
          </View>
        </View>

        {/* Toolbar: Column Filters + View Fit + Add */}
        <View style={styles.toolbarRow}>
          <View style={styles.filterChipsWrap}>
            {filterOptions.map((opt) => {
              const active = columnFilter === opt.key;
              const activeBg =
                opt.key === 'cards'
                  ? cardPalette.badgeBg
                  : opt.key === 'loans'
                    ? loanPalette.badgeBg
                    : colors.primary;
              const activeBorder =
                opt.key === 'cards'
                  ? cardPalette.accent
                  : opt.key === 'loans'
                    ? loanPalette.accent
                    : colors.primary;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => setColumnFilter(opt.key)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: active ? activeBg : colors.surfaceElevated,
                      borderColor: active ? activeBorder : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      { color: active ? '#FFFFFF' : colors.textSecondary },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.toolbarActions}>
            {isWide && (
              <Pressable
                onPress={() => setFitToScreen((v) => !v)}
                style={[
                  styles.toolBtn,
                  {
                    backgroundColor: fitToScreen
                      ? colors.accentSoft
                      : colors.surfaceElevated,
                    borderColor: fitToScreen ? colors.accent : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.toolBtnText,
                    { color: fitToScreen ? colors.accent : colors.textSecondary },
                  ]}
                >
                  {fitToScreen ? '📐 Tek Ekrana Sığdır ✓' : '↔️ Geniş Sütunlar'}
                </Text>
              </Pressable>
            )}

            <Pressable
              onPress={() => setExtraMonthsCount((c) => c + 1)}
              style={({ pressed }) => [
                styles.toolBtn,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <Text style={[styles.toolBtnText, { color: colors.textSecondary }]}>
                + Ay Ekle
              </Text>
            </Pressable>

            <Pressable
              onPress={onOpenAddModal}
              style={({ pressed }) => [
                styles.toolBtn,
                {
                  backgroundColor: colors.primarySoft,
                  borderColor: colors.primary,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <Text style={[styles.toolBtnText, { color: colors.primary }]}>
                + Yeni Kart / Kredi
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Selectable Card List (No Horizontal Scroll Needed) */}
        <View style={styles.cardSelectorBox}>
          <View style={styles.cardSelectorHeader}>
            <Text style={[styles.cardSelectorLabel, { color: colors.textMuted }]}>
              Kart / Kredi Seçici ({selectedCardIds.length === 0 ? 'Tümü gösteriliyor' : `${selectedCardIds.length} seçili`}):
            </Text>
            {!isAutoFit && (
              <View style={styles.scrollControls}>
                <Pressable
                  onPress={() => scrollByStep(-280)}
                  style={[
                    styles.scrollArrowBtn,
                    { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.scrollArrowText, { color: colors.text }]}>
                    ◀ Sola
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => scrollByStep(280)}
                  style={[
                    styles.scrollArrowBtn,
                    { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.scrollArrowText, { color: colors.text }]}>
                    Sağa ▶
                  </Text>
                </Pressable>
              </View>
            )}
          </View>

          <View style={styles.cardSelectorWrap}>
            <Pressable
              onPress={() => setSelectedCardIds([])}
              style={[
                styles.cardChip,
                {
                  backgroundColor:
                    selectedCardIds.length === 0
                      ? colors.primarySoft
                      : colors.surfaceElevated,
                  borderColor:
                    selectedCardIds.length === 0 ? colors.primary : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.cardChipText,
                  {
                    color:
                      selectedCardIds.length === 0
                        ? colors.primary
                        : colors.textSecondary,
                  },
                ]}
              >
                Tümünü Göster
              </Text>
            </Pressable>

            {sortedVisibleItems.map((item) => {
              const selected = selectedCardIds.includes(item.id);
              const rem = columnRemainingMap.get(item.id) ?? 0;
              const chipPalette = item.isLoan ? loanPalette : cardPalette;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => toggleCardSelection(item.id)}
                  style={[
                    styles.cardChip,
                    {
                      backgroundColor: selected
                        ? chipPalette.badgeBg
                        : chipPalette.cardBg,
                      borderColor: selected ? chipPalette.accent : chipPalette.cardBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.cardChipText,
                      { color: selected ? chipPalette.badgeText : colors.textSecondary },
                    ]}
                  >
                    {item.isLoan ? '🏦' : '💳'} {item.title}
                    {rem > 0 ? ` (${formatCompactMoney(rem)} ₺)` : ''}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      {/* Matrix Table with Pinned Left Column */}
      {visibleItems.length === 0 ? (
        <View style={styles.emptyTableBox}>
          <Text style={styles.emptyTableEmoji}>📋</Text>
          <Text style={[styles.emptyTableTitle, { color: colors.text }]}>
            Henüz tabloda kayıtlı kart veya ödeme yok
          </Text>
          <Text style={[styles.emptyTableDesc, { color: colors.textMuted }]}>
            Sıfırdan başlamak için ilk kartını, kredini veya taksitli harcamanı
            ekleyebilirsin.
          </Text>
          <Pressable
            onPress={onOpenAddModal}
            style={[styles.emptyTableBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={styles.emptyTableBtnText}>+ İlk Taksit / Ödemeni Ekle</Text>
          </Pressable>
        </View>
      ) : (
      <View style={styles.matrixFrame}>
        {/* Pinned Left Column: Ay */}
        <View
          style={[
            isAutoFit ? styles.pinnedColFit : styles.pinnedCol,
            {
              backgroundColor: colors.surface,
              borderRightColor: colors.borderStrong,
            },
          ]}
        >
          <View
            style={[
              styles.pinnedCell,
              {
                height: ROW_HEIGHTS.header,
                backgroundColor: colors.surfaceElevated,
                borderBottomColor: colors.borderStrong,
              },
            ]}
          >
            <Text style={[styles.headerTitle, { color: colors.text }]}>Ay</Text>
          </View>

          <View
            style={[
              styles.pinnedCell,
              {
                height: ROW_HEIGHTS.due,
                backgroundColor: colors.surfaceMuted,
                borderBottomColor: colors.borderStrong,
              },
            ]}
          >
            <Text style={[styles.dueLabel, { color: colors.textSecondary }]}>
              Ödeme Günü
            </Text>
          </View>

          {matrixMonths.map((monthKey) => {
            const isSelectedRow = monthKey === selectedMonth;
            return (
              <Pressable
                key={monthKey}
                onPress={() => onSelectMonth(monthKey)}
                style={[
                  styles.pinnedCell,
                  {
                    height: ROW_HEIGHTS.body,
                    borderBottomColor: colors.border,
                    backgroundColor: isSelectedRow ? colors.primarySoft : colors.surface,
                  },
                ]}
              >
                <Text
                  style={[
                    isAutoFit ? styles.monthLabelFit : styles.monthLabel,
                    {
                      color: isSelectedRow ? colors.primary : colors.text,
                      fontWeight: isSelectedRow ? '800' : '700',
                    },
                  ]}
                  numberOfLines={1}
                >
                  {isAutoFit ? formatMonthLabel(monthKey, true) : formatMonthLabel(monthKey)}
                </Text>
              </Pressable>
            );
          })}

          <View
            style={[
              styles.pinnedCell,
              {
                height: ROW_HEIGHTS.footer,
                backgroundColor: colors.surfaceElevated,
                borderBottomWidth: 0,
              },
            ]}
          >
            <Text style={[styles.footerLabel, { color: colors.text }]}>Kalan</Text>
          </View>
        </View>

        {/* Right Columns: Auto-fit on Desktop or Scrollable */}
        {isAutoFit ? (
          <View style={styles.rightAutoFit}>{renderColumnsGrid()}</View>
        ) : (
          <ScrollView
            ref={horizontalScrollRef}
            horizontal
            showsHorizontalScrollIndicator
            onScroll={(e) => {
              scrollOffsetRef.current = e.nativeEvent.contentOffset.x;
            }}
            scrollEventThrottle={16}
            style={styles.rightScroll}
          >
            {renderColumnsGrid()}
          </ScrollView>
        )}
      </View>
      )}

      <MatrixCellModal
        visible={Boolean(activeCell && activeCellItem)}
        item={activeCellItem}
        monthKey={activeCell?.monthKey ?? null}
        onClose={() => setActiveCell(null)}
        onEditCard={onEditItem}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  topBar: {
    padding: 16,
    borderBottomWidth: 1,
    gap: 12,
  },
  topBarHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  topBarLeft: {
    flex: 1,
    minWidth: 220,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 3,
    lineHeight: 17,
  },
  totalBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  totalBadgeLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  totalBadgeValue: {
    fontSize: 15,
    fontWeight: '900',
  },
  toolbarRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  filterChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterChip: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  toolbarActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  toolBtn: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  toolBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  cardSelectorBox: {
    gap: 8,
    paddingTop: 2,
  },
  cardSelectorHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardSelectorLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  scrollControls: {
    flexDirection: 'row',
    gap: 6,
  },
  scrollArrowBtn: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  scrollArrowText: {
    fontSize: 11,
    fontWeight: '700',
  },
  cardSelectorWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  cardChip: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  cardChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  matrixFrame: {
    flexDirection: 'row',
  },
  emptyTableBox: {
    padding: 36,
    alignItems: 'center',
    gap: 10,
  },
  emptyTableEmoji: {
    fontSize: 34,
  },
  emptyTableTitle: {
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptyTableDesc: {
    fontSize: 13,
    textAlign: 'center',
    maxWidth: 360,
    lineHeight: 19,
  },
  emptyTableBtn: {
    marginTop: 6,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  emptyTableBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  pinnedCol: {
    width: 120,
    borderRightWidth: 1,
  },
  pinnedColFit: {
    width: 62,
    borderRightWidth: 1,
  },
  pinnedCell: {
    justifyContent: 'center',
    paddingHorizontal: 6,
    borderBottomWidth: 1,
  },
  rightScroll: {
    flex: 1,
  },
  rightAutoFit: {
    flex: 1,
    minWidth: 0,
  },
  autoFitGrid: {
    width: '100%',
  },
  row: {
    flexDirection: 'row',
    borderBottomWidth: 1,
  },
  dataCell: {
    width: 146,
    borderRightWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    gap: 4,
  },
  dataCellFit: {
    flex: 1,
    minWidth: 0,
    borderRightWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    gap: 2,
  },
  dataCellFilled: {
    width: 146,
    borderRightWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 7,
    gap: 4,
  },
  dataCellFilledFit: {
    flex: 1,
    minWidth: 0,
    borderRightWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    gap: 1,
  },
  totalColCell: {
    width: 132,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  totalColCellFit: {
    width: 74,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  headerPressArea: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
  },
  headerTitleFit: {
    fontSize: 9.5,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 12,
  },
  headerMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  kindBadge: {
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  kindBadgeText: {
    fontSize: 7.5,
    fontWeight: '800',
  },
  headerDeleteIcon: {
    borderRadius: 4,
    paddingHorizontal: 2,
    paddingVertical: 1,
  },
  headerDeleteEmoji: {
    fontSize: 9,
  },
  headerDeleteConfirm: {
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  headerDeleteConfirmText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  dueLabel: {
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
  },
  dueLabelFit: {
    fontSize: 10,
    fontWeight: '800',
    textAlign: 'center',
  },
  dueCellText: {
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
  },
  dueCellTextFit: {
    fontSize: 9,
    fontWeight: '600',
    textAlign: 'center',
  },
  monthLabel: {
    fontSize: 12,
  },
  monthLabelFit: {
    fontSize: 11,
  },
  emptyAddPill: {
    borderRadius: 7,
    borderWidth: 1,
    borderStyle: 'dashed',
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  emptyAddPillFit: {
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  emptyAddText: {
    fontSize: 11,
    fontWeight: '700',
  },
  emptyAddTextFit: {
    fontSize: 11,
    fontWeight: '700',
  },
  cellAmountBtn: {
    flex: 1,
    paddingVertical: 5,
    justifyContent: 'center',
  },
  amountCellText: {
    fontSize: 12,
    fontWeight: '800',
  },
  amountCellTextFit: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  cellPaidBtn: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellPaidBtnFit: {
    width: 14,
    height: 14,
    borderRadius: 4,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellPaidBtnText: {
    fontSize: 9,
    fontWeight: '900',
  },
  rowTotalText: {
    fontSize: 13,
    fontWeight: '800',
  },
  rowTotalTextFit: {
    fontSize: 10,
    fontWeight: '800',
  },
  rowSubText: {
    fontSize: 9,
    fontWeight: '700',
  },
  footerLabel: {
    fontSize: 12,
    fontWeight: '800',
  },
  footerCellText: {
    fontSize: 12,
    fontWeight: '800',
  },
  footerCellTextFit: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  footerTotalText: {
    fontSize: 14,
    fontWeight: '900',
  },
  footerTotalTextFit: {
    fontSize: 10,
    fontWeight: '900',
  },
});
