import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Polygon, Rect } from 'react-native-svg';
import { IncomeCurrency } from '../types/finance';

interface CurrencyFlagIconProps {
  currency: IncomeCurrency;
  width?: number;
  height?: number;
}

const FLAG_META: Record<IncomeCurrency, { label: string }> = {
  TRY: { label: '🇹🇷 Türkiye Bayrağı' },
  AZN: { label: '🇦🇿 Azerbaycan Bayrağı' },
  USD: { label: '🇺🇸 Amerika Bayrağı' },
  EUR: { label: '🇪🇺 Avrupa Birliği Bayrağı' },
};

const US_RED_STRIPE_YS = [0, 3.69, 7.38, 11.08, 14.77, 18.46, 22.15];
const US_STAR_DOTS: [number, number][] = [
  [2.2, 2.3],
  [5.8, 2.3],
  [9.4, 2.3],
  [13.0, 2.3],
  [4.0, 4.38],
  [7.6, 4.38],
  [11.2, 4.38],
  [2.2, 6.46],
  [5.8, 6.46],
  [9.4, 6.46],
  [13.0, 6.46],
  [4.0, 8.54],
  [7.6, 8.54],
  [11.2, 8.54],
  [2.2, 10.62],
  [5.8, 10.62],
  [9.4, 10.62],
  [13.0, 10.62],
];

function buildFivePointStar(cx: number, cy: number, outerR: number, innerR: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const rad = ((-90 + i * 36) * Math.PI) / 180;
    pts.push(`${(cx + r * Math.cos(rad)).toFixed(2)},${(cy + r * Math.sin(rad)).toFixed(2)}`);
  }
  return pts.join(' ');
}

const EU_STARS = Array.from({ length: 12 }, (_, idx) => {
  const rad = ((idx * 30 - 90) * Math.PI) / 180;
  return buildFivePointStar(18 + 7.2 * Math.cos(rad), 12 + 7.2 * Math.sin(rad), 1.35, 0.55);
});

export const CurrencyFlagIcon: React.FC<CurrencyFlagIconProps> = ({
  currency,
  width = 24,
  height = 16,
}) => {
  const meta = FLAG_META[currency] ?? FLAG_META.TRY;

  return (
    <View
      accessibilityLabel={meta.label}
      style={[styles.flagWrap, { width, height }]}
    >
      <Svg width={width} height={height} viewBox="0 0 36 24">
        {currency === 'TRY' && (
          <>
            <Rect x="0" y="0" width="36" height="24" fill="#E30A17" />
            <Circle cx="13.2" cy="12" r="5.6" fill="#FFFFFF" />
            <Circle cx="14.7" cy="12" r="4.45" fill="#E30A17" />
            <Polygon
              points="18.4,12 20.33,11.37 20.33,9.34 21.53,10.98 23.47,10.35 22.27,12 23.47,13.65 21.53,13.02 20.33,14.66 20.33,12.63"
              fill="#FFFFFF"
            />
          </>
        )}

        {currency === 'AZN' && (
          <>
            <Rect x="0" y="0" width="36" height="8" fill="#00B5E2" />
            <Rect x="0" y="8" width="36" height="8" fill="#EF3340" />
            <Rect x="0" y="16" width="36" height="8" fill="#509E2F" />
            <Circle cx="15.2" cy="12" r="3.2" fill="#FFFFFF" />
            <Circle cx="16.15" cy="12" r="2.6" fill="#EF3340" />
            <Polygon
              points="22.65,12 21.39,12.33 22.05,13.45 20.93,12.79 20.6,14.05 20.27,12.79 19.15,13.45 19.81,12.33 18.55,12 19.81,11.67 19.15,10.55 20.27,11.21 20.6,9.95 20.93,11.21 22.05,10.55 21.39,11.67"
              fill="#FFFFFF"
            />
          </>
        )}

        {currency === 'USD' && (
          <>
            <Rect x="0" y="0" width="36" height="24" fill="#FFFFFF" />
            {US_RED_STRIPE_YS.map((y) => (
              <Rect key={y} x="0" y={y} width="36" height="1.86" fill="#B22234" />
            ))}
            <Rect x="0" y="0" width="15.2" height="12.92" fill="#3C3B6E" />
            {US_STAR_DOTS.map(([cx, cy], idx) => (
              <Circle key={idx} cx={cx} cy={cy} r="0.65" fill="#FFFFFF" />
            ))}
          </>
        )}

        {currency === 'EUR' && (
          <>
            <Rect x="0" y="0" width="36" height="24" fill="#003399" />
            {EU_STARS.map((points, idx) => (
              <Polygon key={idx} points={points} fill="#FFCC00" />
            ))}
          </>
        )}
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  flagWrap: {
    borderRadius: 3,
    overflow: 'hidden',
    borderWidth: 0.5,
    borderColor: 'rgba(15, 23, 42, 0.18)',
  },
});
