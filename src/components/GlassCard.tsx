import React from 'react';
import { Platform, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { getLiquidGlassStyle, getThemeColors } from '../theme/colors';
import { ThemeMode } from '../types/finance';

interface GlassCardProps {
  mode: ThemeMode;
  elevated?: boolean;
  intensity?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * Apple Liquid Glass surface:
 * - Native iOS/Android: real `expo-blur` BlurView + translucent tint + specular top rim.
 * - Web: CSS `backdrop-filter: blur(...) saturate(...)` + specular inset highlight.
 */
export const GlassCard: React.FC<GlassCardProps> = ({
  mode,
  elevated = false,
  intensity,
  borderRadius = 22,
  style,
  contentStyle,
  children,
}) => {
  const colors = getThemeColors(mode);
  const isDark = mode === 'dark';
  const glassShadow = getLiquidGlassStyle(mode, elevated);
  const resolvedIntensity = intensity ?? (elevated ? 62 : 46);

  if (Platform.OS === 'web') {
    return (
      <View
        style={[
          styles.webCard,
          glassShadow,
          {
            borderRadius,
            backgroundColor: elevated ? colors.glassElevated : colors.glassBg,
            borderColor: colors.glassBorder,
          },
          style,
          contentStyle,
        ]}
      >
        {children}
      </View>
    );
  }

  return (
    <View
      style={[
        styles.nativeOuter,
        glassShadow,
        {
          borderRadius,
          borderColor: colors.glassBorder,
          backgroundColor: isDark ? 'rgba(20, 24, 34, 0.35)' : 'rgba(255, 255, 255, 0.35)',
        },
        style,
      ]}
    >
      <BlurView
        intensity={resolvedIntensity}
        tint={isDark ? 'dark' : 'light'}
        style={[styles.nativeBlur, { borderRadius }]}
      >
        <View
          style={[
            styles.nativeTintOverlay,
            {
              backgroundColor: elevated ? colors.glassElevated : colors.glassBg,
              borderTopColor: colors.glassHighlight,
            },
            contentStyle,
          ]}
        >
          {children}
        </View>
      </BlurView>
    </View>
  );
};

const styles = StyleSheet.create({
  webCard: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  nativeOuter: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  nativeBlur: {
    width: '100%',
    overflow: 'hidden',
  },
  nativeTintOverlay: {
    width: '100%',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
