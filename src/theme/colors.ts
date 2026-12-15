import { Platform, ViewStyle } from 'react-native';
import { PortfolioAssetType, ThemeMode } from '../types/finance';

export interface ThemeColors {
  mode: ThemeMode;
  isGlass: boolean;
  bg: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  border: string;
  borderStrong: string;
  glassBg: string;
  glassElevated: string;
  glassBorder: string;
  glassPillActive: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primarySoft: string;
  primaryText: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  accent: string;
  accentSoft: string;
  cardShadow: string;
}

export const DARK_COLORS: ThemeColors = {
  mode: 'dark',
  isGlass: false,
  bg: '#0B0F17',
  surface: '#121826',
  surfaceElevated: '#1A2234',
  surfaceMuted: '#0F1420',
  border: 'rgba(148, 163, 184, 0.14)',
  borderStrong: 'rgba(148, 163, 184, 0.24)',
  glassBg: '#121826',
  glassElevated: '#1A2234',
  glassBorder: 'rgba(148, 163, 184, 0.16)',
  glassPillActive: 'rgba(59, 130, 246, 0.16)',
  text: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  primary: '#3B82F6',
  primarySoft: 'rgba(59, 130, 246, 0.14)',
  primaryText: '#FFFFFF',
  success: '#22C55E',
  successSoft: 'rgba(34, 197, 94, 0.12)',
  warning: '#F59E0B',
  warningSoft: 'rgba(245, 158, 11, 0.14)',
  danger: '#EF4444',
  dangerSoft: 'rgba(239, 68, 68, 0.14)',
  accent: '#38BDF8',
  accentSoft: 'rgba(56, 189, 248, 0.14)',
  cardShadow: 'rgba(0, 0, 0, 0.35)',
};

export const LIGHT_COLORS: ThemeColors = {
  mode: 'light',
  isGlass: false,
  bg: '#F6F7F9',
  surface: '#FFFFFF',
  surfaceElevated: '#F1F4F8',
  surfaceMuted: '#E9EEF5',
  border: '#E2E6ED',
  borderStrong: '#CBD3DF',
  glassBg: '#FFFFFF',
  glassElevated: '#F1F4F8',
  glassBorder: '#E2E6ED',
  glassPillActive: 'rgba(11, 19, 43, 0.07)',
  text: '#0B132B',
  textSecondary: '#334155',
  textMuted: '#5B677A',
  primary: '#0B132B',
  primarySoft: 'rgba(11, 19, 43, 0.07)',
  primaryText: '#FFFFFF',
  success: '#0F8A5F',
  successSoft: 'rgba(15, 138, 95, 0.09)',
  warning: '#B45309',
  warningSoft: 'rgba(180, 83, 9, 0.09)',
  danger: '#C92A2A',
  dangerSoft: 'rgba(201, 42, 42, 0.09)',
  accent: '#1D4ED8',
  accentSoft: 'rgba(29, 78, 216, 0.09)',
  cardShadow: 'rgba(11, 19, 43, 0.05)',
};

export function getThemeColors(mode: ThemeMode): ThemeColors {
  return mode === 'dark' ? DARK_COLORS : LIGHT_COLORS;
}

/**
 * Returns iOS 27 Liquid Glass frosted backdrop & specular depth shadow styling
 * cleanly across Web (`backdrop-filter`) and native iOS / Android builds.
 */
export function getLiquidGlassStyle(mode: ThemeMode, elevated = false): ViewStyle {
  const isDark = mode === 'dark';

  if (Platform.OS === 'web') {
    const blur = elevated ? 14 : 10;
    return {
      backdropFilter: `blur(${blur}px) saturate(135%)`,
      WebkitBackdropFilter: `blur(${blur}px) saturate(135%)`,
      boxShadow: isDark
        ? '0 12px 30px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.06)'
        : '0 8px 24px rgba(15, 23, 42, 0.07), inset 0 1px 0 rgba(255, 255, 255, 0.9)',
    } as unknown as ViewStyle;
  }

  return {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: elevated ? 10 : 6 },
    shadowOpacity: isDark ? 0.34 : 0.09,
    shadowRadius: elevated ? 20 : 14,
    elevation: elevated ? 8 : 4,
  };
}

export interface AccountKindPalette {
  accent: string;
  badgeBg: string;
  badgeText: string;
  cardBg: string;
  cardBorder: string;
  innerBg: string;
  pillSoftBg: string;
  headerBg: string;
  headerText: string;
  columnTint: string;
  label: string;
  shortLabel: string;
}

/**
 * Kredi (Sıcak Kehribar / Altın) ve Kredi Kartı (Okyanus Mavisi / Cyan) için
 * gece ve gündüz modlarında yüksek kontrastlı iki ayrı renk paleti döndürür.
 */
