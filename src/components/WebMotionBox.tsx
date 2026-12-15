import React from 'react';
import { Platform, StyleProp, View, ViewStyle } from 'react-native';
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
 * Brisk 180ms ease-out entrance wrapper backed by `motion/react` on Web
 * (renders as a plain zero-overhead View on native iOS/Android).
 */
export const WebMotionBox: React.FC<WebMotionBoxProps> = ({
  children,
  style,
  delay = 0,
  yOffset = 8,
  transitionKey,
}) => {
  if (Platform.OS !== 'web') {
    return <View style={style}>{children}</View>;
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
