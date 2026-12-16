import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFinance } from '../context/FinanceContext';
import { getThemeColors } from '../theme/colors';
import { DailyBalanceSnapshot, SnapshotDiffItem } from '../types/finance';
import { formatCurrency, formatMonthLabel } from '../utils/installmentMath';
import { formatWholeTry } from '../utils/portfolioApi';
import {
  buildCurrentDailySnapshot,
  compareDailySnapshots,
  formatSnapshotDateLabel,
} from '../utils/snapshotDiff';
import {
  loadAllDailySnapshots,
  saveDailySnapshotEverywhere,
} from '../utils/snapshotStorage';

interface BalanceHistoryModalProps {
  visible: boolean;
  onClose: () => void;
}

function formatSignedCurrency(val: number): string {
  if (Math.abs(val) < 0.01) return '0 ₺';
  return `${val > 0 ? '+' : '−'}${formatCurrency(Math.abs(val))}`;
}

export const BalanceHistoryModal: React.FC<BalanceHistoryModalProps> = ({
  visible,
  onClose,
}) => {
  const {
    themeMode,
    selectedMonth,
    items,
    incomes,
    portfolioHoldings,
    portfolioSummary,
    monthlySummary,
    monthlyIncomeSummary,
    exchangeRates,
    supabaseConfig,
    supabaseUser,
  } = useFinance();

  const colors = getThemeColors(themeMode);
  const [snapshots, setSnapshots] = useState<DailyBalanceSnapshot[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [olderDate, setOlderDate] = useState<string | null>(null);
  const [newerDate, setNewerDate] = useState<string | null>(null);
  const dateStripRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const dateStripXRef = useRef(0);

  const scrollDateStripBy = (deltaX: number) => {
    const nextX = Math.max(0, dateStripXRef.current + deltaX);
    dateStripRef.current?.scrollTo({ x: nextX, animated: true });
    dateStripXRef.current = nextX;
  };

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const s of snapshots) {
      if (s.snapshotDate && s.snapshotDate.length >= 7) {
        set.add(s.snapshotDate.slice(0, 7));
      }
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [snapshots]);

  const filteredSnapshots = useMemo(() => {
    if (monthFilter === 'all') return snapshots;
    return snapshots.filter((s) => s.snapshotDate.startsWith(monthFilter));
  }, [snapshots, monthFilter]);

  const handleSelectMonthFilter = (nextMonth: string) => {
    setMonthFilter(nextMonth);
    const nextList =
      nextMonth === 'all'
        ? snapshots
        : snapshots.filter((s) => s.snapshotDate.startsWith(nextMonth));
    if (nextList.length >= 2) {
      setNewerDate(nextList[0].snapshotDate);
      setOlderDate(nextList[1].snapshotDate);
    } else if (nextList.length === 1) {
      setNewerDate(nextList[0].snapshotDate);
      setOlderDate(null);
    } else {
      setNewerDate(null);
      setOlderDate(null);
    }
  };

  useEffect(() => {
    if (!visible) return;
    let active = true;
    void (async () => {
      try {
        const list = await loadAllDailySnapshots(supabaseConfig, supabaseUser?.id ?? null);
        if (!active) return;
        setSnapshots(list);
        setStatusNote(null);
        if (list.length >= 2) {
          setNewerDate(list[0].snapshotDate);
          setOlderDate(list[1].snapshotDate);
        } else if (list.length === 1) {
          setNewerDate(list[0].snapshotDate);
          setOlderDate(null);
        } else {
          setNewerDate(null);
          setOlderDate(null);
        }
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [visible, supabaseConfig, supabaseUser?.id]);

  const handleTakeManualSnapshot = async () => {
    setIsSaving(true);
    setStatusNote(null);
    try {
      const snap = buildCurrentDailySnapshot({
        selectedMonth,
        items,
        incomes,
        portfolioHoldings,
        portfolioSummary,
        monthlySummary,
        monthlyIncomeSummary,
        exchangeRates,
        source: 'manual',
      });
      const res = await saveDailySnapshotEverywhere(
        supabaseConfig,
        supabaseUser?.id ?? null,
        snap
      );
      setSnapshots(res.snapshots);
      if (res.snapshots.length >= 2) {
        setNewerDate(res.snapshots[0].snapshotDate);
        setOlderDate(res.snapshots[1].snapshotDate);
      } else if (res.snapshots.length === 1) {
        setNewerDate(res.snapshots[0].snapshotDate);
        setOlderDate(null);
      }
      setStatusNote(
        res.syncedToCloud
          ? `✅ ${formatSnapshotDateLabel(snap.snapshotDate)} snapshot'ı buluta kaydedildi.`
          : `✅ ${formatSnapshotDateLabel(snap.snapshotDate)} snapshot'ı yerel olarak kaydedildi.`
      );
    } finally {
      setIsSaving(false);
    }
  };

  const diffResult = useMemo(() => {
    if (!olderDate || !newerDate || olderDate === newerDate) return null;
    const o = snapshots.find((s) => s.snapshotDate === olderDate);
    const n = snapshots.find((s) => s.snapshotDate === newerDate);
    if (!o || !n) return null;
    return o.snapshotDate <= n.snapshotDate
      ? compareDailySnapshots(o, n)
      : compareDailySnapshots(n, o);
  }, [snapshots, olderDate, newerDate]);

  const renderDiffSection = (title: string, icon: string, list: SnapshotDiffItem[]) => {
    if (list.length === 0) return null;
    return (
      <View
        style={[
          styles.diffGroup,
          { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.diffGroupTitle, { color: colors.text }]}>
          {icon} {title} ({list.length})
        </Text>
        {list.map((entry) => {
          const isPositive = entry.netImpact >= 0;
          return (
            <View
              key={`${entry.id}_${entry.changeKind}`}
              style={[styles.diffRow, { backgroundColor: colors.surface }]}
            >
              <View style={styles.diffRowText}>
                <Text style={[styles.diffRowTitle, { color: colors.text }]} numberOfLines={1}>
                  {entry.title}
                </Text>
                <Text
                  style={[styles.diffRowSub, { color: colors.textMuted }]}
                  numberOfLines={1}
                >
                  {entry.subtitle}
                </Text>
              </View>
              <Text
                style={[
                  styles.diffRowImpact,
                  { color: isPositive ? colors.success : colors.danger },
                ]}
              >
                {formatSignedCurrency(entry.netImpact)}
              </Text>
            </View>
          );
        })}
      </View>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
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
          {/* Header */}
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <View style={styles.headerTextWrap}>
              <Text style={[styles.title, { color: colors.text }]}>
                🕒 Genel Bilanço Geçmişi & Değişimler
              </Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                Her gün TSİ 22:30&apos;da otomatik snapshot alınır • İki günü karşılaştır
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
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Action Bar */}
            <View style={styles.actionRow}>
              <Pressable
                onPress={() => void handleTakeManualSnapshot()}
                disabled={isSaving}
                style={({ pressed }) => [
                  styles.snapshotBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity: pressed || isSaving ? 0.8 : 1,
                  },
                ]}
              >
                <Text style={styles.snapshotBtnText}>
                  {isSaving ? 'Kaydediliyor...' : '📸 Şimdi Snapshot Al'}
                </Text>
              </Pressable>
              {statusNote && (
                <Text style={[styles.statusNote, { color: colors.success }]}>{statusNote}</Text>
              )}
            </View>

            {isLoading ? (
              <View style={styles.centerBox}>
                <ActivityIndicator color={colors.primary} />
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  Geçmiş snapshot&apos;lar yükleniyor...
                </Text>
              </View>
            ) : snapshots.length === 0 ? (
              <View
                style={[
                  styles.emptyBox,
                  { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.emptyTitle, { color: colors.text }]}>
                  Henüz kayıtlı snapshot yok
                </Text>
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  Yukarıdaki &quot;📸 Şimdi Snapshot Al&quot; butonuyla ilk kaydını hemen oluşturabilir
                  veya her gün TSİ 22:30&apos;da otomatik alınmasını bekleyebilirsin.
                </Text>
              </View>
            ) : (
              <>
                {/* Month Filter Strip */}
                {availableMonths.length > 0 && (
                  <View style={styles.miniChipsWrap}>
                    <Pressable
                      onPress={() => handleSelectMonthFilter('all')}
                      style={[
                        styles.miniChip,
                        {
                          backgroundColor:
                            monthFilter === 'all' ? colors.primarySoft : colors.surfaceMuted,
                          borderColor:
                            monthFilter === 'all' ? colors.primary : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.miniChipText,
                          { color: monthFilter === 'all' ? colors.primary : colors.text },
                        ]}
                      >
                        Tümü ({snapshots.length})
                      </Text>
                    </Pressable>
                    {availableMonths.map((mk) => {
                      const count = snapshots.filter((s) =>
                        s.snapshotDate.startsWith(mk)
                      ).length;
                      const isActive = monthFilter === mk;
                      return (
                        <Pressable
                          key={`mf_${mk}`}
                          onPress={() => handleSelectMonthFilter(mk)}
                          style={[
                            styles.miniChip,
                            {
                              backgroundColor: isActive
                                ? colors.primarySoft
                                : colors.surfaceMuted,
                              borderColor: isActive ? colors.primary : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.miniChipText,
                              { color: isActive ? colors.primary : colors.text },
                            ]}
                          >
                            {formatMonthLabel(mk, false)} ({count})
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}

                {/* Daily Snapshot Strip */}
                <View style={styles.sectionHeaderRow}>
                  <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
                    📅 Kayıtlı Günler ({filteredSnapshots.length})
                  </Text>
                  {filteredSnapshots.length > 3 && (
                    <View style={styles.stripNavRow}>
                      <Pressable
                        onPress={() => scrollDateStripBy(-280)}
                        style={[
                          styles.stripNavBtn,
                          { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                        ]}
                      >
                        <Text style={[styles.stripNavBtnText, { color: colors.text }]}>‹</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => scrollDateStripBy(280)}
                        style={[
                          styles.stripNavBtn,
                          { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                        ]}
                      >
                        <Text style={[styles.stripNavBtnText, { color: colors.text }]}>›</Text>
                      </Pressable>
                    </View>
                  )}
                </View>
                <ScrollView
                  ref={dateStripRef}
                  horizontal
                  showsHorizontalScrollIndicator={Platform.OS === 'web'}
                  onScroll={(e) => {
                    dateStripXRef.current = e.nativeEvent.contentOffset.x;
                  }}
                  scrollEventThrottle={16}
                  contentContainerStyle={styles.dateStrip}
                >
                  {filteredSnapshots.map((snap, idx) => {
                    const prev = filteredSnapshots[idx + 1];
                    const dayDelta = prev ? snap.overallNet - prev.overallNet : null;
                    const isNewer = snap.snapshotDate === newerDate;
                    const isOlder = snap.snapshotDate === olderDate;
                    return (
                      <Pressable
                        key={snap.snapshotDate}
                        onPress={() => {
                          if (!newerDate || isNewer) {
                            setNewerDate(snap.snapshotDate);
                          } else {
                            setOlderDate(snap.snapshotDate);
                          }
                        }}
                        style={[
                          styles.dateCard,
                          {
                            backgroundColor: isNewer
                              ? colors.primarySoft
                              : isOlder
                                ? colors.warningSoft
                                : colors.surfaceMuted,
                            borderColor: isNewer
                              ? colors.primary
                              : isOlder
                                ? colors.warning
                                : colors.border,
                          },
                        ]}
                      >
                        <Text style={[styles.dateCardTitle, { color: colors.text }]}>
                          {formatSnapshotDateLabel(snap.snapshotDate)}
                        </Text>
                        <Text
                          style={[
                            styles.dateCardNet,
                            {
                              color:
                                snap.overallNet >= 0 ? colors.success : colors.danger,
                            },
                          ]}
                        >
                          {snap.overallNet >= 0 ? '+' : '−'}
                          {formatCurrency(Math.abs(snap.overallNet))}
                        </Text>
                        {dayDelta !== null && (
                          <Text
                            style={[
                              styles.dateCardDelta,
                              {
                                color:
                                  dayDelta >= 0 ? colors.success : colors.danger,
                              },
                            ]}
                          >
                            {formatSignedCurrency(dayDelta)}
                          </Text>
                        )}
                        <Text style={[styles.dateCardTag, { color: colors.textMuted }]}>
                          {isNewer
                            ? 'Bitiş (Yeni)'
                            : isOlder
                              ? 'Başlangıç (Eski)'
                              : snap.source === 'cron'
                                ? '22:30 Oto'
                                : 'Manuel'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                {/* Two-date comparison selectors */}
                {filteredSnapshots.length >= 2 && (
                  <View style={styles.compareControls}>
                    <View style={styles.compareCol}>
                      <Text style={[styles.compareLabel, { color: colors.textMuted }]}>
                        Başlangıç Günü
                      </Text>
                      <View style={styles.miniChipsWrap}>
                        {filteredSnapshots.map((s) => (
                          <Pressable
                            key={`old_${s.snapshotDate}`}
                            onPress={() => setOlderDate(s.snapshotDate)}
                            style={[
                              styles.miniChip,
                              {
                                backgroundColor:
                                  olderDate === s.snapshotDate
                                    ? colors.warningSoft
                                    : colors.surfaceMuted,
                                borderColor:
                                  olderDate === s.snapshotDate
                                    ? colors.warning
                                    : colors.border,
                              },
                            ]}
                          >
                            <Text style={[styles.miniChipText, { color: colors.text }]}>
                              {formatSnapshotDateLabel(s.snapshotDate)}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                    <View style={styles.compareCol}>
                      <Text style={[styles.compareLabel, { color: colors.textMuted }]}>
                        Bitiş Günü
                      </Text>
                      <View style={styles.miniChipsWrap}>
                        {filteredSnapshots.map((s) => (
                          <Pressable
                            key={`new_${s.snapshotDate}`}
                            onPress={() => setNewerDate(s.snapshotDate)}
                            style={[
                              styles.miniChip,
                              {
                                backgroundColor:
                                  newerDate === s.snapshotDate
                                    ? colors.primarySoft
                                    : colors.surfaceMuted,
                                borderColor:
                                  newerDate === s.snapshotDate
                                    ? colors.primary
                                    : colors.border,
                              },
                            ]}
                          >
                            <Text style={[styles.miniChipText, { color: colors.text }]}>
                              {formatSnapshotDateLabel(s.snapshotDate)}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  </View>
                )}

                {/* Diff Summary & Item-by-Item Breakdown */}
                {diffResult ? (
                  <View style={styles.diffWrap}>
                    <Text style={[styles.sectionLabel, { color: colors.text }]}>
                      🔍 Neden Değişti? ({formatSnapshotDateLabel(diffResult.olderDate)} →{' '}
                      {formatSnapshotDateLabel(diffResult.newerDate)})
                    </Text>

                    <View style={styles.kpiRow}>
                      <View
                        style={[
                          styles.kpiBox,
                          { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                        ]}
                      >
                        <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>
                          Net Fark
                        </Text>
                        <Text
                          style={[
                            styles.kpiVal,
                            {
                              color:
                                diffResult.netDelta >= 0 ? colors.success : colors.danger,
                            },
                          ]}
                        >
                          {formatSignedCurrency(diffResult.netDelta)}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.kpiBox,
                          { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                        ]}
                      >
                        <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>
                          Portföy Δ
                        </Text>
                        <Text
                          style={[
                            styles.kpiVal,
                            {
                              color:
                                diffResult.portfolioDelta >= 0
                                  ? colors.success
                                  : colors.danger,
                            },
                          ]}
                        >
                          {diffResult.portfolioDelta >= 0 ? '+' : '−'}
                          {formatWholeTry(Math.abs(diffResult.portfolioDelta))}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.kpiBox,
                          { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                        ]}
                      >
                        <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>
                          Gelir Δ
                        </Text>
                        <Text
                          style={[
                            styles.kpiVal,
                            {
                              color:
                                diffResult.incomeDelta >= 0 ? colors.success : colors.danger,
                            },
                          ]}
                        >
                          {formatSignedCurrency(diffResult.incomeDelta)}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.kpiBox,
                          { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                        ]}
                      >
                        <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>
                          Borç Δ
                        </Text>
                        <Text
                          style={[
                            styles.kpiVal,
                            {
                              color:
                                diffResult.debtDelta <= 0 ? colors.success : colors.danger,
                            },
                          ]}
                        >
                          {formatSignedCurrency(diffResult.debtDelta)}
                        </Text>
                      </View>
                    </View>

                    {renderDiffSection(
                      'Borç / Kredi / Taksit Değişimleri',
                      '💳',
                      diffResult.debtChanges
                    )}
                    {renderDiffSection(
                      'Gelir & Alacak Değişimleri',
                      '💰',
                      diffResult.incomeChanges
                    )}
                    {renderDiffSection(
                      'Portföy (TEFAS + BIST) Değişimleri',
                      '📈',
                      diffResult.holdingChanges
                    )}

                    {diffResult.debtChanges.length === 0 &&
                      diffResult.incomeChanges.length === 0 &&
                      diffResult.holdingChanges.length === 0 && (
                        <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                          Bu iki tarih arasında kalem bazında değişiklik bulunmuyor.
                        </Text>
                      )}
                  </View>
                ) : (
                  <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                    Karşılaştırma yapabilmek için en az 2 farklı günün snapshot&apos;ı gereklidir.
                  </Text>
                )}
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 14,
  },
  modalCard: {
    width: '100%',
    maxWidth: 720,
    maxHeight: '90%',
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerTextWrap: {
    flex: 1,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
  },
  subtitle: {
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
    fontWeight: '800',
  },
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    padding: 16,
    gap: 14,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  },
  snapshotBtn: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  snapshotBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  statusNote: {
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
  },
  centerBox: {
    paddingVertical: 24,
    alignItems: 'center',
    gap: 8,
  },
  emptyBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  emptyText: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stripNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stripNavBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stripNavBtnText: {
    fontSize: 16,
    fontWeight: '800',
    lineHeight: 18,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '800',
  },
  dateStrip: {
    gap: 10,
    paddingVertical: 4,
  },
  dateCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 11,
    minWidth: 136,
    gap: 3,
  },
  dateCardTitle: {
    fontSize: 12,
    fontWeight: '800',
  },
  dateCardNet: {
    fontSize: 14,
    fontWeight: '900',
  },
  dateCardDelta: {
    fontSize: 11,
    fontWeight: '700',
  },
  dateCardTag: {
    fontSize: 10,
    fontWeight: '700',
    marginTop: 2,
  },
  compareControls: {
    gap: 8,
  },
  compareCol: {
    gap: 4,
  },
  compareLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  miniChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  miniChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  miniChipText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  diffWrap: {
    gap: 10,
  },
  kpiRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  kpiBox: {
    flex: 1,
    minWidth: 130,
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 2,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  kpiVal: {
    fontSize: 14,
    fontWeight: '900',
  },
  diffGroup: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  diffGroupTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  diffRow: {
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  diffRowText: {
    flex: 1,
    gap: 2,
  },
  diffRowTitle: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  diffRowSub: {
    fontSize: 11,
  },
  diffRowImpact: {
    fontSize: 13,
    fontWeight: '900',
  },
});
