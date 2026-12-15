import React, { useEffect, useState } from 'react';
import { Animated, Easing, StyleProp, ViewStyle } from 'react-native';

interface WebMotionBoxProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  delay?: number;
  yOffset?: number;
  transitionKey?: string;
}

/**
 * Native (iOS / Android) GPU-accelerated 180ms ease-out entrance wrapper.
 * Web uses `WebMotionBox.web.tsx` powered by `motion/react`.
 */
export const WebMotionBox: React.FC<WebMotionBoxProps> = ({
  children,
  style,
  delay = 0,
  yOffset = 6,
  transitionKey,
}) => {
  const [opacity] = useState(() => new Animated.Value(0));
  const [translateY] = useState(() => new Animated.Value(yOffset));

  useEffect(() => {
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
};
