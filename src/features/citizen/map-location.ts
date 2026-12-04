import { Accuracy, getCurrentPositionAsync, getForegroundPermissionsAsync, hasServicesEnabledAsync, requestForegroundPermissionsAsync } from 'expo-location';
import { Platform } from 'react-native';
import type { MapCoordinate } from './map-camera';

export type LocationIssue = { message: string; canOpenSettings?: boolean };
type LocationResult = { coordinate: MapCoordinate } | { issue: LocationIssue };

const timeoutMs = 12_000;
const unavailable = { issue: { message: '현재 위치를 확인하지 못했어요. 잠시 후 다시 눌러 주세요.' } };

function located({ latitude, longitude }: MapCoordinate): LocationResult {
  return Number.isFinite(latitude) && Number.isFinite(longitude)
    ? { coordinate: { latitude, longitude } } : unavailable;
}

function readBrowserLocation(): Promise<LocationResult> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve({ issue: { message: '이 브라우저에서 위치를 확인할 수 없어요.' } });
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve(located(coords)),
      (error) => resolve(error.code === error.PERMISSION_DENIED
        ? { issue: { message: '브라우저에서 이 사이트의 위치 접근을 허용해 주세요.' } }
        : unavailable),
      { enableHighAccuracy: true, maximumAge: 0, timeout: timeoutMs },
    );
  });
}

export async function readMapLocation(): Promise<LocationResult> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    if (Platform.OS === 'web') return await readBrowserLocation();

    const current = await getForegroundPermissionsAsync();
    const permission = !current.granted && current.canAskAgain ? await requestForegroundPermissionsAsync() : current;
    if (!permission.granted) {
      return { issue: { message: '내 위치로 이동하려면 위치 권한을 허용해 주세요.', canOpenSettings: !permission.canAskAgain } };
    }
    if (!await hasServicesEnabledAsync()) {
      return { issue: { message: '기기에서 위치 서비스를 켠 뒤 다시 눌러 주세요.' } };
    }

    const result = await Promise.race([
      getCurrentPositionAsync({ accuracy: Accuracy.High, timeInterval: 0, mayShowUserSettingsDialog: false }),
      new Promise<null>((resolve) => { timeout = setTimeout(() => resolve(null), timeoutMs); }),
    ]);
    return result ? located(result.coords) : unavailable;
  } catch {
    return unavailable;
  } finally {
    clearTimeout(timeout);
  }
}
