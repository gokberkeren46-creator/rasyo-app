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
import { AnimatedNumber } from './AnimatedNumber';

const MARGIN_OPTIONS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5] as const;
const QUICK_AZN_PRESETS = [100, 250, 500, 1000] as const;
const QUICK_TRY_PRESETS = [5000, 10000, 25000, 50000] as const;

type SaleDirection = 'azn_to_try' | 'try_to_azn';

function formatRate(rate: number): string {
  return rate.toLocaleString('tr-TR', {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
}

function formatTl(amount: number): string {
  return `${amount.toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} TL`;
}

function formatAzn(amount: number): string {
  return `${amount.toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} AZN`;
}

function formatMarginLabel(pct: number): string {
  return `%${pct.toLocaleString('tr-TR', {
    minimumFractionDigits: pct % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 1,
  })}`;
}

/**
 * Bidirectional AZN <-> TRY Sale Calculator placed directly beneath the live AZN rate bar.
 * Uses the live Google Finance / FX rate (`exchangeRates.aznToTry`) without modifying
 * any Rasyo balances. Side-by-side on Web/wide screens, stacked on mobile.
 */
export const ManatSaleCalculatorCard: React.FC = () => {
  const { width } = useWindowDimensions();
  const isWide = width >= 820;
  const { themeMode, exchangeRates } = useFinance();
  const colors = getThemeColors(themeMode);

  const [direction, setDirection] = useState<SaleDirection>('azn_to_try');
  const [amountInput, setAmountInput] = useState<string>('100');
  const [marginPct, setMarginPct] = useState<number>(1);
  const [copiedKey, setCopiedKey] = useState<'exact' | 'rounded' | null>(null);

  const parsedInput = useMemo(() => {
    const cleaned = amountInput.replace(/\s+/g, '').replace(',', '.');
    const n = Number(cleaned);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [amountInput]);

  const handleSwitchDirection = (next: SaleDirection) => {
    if (next === direction) return;
    setDirection(next);
    setAmountInput(next === 'azn_to_try' ? '100' : '10000');
    setCopiedKey(null);
  };

  const calc = useMemo(() => {
    const baseRate = exchangeRates.aznToTry > 0 ? exchangeRates.aznToTry : 0;
    const sellRate = baseRate * (1 + marginPct / 100);

    if (direction === 'azn_to_try') {
      const baseTotalTry = parsedInput * baseRate;
      const exactTotalTry = parsedInput * sellRate;
      const rounded5Try = Math.round(exactTotalTry / 5) * 5;
      const profitTry = exactTotalTry - baseTotalTry;
      return {
        baseRate,
        sellRate,
        exactPrimary: exactTotalTry,
        roundedPrimary: rounded5Try,
        profitTry,
      };
    }

    // TL -> AZN: buyer gives `parsedInput` TRY, how many AZN to give at sellRate?
    const exactAzn = sellRate > 0 ? parsedInput / sellRate : 0;
    const roundedAzn = Math.round(exactAzn);
    const profitTry = parsedInput - exactAzn * baseRate;
    return {
      baseRate,
      sellRate,
      exactPrimary: exactAzn,
      roundedPrimary: roundedAzn,
      profitTry,
    };
  }, [direction, exchangeRates.aznToTry, marginPct, parsedInput]);

  const handleCopy = async (amount: number, kind: 'exact' | 'rounded') => {
    try {
      let text: string;
      if (direction === 'azn_to_try') {
        text = kind === 'rounded' ? `${Math.round(amount)} TL` : formatTl(amount);
      } else {
        text = kind === 'rounded' ? `${Math.round(amount)} AZN` : formatAzn(amount);
      }
      await Clipboard.setStringAsync(text);
      setCopiedKey(kind);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === kind ? null : prev));
      }, 1600);
    } catch {
      // Ignore clipboard failures on restricted contexts
    }
  };

  const presets = direction === 'azn_to_try' ? QUICK_AZN_PRESETS : QUICK_TRY_PRESETS;
  const inputUnit = direction === 'azn_to_try' ? 'AZN' : 'TL';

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
        {/* Left / Top: Direction, Amount & Profit Margin Controls */}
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
            <View style={styles.titleLeft}>
              <Text style={[styles.title, { color: colors.text }]}>
                Manat Satış Hesaplayıcı
              </Text>
              <View
                style={[
                  styles.directionSegment,
                  { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                ]}
              >
                <Pressable
                  onPress={() => handleSwitchDirection('azn_to_try')}
                  style={[
                    styles.dirBtn,
                    direction === 'azn_to_try' && { backgroundColor: colors.primary },
                  ]}
                >
                  <Text
                    style={[
                      styles.dirBtnText,
                      {
                        color:
                          direction === 'azn_to_try'
                            ? colors.primaryText
                            : colors.textSecondary,
                      },
                    ]}
                  >
                    AZN → TL
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => handleSwitchDirection('try_to_azn')}
                  style={[
                    styles.dirBtn,
                    direction === 'try_to_azn' && { backgroundColor: colors.primary },
                  ]}
                >
                  <Text
                    style={[
                      styles.dirBtnText,
                      {
                        color:
                          direction === 'try_to_azn'
                            ? colors.primaryText
                            : colors.textSecondary,
                      },
                    ]}
                  >
                    TL → AZN
                  </Text>
                </Pressable>
              </View>
            </View>
            <Text style={[styles.rateHint, { color: colors.textMuted }]}>
              Baz kur: 1 AZN = {formatRate(calc.baseRate)} TL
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
                value={amountInput}
                onChangeText={setAmountInput}
                keyboardType="decimal-pad"
                placeholder={direction === 'azn_to_try' ? '100' : '10000'}
                placeholderTextColor={colors.textMuted}
                style={[styles.aznInput, { color: colors.text }]}
              />
              <Text style={[styles.aznUnit, { color: colors.textMuted }]}>{inputUnit}</Text>
            </View>

            <View style={styles.presetRow}>
              {presets.map((preset) => {
                const active = parsedInput === preset;
                return (
                  <Pressable
                    key={preset}
                    onPress={() => setAmountInput(String(preset))}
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
                      {preset.toLocaleString('tr-TR')}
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
              1 AZN = {formatRate(calc.sellRate)} TL
            </Text>
          </View>

          <View style={styles.mainAmountBlock}>
            <Text style={[styles.mainAmountLabel, { color: colors.textMuted }]}>
              {direction === 'azn_to_try'
                ? `Alınacak Toplam Tutar (${parsedInput.toLocaleString('tr-TR')} AZN)`
                : `Verilecek Manat (${parsedInput.toLocaleString('tr-TR')} TL karşılığı)`}
            </Text>
            <AnimatedNumber
              value={calc.exactPrimary}
              formatter={(v) =>
                direction === 'azn_to_try' ? formatTl(v) : formatAzn(v)
              }
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              style={[styles.mainAmountValue, { color: colors.text }]}
            />
          </View>

          <View style={[styles.subStatsRow, { borderTopColor: colors.border }]}>
            <View style={styles.subStatItem}>
              <Text style={[styles.subStatLabel, { color: colors.textMuted }]}>
                {direction === 'azn_to_try' ? '5 TL Yuvarlanmış' : 'Tam Manat (Yuvarlanmış)'}
              </Text>
              <AnimatedNumber
                value={calc.roundedPrimary}
                formatter={(v) =>
                  direction === 'azn_to_try'
                    ? `${Math.round(v).toLocaleString('tr-TR')} TL`
                    : `${Math.round(v).toLocaleString('tr-TR')} AZN`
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
                formatter={(v) => `+${formatTl(v)}`}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                style={[styles.subStatValue, { color: colors.success }]}
              />
            </View>
          </View>

          <View style={styles.copyRow}>
            <Pressable
              onPress={() => void handleCopy(calc.exactPrimary, 'exact')}
              style={({ pressed }) => [
                styles.copyBtn,
                {
                  backgroundColor: colors.primary,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Text style={[styles.copyBtnText, { color: colors.primaryText }]}>
                {copiedKey === 'exact'
                  ? 'Kopyalandı ✓'
                  : direction === 'azn_to_try'
                    ? 'Tam Tutarı Kopyala'
                    : 'Tam AZN Kopyala'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => void handleCopy(calc.roundedPrimary, 'rounded')}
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
    alignItems: 'center',
    gap: 8,
  },
  titleLeft: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  },
  title: {
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: -0.25,
  },
  directionSegment: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 8,
    padding: 2,
    gap: 2,
  },
  dirBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
  },
  dirBtnText: {
    fontSize: 12,
    fontWeight: '700',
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
    width: 170,
    overflow: 'hidden',
  },
  aznInput: {
    flex: 1,
    minWidth: 0,
    width: '100%',
    fontSize: 16,
    fontWeight: '700',
    paddingVertical: 0,
    fontVariant: ['tabular-nums'],
  },
  aznUnit: {
    fontSize: 13,
    fontWeight: '700',
    marginLeft: 8,
    flexShrink: 0,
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
