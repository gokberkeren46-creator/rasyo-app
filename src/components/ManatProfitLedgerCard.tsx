import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useFinance } from '../context/FinanceContext';
import { createDynamicSupabaseClient } from '../lib/supabase';
import { getThemeColors } from '../theme/colors';
import { formatMonthLabel } from '../utils/installmentMath';

const STORAGE_KEY = '@rasyo_manat_sales_ledger_v1';

export interface ManatSaleRecord {
  id: string;
  date: string; // YYYY-MM-DD
  azn: number;
  profitTry: number;
  note?: string;
  createdAt: string;
}

function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDateTr(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return isoDate;
  const months = [
    'Oca',
    'Şub',
    'Mar',
    'Nis',
    'May',
    'Haz',
    'Tem',
    'Ağu',
    'Eyl',
    'Eki',
    'Kas',
    'Ara',
  ];
  return `${parts[2]} ${months[(parts[1] - 1) % 12]} ${parts[0]}`;
}

function formatTl(amount: number): string {
  return `${amount.toLocaleString('tr-TR', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })} TL`;
}

function formatAzn(amount: number): string {
  return `${amount.toLocaleString('tr-TR', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })} AZN`;
}

function sanitizeRecords(raw: unknown): ManatSaleRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: ManatSaleRecord[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const obj = r as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id : '';
    const date = typeof obj.date === 'string' ? obj.date : '';
    const azn = Number(obj.azn);
    const profitTry = Number(obj.profitTry);
    if (!id || !date || !Number.isFinite(azn) || azn <= 0 || !Number.isFinite(profitTry)) {
      continue;
    }
    valid.push({
      id,
      date,
      azn,
      profitTry,
      note: typeof obj.note === 'string' ? obj.note : undefined,
      createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : new Date().toISOString(),
    });
  }
  return valid.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

/**
 * Standalone Manat Sale & Profit Ledger placed right below ManatSaleCalculatorCard.
 * Completely isolated from Rasyo's main Genel Bilanço / Gelirler / Borçlar totals.
 * Persists locally in AsyncStorage and syncs across devices via Supabase user_metadata.
 */
