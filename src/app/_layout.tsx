import '../global.css';

import { Stack } from 'expo-router';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CitizenProvider } from '@/features/citizen/session';
import { LaunchSplash } from '@/features/citizen/splash';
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
  const [splashVisible, setSplashVisible] = useState(true);
  const fontsReady = loaded || Boolean(error);

  useEffect(() => {
    if (fontsReady) void SplashScreen.hideAsync().catch(() => undefined);
  }, [fontsReady]);

  const handleSplashHidden = useCallback(() => {
    setSplashVisible(false);
  }, []);

  return (
    <SafeAreaProvider>
      <View style={styles.root}>
        <StatusBar style={splashVisible ? 'light' : 'dark'} />
        {fontsReady ? (
          <CitizenProvider>
            <StationFeedProvider>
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
        ) : null}
        <LaunchSplash ready={fontsReady} fontsLoaded={loaded} onHidden={handleSplashHidden} />
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#086454' },
});