export function getAccountKindPalette(
  isLoan: boolean,
  mode: ThemeMode
): AccountKindPalette {
  if (isLoan) {
    return mode === 'dark'
      ? {
          accent: '#FBBF24',
          badgeBg: '#B45309',
          badgeText: '#FFFFFF',
          cardBg: '#302B23',
          cardBorder: 'rgba(251, 191, 36, 0.36)',
          innerBg: 'rgba(251, 191, 36, 0.10)',
          pillSoftBg: 'rgba(251, 191, 36, 0.16)',
          headerBg: '#46361D',
          headerText: '#FEF3C7',
          columnTint: 'rgba(251, 191, 36, 0.06)',
          label: '🏦 KREDİ',
          shortLabel: '🏦 KREDİ',
        }
      : {
          accent: '#B45309',
          badgeBg: '#B45309',
          badgeText: '#FFFFFF',
          cardBg: '#FFFBEB',
          cardBorder: 'rgba(180, 83, 9, 0.36)',
          innerBg: 'rgba(180, 83, 9, 0.09)',
          pillSoftBg: 'rgba(180, 83, 9, 0.13)',
          headerBg: '#FEF3C7',
          headerText: '#78350F',
          columnTint: 'rgba(180, 83, 9, 0.05)',
          label: '🏦 KREDİ',
          shortLabel: '🏦 KREDİ',
        };
  }

  return mode === 'dark'
    ? {
        accent: '#22D3EE',
        badgeBg: '#0E7490',
        badgeText: '#FFFFFF',
        cardBg: '#233138',
        cardBorder: 'rgba(34, 211, 238, 0.36)',
        innerBg: 'rgba(34, 211, 238, 0.10)',
        pillSoftBg: 'rgba(34, 211, 238, 0.16)',
        headerBg: '#1F4957',
        headerText: '#ECFEFF',
        columnTint: 'rgba(34, 211, 238, 0.06)',
        label: '💳 KREDİ KARTI',
        shortLabel: '💳 KART',
      }
    : {
        accent: '#0E7490',
        badgeBg: '#0E7490',
        badgeText: '#FFFFFF',
        cardBg: '#ECFEFF',
        cardBorder: 'rgba(14, 116, 144, 0.40)',
        innerBg: 'rgba(14, 116, 144, 0.10)',
        pillSoftBg: 'rgba(14, 116, 144, 0.14)',
        headerBg: '#CFFAFE',
        headerText: '#155E75',
        columnTint: 'rgba(14, 116, 144, 0.05)',
        label: '💳 KREDİ KARTI',
        shortLabel: '💳 KART',
      };
}

export interface PortfolioAssetPalette {
  accent: string;
  badgeBg: string;
  badgeText: string;
  cardBg: string;
  cardBorder: string;
  innerBg: string;
  pillSoftBg: string;
  label: string;
  shortLabel: string;
}

/**
 * TEFAS Fonları (Royal Indigo) ve BIST Hisseleri (Warm Amber) için
 * yüksek kontrastlı görsel ayrım paleti döndürür.
 */
export function getPortfolioAssetPalette(
  assetType: PortfolioAssetType,
  mode: ThemeMode
): PortfolioAssetPalette {
  if (assetType === 'tefas') {
    return mode === 'dark'
      ? {
          accent: '#818CF8',
          badgeBg: '#4F46E5',
          badgeText: '#FFFFFF',
          cardBg: '#2B2E3E',
          cardBorder: 'rgba(129, 140, 248, 0.42)',
          innerBg: 'rgba(129, 140, 248, 0.13)',
          pillSoftBg: 'rgba(129, 140, 248, 0.18)',
          label: '🏛️ TEFAS FONU',
          shortLabel: '🏛️ TEFAS',
        }
      : {
          accent: '#4F46E5',
          badgeBg: '#4F46E5',
          badgeText: '#FFFFFF',
          cardBg: '#EEF2FF',
          cardBorder: 'rgba(79, 70, 229, 0.35)',
          innerBg: 'rgba(79, 70, 229, 0.09)',
          pillSoftBg: 'rgba(79, 70, 229, 0.13)',
          label: '🏛️ TEFAS FONU',
          shortLabel: '🏛️ TEFAS',
        };
  }

  return mode === 'dark'
    ? {
        accent: '#FBBF24',
        badgeBg: '#D97706',
        badgeText: '#FFFFFF',
        cardBg: '#322C23',
        cardBorder: 'rgba(251, 191, 36, 0.42)',
        innerBg: 'rgba(251, 191, 36, 0.13)',
        pillSoftBg: 'rgba(251, 191, 36, 0.18)',
        label: '📊 BIST HİSSE',
        shortLabel: '📊 BIST',
      }
    : {
        accent: '#D97706',
        badgeBg: '#D97706',
        badgeText: '#FFFFFF',
        cardBg: '#FFFBEB',
        cardBorder: 'rgba(217, 119, 6, 0.35)',
        innerBg: 'rgba(217, 119, 6, 0.09)',
        pillSoftBg: 'rgba(217, 119, 6, 0.13)',
        label: '📊 BIST HİSSE',
        shortLabel: '📊 BIST',
      };
}
