import '../global.css';

import { Stack } from 'expo-router';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { CitizenProvider } from '@/features/citizen/session';
import { StationFeedProvider } from '@/features/citizen/station-feed';
import { color } from '@/features/citizen/ui';
import { font } from '@/features/citizen/typography';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  const [loaded, error] = useFonts({
    [font.regular]: require('@/assets/fonts/Pretendard-Regular.otf'),
    [font.semibold]: require('@/assets/fonts/Pretendard-SemiBold.otf'),
    [font.bold]: require('@/assets/fonts/Pretendard-Bold.otf'),
  });
  useEffect(() => {
    if (loaded || error) void SplashScreen.hideAsync().catch(() => undefined);
  }, [loaded, error]);

  if (!loaded && !error) return (
    <View style={styles.splash}>
      <Image source={require('@/assets/citizen/moduta-github.png')} style={styles.splashLogo} resizeMode="contain" />
    </View>
  );
  return (
    <CitizenProvider>
      <StationFeedProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{
          headerStyle: { backgroundColor: color.bg },
          headerTintColor: color.ink,
          headerTitleStyle: { fontFamily: font.semibold },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: color.bg },
        }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="citizen/[screen]" options={{ title: '모두타', headerBackButtonDisplayMode: 'minimal' }} />
        </Stack>
      </StationFeedProvider>
    </CitizenProvider>
  );
}

const styles = StyleSheet.create({
  splash: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#086454' },
  splashLogo: { width: 144, height: 144, borderRadius: 32 },
});
