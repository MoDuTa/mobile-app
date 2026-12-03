import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet } from 'react-native';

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
  const [height, setHeight] = useState(0);
  const [revealHeight] = useState(() => new Animated.Value(0));
  const [reveal] = useState(() => new Animated.Value(0));
  const visible = open && height > 0;

  useEffect(() => {
    const duration = reducedMotion ? 0 : visible ? 230 : 170;
    const easing = Easing.out(Easing.cubic);
    const animation = Animated.parallel([
      Animated.timing(revealHeight, { toValue: visible ? height : 0, duration, easing, useNativeDriver: false }),
      Animated.timing(reveal, { toValue: visible ? 1 : 0, duration, easing, useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [height, reducedMotion, reveal, revealHeight, visible]);

  return (
    <Animated.View pointerEvents={open ? 'auto' : 'none'} accessibilityElementsHidden={!open}
      importantForAccessibility={open ? 'auto' : 'no-hide-descendants'} aria-hidden={!open}
      style={[styles.clip, { height: revealHeight }]}>
      <Animated.View style={[styles.content, { opacity: reveal, transform: [{ translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }]}
        onLayout={(event) => setHeight(Math.ceil(event.nativeEvent.layout.height))}>
        {children}
      </Animated.View>
    </Animated.View>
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
  clip: { overflow: 'hidden', marginHorizontal: -8 },
  content: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 8, paddingVertical: 8 },
});