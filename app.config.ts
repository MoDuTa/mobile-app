import type { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => {
  const naverMapClientId =
    process.env.EXPO_PUBLIC_NAVER_MAP_CLIENT_ID?.trim() ||
    process.env['X-NCP-APIGW-API-KEY-ID']?.trim() ||
    '';

  if (naverMapClientId && !process.env.EXPO_PUBLIC_NAVER_MAP_CLIENT_ID) {
    process.env.EXPO_PUBLIC_NAVER_MAP_CLIENT_ID = naverMapClientId;
  }

  const apiBaseUrl =
    process.env.EXPO_PUBLIC_API_BASE_URL?.trim() ||
    process.env.API_URI?.trim() ||
    '';

  if (apiBaseUrl && !process.env.EXPO_PUBLIC_API_BASE_URL) {
    process.env.EXPO_PUBLIC_API_BASE_URL = apiBaseUrl;
  }

  const basePlugins = config.plugins ?? [];

  return {
    ...config,
    name: config.name ?? '모두타',
    slug: config.slug ?? 'mobile-app',
    plugins: [
      ...basePlugins,
      'expo-secure-store',
      'expo-web-browser',
      [
        '@mj-studio/react-native-naver-map',
        {
          client_id: naverMapClientId,
          android: {
            ACCESS_FINE_LOCATION: true,
            ACCESS_COARSE_LOCATION: true,
          },
          ios: {
            NSLocationWhenInUseUsageDescription: '지도에서 현재 위치로 이동하려면 위치 접근을 허용해 주세요.',
          },
        },
      ],
      [
        'expo-build-properties',
        {
          android: {
            extraMavenRepos: ['https://repository.map.naver.com/archive/maven'],
          },
        },
      ],
    ],
    extra: {
      ...config.extra,
      naverMapClientId,
      apiBaseUrl,
    },
  };
};
