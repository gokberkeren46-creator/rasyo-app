import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleProp, Text, TextStyle } from 'react-native';
import Ola from 'ola';

interface AnimatedNumberProps {
  value: number;
  formatter: (val: number) => string;
  durationMs?: number;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  adjustsFontSizeToFit?: boolean;
  minimumFontScale?: number;
}

function isAnimationEnabled(): boolean {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined') return false;
    if (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return false;
    }
  }
  return typeof requestAnimationFrame === 'function';
}

/**
 * Smooth numeric interpolation powered by `ola` across Web, iOS, and Android,
 * honoring `prefers-reduced-motion` on Web with tabular-nums alignment.
 */
export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  formatter,
  durationMs = 340,
  style,
  numberOfLines,
  adjustsFontSizeToFit,
  minimumFontScale,
}) => {
  const safeTarget = Number.isFinite(value) ? value : 0;
  const canAnimate = isAnimationEnabled();
  const [displayValue, setDisplayValue] = useState<number>(safeTarget);
  const olaRef = useRef<ReturnType<typeof Ola> | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!canAnimate) return;

    if (!olaRef.current) {
      olaRef.current = Ola(safeTarget, durationMs);
      return;
    }

    const pos = olaRef.current;
    pos.value = safeTarget;

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
    }

    const startTime = Date.now();
    const tick = () => {
      const current = pos.value;
      const done =
        Math.abs(current - safeTarget) < 0.05 ||
        Date.now() - startTime > durationMs + 140;

      if (done) {
        setDisplayValue(safeTarget);
        rafRef.current = null;
        return;
      }

      setDisplayValue(current);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [canAnimate, safeTarget, durationMs]);

  const renderedValue = canAnimate ? displayValue : safeTarget;

  return (
    <Text
      numberOfLines={numberOfLines}
      adjustsFontSizeToFit={adjustsFontSizeToFit}
      minimumFontScale={minimumFontScale}
      style={[{ fontVariant: ['tabular-nums'] }, style]}
    >
      {formatter(renderedValue)}
    </Text>
  );
};
