import React, { useMemo, useState } from 'react';
import {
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
  PAYMENT_TYPE_LABELS,
  PaymentFilterType,
  PaymentItem,
  StatusFilterType,
  SubPaymentEntry,
} from '../types/finance';
import {
  addMonths,
  formatCurrency,
  formatMonthLabel,
  getCardDueMonthShift,
  getItemMonthSnapshot,
  getVisibleSubEntriesForMonth,
  isItemFinishedBeforeMonth,
} from '../utils/installmentMath';
import { AppFooter } from './AppFooter';
import { BankLogo, CardNetworkBadge, resolveCardBranding } from './BankBrandLogos';
import { MonthNavigator } from './MonthNavigator';
import { NextGenPaymentTable } from './NextGenPaymentTable';
import { SheetsMatrixTable } from './SheetsMatrixTable';
import { SubEntryEditModal } from './SubEntryEditModal';

interface InstallmentsScreenProps {
  onOpenAddModal: () => void;
  onEditItem: (item: PaymentItem) => void;
}

export const InstallmentsScreen: React.FC<InstallmentsScreenProps> = ({
  onOpenAddModal,
  onEditItem,
}) => {
  const { width } = useWindowDimensions();
  const isWide = width >= 900;

  const {
    items,
    cards,
    themeMode,
    selectedMonth,
    setSelectedMonth,
    shiftSelectedMonth,
    goToCurrentMonth,
    monthlySummary,
    toggleMonthPaid,
    deletePaymentItem,
    removeSubEntry,
    updateSubEntry,
  } = useFinance();

  const colors = getThemeColors(themeMode);

  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [tableStyle, setTableStyle] = useState<'modern' | 'sheets'>('modern');
  const [cardScope, setCardScope] = useState<'month' | 'all'>('month');
  const [typeFilter, setTypeFilter] = useState<PaymentFilterType>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilterType>('all');
  const [selectedCard, setSelectedCard] = useState<string | null>(null);
  const [editingSubTarget, setEditingSubTarget] = useState<{
    item: PaymentItem;
    sub: SubPaymentEntry;
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const visibleItems = useMemo(
    () =>
      items.filter(
        (i) => !i.isArchived && !isItemFinishedBeforeMonth(i, selectedMonth)
      ),
    [items, selectedMonth]
  );

  const baseSnapshots = useMemo(() => {
    if (cardScope === 'all') {
      return visibleItems.map((item) => getItemMonthSnapshot(item, selectedMonth));
    }
    return monthlySummary.activeSnapshots;
  }, [cardScope, visibleItems, selectedMonth, monthlySummary.activeSnapshots]);

  const filteredSnapshots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = baseSnapshots.filter((snap) => {
      if (typeFilter !== 'all' && snap.item.type !== typeFilter) return false;
      if (statusFilter === 'paid' && !snap.isPaidInTargetMonth) return false;
      if (statusFilter === 'unpaid' && snap.isPaidInTargetMonth) return false;
      if (selectedCard && snap.item.cardName !== selectedCard) return false;

      if (q) {
        const titleMatch = snap.item.title.toLowerCase().includes(q);
        const cardMatch = snap.item.cardName.toLowerCase().includes(q);
        const noteMatch = snap.item.notes?.toLowerCase().includes(q) ?? false;
        if (!titleMatch && !cardMatch && !noteMatch) return false;
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      const dueDiff = a.item.dueDay - b.item.dueDay;
      if (dueDiff !== 0) return dueDiff;
      return a.item.title.localeCompare(b.item.title, 'tr');
    });
  }, [baseSnapshots, typeFilter, statusFilter, selectedCard, searchQuery]);

  const typeTabs: { key: PaymentFilterType; label: string; count: number }[] = [
    { key: 'all', label: '🗂️ Tümü', count: monthlySummary.typeCounts.all },
    { key: 'installment', label: '💳 Taksitli', count: monthlySummary.typeCounts.installment },
    { key: 'recurring', label: '🔁 Sabit Ödeme', count: monthlySummary.typeCounts.recurring },
    { key: 'one_time', label: '⚡ Tek Seferlik', count: monthlySummary.typeCounts.one_time },
  ];

  const statusTabs: { key: StatusFilterType; label: string }[] = [
    { key: 'all', label: '📋 Hepsi' },
    { key: 'unpaid', label: `⏳ Bekleyen (${monthlySummary.unpaidCount})` },
    { key: 'paid', label: `✅ Ödenen (${monthlySummary.paidCount})` },
  ];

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
      {/* Top Header & Month Navigator */}
      <View style={[styles.headerRow, Platform.OS === 'web' && styles.headerRowWeb]}>
        <View>
          <Text style={[styles.pageTitle, { color: colors.text }]}>
            💳 Taksit & Ödeme Takibi
          </Text>
          <Text style={[styles.pageSubtitle, { color: colors.textMuted }]}>
            {formatMonthLabel(selectedMonth)} dönemine ait tüm taksit ve ödemelerin
          </Text>
        </View>

        <View style={styles.headerControls}>
          <MonthNavigator
            selectedMonth={selectedMonth}
            onShiftMonth={shiftSelectedMonth}
            onGoToCurrent={goToCurrentMonth}
            colors={colors}
          />

          <Pressable
            onPress={onOpenAddModal}
            style={({ pressed }) => [
              styles.addBtn,
              { backgroundColor: colors.primary, opacity: pressed ? 0.88 : 1 },
            ]}
          >
            <Text style={styles.addBtnText}>➕ Yeni Ekle</Text>
          </Pressable>
        </View>
      </View>

      {/* Monthly Summary Strip */}
      <View style={styles.summaryStrip}>
        <View
          style={[
            styles.summaryBox,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>
            🧾 Seçili Ay Toplamı
          </Text>
          <Text style={[styles.summaryValue, { color: colors.text }]}>
            {formatCurrency(monthlySummary.totalDue)}
          </Text>
        </View>

        <View
          style={[
            styles.summaryBox,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>
            ✅ Ödenen
          </Text>
          <Text style={[styles.summaryValue, { color: colors.success }]}>
            {formatCurrency(monthlySummary.totalPaid)}
          </Text>
        </View>

        <View
          style={[
            styles.summaryBox,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>
            ⏳ Bu Ay Kalan
          </Text>
          <Text style={[styles.summaryValue, { color: colors.warning }]}>
            {formatCurrency(monthlySummary.remainingToPay)}
          </Text>
        </View>

        <View
          style={[
            styles.summaryBox,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>
            📉 Toplam Kalan Borç
          </Text>
          <Text style={[styles.summaryValue, { color: colors.accent }]}>
            {formatCurrency(monthlySummary.overallRemainingInstallmentDebt)}
          </Text>
        </View>
      </View>

      {/* View Switcher: Cards vs Google Sheets Table */}
      <View
        style={[
          styles.viewSwitchRow,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Pressable
          onPress={() => setViewMode('cards')}
          style={[
            styles.viewSwitchBtn,
            {
              backgroundColor: viewMode === 'cards' ? colors.primary : 'transparent',
            },
          ]}
        >
          <Text
            numberOfLines={1}
            style={[
              styles.viewSwitchText,
              { color: viewMode === 'cards' ? '#FFFFFF' : colors.textSecondary },
            ]}
          >
            📋 Kart Görünümü
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setViewMode('table')}
          style={[
            styles.viewSwitchBtn,
            {
              backgroundColor: viewMode === 'table' ? colors.primary : 'transparent',
            },
          ]}
        >
          <Text
            numberOfLines={1}
            style={[
              styles.viewSwitchText,
              { color: viewMode === 'table' ? '#FFFFFF' : colors.textSecondary },
            ]}
          >
            📊 Tablo Görünümü
          </Text>
        </Pressable>
      </View>

      {viewMode === 'table' ? (
        <View style={styles.tableModeContainer}>
          <View
            style={[
              styles.tableStyleRow,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Pressable
              onPress={() => setTableStyle('modern')}
              style={[
                styles.tableStyleBtn,
                {
                  backgroundColor:
                    tableStyle === 'modern' ? colors.primarySoft : 'transparent',
                  borderColor:
                    tableStyle === 'modern' ? colors.primary : 'transparent',
                },
              ]}
            >
              <Text
                style={[
                  styles.tableStyleBtnText,
                  {
                    color:
                      tableStyle === 'modern' ? colors.primary : colors.textSecondary,
                  },
                ]}
              >
                ✨ Yeni Nesil Tablo
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setTableStyle('sheets')}
              style={[
                styles.tableStyleBtn,
                {
                  backgroundColor:
                    tableStyle === 'sheets' ? colors.primarySoft : 'transparent',
                  borderColor:
                    tableStyle === 'sheets' ? colors.primary : 'transparent',
                },
              ]}
            >
              <Text
                style={[
                  styles.tableStyleBtnText,
                  {
                    color:
                      tableStyle === 'sheets' ? colors.primary : colors.textSecondary,
                  },
                ]}
              >
                📊 Matris Tablo
              </Text>
            </Pressable>
          </View>

          {tableStyle === 'modern' ? (
            <NextGenPaymentTable
              items={items}
              selectedMonth={selectedMonth}
              colors={colors}
              onSelectMonth={setSelectedMonth}
              onToggleMonthPaid={toggleMonthPaid}
              onEditItem={onEditItem}
              onDeleteItem={deletePaymentItem}
              onRemoveSubEntry={removeSubEntry}
              onEditSubEntry={(targetItem, targetSub) =>
                setEditingSubTarget({ item: targetItem, sub: targetSub })
              }
              onOpenAddModal={onOpenAddModal}
            />
          ) : (
            <SheetsMatrixTable
              items={items}
              selectedMonth={selectedMonth}
              colors={colors}
              onSelectMonth={setSelectedMonth}
              onToggleMonthPaid={toggleMonthPaid}
              onEditItem={onEditItem}
              onDeleteItem={deletePaymentItem}
              onOpenAddModal={onOpenAddModal}
            />
          )}
        </View>
      ) : (
        <>
          {/* Scope Switcher: Active This Month vs All Registered Cards */}
          <View style={styles.scopeSwitchRow}>
            <Pressable
              onPress={() => setCardScope('month')}
              style={[
                styles.scopePill,
                {
                  backgroundColor:
                    cardScope === 'month' ? colors.primarySoft : colors.surface,
                  borderColor: cardScope === 'month' ? colors.primary : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.scopePillText,
                  { color: cardScope === 'month' ? colors.primary : colors.textSecondary },
                ]}
              >
                📅 Bu Ay Ödemesi Olanlar ({monthlySummary.activeCount})
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setCardScope('all')}
              style={[
                styles.scopePill,
                {
                  backgroundColor:
                    cardScope === 'all' ? colors.primarySoft : colors.surface,
                  borderColor: cardScope === 'all' ? colors.primary : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.scopePillText,
                  { color: cardScope === 'all' ? colors.primary : colors.textSecondary },
                ]}
              >
                🗂️ Tüm Kart & Krediler ({visibleItems.length})
              </Text>
            </Pressable>
          </View>

          {/* Card / Bank Breakdown Grid (All Visible at Once, No Horizontal Scroll) */}
          {monthlySummary.cardBreakdown.length > 0 && (
            <View style={styles.cardStripSection}>
              <View style={styles.cardStripHeader}>
                <Text style={[styles.cardStripTitle, { color: colors.textSecondary }]}>
                  Kart / Kredi Bazlı Bu Ayki Dağılım (Tümü Görünür)
                </Text>
                {selectedCard && (
                  <Pressable onPress={() => setSelectedCard(null)}>
                    <Text style={[styles.clearFilterText, { color: colors.primary }]}>
                      Filtreyi Temizle ({selectedCard}) ✕
                    </Text>
                  </Pressable>
                )}
              </View>

              <View style={styles.cardGridWrap}>
                {monthlySummary.cardBreakdown.map((card) => {
                  const isSelected = selectedCard === card.cardName;
                  const isAllPaid = card.remainingAmount === 0;
                  const chipPalette = getAccountKindPalette(Boolean(card.isLoan), themeMode);
                  const branding = resolveCardBranding(card.cardName, cards);
                  return (
                    <Pressable
                      key={card.cardName}
                      onPress={() =>
                        setSelectedCard((prev) =>
                          prev === card.cardName ? null : card.cardName
                        )
                      }
                      style={({ pressed }) => [
                        styles.bankCard,
                        {
                          backgroundColor: isSelected
                            ? chipPalette.badgeBg
                            : chipPalette.cardBg,
                          borderColor: isSelected
                            ? chipPalette.accent
                            : chipPalette.cardBorder,
                          borderLeftWidth: 4,
                          borderLeftColor: chipPalette.accent,
                          opacity: pressed ? 0.88 : 1,
                        },
                      ]}
                    >
                      <View style={styles.bankCardTop}>
                        <View style={styles.bankCardNameRow}>
                          <BankLogo
                            bankKey={branding.bankKey}
                            customLogoDomain={branding.customLogoDomain}
                            size={24}
                          />
                          <Text
                            style={[
                              styles.bankCardName,
                              { color: isSelected ? chipPalette.badgeText : colors.text },
                            ]}
                            numberOfLines={1}
                          >
                            {card.cardName}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.bankCardCount,
                            {
                              color: isSelected
                                ? chipPalette.badgeText
                                : chipPalette.accent,
                            },
                          ]}
                        >
                          {card.isLoan ? '🏦 Kredi' : '💳 Kart'} • {card.dueDay}. gün
                        </Text>
                      </View>

                      <Text
                        style={[
                          styles.bankCardTotal,
                          { color: isSelected ? chipPalette.badgeText : colors.text },
                        ]}
                      >
                        {formatCurrency(card.totalAmount)}
                      </Text>

                      <Text
                        style={[
                          styles.bankCardRemaining,
                          {
                            color: isSelected
                              ? chipPalette.badgeText
                              : isAllPaid
                                ? colors.success
                                : chipPalette.accent,
                          },
                        ]}
                      >
                        {isAllPaid
                          ? 'Tamamı ödendi ✅'
                          : `Kalan: ${formatCurrency(card.remainingAmount)}`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

      {/* Filter Bar: Type Tabs, Status Tabs, Search */}
      <View
        style={[
          styles.filterBar,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.filterRow}>
          <View style={styles.tabsRow}>
            {typeTabs.map((tab) => {
              const active = typeFilter === tab.key;
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => setTypeFilter(tab.key)}
                  style={[
                    styles.filterTab,
                    {
                      backgroundColor: active ? colors.primary : colors.surfaceElevated,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterTabText,
                      { color: active ? '#FFFFFF' : colors.textSecondary },
                    ]}
                  >
                    {tab.label} ({tab.count})
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.statusRow}>
            {statusTabs.map((tab) => {
              const active = statusFilter === tab.key;
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => setStatusFilter(tab.key)}
                  style={[
                    styles.statusChip,
                    {
                      backgroundColor: active ? colors.accentSoft : 'transparent',
                      borderColor: active ? colors.accent : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.statusChipText,
                      { color: active ? colors.accent : colors.textMuted },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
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
            placeholder="Harcama adı, kart veya not ara..."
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

      {/* Payment Cards List / Grid */}
      {filteredSnapshots.length === 0 ? (
        <View
          style={[
            styles.emptyCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={styles.emptyEmoji}>📭</Text>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            {monthlySummary.activeCount === 0
              ? `${formatMonthLabel(selectedMonth)} için ödeme kaydı yok`
              : 'Filtrelere uyan ödeme bulunamadı'}
          </Text>
          <Text style={[styles.emptyDesc, { color: colors.textMuted }]}>
            {monthlySummary.activeCount === 0
              ? 'Bu aya yeni bir taksitli alışveriş, sabit fatura veya tek seferlik ödeme ekleyebilirsin.'
              : 'Arama kutusunu veya kart/tür filtrelerini temizlemeyi dene.'}
          </Text>
          <Pressable
            onPress={
              monthlySummary.activeCount === 0
                ? onOpenAddModal
                : () => {
                    setTypeFilter('all');
                    setStatusFilter('all');
                    setSelectedCard(null);
                    setSearchQuery('');
                  }
            }
            style={[styles.emptyBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={styles.emptyBtnText}>
              {monthlySummary.activeCount === 0 ? '+ Yeni Ödeme Ekle' : 'Filtreleri Sıfırla'}
            </Text>
          </Pressable>
        </View>
      ) : (
        <View style={[styles.cardsGrid, isWide && styles.cardsGridWide]}>
          {filteredSnapshots.map((snap) => {
            const { item } = snap;
            const branding = resolveCardBranding(item.cardName || item.title, cards);
            const isConfirmingDelete = confirmDeleteId === item.id;
            const kindPalette = getAccountKindPalette(Boolean(item.isLoan), themeMode);
            const visibleSubEntries = getVisibleSubEntriesForMonth(item, selectedMonth);

            return (
              <View
                key={item.id}
                style={[
                  styles.paymentCard,
                  isWide && styles.paymentCardHalf,
                  {
                    backgroundColor: kindPalette.cardBg,
                    borderColor: snap.isPaidInTargetMonth
                      ? colors.success
                      : kindPalette.cardBorder,
                    borderLeftWidth: 5,
                    borderLeftColor: snap.isPaidInTargetMonth
                      ? colors.success
                      : kindPalette.accent,
                  },
                ]}
              >
                {/* Card Top Header */}
                <View style={styles.cardHeader}>
                  <View style={styles.cardHeaderLeft}>
                    <BankLogo
                      bankKey={branding.bankKey}
                      customLogoDomain={branding.customLogoDomain}
                      size={34}
                    />

                    <View style={styles.cardTitleWrap}>
                      <Text
                        style={[styles.cardTitle, { color: colors.text }]}
                        numberOfLines={1}
                      >
                        {item.title}
                      </Text>

                      <View style={styles.badgesRow}>
                        {!item.isLoan && branding.cardNetwork ? (
                          <CardNetworkBadge
                            network={branding.cardNetwork}
                            variant={themeMode}
                            compact
                          />
                        ) : null}
                        <View
                          style={[
                            styles.miniBadge,
                            {
                              backgroundColor: kindPalette.badgeBg,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.miniBadgeText,
                              {
                                color: kindPalette.badgeText,
                              },
                            ]}
                          >
                            {kindPalette.label}
                          </Text>
                        </View>

                        <View
                          style={[
                            styles.miniBadge,
                            { backgroundColor: colors.surfaceMuted },
                          ]}
                        >
                          <Text style={[styles.miniBadgeText, { color: colors.textSecondary }]}>
                            {PAYMENT_TYPE_LABELS[item.type]}
                          </Text>
                        </View>

                        {!item.isLoan && item.statementDay ? (
                          <Text style={[styles.dueDayText, { color: colors.accent }]}>
                            Kesim: Ayın {item.statementDay}&apos;i
                          </Text>
                        ) : null}

                        <Text style={[styles.dueDayText, { color: colors.textMuted }]}>
                          {item.statementDay ? '• ' : ''}
                          {item.dueNote ||
                            `${item.isLoan ? 'Ödeme Günü' : 'Son Ödeme'}: Ayın ${item.dueDay}'i`}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <View style={styles.amountCol}>
                    <Text style={[styles.monthlyAmountText, { color: colors.text }]}>
                      {formatCurrency(snap.amountInTargetMonth)}
                    </Text>
                    <Text style={[styles.amountSub, { color: colors.textMuted }]}>
                      {snap.amountInTargetMonth === 0
                        ? 'bu ay yok'
                        : item.type === 'one_time'
                          ? 'tek sefer'
                          : 'bu ay'}
                    </Text>
                  </View>
                </View>

                {/* Installment Progress Section */}
                {item.type === 'installment' && (
                  <View
                    style={[
                      styles.installmentPanel,
                      { backgroundColor: colors.surfaceMuted },
                    ]}
                  >
                    <View style={styles.installmentTopRow}>
                      <Text style={[styles.installmentCounter, { color: colors.text }]}>
                        {snap.installmentIndex > 0
                          ? `Bu ay: ${snap.installmentIndex} / ${item.totalInstallments}. Taksit`
                          : `Toplam ${item.totalInstallments} Taksit`}
                      </Text>
                      <Text
                        style={[
                          styles.installmentPct,
                          {
                            color: snap.isCompleted ? colors.success : colors.accent,
                          },
                        ]}
                      >
                        {snap.totalPaidInstallments}/{item.totalInstallments} ödendi (%
                        {snap.progressPercent})
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.progressBarBg,
                        { backgroundColor: colors.border },
                      ]}
                    >
                      <View
                        style={[
                          styles.progressBarFill,
                          {
                            width: `${snap.progressPercent}%`,
                            backgroundColor: snap.isCompleted
                              ? colors.success
                              : colors.primary,
                          },
                        ]}
                      />
                    </View>

                    <View style={styles.installmentBottomRow}>
                      <Text style={[styles.installmentDetail, { color: colors.textSecondary }]}>
                        {snap.isCompleted
                          ? 'Aktif borç yok ✅'
                          : `Kalan: ${snap.remainingInstallments} taksit (${formatCurrency(
                              snap.remainingDebt
                            )})`}
                      </Text>
                      {snap.endMonth && (
                        <Text style={[styles.installmentDetail, { color: colors.textMuted }]}>
                          Bitiş: {formatMonthLabel(snap.endMonth)}
                        </Text>
                      )}
                    </View>

                    {item.monthlyAmounts &&
                      Object.keys(item.monthlyAmounts).length > 1 && (
                        <View style={styles.scheduleChipsRow}>
                          {Object.keys(item.monthlyAmounts)
                            .sort()
                            .map((mKey) => {
                              const mAmt = item.monthlyAmounts?.[mKey] ?? 0;
                              if (mAmt <= 0) return null;
                              const isCurr = mKey === selectedMonth;
                              const isPaidM = item.paidMonths.includes(mKey);
                              return (
                                <View
                                  key={mKey}
                                  style={[
                                    styles.scheduleChip,
                                    {
                                      backgroundColor: isPaidM
                                        ? colors.successSoft
                                        : isCurr
                                          ? colors.primarySoft
                                          : colors.surface,
                                      borderColor: isPaidM
                                        ? colors.success
                                        : isCurr
                                          ? colors.primary
                                          : colors.border,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.scheduleChipText,
                                      {
                                        color: isPaidM
                                          ? colors.success
                                          : isCurr
                                            ? colors.primary
                                            : colors.textSecondary,
                                      },
                                    ]}
                                  >
                                    {formatMonthLabel(mKey, true)}: {formatCurrency(mAmt)}
                                    {isPaidM ? ' ✅' : ''}
                                  </Text>
                                </View>
                              );
                            })}
                        </View>
                      )}
                  </View>
                )}

                {visibleSubEntries.length > 0 && (() => {
                  const shift = getCardDueMonthShift(item);
                  const storageMonth =
                    shift > 0 ? addMonths(selectedMonth, -shift) : selectedMonth;
                  return (
                    <View style={styles.subEntriesWrap}>
                      {visibleSubEntries.map((sub) => {
                        const displaySubAmount =
                          typeof sub.months?.[storageMonth] === 'number'
                            ? sub.months[storageMonth]
                            : sub.monthlyAmount;
                        return (
                          <View
                            key={sub.id}
                            style={[
                              styles.subEntryRow,
                              {
                                backgroundColor: colors.surfaceElevated,
                                borderColor: colors.border,
                              },
                            ]}
                          >
                            <Pressable
                              onPress={() => setEditingSubTarget({ item, sub })}
                              style={({ pressed }) => [
                                { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
                                pressed && { opacity: 0.72 },
                              ]}
                            >
                              <Text
                                style={[styles.subEntryText, { color: colors.textSecondary }]}
                                numberOfLines={1}
                              >
                                🏷️ {sub.title} • {formatCurrency(displaySubAmount)} ×{' '}
                                {sub.totalInstallments} Ay
                              </Text>
                            </Pressable>
                            <Pressable
                              onPress={() => setEditingSubTarget({ item, sub })}
                              accessibilityLabel={`${sub.title} düzenle`}
                              style={[styles.subEntryRemoveBtn, { backgroundColor: colors.primarySoft }]}
                            >
                              <Text style={[styles.subEntryRemoveText, { color: colors.primary }]}>
                                ✏️
                              </Text>
                            </Pressable>
                            <Pressable
                              onPress={() => void removeSubEntry(item.id, sub.id)}
                              accessibilityLabel={`${sub.title} kaldır`}
                              style={[styles.subEntryRemoveBtn, { backgroundColor: colors.dangerSoft }]}
                            >
                              <Text style={[styles.subEntryRemoveText, { color: colors.danger }]}>
                                ✕
                              </Text>
                            </Pressable>
                          </View>
                        );
                      })}
                    </View>
                  );
                })()}

                {item.notes ? (
                  <Text
                    style={[styles.notesText, { color: colors.textMuted }]}
                    numberOfLines={2}
                  >
                    📝 {item.notes}
                  </Text>
                ) : null}

                {/* Action Footer */}
                <View style={[styles.cardActions, { borderTopColor: colors.border }]}>
                  {snap.amountInTargetMonth > 0 ? (
                    <Pressable
                      onPress={() => void toggleMonthPaid(item.id, selectedMonth)}
                      style={({ pressed }) => [
                        styles.payToggleBtn,
                        {
                          backgroundColor: snap.isPaidInTargetMonth
                            ? colors.success
                            : colors.successSoft,
                          borderColor: colors.success,
                          opacity: pressed ? 0.85 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.payToggleText,
                          {
                            color: snap.isPaidInTargetMonth ? '#FFFFFF' : colors.success,
                          },
                        ]}
                      >
                        {snap.isPaidInTargetMonth ? 'Ödendi ✅' : 'Bu Ayı Ödendi İşaretle'}
                      </Text>
                    </Pressable>
                  ) : (
                    <View
                      style={[
                        styles.noDueBadge,
                        { backgroundColor: colors.surfaceMuted },
                      ]}
                    >
                      <Text style={[styles.noDueBadgeText, { color: colors.textMuted }]}>
                        Bu ay ödemesi yok
                      </Text>
                    </View>
                  )}

                  <View style={styles.secondaryActions}>
                    <Pressable
                      onPress={() => onEditItem(item)}
                      style={({ pressed }) => [
                        styles.iconActionBtn,
                        {
                          backgroundColor: colors.surfaceElevated,
                          borderColor: colors.border,
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.iconActionText, { color: colors.textSecondary }]}>
                        Düzenle
                      </Text>
                    </Pressable>

                    {isConfirmingDelete ? (
                      <View style={styles.confirmDeleteRow}>
                        <Pressable
                          onPress={() => {
                            setConfirmDeleteId(null);
                            void deletePaymentItem(item.id);
                          }}
                          style={[styles.iconActionBtn, { backgroundColor: colors.danger, borderColor: colors.danger }]}
                        >
                          <Text style={[styles.iconActionText, { color: '#FFFFFF' }]}>
                            Sil Onayla
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() => setConfirmDeleteId(null)}
                          style={[
                            styles.iconActionBtn,
                            { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                          ]}
                        >
                          <Text style={[styles.iconActionText, { color: colors.textMuted }]}>
                            İptal
                          </Text>
                        </Pressable>
                      </View>
                    ) : (
                      <Pressable
                        onPress={() => setConfirmDeleteId(item.id)}
                        style={({ pressed }) => [
                          styles.iconActionBtn,
                          {
                            backgroundColor: colors.dangerSoft,
                            borderColor: 'transparent',
                            opacity: pressed ? 0.8 : 1,
                          },
                        ]}
                      >
                        <Text style={[styles.iconActionText, { color: colors.danger }]}>
                          Sil
                        </Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      )}
        </>
      )}

      <AppFooter />

      <SubEntryEditModal
        visible={Boolean(editingSubTarget)}
        item={editingSubTarget?.item ?? null}
        subEntry={editingSubTarget?.sub ?? null}
        selectedMonth={selectedMonth}
        onClose={() => setEditingSubTarget(null)}
        onSave={updateSubEntry}
      />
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
  headerRowWeb: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    justifyContent: 'flex-start',
    gap: 12,
  },
  pageTitle: {
    fontSize: 24,
    fontWeight: '800',
  },
  pageSubtitle: {
    fontSize: 13,
    marginTop: 3,
  },
  headerControls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  },
  addBtn: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  summaryStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  summaryBox: {
    flex: 1,
    minWidth: 150,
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
    fontSize: 18,
    fontWeight: '800',
  },
  viewSwitchRow: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
    gap: 6,
  },
  viewSwitchBtn: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewSwitchText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  tableModeContainer: {
    gap: 12,
  },
  tableStyleRow: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    gap: 6,
  },
  tableStyleBtn: {
    flex: 1,
    borderRadius: 9,
    borderWidth: 1,
    paddingVertical: 9,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  tableStyleBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  scheduleChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingTop: 4,
  },
  scopeSwitchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  scopePill: {
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  scopePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  noDueBadge: {
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  noDueBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  scheduleChip: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  scheduleChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  subEntriesWrap: {
    gap: 6,
  },
  subEntryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 10,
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
  subEntryRemoveBtn: {
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subEntryRemoveText: {
    fontSize: 11,
    fontWeight: '800',
  },
  cardStripSection: {
    gap: 10,
  },
  cardStripHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  cardStripTitle: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  clearFilterText: {
    fontSize: 12,
    fontWeight: '700',
  },
  cardGridWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  bankCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
    minWidth: 170,
    flexGrow: 1,
    flexBasis: 175,
    maxWidth: 260,
    gap: 6,
  },
  bankCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bankCardNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
  },
  bankCardName: {
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  bankCardCount: {
    fontSize: 11,
    fontWeight: '600',
  },
  bankCardTotal: {
    fontSize: 18,
    fontWeight: '800',
  },
  bankCardRemaining: {
    fontSize: 11,
    fontWeight: '700',
  },
  filterBar: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 12,
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  tabsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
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
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  statusChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  statusChipText: {
    fontSize: 11,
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
    gap: 14,
  },
  cardsGridWide: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  paymentCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  paymentCardHalf: {
    width: '48.8%',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  cardHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  catIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catEmoji: {
    fontSize: 20,
  },
  cardTitleWrap: {
    flex: 1,
    gap: 5,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  miniBadge: {
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  miniBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  dueDayText: {
    fontSize: 11,
    fontWeight: '600',
  },
  amountCol: {
    alignItems: 'flex-end',
  },
  monthlyAmountText: {
    fontSize: 18,
    fontWeight: '900',
  },
  amountSub: {
    fontSize: 11,
    fontWeight: '600',
  },
  installmentPanel: {
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  installmentTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  installmentCounter: {
    fontSize: 12,
    fontWeight: '800',
  },
  installmentPct: {
    fontSize: 12,
    fontWeight: '700',
  },
  progressBarBg: {
    height: 7,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 999,
  },
  installmentBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  installmentDetail: {
    fontSize: 12,
    fontWeight: '600',
  },
  notesText: {
    fontSize: 12,
    lineHeight: 17,
  },
  cardActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    paddingTop: 12,
    gap: 8,
  },
  payToggleBtn: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  payToggleText: {
    fontSize: 12,
    fontWeight: '800',
  },
  secondaryActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  confirmDeleteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconActionBtn: {
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  iconActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 32,
    alignItems: 'center',
    gap: 10,
  },
  emptyEmoji: {
    fontSize: 36,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptyDesc: {
    fontSize: 13,
    textAlign: 'center',
    maxWidth: 380,
    lineHeight: 19,
  },
  emptyBtn: {
    marginTop: 6,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  emptyBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
});
