import * as Clipboard from 'expo-clipboard';
import { Platform } from 'react-native';

export interface CardColorPreset {
  label: string;
  hex: string;
}

export const CARD_COLOR_PRESETS: CardColorPreset[] = [
  { label: 'Gece Lacivert', hex: '#1E1B4B' },
  { label: 'Karbon Siyah', hex: '#0F172A' },
  { label: 'Mor', hex: '#4C1D95' },
  { label: 'Zümrüt', hex: '#064E3B' },
  { label: 'Bordo', hex: '#7F1D1D' },
  { label: 'Okyanus', hex: '#0C4A6E' },
];

export function sanitizeCardDigits(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 19);
}

export function formatCardNumber(raw?: string): string {
  const digits = sanitizeCardDigits(raw ?? '');
  if (!digits) return '';
  return digits.replace(/(.{4})/g, '$1 ').trim();
}

export function maskCardNumber(raw?: string): string {
  const digits = sanitizeCardDigits(raw ?? '');
  if (digits.length < 4) return '••••';
  return `•••• •••• •••• ${digits.slice(-4)}`;
}

export function formatExpiryInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export function sanitizeCvv(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 4);
}

export function sanitizeIban(raw: string): string {
  return raw.replace(/\s+/g, '').toUpperCase().slice(0, 34);
}

export function formatIban(raw?: string): string {
  const clean = sanitizeIban(raw ?? '');
  if (!clean) return '';
  return clean.replace(/(.{4})/g, '$1 ').trim();
}

export function detectCardNetwork(raw?: string): string {
  const digits = sanitizeCardDigits(raw ?? '');
  if (/^4/.test(digits)) return 'VISA';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^(9792|65)/.test(digits)) return 'Troy';
  if (/^3[47]/.test(digits)) return 'Amex';
  return 'Kart';
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;

  try {
    const ok = await Clipboard.setStringAsync(text);
    if (ok) {
      return true;
    }
  } catch {
    // Fall through to web textarea fallback below
  }

  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      textarea.style.top = '-9999px';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return Boolean(copied);
    } catch {
      return false;
    }
  }

  return false;
}
