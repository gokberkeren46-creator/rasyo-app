import React from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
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
 * Web-only 180ms ease-out entrance wrapper backed by `motion/react`.
 */
export const WebMotionBox: React.FC<WebMotionBoxProps> = ({
  children,
  style,
  delay = 0,
  yOffset = 6,
  transitionKey,
}) => {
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
