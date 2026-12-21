import React from 'react';
import { Pressable, StyleProp, View, ViewStyle } from 'react-native';
import { AnimatePresence, motion } from 'motion/react';

const EASE_SWISS: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface StaggerCardProps {
  index?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export const StaggerCard: React.FC<StaggerCardProps> = ({ index = 0, style, children }) => {
  const delay = Math.min(index, 8) * 0.045;
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay, ease: EASE_SWISS }}
      style={{ width: '100%' }}
    >
      <View style={style}>{children}</View>
    </motion.div>
  );
};

interface SpringPressableProps {
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  scaleTo?: number;
  disabled?: boolean;
}

export const SpringPressable: React.FC<SpringPressableProps> = ({
  onPress,
  style,
  children,
  scaleTo = 0.95,
  disabled = false,
}) => {
  return (
    <motion.div
      whileTap={disabled ? undefined : { scale: scaleTo }}
      transition={{ type: 'spring', stiffness: 460, damping: 24 }}
      style={{ flex: 1, display: 'flex' }}
    >
      <Pressable disabled={disabled} onPress={onPress} style={[style, { flex: 1 }]}>
        {children}
      </Pressable>
    </motion.div>
  );
};

interface AnimatedProgressBarProps {
  percent: number;
  color: string;
  height?: number;
  borderRadius?: number;
}

export const AnimatedProgressBar: React.FC<AnimatedProgressBarProps> = ({
  percent,
  color,
  height = '100%',
  borderRadius = 999,
}) => {
  const clamped = Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 0));
  return (
    <motion.div
      initial={false}
      animate={{ width: `${clamped}%` }}
      transition={{ duration: 0.4, ease: EASE_SWISS }}
      style={{
        height: typeof height === 'number' ? `${height}px` : height,
        backgroundColor: color,
        borderRadius,
      }}
    />
  );
};

interface AnimatedCollapsibleProps {
  expanded: boolean;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export const AnimatedCollapsible: React.FC<AnimatedCollapsibleProps> = ({
  expanded,
  children,
  style,
}) => {
  return (
    <AnimatePresence initial={false}>
      {expanded && (
        <motion.div
          key="collapsible-content"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.24, ease: EASE_SWISS }}
          style={{ overflow: 'hidden', width: '100%' }}
        >
          <View style={style}>{children}</View>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
