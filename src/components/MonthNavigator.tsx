import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ThemeColors } from '../theme/colors';
import { formatMonthLabel, getCurrentMonthKey } from '../utils/installmentMath';
import { AppIcon } from './AppIcon';

interface MonthNavigatorProps {
  selectedMonth: string;
  onShiftMonth: (delta: number) => void;
  onGoToCurrent: () => void;
  colors: ThemeColors;
  compact?: boolean;
}

export const MonthNavigator: React.FC<MonthNavigatorProps> = ({
  selectedMonth,
  onShiftMonth,
  onGoToCurrent,
  colors,
  compact = false,
}) => {
  const isCurrentMonth = selectedMonth === getCurrentMonthKey();

  return (
    <View style={[styles.container, compact && styles.containerCompact]}>
      {!isCurrentMonth && (
        <Pressable
          onPress={onGoToCurrent}
          style={({ pressed }) => [
            styles.todayBtn,
            {
              backgroundColor: colors.primarySoft,
              borderColor: colors.primary,
              opacity: pressed ? 0.8 : 1,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 5,
            },
          ]}
        >
          <AppIcon name="pin" size={14} color={colors.primary} />
          <Text style={[styles.todayBtnText, { color: colors.primary }]}>Bugüne Dön</Text>
        </Pressable>
      )}

      <View
        style={[
          styles.pill,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        <Pressable
          onPress={() => onShiftMonth(-1)}
          accessibilityLabel="Önceki Ay"
          style={({ pressed }) => [
            styles.arrowBtn,
            { backgroundColor: pressed ? colors.surfaceMuted : 'transparent' },
          ]}
        >
          <AppIcon name="chevron-left" size={17} color={colors.text} />
        </Pressable>

        <View style={styles.labelWrap}>
          <AppIcon name="calendar" size={15} color={colors.primary} />
          <Text style={[styles.monthText, { color: colors.text }]}>
            {formatMonthLabel(selectedMonth)}
          </Text>
          {isCurrentMonth && (
            <View style={[styles.currentDot, { backgroundColor: colors.success }]} />
          )}
        </View>

        <Pressable
          onPress={() => onShiftMonth(1)}
          accessibilityLabel="Sonraki Ay"
          style={({ pressed }) => [
            styles.arrowBtn,
            { backgroundColor: pressed ? colors.surfaceMuted : 'transparent' },
          ]}
        >
          <AppIcon name="chevron-right" size={17} color={colors.text} />
        </Pressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  containerCompact: {
    gap: 8,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  arrowBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowText: {
    fontSize: 22,
    fontWeight: '600',
    lineHeight: 24,
  },
  labelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
  },
  monthText: {
    fontSize: 15,
    fontWeight: '700',
  },
  currentDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  todayBtn: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  todayBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
