import * as WebBrowser from 'expo-web-browser';
import { useEffect } from 'react';
import { Page, TextLine } from '@/features/citizen/ui';

/**
 * Web OAuth callback route: completes `WebBrowser.openAuthSessionAsync` popup/redirect.
 */
export default function AuthCallbackScreen() {
  useEffect(() => {
    WebBrowser.maybeCompleteAuthSession();
  }, []);

  return (
    <Page title="인증 처리 중">
      <TextLine kind="muted">소셜 인증을 마무리하고 있어요. 잠시만 기다려 주세요.</TextLine>
    </Page>
  );
}
