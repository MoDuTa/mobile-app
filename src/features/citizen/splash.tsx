import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useReducedMotion } from './map-motion';
import { font } from './typography';

const progressTrackWidth = 148;
const minDisplayMs = 1350;
const fadeOutMs = 320;

export function LaunchSplash({
  ready,
  fontsLoaded,
  onHidden,
}: {
  ready: boolean;
  fontsLoaded: boolean;
  onHidden?: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const [minElapsed, setMinElapsed] = useState(false);
  const [mounted, setMounted] = useState(true);
  const canExit = ready && (reducedMotion || minElapsed);

  const opacity = useSharedValue(1);
  const heroScale = useSharedValue(0.94);
  const heroOpacity = useSharedValue(0);
  const progress = useSharedValue(0.12);

  useEffect(() => {
    if (reducedMotion) {
      heroScale.set(1);
      heroOpacity.set(1);
      progress.set(1);
      return;
    }

    heroOpacity.set(withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) }));
    heroScale.set(withTiming(1, { duration: 480, easing: Easing.out(Easing.cubic) }));
    progress.set(withTiming(0.82, { duration: minDisplayMs - 220, easing: Easing.out(Easing.cubic) }));

    const timer = setTimeout(() => setMinElapsed(true), minDisplayMs);
    return () => clearTimeout(timer);
  }, [heroOpacity, heroScale, progress, reducedMotion]);

  useEffect(() => {
    if (!canExit || !mounted) return;

    if (reducedMotion) {
      const immediateTimer = setTimeout(() => {
        setMounted(false);
        onHidden?.();
      }, 0);
      return () => clearTimeout(immediateTimer);
    }

    progress.set(withTiming(1, { duration: 160, easing: Easing.out(Easing.quad) }));
    const fadeTimer = setTimeout(() => {
      opacity.set(withTiming(0, { duration: fadeOutMs, easing: Easing.out(Easing.cubic) }));
    }, 120);
    const unmountTimer = setTimeout(() => {
      setMounted(false);
      onHidden?.();
    }, 120 + fadeOutMs + 20);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(unmountTimer);
    };
  }, [canExit, mounted, onHidden, opacity, progress, reducedMotion]);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
  }));

  const heroStyle = useAnimatedStyle(() => ({
    opacity: heroOpacity.get(),
    transform: [{ scale: heroScale.get() }],
  }));

  const progressStyle = useAnimatedStyle(() => ({
    width: Math.max(12, Math.round(progressTrackWidth * progress.get())),
  }));

  if (!mounted) return null;

  const titleFont = fontsLoaded ? { fontFamily: font.bold } : undefined;
  const subtitleFont = fontsLoaded ? { fontFamily: font.semibold } : undefined;
  const captionFont = fontsLoaded ? { fontFamily: font.regular } : undefined;

  return (
    <Animated.View
      pointerEvents={canExit ? 'none' : 'auto'}
      accessibilityLabel="모두타 앱 불러오는 중"
      style={[StyleSheet.absoluteFill, styles.overlay, containerStyle]}
    >
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.centerStage}>
          <Animated.View style={[styles.hero, heroStyle]}>
            <View style={styles.iconStage}>
              <View pointerEvents="none" style={styles.ringOuter} />
              <View pointerEvents="none" style={styles.ringInner} />
              <View style={styles.iconFrame}>
                <Image
                  source={require('@/assets/citizen/moduta-github.png')}
                  style={styles.iconImage}
                  contentFit="cover"
                  accessible={false}
                />
              </View>
            </View>

            <View style={styles.copyStack}>
              <Text style={[styles.brandTitle, titleFont]}>모두타</Text>
              <Text style={[styles.brandSubtitle, subtitleFont]}>전국 공공자전거 통합 서비스</Text>
            </View>
          </Animated.View>
        </View>

        <View style={styles.footer}>
          <View style={styles.progressTrack}>
            <Animated.View style={[styles.progressFill, progressStyle]} />
          </View>
          <Text style={[styles.loadingCaption, captionFont]}>대여소와 마일리지 정보를 불러오는 중...</Text>
        </View>
      </SafeAreaView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    zIndex: 999,
    backgroundColor: '#086454',
  },
  safeArea: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  centerStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  hero: {
    alignItems: 'center',
    gap: 18,
  },
  iconStage: {
    width: 300,
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringOuter: {
    position: 'absolute',
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  ringInner: {
    position: 'absolute',
    width: 210,
    height: 210,
    borderRadius: 105,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  iconFrame: {
    width: 144,
    height: 144,
    borderRadius: 32,
    overflow: 'hidden',
    backgroundColor: '#0A7662',
    elevation: 10,
    ...Platform.select({
      web: { boxShadow: '0 12px 28px rgba(6, 38, 32, 0.28)' },
      ios: {
        shadowColor: '#062620',
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.28,
        shadowRadius: 20,
      },
      default: {},
    }),
  },
  iconImage: {
    width: 144,
    height: 144,
  },
  copyStack: {
    alignItems: 'center',
    gap: 6,
  },
  brandTitle: {
    fontSize: 32,
    lineHeight: 40,
    fontWeight: '700',
    letterSpacing: -0.6,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  brandSubtitle: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '600',
    color: '#CBECE2',
    textAlign: 'center',
  },
  footer: {
    alignItems: 'center',
    gap: 12,
    paddingBottom: 34,
  },
  progressTrack: {
    width: progressTrackWidth,
    height: 5,
    borderRadius: 99,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    overflow: 'hidden',
  },
  progressFill: {
    height: 5,
    borderRadius: 99,
    backgroundColor: '#7CE5BA',
  },
  loadingCaption: {
    fontSize: 12.5,
    lineHeight: 18,
    color: '#B5E3D5',
    textAlign: 'center',
  },
});
