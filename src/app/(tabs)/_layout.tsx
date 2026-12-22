import { Tabs } from 'expo-router';
import { PlatformPressable } from 'expo-router/react-navigation';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthLogin } from '@/features/citizen/auth';
import { open, useCitizen } from '@/features/citizen/session';
import { font } from '@/features/citizen/typography';
import { color, Copy, Icon, type IconName } from '@/features/citizen/ui';

const tabs: { name: string; title: string; glyph: IconName }[] = [
  { name: 'index', title: '지도', glyph: 'map' },
  { name: 'passes', title: '이용권', glyph: 'ticket' },
  { name: 'profile', title: '내 정보', glyph: 'user' },
];

export default function TabsLayout() {
  const { bottom } = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const { state, ready } = useCitizen();
  const height = 62 + bottom + Math.max(0, fontScale - 1) * 18;

  if (!ready) {
    return <View style={styles.loading} />;
  }

  if (!state.member || !state.consent) {
    return <AuthLogin standalone onSignUp={() => open('signup')} />;
  }

  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarButton: (props) => (
        <PlatformPressable {...props} pressOpacity={1}
          android_ripple={{ color: "rgba(8, 100, 84, 0.06)", borderless: false }} />
      ),
      tabBarActiveTintColor: color.accent,
      tabBarInactiveTintColor: color.muted,
      tabBarStyle: [styles.tabBar, { height }],
      tabBarIconStyle: styles.iconSlot,
      tabBarLabel: ({ focused, color: tint, position, children }) => (
        <Copy style={[
          styles.label, { color: tint }, focused && styles.labelActive,
          position === 'beside-icon' ? styles.labelBeside : styles.labelBelow,
        ]}>
          {children}
        </Copy>
      ),
    }}>
      {tabs.map(({ name, title, glyph }) => (
        <Tabs.Screen key={name} name={name} options={{
          title,
          tabBarIcon: ({ focused }) => (
            <View aria-hidden style={[styles.iconPill, focused && styles.iconPillActive]}>
              <Icon name={glyph} tint={focused ? color.accent : color.muted} size={22} />
            </View>
          ),
        }} />
      ))}
    </Tabs>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, backgroundColor: color.bg },
  tabBar: { backgroundColor: color.white, borderTopColor: color.line },
  iconSlot: { width: 48, height: 28 },
  iconPill: { width: 48, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  iconPillActive: { backgroundColor: color.soft },
  label: { fontFamily: font.semibold, fontSize: 12, lineHeight: 17, letterSpacing: -0.12, textAlign: 'center', flexShrink: 1 },
  labelActive: { fontFamily: font.bold },
  labelBelow: { marginTop: 3 },
  labelBeside: { marginStart: 6 },
});