export const ManatProfitLedgerCard: React.FC = () => {
  const { width } = useWindowDimensions();
  const isWide = width >= 820;
  const { themeMode, selectedMonth, supabaseConfig, supabaseUser } = useFinance();
  const colors = getThemeColors(themeMode);

  const [records, setRecords] = useState<ManatSaleRecord[]>([]);
  const [filterMode, setFilterMode] = useState<'month' | 'all'>('month');
  const [dateInput, setDateInput] = useState<string>(() => getTodayIso());
  const [aznInput, setAznInput] = useState<string>('');
  const [profitInput, setProfitInput] = useState<string>('');
  const [noteInput, setNoteInput] = useState<string>('');
  const [syncBadge, setSyncBadge] = useState<string | null>(null);

  const supabaseClient = useMemo(() => {
    if (!supabaseConfig?.url || !supabaseConfig?.anonKey) return null;
    try {
      return createDynamicSupabaseClient(supabaseConfig);
    } catch {
      return null;
    }
  }, [supabaseConfig]);

  // Load local records and merge with Supabase user_metadata when signed in
  useEffect(() => {
    let active = true;
    void (async () => {
      let localList: ManatSaleRecord[] = [];
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) {
          localList = sanitizeRecords(JSON.parse(raw));
          if (active) setRecords(localList);
        }
      } catch {
        // Ignore storage read errors
      }

      if (supabaseClient && supabaseUser?.id) {
        try {
          const { data } = await supabaseClient.auth.getUser();
          const cloudList = sanitizeRecords(data?.user?.user_metadata?.manat_sales);
          if (cloudList.length > 0 || localList.length > 0) {
            const byId = new Map<string, ManatSaleRecord>();
            for (const item of cloudList) byId.set(item.id, item);
            for (const item of localList) byId.set(item.id, item);
            const merged = sanitizeRecords(Array.from(byId.values()));
            if (active) setRecords(merged);
            await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
          }
        } catch {
          // Offline or unauthenticated
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [supabaseClient, supabaseUser?.id]);

  const persistRecords = async (next: ManatSaleRecord[]) => {
    setRecords(next);
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore local storage error
    }
    if (supabaseClient && supabaseUser?.id) {
      try {
        const { error } = await supabaseClient.auth.updateUser({
          data: { manat_sales: next },
        });
        if (!error) {
          setSyncBadge('Buluta kaydedildi');
          setTimeout(() => setSyncBadge(null), 1800);
        }
      } catch {
        // Offline; local copy is safe
      }
    }
  };

  const handleAddRecord = () => {
    const cleanDate = dateInput.trim();
    const aznVal = Number(aznInput.replace(/\s+/g, '').replace(',', '.'));
    const profitVal = Number(profitInput.replace(/\s+/g, '').replace(',', '.'));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return;
    if (!Number.isFinite(aznVal) || aznVal <= 0) return;
    if (!Number.isFinite(profitVal)) return;

    const entry: ManatSaleRecord = {
      id: `ms_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      date: cleanDate,
      azn: Math.round(aznVal * 100) / 100,
      profitTry: Math.round(profitVal * 100) / 100,
      note: noteInput.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    const next = sanitizeRecords([entry, ...records]);
    void persistRecords(next);
    setAznInput('');
    setProfitInput('');
    setNoteInput('');
  };

  const handleDeleteRecord = (id: string) => {
    const next = records.filter((r) => r.id !== id);
    void persistRecords(next);
  };

  const monthRecords = useMemo(
    () => records.filter((r) => r.date.startsWith(selectedMonth)),
    [records, selectedMonth]
  );

  const visibleRecords = filterMode === 'month' ? monthRecords : records;

  const summary = useMemo(() => {
    const monthAzn = monthRecords.reduce((s, r) => s + r.azn, 0);
    const monthProfit = monthRecords.reduce((s, r) => s + r.profitTry, 0);
    const allAzn = records.reduce((s, r) => s + r.azn, 0);
    const allProfit = records.reduce((s, r) => s + r.profitTry, 0);
    return { monthAzn, monthProfit, allAzn, allProfit };
  }, [monthRecords, records]);

  const monthLabel = formatMonthLabel(selectedMonth, false);

  return (
    <View
      style={[
        styles.card,
        !isWide && styles.cardCompact,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
      ]}
    >
      {/* Header + Filter Toggle */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Text style={[styles.title, { color: colors.text }]}>
            Manat Satış ve Kâr Defteri
          </Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            Bağımsız kâr takibi — Hesap &amp; Kitap genel bakiyelerine yansımaz.
            {syncBadge ? ` • ${syncBadge}` : ''}
          </Text>
        </View>

        <View
          style={[
            styles.filterSegment,
            { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
          ]}
        >
          <Pressable
            onPress={() => setFilterMode('month')}
            style={[
              styles.filterBtn,
              filterMode === 'month' && { backgroundColor: colors.primary },
            ]}
          >
            <Text
              style={[
                styles.filterBtnText,
                {
                  color:
                    filterMode === 'month' ? colors.primaryText : colors.textSecondary,
                },
              ]}
            >
              {monthLabel} ({monthRecords.length})
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setFilterMode('all')}
            style={[
              styles.filterBtn,
              filterMode === 'all' && { backgroundColor: colors.primary },
            ]}
          >
            <Text
              style={[
                styles.filterBtnText,
                {
                  color: filterMode === 'all' ? colors.primaryText : colors.textSecondary,
                },
              ]}
            >
              Tüm Aylar ({records.length})
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Summary Strip */}
      <View style={[styles.summaryStrip, { borderTopColor: colors.border }]}>
        <View style={styles.summaryItem}>
          <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>
            {monthLabel} Satılan
          </Text>
          <Text style={[styles.summaryVal, { color: colors.text }]}>
            {formatAzn(summary.monthAzn)}
          </Text>
        </View>

        <View
          style={[
            styles.summaryItem,
            { borderLeftWidth: 1, borderLeftColor: colors.border, paddingLeft: 14 },
          ]}
        >
          <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>
            {monthLabel} Net Kâr
          </Text>
          <Text style={[styles.summaryVal, { color: colors.success }]}>
            +{formatTl(summary.monthProfit)}
          </Text>
        </View>

        <View
          style={[
            styles.summaryItem,
            { borderLeftWidth: 1, borderLeftColor: colors.border, paddingLeft: 14 },
          ]}
        >
          <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>
            Tüm Zamanlar Kâr
          </Text>
          <Text style={[styles.summaryVal, { color: colors.success }]}>
            +{formatTl(summary.allProfit)}
          </Text>
        </View>
      </View>

      {/* Manual Mini Entry Form */}
      <View style={[styles.formRow, { borderTopColor: colors.border }]}>
        <View
          style={[
            styles.fieldBox,
            styles.dateField,
            { backgroundColor: colors.surfaceElevated, borderColor: colors.borderStrong },
          ]}
        >
          <TextInput
            value={dateInput}
            onChangeText={setDateInput}
            placeholder="YYYY-AA-GG"
            placeholderTextColor={colors.textMuted}
            style={[styles.inputText, { color: colors.text }]}
          />
        </View>

        <View
          style={[
            styles.fieldBox,
            styles.numField,
            { backgroundColor: colors.surfaceElevated, borderColor: colors.borderStrong },
          ]}
        >
          <TextInput
            value={aznInput}
            onChangeText={setAznInput}
            keyboardType="decimal-pad"
            placeholder="Satılan"
            placeholderTextColor={colors.textMuted}
            style={[styles.inputText, { color: colors.text }]}
          />
          <Text style={[styles.unitTag, { color: colors.textMuted }]}>AZN</Text>
        </View>

        <View
          style={[
            styles.fieldBox,
            styles.numField,
            { backgroundColor: colors.surfaceElevated, borderColor: colors.borderStrong },
          ]}
        >
          <TextInput
            value={profitInput}
            onChangeText={setProfitInput}
            keyboardType="decimal-pad"
            placeholder="Kâr"
            placeholderTextColor={colors.textMuted}
            style={[styles.inputText, { color: colors.text }]}
          />
          <Text style={[styles.unitTag, { color: colors.textMuted }]}>TL</Text>
        </View>

        <View
          style={[
            styles.fieldBox,
            styles.noteField,
            { backgroundColor: colors.surfaceElevated, borderColor: colors.borderStrong },
          ]}
        >
          <TextInput
            value={noteInput}
            onChangeText={setNoteInput}
            placeholder="Not (opsiyonel)"
            placeholderTextColor={colors.textMuted}
            style={[styles.inputText, { color: colors.text }]}
          />
        </View>

        <Pressable
          onPress={handleAddRecord}
          style={({ pressed }) => [
            styles.addBtn,
            {
              backgroundColor: colors.primary,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <Text style={[styles.addBtnText, { color: colors.primaryText }]}>
            Satış Ekle
          </Text>
        </Pressable>
      </View>

      {/* Records List */}
      {visibleRecords.length === 0 ? (
        <View style={[styles.emptyBox, { borderTopColor: colors.border }]}>
          <Text style={[styles.emptyText, { color: colors.textMuted }]}>
            {filterMode === 'month'
              ? `${monthLabel} için henüz manat satış kaydı yok.`
              : 'Henüz manat satış kaydı eklenmedi.'}
          </Text>
        </View>
      ) : (
        <View style={[styles.tableWrap, { borderTopColor: colors.border }]}>
          {visibleRecords.map((rec) => (
            <View
              key={rec.id}
              style={[styles.recordRow, { borderBottomColor: colors.border }]}
            >
              <View style={styles.recordLeft}>
                <Text style={[styles.recordDate, { color: colors.text }]}>
                  {formatDateTr(rec.date)}
                </Text>
                {rec.note ? (
                  <Text
                    numberOfLines={1}
                    style={[styles.recordNote, { color: colors.textMuted }]}
                  >
                    · {rec.note}
                  </Text>
                ) : null}
              </View>

              <View style={styles.recordRight}>
                <Text style={[styles.recordAzn, { color: colors.textSecondary }]}>
                  {formatAzn(rec.azn)}
                </Text>
                <Text
                  style={[
                    styles.recordProfit,
                    { color: rec.profitTry >= 0 ? colors.success : colors.danger },
                  ]}
                >
                  {rec.profitTry >= 0 ? `+${formatTl(rec.profitTry)}` : formatTl(rec.profitTry)}
                </Text>
                <Pressable
                  onPress={() => handleDeleteRecord(rec.id)}
                  hitSlop={8}
                  style={({ pressed }) => [
                    styles.delBtn,
                    {
                      borderColor: colors.border,
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.delBtnText, { color: colors.textMuted }]}>Sil</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    width: '100%',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 20,
    paddingVertical: 16,
    gap: 14,
    overflow: 'hidden',
  },
  cardCompact: {
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  headerLeft: {
    gap: 2,
    flexShrink: 1,
    minWidth: 180,
  },
  title: {
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: -0.25,
  },
  subtitle: {
    fontSize: 12.5,
  },
  filterSegment: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 8,
    padding: 2,
    gap: 2,
  },
  filterBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  filterBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  summaryStrip: {
    borderTopWidth: 1,
    paddingTop: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  summaryItem: {
    flex: 1,
    minWidth: 110,
    gap: 2,
  },
  summaryLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  summaryVal: {
    fontSize: 16,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  formRow: {
    borderTopWidth: 1,
    paddingTop: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  fieldBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 10,
    height: 38,
    overflow: 'hidden',
  },
  dateField: {
    width: 124,
  },
  numField: {
    width: 128,
  },
  noteField: {
    flex: 1,
    minWidth: 130,
  },
  inputText: {
    flex: 1,
    minWidth: 0,
    width: '100%',
    fontSize: 13.5,
    fontWeight: '600',
    paddingVertical: 0,
    fontVariant: ['tabular-nums'],
  },
  unitTag: {
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 6,
    flexShrink: 0,
  },
  addBtn: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  emptyBox: {
    borderTopWidth: 1,
    paddingTop: 12,
  },
  emptyText: {
    fontSize: 13,
  },
  tableWrap: {
    borderTopWidth: 1,
  },
  recordRow: {
    borderBottomWidth: 1,
    paddingVertical: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  recordLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    minWidth: 120,
  },
  recordDate: {
    fontSize: 13.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  recordNote: {
    fontSize: 13,
    flexShrink: 1,
  },
  recordRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  recordAzn: {
    fontSize: 13.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  recordProfit: {
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  delBtn: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  delBtnText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
});
