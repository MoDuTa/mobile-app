import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

export type SocialOAuthResult =
  | { status: 'success'; code: string; state: string | null }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

/**
 * Opens the provider OAuth authorization URL returned by Account API
 * (`API-ACC-05`, `22`, `24`, `87`) and extracts `code` / `state` from
 * the redirect URL.
 */
export async function openSocialOAuthSession(
  authorizeUrl: string,
  expectedState?: string,
  options?: { requireState?: boolean },
): Promise<SocialOAuthResult> {
  const redirectUrl = Linking.createURL('auth/callback');
  let result: WebBrowser.WebBrowserAuthSessionResult;
  try {
    result = await WebBrowser.openAuthSessionAsync(authorizeUrl, redirectUrl);
  } catch {
    return {
      status: 'error',
      message: '소셜 인증 화면을 열지 못했어요. 잠시 후 다시 시도해 주세요.',
    };
  }

  if (result.type === 'cancel' || result.type === 'dismiss') {
    return { status: 'cancelled' };
  }

  if (result.type !== 'success' || !result.url) {
    return {
      status: 'error',
      message: '소셜 인증이 완료되지 않았어요. 처음부터 다시 진행해 주세요.',
    };
  }

  try {
    const parsed = new URL(result.url);
    const errorParam = parsed.searchParams.get('error');
    if (errorParam) {
      return {
        status: 'error',
        message: '소셜 인증이 취소되었거나 거절됐어요. 다시 시도해 주세요.',
      };
    }

    const code = parsed.searchParams.get('code')?.trim();
    const state = parsed.searchParams.get('state')?.trim() ?? null;
    if (!code) {
      return {
        status: 'error',
        message: '소셜 인가 코드를 받지 못했어요. 처음부터 다시 진행해 주세요.',
      };
    }

    if (expectedState && state !== expectedState) {
      return {
        status: 'error',
        message: '소셜 인증 상태값이 일치하지 않아요. 처음부터 다시 진행해 주세요.',
      };
    }

    if (options?.requireState && !state) {
      return {
        status: 'error',
        message: '소셜 인증 상태값을 받지 못했어요. 처음부터 다시 진행해 주세요.',
      };
    }

    return { status: 'success', code, state };
  } catch {
    return {
      status: 'error',
      message: '소셜 인증 응답을 확인하지 못했어요. 처음부터 다시 진행해 주세요.',
    };
  }
}
