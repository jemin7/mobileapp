import { useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

type LoadingDotsProps = {
  color?: string;
  size?: number;
  gap?: number;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

const DOT_WINDOWS = [
  { start: 0.0, peak: 0.2, end: 0.42 },
  { start: 0.18, peak: 0.38, end: 0.6 },
  { start: 0.36, peak: 0.56, end: 0.78 },
] as const;

export default function LoadingDots({
  color = "#FFFFFF",
  size = 8,
  gap = 7,
  accessibilityLabel = "Loading",
  style,
}: LoadingDotsProps) {
  const progress = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduceMotion,
    );

    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    progress.setValue(0);

    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: 1050,
        easing: Easing.linear,
        useNativeDriver: true,
        isInteraction: false,
      }),
    );
    loop.start();

    return () => loop.stop();
  }, [progress]);

  const amplitude = Math.max(3, Math.round(size * 0.55));
  const restY = Math.round(amplitude * 0.35);
  const peakY = -Math.round(amplitude * 0.65);

  const dotAnimations = useMemo(
    () =>
      DOT_WINDOWS.map(({ start, peak, end }) => {
        const riseMid = start + (peak - start) * 0.45;
        const fallMid = peak + (end - peak) * 0.55;
        const inputRange =
          start === 0
            ? [0, riseMid, peak, fallMid, end, 1]
            : [0, start, riseMid, peak, fallMid, end, 1];

        const prefixY = start === 0 ? [] : [restY];
        const opacityPrefix = start === 0 ? [] : [0.45];
        const scalePrefix = start === 0 ? [] : [0.85];

        return {
          translateY: progress.interpolate({
            inputRange,
            outputRange: [
              ...prefixY,
              restY,
              restY * 0.2,
              peakY,
              restY * 0.2,
              restY,
              restY,
            ],
          }),
          scale: progress.interpolate({
            inputRange,
            outputRange: [...scalePrefix, 0.85, 1.02, 1.18, 1.02, 0.85, 0.85],
          }),
          opacity: progress.interpolate({
            inputRange,
            outputRange: [...opacityPrefix, 0.45, 0.82, 1, 0.82, 0.45, 0.45],
          }),
        };
      }),
    [peakY, progress, restY],
  );

  return (
    <View
      style={[
        styles.container,
        { gap, minHeight: size + amplitude },
        style,
      ]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ busy: true }}
    >
      {dotAnimations.map((anim, index) => (
        <Animated.View
          key={index}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: color,
            opacity: anim.opacity,
            transform: reduceMotion
              ? [{ translateY: 0 }, { scale: 1 }]
              : [{ translateY: anim.translateY }, { scale: anim.scale }],
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
});
