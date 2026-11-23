import React, { ComponentRef, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useFinance } from '../context/FinanceContext';
import { getAccountKindPalette, getLiquidGlassStyle, ThemeColors } from '../theme/colors';
import { PaymentItem } from '../types/finance';
import {
  addMonths,
  formatCurrency,
  formatMonthLabel,
  getItemMonthSnapshot,
} from '../utils/installmentMath';
import { BankLogo, resolveCardBranding } from './BankBrandLogos';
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
  header: 82,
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
  const { cards } = useFinance();
  const { width } = useWindowDimensions();
  const isWide = width >= 900;
  const isMobile = width < 768;

  const [columnFilter, setColumnFilter] = useState<ColumnFilter>('all');
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [fitToScreen, setFitToScreen] = useState<boolean>(isWide);
  const [mobileLayout, setMobileLayout] = useState<'cards' | 'grid'>('cards');
  const [onlyActiveMonths, setOnlyActiveMonths] = useState<boolean>(false);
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
    let cardCount = 0;
    let loanCount = 0;
    let activeCount = 0;
    for (const item of visibleItems) {
      if (item.isLoan) loanCount += 1;
      else cardCount += 1;
      if ((columnRemainingMap.get(item.id) ?? 0) > 0) activeCount += 1;
    }
    return { all: visibleItems.length, cards: cardCount, loans: loanCount, active: activeCount };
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
    const totalBaseMonths = 8 + extraMonthsCount;
    for (let i = 0; i < totalBaseMonths; i += 1) {
      monthSet.add(addMonths(selectedMonth, i));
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
  }, [visibleItems, selectedMonth, extraMonthsCount]);

  const monthRows = useMemo(() => {
    return matrixMonths.map((monthKey) => {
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

      return { monthKey, isSelectedRow, cells, rowTotal, rowRemaining };
    });
  }, [matrixMonths, selectedMonth, filteredItems]);

  const displayedRows = useMemo(() => {
    if (!onlyActiveMonths) return monthRows;
    return monthRows.filter((r) => r.rowTotal > 0 || r.isSelectedRow);
  }, [monthRows, onlyActiveMonths]);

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
    { key: 'cards', label: `Kartlar (${counts.cards})` },
    { key: 'loans', label: `Krediler (${counts.loans})` },
    { key: 'active', label: `Aktif (${counts.active})` },
  ];

  const useMobileCards = isMobile && mobileLayout === 'cards';
  const isAutoFit = !isMobile && isWide && fitToScreen;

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
      {/* Clean Neutral Column Headers */}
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
          const branding = resolveCardBranding(item.cardName || item.title, cards);
          const isConfirming = confirmDeleteId === item.id;

          return (
            <View
              key={item.id}
              style={[
                isAutoFit ? styles.headerCellFit : styles.headerCell,
                {
                  height: ROW_HEIGHTS.header,
                  backgroundColor: colors.surfaceElevated,
                  borderTopWidth: 3,
                  borderTopColor: palette.accent,
                  borderRightColor: colors.border,
                },
              ]}
            >
              <View style={styles.headerTopLine}>
                <Pressable
                  onPress={() => onEditItem(item)}
                  style={styles.headerBrandBtn}
                >
                  <BankLogo
                    bankKey={branding.bankKey}
                    customLogoDomain={branding.customLogoDomain}
                    size={22}
                  />
                  <Text
                    style={[
                      isAutoFit ? styles.headerTitleFit : styles.headerTitle,
                      { color: colors.text },
                    ]}
                    numberOfLines={1}
                  >
                    {item.title}
                  </Text>
                </Pressable>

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
                    style={({ pressed }) => [
                      styles.headerDeleteIcon,
                      {
                        backgroundColor: pressed ? colors.dangerSoft : 'transparent',
                      },
                    ]}
                  >
                    <Text style={[styles.headerDeleteText, { color: colors.textMuted }]}>✕</Text>
                  </Pressable>
                )}
              </View>

              <Pressable
                onPress={() => onEditItem(item)}
                style={styles.headerSubRow}
              >
                <View
                  style={[
                    styles.kindPill,
                    { backgroundColor: palette.pillSoftBg },
                  ]}
                >
                  <Text
                    style={[styles.kindPillText, { color: palette.accent }]}
                    numberOfLines={1}
                  >
                    {isLoan ? 'Kredi' : `Kart • K:${item.statementDay ?? '-'}`}
                  </Text>
                </View>
                <Text style={[styles.dueSubText, { color: colors.textMuted }]} numberOfLines={1}>
                  {item.dueDay}. gün
                </Text>
              </Pressable>
            </View>
          );
        })}

        <View
          style={[
            isAutoFit ? styles.totalColCellFit : styles.totalColCell,
            {
              height: ROW_HEIGHTS.header,
              backgroundColor: colors.surfaceElevated,
              borderTopWidth: 3,
              borderTopColor: colors.primary,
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
          <Text style={[styles.dueSubText, { color: colors.textMuted }]}>Aylık Yük</Text>
        </View>
      </View>

      {/* Month Rows */}
      {displayedRows.map(({ monthKey, isSelectedRow, cells, rowTotal, rowRemaining }, idx) => {
        const zebraBg =
          idx % 2 === 1 ? colors.surfaceMuted : 'transparent';
        const rowBg = isSelectedRow ? colors.primarySoft : zebraBg;

        return (
          <View
            key={monthKey}
            style={[
              styles.row,
              {
                height: ROW_HEIGHTS.body,
                borderBottomColor: colors.border,
                backgroundColor: rowBg,
              },
            ]}
          >
            {cells.map(({ item, snap, amt }) => {
              const hasAmount = amt > 0;
              const isPaid = hasAmount && snap.isPaidInTargetMonth;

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
                        backgroundColor: pressed ? colors.primarySoft : 'transparent',
                      },
                    ]}
                  >
                    <Text style={[styles.ghostAddText, { color: colors.textMuted }]}>+</Text>
                  </Pressable>
                );
              }

              return (
                <View
                  key={item.id}
                  style={[
                    isAutoFit ? styles.dataCellFit : styles.dataCell,
                    {
                      height: ROW_HEIGHTS.body,
                      borderRightColor: colors.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      isAutoFit ? styles.filledCapsuleFit : styles.filledCapsule,
                      {
                        backgroundColor: isPaid ? colors.successSoft : colors.surfaceElevated,
                        borderColor: isPaid ? colors.success : colors.border,
                      },
                    ]}
                  >
                    <Pressable
                      onPress={() => setActiveCell({ itemId: item.id, monthKey })}
                      style={({ pressed }) => [
                        styles.cellAmountBtn,
                        { opacity: pressed ? 0.7 : 1 },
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
                        {isAutoFit ? `${formatCompactMoney(amt)} ₺` : formatCurrency(amt)}
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => void onToggleMonthPaid(item.id, monthKey)}
                      accessibilityLabel={`${item.title} ${formatMonthLabel(monthKey)} ödendi`}
                      style={({ pressed }) => [
                        isAutoFit ? styles.cellPaidCircleFit : styles.cellPaidCircle,
                        {
                          backgroundColor: isPaid ? colors.success : colors.surface,
                          borderColor: isPaid ? colors.success : colors.borderStrong,
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.cellPaidCircleText,
                          { color: isPaid ? '#FFFFFF' : colors.textMuted },
                        ]}
                      >
                        {isPaid ? '✓' : ''}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}

            <View
              style={[
                isAutoFit ? styles.totalColCellFit : styles.totalColCell,
                {
                  height: ROW_HEIGHTS.body,
                  backgroundColor: isSelectedRow ? colors.primarySoft : colors.surfaceElevated,
                },
              ]}
            >
              <Text
                style={[
                  isAutoFit ? styles.rowTotalTextFit : styles.rowTotalText,
                  { color: rowTotal > 0 ? colors.text : colors.textMuted },
                ]}
                numberOfLines={1}
              >
                {rowTotal > 0 ? formatCurrency(rowTotal) : '–'}
              </Text>
              {rowTotal > 0 && rowRemaining < rowTotal && (
                <Text style={[styles.rowSubText, { color: colors.success }]}>
                  Kalan: {formatCompactMoney(rowRemaining)} ₺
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
          return (
            <View
              key={item.id}
              style={[
                isAutoFit ? styles.dataCellFit : styles.dataCell,
                {
                  height: ROW_HEIGHTS.footer,
                  borderRightColor: colors.border,
                },
              ]}
            >
              <Text
                style={[
                  isAutoFit ? styles.footerCellTextFit : styles.footerCellText,
                  { color: rem === 0 ? colors.success : colors.text },
                ]}
                numberOfLines={1}
              >
                {isAutoFit ? `${formatCompactMoney(rem)} ₺` : formatCurrency(rem)}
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
            numberOfLines={1}
          >
            {formatCurrency(filteredRemainingDebt)}
          </Text>
        </View>
      </View>
    </View>
  );

  const renderMobileCardMatrix = () => (
    <View style={styles.mobileCardsWrap}>
      {displayedRows.map(({ monthKey, isSelectedRow, cells, rowTotal, rowRemaining }) => {
        const activeCells = cells.filter((c) => c.amt > 0);
        const firstFilteredId = filteredItems[0]?.id;

        if (activeCells.length === 0) {
          return (
            <View
              key={monthKey}
              style={[
                styles.mobileEmptyMonthCard,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: isSelectedRow ? colors.primary : colors.border,
                },
              ]}
            >
              <Pressable
                onPress={() => onSelectMonth(monthKey)}
                style={styles.mobileEmptyMonthLeft}
              >
                <Text
                  style={[
                    styles.mobileMonthTitle,
                    { color: isSelectedRow ? colors.primary : colors.text },
                  ]}
                >
                  {formatMonthLabel(monthKey)}
                </Text>
                <Text style={[styles.mobileEmptyHint, { color: colors.textMuted }]}>
                  Ödeme yok
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  if (firstFilteredId) {
                    setActiveCell({ itemId: firstFilteredId, monthKey });
                  } else {
                    onOpenAddModal();
                  }
                }}
                style={({ pressed }) => [
                  styles.mobileEmptyAddChip,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.borderStrong,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <Text style={[styles.mobileEmptyAddText, { color: colors.primary }]}>
                  + Ekle
                </Text>
              </Pressable>
            </View>
          );
        }

        return (
          <View
            key={monthKey}
            style={[
              styles.mobileMonthCard,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: isSelectedRow ? colors.primary : colors.border,
                borderWidth: isSelectedRow ? 1.5 : 1,
              },
            ]}
          >
            <Pressable
              onPress={() => onSelectMonth(monthKey)}
              style={styles.mobileMonthHeader}
            >
              <View style={styles.mobileMonthTitleRow}>
                {isSelectedRow && (
                  <View style={[styles.activeDot, { backgroundColor: colors.primary }]} />
                )}
                <Text
                  style={[
                    styles.mobileMonthTitle,
                    { color: isSelectedRow ? colors.primary : colors.text },
                  ]}
                >
                  {formatMonthLabel(monthKey)}
                </Text>
              </View>

              <View style={styles.mobileMonthTotalWrap}>
                <Text style={[styles.mobileMonthTotal, { color: colors.text }]}>
                  {formatCurrency(rowTotal)}
                </Text>
                {rowRemaining < rowTotal && (
                  <Text style={[styles.rowSubText, { color: colors.success }]}>
                    Kalan: {formatCurrency(rowRemaining)}
                  </Text>
                )}
              </View>
            </Pressable>

            <View style={styles.mobileRowsList}>
              {activeCells.map(({ item, snap, amt }) => {
                const isPaid = snap.isPaidInTargetMonth;
                const branding = resolveCardBranding(item.cardName || item.title, cards);
                return (
                  <View
                    key={item.id}
                    style={[
                      styles.mobilePaymentRow,
                      {
                        backgroundColor: isPaid ? colors.successSoft : colors.surface,
                        borderColor: isPaid ? colors.success : colors.border,
                      },
                    ]}
                  >
                    <Pressable
                      onPress={() => setActiveCell({ itemId: item.id, monthKey })}
                      style={styles.mobilePaymentLeft}
                    >
                      <BankLogo
                        bankKey={branding.bankKey}
                        customLogoDomain={branding.customLogoDomain}
                        size={26}
                      />
                      <View style={styles.mobilePaymentTextWrap}>
                        <Text
                          style={[
                            styles.mobilePaymentTitle,
                            {
                              color: isPaid ? colors.success : colors.text,
                              textDecorationLine: isPaid ? 'line-through' : 'none',
                            },
                          ]}
                          numberOfLines={1}
                        >
                          {item.title}
                        </Text>
                        <Text style={[styles.mobilePaymentSub, { color: colors.textMuted }]} numberOfLines={1}>
                          {item.isLoan
                            ? `Kredi • Ayın ${item.dueDay}'i`
                            : `Kart • K:${item.statementDay ?? '-'} • Son: ${item.dueDay}`}
                        </Text>
                      </View>
                    </Pressable>

                    <View style={styles.mobilePaymentRight}>
                      <Pressable onPress={() => setActiveCell({ itemId: item.id, monthKey })}>
                        <Text
                          style={[
                            styles.mobilePaymentAmt,
                            {
                              color: isPaid ? colors.success : colors.text,
                              textDecorationLine: isPaid ? 'line-through' : 'none',
                            },
                          ]}
                        >
                          {formatCurrency(amt)}
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() => void onToggleMonthPaid(item.id, monthKey)}
                        accessibilityLabel={`${item.title} ${formatMonthLabel(monthKey)} ödendi`}
                        style={({ pressed }) => [
                          styles.mobilePaidCircle,
                          {
                            backgroundColor: isPaid ? colors.success : colors.surfaceElevated,
                            borderColor: isPaid ? colors.success : colors.borderStrong,
                            opacity: pressed ? 0.8 : 1,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.mobilePaidCircleText,
                            { color: isPaid ? '#FFFFFF' : colors.textMuted },
                          ]}
                        >
                          {isPaid ? '✓' : ''}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        );
      })}

      {/* Mobile Compact Account Summary Strip for quick Edit/Delete */}
      {filteredItems.length > 0 && (
        <View
          style={[
            styles.mobileSummaryStrip,
            { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
          ]}
        >
          <View style={styles.mobileSummaryHeader}>
            <Text style={[styles.mobileSummaryTitle, { color: colors.text }]}>
              Kart & Kredi Özeti
            </Text>
            <Text style={[styles.mobileSummaryTotal, { color: colors.primary }]}>
              Kalan: {formatCurrency(filteredRemainingDebt)}
            </Text>
          </View>
          {filteredItems.map((item) => {
            const rem = columnRemainingMap.get(item.id) ?? 0;
            const branding = resolveCardBranding(item.cardName || item.title, cards);
            const isConfirming = confirmDeleteId === item.id;
            return (
              <View
                key={item.id}
                style={[styles.mobileSummaryRow, { borderTopColor: colors.border }]}
              >
                <View style={styles.mobileSummaryLeft}>
                  <BankLogo
                    bankKey={branding.bankKey}
                    customLogoDomain={branding.customLogoDomain}
                    size={20}
                  />
                  <Text style={[styles.mobileSummaryName, { color: colors.text }]} numberOfLines={1}>
                    {item.title}
                  </Text>
                </View>

                <View style={styles.mobileSummaryRight}>
                  <Text
                    style={[
                      styles.mobileSummaryAmt,
                      { color: rem === 0 ? colors.success : colors.textSecondary },
                    ]}
                  >
                    {formatCurrency(rem)}
                  </Text>
                  <Pressable
                    onPress={() => onEditItem(item)}
                    style={[styles.miniIconBtn, { backgroundColor: colors.surface }]}
                  >
                    <Text style={styles.miniIconText}>✏️</Text>
                  </Pressable>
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
                      style={[styles.miniIconBtn, { backgroundColor: colors.dangerSoft }]}
                    >
                      <Text style={[styles.miniIconText, { color: colors.danger }]}>✕</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );

  return (
    <View
      style={[
        styles.wrapper,
        getLiquidGlassStyle(colors.mode),
        {
          backgroundColor: colors.surface,
          borderColor: colors.glassBorder || colors.border,
        },
      ]}
    >
      {/* Top Bar */}
      <View style={[styles.topBar, { borderBottomColor: colors.border }]}>
        <View style={styles.topBarHeader}>
          <View style={styles.topBarLeft}>
            <Text style={[styles.title, { color: colors.text }]}>
              📊 Aylık Ödeme Matrisi
            </Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>
              Hücreye dokunarak tutar düzenle veya ✓ ile ödendi işaretle
            </Text>
          </View>

          <View style={[styles.totalBadge, { backgroundColor: colors.primarySoft }]}>
            <Text style={[styles.totalBadgeLabel, { color: colors.textSecondary }]}>
              Genel Kalan:
            </Text>
            <Text style={[styles.totalBadgeValue, { color: colors.primary }]}>
              {formatCurrency(overallPortfolioDebt)}
            </Text>
          </View>
        </View>

        {/* Toolbar: Column Filters + View Controls */}
        <View style={styles.toolbarRow}>
          <View style={styles.filterChipsWrap}>
            {filterOptions.map((opt) => {
              const active = columnFilter === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => setColumnFilter(opt.key)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: active ? colors.primary : colors.surfaceElevated,
                      borderColor: active ? colors.primary : colors.border,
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
            <Pressable
              onPress={() => setOnlyActiveMonths((v) => !v)}
              style={[
                styles.toolBtn,
                {
                  backgroundColor: onlyActiveMonths ? colors.primarySoft : colors.surfaceElevated,
                  borderColor: onlyActiveMonths ? colors.primary : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.toolBtnText,
                  { color: onlyActiveMonths ? colors.primary : colors.textSecondary },
                ]}
              >
                {onlyActiveMonths ? '✨ Sadece Dolu Aylar' : '🗓️ Tüm Aylar'}
              </Text>
            </Pressable>

            {isMobile && (
              <Pressable
                onPress={() => setMobileLayout((m) => (m === 'cards' ? 'grid' : 'cards'))}
                style={[
                  styles.toolBtn,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={[styles.toolBtnText, { color: colors.textSecondary }]}>
                  {mobileLayout === 'cards' ? '📊 Matris' : '📱 Kart'}
                </Text>
              </Pressable>
            )}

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
                + Yeni Ekle
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Selectable Card List with Bank Logos */}
        <View style={styles.cardSelectorBox}>
          <View style={styles.cardSelectorHeader}>
            <Text style={[styles.cardSelectorLabel, { color: colors.textMuted }]}>
              Kart / Kredi Seçici ({selectedCardIds.length === 0 ? 'Tümü gösteriliyor' : `${selectedCardIds.length} seçili`}):
            </Text>
            {!useMobileCards && !isAutoFit && (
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
              const branding = resolveCardBranding(item.cardName || item.title, cards);
              return (
                <Pressable
                  key={item.id}
                  onPress={() => toggleCardSelection(item.id)}
                  style={[
                    styles.cardChip,
                    {
                      backgroundColor: selected
                        ? chipPalette.pillSoftBg
                        : colors.surfaceElevated,
                      borderColor: selected ? chipPalette.accent : colors.border,
                    },
                  ]}
                >
                  <BankLogo
                    bankKey={branding.bankKey}
                    customLogoDomain={branding.customLogoDomain}
                    size={16}
                  />
                  <Text
                    style={[
                      styles.cardChipText,
                      { color: selected ? chipPalette.accent : colors.textSecondary },
                    ]}
                    numberOfLines={1}
                  >
                    {item.title}
                    {rem > 0 ? ` (${formatCompactMoney(rem)} ₺)` : ''}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      {/* Body */}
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
      ) : useMobileCards ? (
        renderMobileCardMatrix()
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

            {displayedRows.map(({ monthKey, isSelectedRow }, idx) => {
              const zebraBg = idx % 2 === 1 ? colors.surfaceMuted : colors.surface;
              return (
                <Pressable
                  key={monthKey}
                  onPress={() => onSelectMonth(monthKey)}
                  style={[
                    styles.pinnedCell,
                    {
                      height: ROW_HEIGHTS.body,
                      borderBottomColor: colors.border,
                      backgroundColor: isSelectedRow ? colors.primarySoft : zebraBg,
                      borderLeftWidth: isSelectedRow ? 3 : 0,
                      borderLeftColor: isSelectedRow ? colors.primary : 'transparent',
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

          {/* Right Columns */}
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
    borderRadius: 22,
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
    minWidth: 200,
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
    borderRadius: 999,
    paddingHorizontal: 14,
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
    gap: 8,
  },
  filterChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  filterChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  toolbarActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  toolBtn: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  toolBtnText: {
    fontSize: 11.5,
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
    borderRadius: 999,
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: '100%',
  },
  cardChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    flexShrink: 1,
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
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  emptyTableBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  pinnedCol: {
    width: 114,
    borderRightWidth: 1,
  },
  pinnedColFit: {
    width: 86,
    borderRightWidth: 1,
  },
  pinnedCell: {
    justifyContent: 'center',
    paddingHorizontal: 10,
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
  headerCell: {
    width: 174,
    borderRightWidth: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  headerCellFit: {
    flex: 1,
    minWidth: 0,
    borderRightWidth: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 9,
  },
  headerTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  headerBrandBtn: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  headerTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    flexShrink: 1,
  },
  headerTitleFit: {
    fontSize: 11.5,
    fontWeight: '800',
    flexShrink: 1,
  },
  headerSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  kindPill: {
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  kindPillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  dueSubText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  headerDeleteIcon: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerDeleteText: {
    fontSize: 11,
    fontWeight: '800',
  },
  headerDeleteConfirm: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  headerDeleteConfirmText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  dataCell: {
    width: 174,
    borderRightWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  dataCellFit: {
    flex: 1,
    minWidth: 0,
    borderRightWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  filledCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    maxWidth: '100%',
  },
  filledCapsuleFit: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 5,
    maxWidth: '100%',
  },
  ghostAddText: {
    fontSize: 15,
    fontWeight: '600',
    opacity: 0.45,
  },
  cellAmountBtn: {
    justifyContent: 'center',
    flexShrink: 1,
  },
  amountCellText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  amountCellTextFit: {
    fontSize: 11,
    fontWeight: '800',
  },
  cellPaidCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellPaidCircleFit: {
    width: 19,
    height: 19,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellPaidCircleText: {
    fontSize: 10.5,
    fontWeight: '900',
  },
  totalColCell: {
    width: 122,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  totalColCellFit: {
    width: 96,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  monthLabel: {
    fontSize: 12,
  },
  monthLabelFit: {
    fontSize: 11.5,
  },
  rowTotalText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  rowTotalTextFit: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  rowSubText: {
    fontSize: 10,
    fontWeight: '700',
    marginTop: 1,
  },
  footerLabel: {
    fontSize: 12,
    fontWeight: '800',
  },
  footerCellText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  footerCellTextFit: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  footerTotalText: {
    fontSize: 13.5,
    fontWeight: '900',
  },
  footerTotalTextFit: {
    fontSize: 12,
    fontWeight: '900',
  },
  // Mobile Card Matrix Styles
  mobileCardsWrap: {
    padding: 12,
    gap: 10,
  },
  mobileMonthCard: {
    borderRadius: 18,
    padding: 13,
    gap: 10,
  },
  mobileEmptyMonthCard: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  mobileEmptyMonthLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  mobileEmptyHint: {
    fontSize: 12,
    fontWeight: '600',
  },
  mobileEmptyAddChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  mobileEmptyAddText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  mobileMonthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  mobileMonthTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  activeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  mobileMonthTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  mobileMonthTotalWrap: {
    alignItems: 'flex-end',
  },
  mobileMonthTotal: {
    fontSize: 15,
    fontWeight: '900',
  },
  mobileRowsList: {
    gap: 7,
  },
  mobilePaymentRow: {
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  mobilePaymentLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  mobilePaymentTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  mobilePaymentTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  mobilePaymentSub: {
    fontSize: 11,
    marginTop: 1,
  },
  mobilePaymentRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  mobilePaymentAmt: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  mobilePaidCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mobilePaidCircleText: {
    fontSize: 13,
    fontWeight: '900',
  },
  mobileSummaryStrip: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
    gap: 8,
    marginTop: 4,
  },
  mobileSummaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  mobileSummaryTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  mobileSummaryTotal: {
    fontSize: 13,
    fontWeight: '900',
  },
  mobileSummaryRow: {
    borderTopWidth: 1,
    paddingTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  mobileSummaryLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  mobileSummaryName: {
    fontSize: 12.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  mobileSummaryRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  mobileSummaryAmt: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  miniIconBtn: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniIconText: {
    fontSize: 11,
    fontWeight: '800',
  },
});
