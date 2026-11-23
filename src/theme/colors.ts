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
  isGlass: true,
  bg: '#09090D',
  surface: 'rgba(26, 27, 36, 0.78)',
  surfaceElevated: 'rgba(40, 42, 54, 0.74)',
  surfaceMuted: 'rgba(18, 19, 26, 0.88)',
  border: 'rgba(255, 255, 255, 0.11)',
  borderStrong: 'rgba(255, 255, 255, 0.19)',
  glassBg: 'rgba(22, 23, 32, 0.72)',
  glassElevated: 'rgba(42, 44, 58, 0.70)',
  glassBorder: 'rgba(255, 255, 255, 0.16)',
  glassPillActive: 'rgba(10, 132, 255, 0.22)',
  text: '#FAFAFA',
  textSecondary: '#D4D4D8',
  textMuted: '#A1A1AA',
  primary: '#0A84FF',
  primarySoft: 'rgba(10, 132, 255, 0.18)',
  primaryText: '#FFFFFF',
  success: '#30D158',
  successSoft: 'rgba(48, 209, 88, 0.16)',
  warning: '#FF9F0A',
  warningSoft: 'rgba(255, 159, 10, 0.16)',
  danger: '#FF453A',
  dangerSoft: 'rgba(255, 69, 58, 0.18)',
  accent: '#5AC8FA',
  accentSoft: 'rgba(90, 200, 250, 0.16)',
  cardShadow: 'rgba(0, 0, 0, 0.55)',
};

export const LIGHT_COLORS: ThemeColors = {
  mode: 'light',
  isGlass: true,
  bg: '#EDF2F7',
  surface: 'rgba(255, 255, 255, 0.78)',
  surfaceElevated: 'rgba(255, 255, 255, 0.65)',
  surfaceMuted: 'rgba(226, 232, 240, 0.72)',
  border: 'rgba(15, 23, 42, 0.08)',
  borderStrong: 'rgba(15, 23, 42, 0.16)',
  glassBg: 'rgba(255, 255, 255, 0.74)',
  glassElevated: 'rgba(255, 255, 255, 0.88)',
  glassBorder: 'rgba(255, 255, 255, 0.92)',
  glassPillActive: 'rgba(0, 122, 255, 0.14)',
  text: '#0F172A',
  textSecondary: '#334155',
  textMuted: '#64748B',
  primary: '#007AFF',
  primarySoft: 'rgba(0, 122, 255, 0.12)',
  primaryText: '#FFFFFF',
  success: '#16A34A',
  successSoft: 'rgba(22, 163, 74, 0.12)',
  warning: '#D97706',
  warningSoft: 'rgba(217, 119, 6, 0.12)',
  danger: '#DC2626',
  dangerSoft: 'rgba(220, 38, 38, 0.12)',
  accent: '#0284C7',
  accentSoft: 'rgba(2, 132, 199, 0.12)',
  cardShadow: 'rgba(15, 23, 42, 0.10)',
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
    const blur = elevated ? 28 : 22;
    return {
      backdropFilter: `blur(${blur}px) saturate(185%)`,
      WebkitBackdropFilter: `blur(${blur}px) saturate(185%)`,
      boxShadow: isDark
        ? '0 14px 38px rgba(0, 0, 0, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.08)'
        : '0 12px 32px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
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
          cardBg: '#211D17',
          cardBorder: 'rgba(251, 191, 36, 0.36)',
          innerBg: 'rgba(251, 191, 36, 0.10)',
          pillSoftBg: 'rgba(251, 191, 36, 0.16)',
          headerBg: '#3D290D',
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
        cardBg: '#162126',
        cardBorder: 'rgba(34, 211, 238, 0.36)',
        innerBg: 'rgba(34, 211, 238, 0.10)',
        pillSoftBg: 'rgba(34, 211, 238, 0.16)',
        headerBg: '#163D4A',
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
          cardBg: '#1C1D28',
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
        cardBg: '#221D15',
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
