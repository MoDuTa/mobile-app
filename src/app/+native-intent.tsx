/**
 * Prevents Expo Router from navigating to an "Unmatched Route" screen on Android/iOS
 * when `expo-web-browser` returns from an OAuth redirect (`mobileapp://auth/callback`).
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string | null {
  try {
    const normalized = path.replace(/^\/+/, '');
    if (normalized.startsWith('auth/callback') || path.includes('://auth/callback')) {
      return null;
    }
  } catch {
    return path;
  }
  return path;
}
