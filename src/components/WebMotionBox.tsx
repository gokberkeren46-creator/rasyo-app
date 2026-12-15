import React, { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleProp, View, ViewStyle } from 'react-native';
import { motion } from 'motion/react';

interface WebMotionBoxProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  delay?: number;
  yOffset?: number;
  transitionKey?: string;
}

const EASE_OUT_SWISS: [number, number, number, number] = [0.22, 1, 0.36, 1];

/**
 * Brisk 180ms ease-out entrance wrapper:
 * - Web: `motion/react` (`cubic-bezier(0.22, 1, 0.36, 1)`)
 * - Native (iOS / Android): GPU-accelerated `Animated` (`useNativeDriver: true`)
 */
export const WebMotionBox: React.FC<WebMotionBoxProps> = ({
  children,
  style,
  delay = 0,
  yOffset = 6,
  transitionKey,
}) => {
  const [opacity] = useState(() => new Animated.Value(Platform.OS === 'web' ? 1 : 0));
  const [translateY] = useState(() => new Animated.Value(Platform.OS === 'web' ? 0 : yOffset));

  useEffect(() => {
    if (Platform.OS === 'web') return;
    opacity.setValue(0);
    translateY.setValue(yOffset);
    const anim = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 180,
        delay: Math.round(delay * 1000),
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 180,
        delay: Math.round(delay * 1000),
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [transitionKey, delay, yOffset, opacity, translateY]);

  if (Platform.OS !== 'web') {
    return (
      <Animated.View
        style={[
          style,
          {
            opacity,
            transform: [{ translateY }],
          },
        ]}
      >
        {children}
      </Animated.View>
    );
  }

  return (
    <motion.div
      key={transitionKey}
      initial={{ opacity: 0, y: yOffset }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, delay, ease: EASE_OUT_SWISS }}
      style={{ display: 'flex', flexDirection: 'column', width: '100%', flex: 1, minHeight: 0 }}
    >
      <View style={style}>{children}</View>
    </motion.div>
  );
};
