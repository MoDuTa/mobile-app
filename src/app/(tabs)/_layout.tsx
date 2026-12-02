import { Tabs } from 'expo-router';
import { Platform } from 'react-native';
import { font } from '@/features/citizen/typography';
import { color, Icon, type IconName } from '@/features/citizen/ui';

const tabs: { name: string; title: string; glyph: IconName }[] = [
  { name: 'index', title: '지도', glyph: 'map' },
  { name: 'passes', title: '이용권', glyph: 'ticket' },
  { name: 'profile', title: '내 정보', glyph: 'user' },
];

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: color.accent,
      tabBarInactiveTintColor: color.muted,
      tabBarStyle: { backgroundColor: color.white, borderTopColor: color.line, paddingTop: 5, ...(Platform.OS === 'web' ? { height: 65, paddingBottom: 7 } : {}) },
      tabBarLabelStyle: { fontFamily: font.semibold, fontSize: 12, lineHeight: 17, letterSpacing: -0.12 },
    }}>
      {tabs.map(({ name, title, glyph }) => (
        <Tabs.Screen key={name} name={name} options={{ title, tabBarIcon: ({ focused }) => <Icon name={glyph} tint={focused ? color.accent : color.muted} size={23} /> }} />
      ))}
    </Tabs>
  );
}
