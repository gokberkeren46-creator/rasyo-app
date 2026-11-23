import { PortfolioAssetType, ThemeMode } from '../types/finance';

export interface ThemeColors {
  mode: ThemeMode;
  bg: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  border: string;
  borderStrong: string;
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
  bg: '#111113',
  surface: '#1B1B1F',
  surfaceElevated: '#25252B',
  surfaceMuted: '#151518',
  border: '#2E2E35',
  borderStrong: '#3F3F46',
  text: '#FAFAFA',
  textSecondary: '#D4D4D8',
  textMuted: '#A1A1AA',
  primary: '#6366F1',
  primarySoft: 'rgba(129, 140, 248, 0.16)',
  primaryText: '#FFFFFF',
  success: '#10B981',
  successSoft: 'rgba(16, 185, 129, 0.16)',
  warning: '#F59E0B',
  warningSoft: 'rgba(245, 158, 11, 0.16)',
  danger: '#EF4444',
  dangerSoft: 'rgba(239, 68, 68, 0.16)',
  accent: '#38BDF8',
  accentSoft: 'rgba(56, 189, 248, 0.16)',
  cardShadow: 'rgba(0, 0, 0, 0.50)',
};

export const LIGHT_COLORS: ThemeColors = {
  mode: 'light',
  bg: '#F1F5F9',
  surface: '#FFFFFF',
  surfaceElevated: '#F8FAFC',
  surfaceMuted: '#E2E8F0',
  border: '#E2E8F0',
  borderStrong: '#CBD5E1',
  text: '#0F172A',
  textSecondary: '#334155',
  textMuted: '#64748B',
  primary: '#4F46E5',
  primarySoft: 'rgba(79, 70, 229, 0.10)',
  primaryText: '#FFFFFF',
  success: '#059669',
  successSoft: 'rgba(5, 150, 105, 0.12)',
  warning: '#D97706',
  warningSoft: 'rgba(217, 119, 6, 0.12)',
  danger: '#DC2626',
  dangerSoft: 'rgba(220, 38, 38, 0.12)',
  accent: '#0284C7',
  accentSoft: 'rgba(2, 132, 199, 0.12)',
  cardShadow: 'rgba(15, 23, 42, 0.08)',
};

export function getThemeColors(mode: ThemeMode): ThemeColors {
  return mode === 'dark' ? DARK_COLORS : LIGHT_COLORS;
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
