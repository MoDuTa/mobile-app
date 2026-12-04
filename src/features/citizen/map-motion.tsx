import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from 'react-native';

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
      const sync = () => setReduced(preference.matches);
      sync();
      preference.addEventListener('change', sync);
      return () => preference.removeEventListener('change', sync);
    }

    let active = true;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (active) setReduced(value);
    }).catch(() => undefined);
    return () => { active = false; subscription.remove(); };
  }, []);

  return reduced;
}

export function StationPeek({ open, reducedMotion, children }: { open: boolean; reducedMotion: boolean; children?: ReactNode }) {
  const [reveal] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.timing(reveal, {
      toValue: open ? 1 : 0,
      duration: reducedMotion ? 0 : open ? 230 : 170,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [open, reducedMotion, reveal]);

  return (
    <View pointerEvents={open ? 'box-none' : 'none'} accessibilityElementsHidden={!open}
      importantForAccessibility={open ? 'auto' : 'no-hide-descendants'} aria-hidden={!open} style={styles.clip}>
      <Animated.View style={[styles.content, { opacity: reveal, transform: [{ translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }]}>
        {children}
      </Animated.View>
    </View>
  );
}

export function MapPinMotion({ selected, reducedMotion, children }: { selected: boolean; reducedMotion: boolean; children: ReactNode }) {
  const [scale] = useState(() => new Animated.Value(1));

  useEffect(() => {
    const animation = Animated.timing(scale, {
      toValue: selected && !reducedMotion ? 1.08 : 1,
      duration: reducedMotion ? 0 : 170,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [reducedMotion, scale, selected]);

  return <Animated.View pointerEvents="none" style={{ transform: [{ scale }] }}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  clip: { height: 176, minHeight: 0, flexShrink: 1, overflow: 'hidden', marginHorizontal: -8 },
  content: { flex: 1, minHeight: 0, paddingHorizontal: 8, paddingVertical: 8 },
});