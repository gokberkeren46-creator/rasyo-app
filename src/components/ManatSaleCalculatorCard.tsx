import * as Clipboard from 'expo-clipboard';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useFinance } from '../context/FinanceContext';
import { getThemeColors } from '../theme/colors';
import { formatCurrency } from '../utils/installmentMath';
import { AnimatedNumber } from './AnimatedNumber';

const MARGIN_OPTIONS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5] as const;
const QUICK_AZN_PRESETS = [100, 250, 500, 1000] as const;

function formatRate(rate: number): string {
  return rate.toLocaleString('tr-TR', {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
}

function formatMarginLabel(pct: number): string {
  return `%${pct.toLocaleString('tr-TR', {
    minimumFractionDigits: pct % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 1,
  })}`;
}

/**
 * Quick AZN (Manat) Sale Calculator placed directly beneath the live AZN rate bar.
 * Uses the live Google Finance / FX rate (`exchangeRates.aznToTry`) without modifying
 * any Rasyo balances. Side-by-side on Web/wide screens, stacked on mobile.
 */
export const ManatSaleCalculatorCard: React.FC = () => {
  const { width } = useWindowDimensions();
  const isWide = width >= 820;
  const { themeMode, exchangeRates } = useFinance();
  const colors = getThemeColors(themeMode);

  const [aznInput, setAznInput] = useState<string>('100');
  const [marginPct, setMarginPct] = useState<number>(1);
  const [copiedKey, setCopiedKey] = useState<'exact' | 'rounded' | null>(null);

  const parsedAzn = useMemo(() => {
    const cleaned = aznInput.replace(/\s+/g, '').replace(',', '.');
    const n = Number(cleaned);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [aznInput]);

  const calc = useMemo(() => {
    const baseRate = exchangeRates.aznToTry > 0 ? exchangeRates.aznToTry : 0;
    const sellRate = baseRate * (1 + marginPct / 100);
    const baseTotalTry = parsedAzn * baseRate;
    const exactTotalTry = parsedAzn * sellRate;
    const rounded5Try = Math.round(exactTotalTry / 5) * 5;
    const profitTry = exactTotalTry - baseTotalTry;
    return {
      baseRate,
      sellRate,
      baseTotalTry,
      exactTotalTry,
      rounded5Try,
      profitTry,
    };
  }, [exchangeRates.aznToTry, marginPct, parsedAzn]);

  const handleCopy = async (amount: number, kind: 'exact' | 'rounded') => {
    try {
      const text =
        kind === 'rounded'
          ? `${Math.round(amount)} ₺`
          : formatCurrency(amount);
      await Clipboard.setStringAsync(text);
      setCopiedKey(kind);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === kind ? null : prev));
      }, 1600);
    } catch {
      // Ignore clipboard failures on restricted contexts
    }
  };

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
      <View style={[styles.layoutRow, isWide && styles.layoutRowWide]}>
        {/* Left / Top: Amount & Profit Margin Controls */}
        <View
          style={[
            styles.controlsCol,
            isWide && {
              borderRightWidth: 1,
              borderRightColor: colors.border,
              paddingRight: 20,
            },
          ]}
        >
          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: colors.text }]}>
              Manat Satış Hesaplayıcı
            </Text>
            <Text style={[styles.rateHint, { color: colors.textMuted }]}>
              Baz kur: 1 AZN = {formatRate(calc.baseRate)} ₺
            </Text>
          </View>

          {/* Amount input + Quick presets */}
          <View style={styles.inputRow}>
            <View
              style={[
                styles.inputBox,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.borderStrong,
                },
              ]}
            >
              <TextInput
                value={aznInput}
                onChangeText={setAznInput}
                keyboardType="decimal-pad"
                placeholder="100"
                placeholderTextColor={colors.textMuted}
                style={[styles.aznInput, { color: colors.text }]}
              />
              <Text style={[styles.aznUnit, { color: colors.textMuted }]}>AZN</Text>
            </View>

            <View style={styles.presetRow}>
              {QUICK_AZN_PRESETS.map((preset) => {
                const active = parsedAzn === preset;
                return (
                  <Pressable
                    key={preset}
                    onPress={() => setAznInput(String(preset))}
                    style={({ pressed }) => [
                      styles.presetChip,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceElevated,
                        borderColor: active ? colors.primary : colors.border,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.presetText,
                        { color: active ? colors.primaryText : colors.textSecondary },
                      ]}
                    >
                      {preset}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Profit Margin Selector (%0.5 - %3.5) */}
          <View style={styles.marginBlock}>
            <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>
              Satış Kâr Oranı
            </Text>
            <View style={styles.marginRow}>
              {MARGIN_OPTIONS.map((pct) => {
                const active = marginPct === pct;
                return (
                  <Pressable
                    key={pct}
                    onPress={() => setMarginPct(pct)}
                    style={({ pressed }) => [
                      styles.marginBtn,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceElevated,
                        borderColor: active ? colors.primary : colors.border,
                        opacity: pressed ? 0.82 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.marginBtnText,
                        { color: active ? colors.primaryText : colors.textSecondary },
                      ]}
                    >
                      {formatMarginLabel(pct)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        {/* Right / Bottom: Calculated Sale Result */}
        <View
          style={[
            styles.resultCol,
            isWide
              ? { paddingLeft: 20 }
              : { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 14 },
          ]}
        >
          <View style={styles.resultTopRow}>
            <Text style={[styles.resultCaption, { color: colors.textMuted }]}>
              Satış Kuru ({formatMarginLabel(marginPct)} kâr)
            </Text>
            <Text style={[styles.sellRateValue, { color: colors.text }]}>
              1 AZN = {formatRate(calc.sellRate)} ₺
            </Text>
          </View>

          <View style={styles.mainAmountBlock}>
            <Text style={[styles.mainAmountLabel, { color: colors.textMuted }]}>
              Alınacak Toplam Tutar ({parsedAzn.toLocaleString('tr-TR')} AZN)
            </Text>
            <AnimatedNumber
              value={calc.exactTotalTry}
              formatter={(v) => formatCurrency(v)}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              style={[styles.mainAmountValue, { color: colors.text }]}
            />
          </View>

          <View style={[styles.subStatsRow, { borderTopColor: colors.border }]}>
            <View style={styles.subStatItem}>
              <Text style={[styles.subStatLabel, { color: colors.textMuted }]}>
                5 ₺ Yuvarlanmış
              </Text>
              <AnimatedNumber
                value={calc.rounded5Try}
                formatter={(v) =>
                  `${Math.round(v).toLocaleString('tr-TR')} ₺`
                }
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                style={[styles.subStatValue, { color: colors.text }]}
              />
            </View>

            <View
              style={[
                styles.subStatItem,
                { borderLeftWidth: 1, borderLeftColor: colors.border, paddingLeft: 14 },
              ]}
            >
              <Text style={[styles.subStatLabel, { color: colors.textMuted }]}>
                Net Satış Kârı
              </Text>
              <AnimatedNumber
                value={calc.profitTry}
                formatter={(v) => `+${formatCurrency(v)}`}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                style={[styles.subStatValue, { color: colors.success }]}
              />
            </View>
          </View>

          <View style={styles.copyRow}>
            <Pressable
              onPress={() => void handleCopy(calc.exactTotalTry, 'exact')}
              style={({ pressed }) => [
                styles.copyBtn,
                {
                  backgroundColor: colors.primary,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Text style={[styles.copyBtnText, { color: colors.primaryText }]}>
                {copiedKey === 'exact' ? 'Kopyalandı ✓' : 'Tam Tutarı Kopyala'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => void handleCopy(calc.rounded5Try, 'rounded')}
              style={({ pressed }) => [
                styles.copyBtn,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderWidth: 1,
                  borderColor: colors.borderStrong,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <Text style={[styles.copyBtnText, { color: colors.text }]}>
                {copiedKey === 'rounded' ? 'Kopyalandı ✓' : 'Yuvarlanmışı Kopyala'}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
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
    overflow: 'hidden',
  },
  cardCompact: {
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  layoutRow: {
    gap: 16,
  },
  layoutRowWide: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 0,
  },
  controlsCol: {
    flex: 1.15,
    gap: 12,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 8,
  },
  title: {
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: -0.25,
  },
  rateHint: {
    fontSize: 12.5,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  inputRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 40,
    minWidth: 132,
    flexGrow: 1,
    maxWidth: 190,
  },
  aznInput: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    paddingVertical: 0,
    fontVariant: ['tabular-nums'],
  },
  aznUnit: {
    fontSize: 13,
    fontWeight: '700',
    marginLeft: 6,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  presetChip: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  presetText: {
    fontSize: 12.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  marginBlock: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  marginRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  marginBtn: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  marginBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  resultCol: {
    flex: 1,
    justifyContent: 'space-between',
    gap: 12,
    minWidth: 0,
  },
  resultTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 6,
  },
  resultCaption: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  sellRateValue: {
    fontSize: 13.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  mainAmountBlock: {
    gap: 2,
    minWidth: 0,
  },
  mainAmountLabel: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  mainAmountValue: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.7,
  },
  subStatsRow: {
    borderTopWidth: 1,
    paddingTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  subStatItem: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  subStatLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  subStatValue: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  copyRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  copyBtn: {
    flex: 1,
    minWidth: 130,
    borderRadius: 9,
    paddingVertical: 9,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
});
