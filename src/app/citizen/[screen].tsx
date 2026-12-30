import { Redirect, Stack, router, useLocalSearchParams } from 'expo-router';
import {
  AccountRecoveryScreen,
  PhoneChangeScreen,
  PhoneRegistrationScreen,
  RecoveryCodeReissueScreen,
} from '@/features/account/security-recovery';
import { WithdrawalResultScreen, WithdrawalScreen } from '@/features/account/withdrawal';
import { Account, AuthLogin, ChangePassword, FindLoginId, Mileage, Records, ResetPassword, SignUp } from '@/features/citizen/account';
import { Arrears, Catalog, Checkout, OwnedPasses, PaymentResult, ProductPage } from '@/features/citizen/commerce';
import { Policy, Search, StationDetail } from '@/features/citizen/explore';
import { Report } from '@/features/citizen/reports';
import { FirstLoginMigration, MigrationStatus } from '@/features/citizen/migration';
import { CardRegistration, Wallet, type CardOrigin } from '@/features/citizen/pay';
import { Rental, Result, ReturnGuide, RideScreen, Scan, UnlockScreen } from '@/features/citizen/rental';
import { productFor } from '@/features/citizen/city-passes';
import { bikeTenant, isDemoBike } from '@/features/citizen/data';
import { arrearsTotal, useCitizen, type Screen } from '@/features/citizen/session';
import { HomeButton, Page, TextLine } from '@/features/citizen/ui';

const routes: Record<Screen, { title: string; component: React.ComponentType<{ id?: string; bike?: string; origin?: CardOrigin; resumePurchase?: boolean; returnBack?: boolean }>; public?: boolean }> = {
  search: { title: '대여소 검색', component: Search },
  station: { title: '대여소 상세', component: StationDetail },
  policy: { title: '이용 안내', component: Policy },
  login: { title: '로그인', component: Login, public: true },
  signup: { title: '회원가입', component: SignUpRoute, public: true },
  'first-login': { title: '이관 회원 첫 로그인', component: FirstLoginMigration, public: true },
  'find-id': { title: '아이디 찾기', component: FindLoginId, public: true },
  'reset-password': { title: '비밀번호 재설정', component: ResetPassword, public: true },
  'change-password': { title: '비밀번호 변경', component: ChangePassword },
  'phone-change': { title: '휴대폰 번호 변경', component: PhoneChangeScreen },
  'phone-registration': { title: '새 휴대폰 번호 등록', component: PhoneRegistrationScreen, public: true },
  'account-recovery': { title: '계정 복구', component: AccountRecoveryScreen, public: true },
  'recovery-code-reissue': { title: '복구 코드 재발급', component: RecoveryCodeReissueScreen },
  withdrawal: { title: '회원 탈퇴', component: WithdrawalScreen },
  'withdrawal-result': { title: '탈퇴 결과 조회', component: WithdrawalResultScreen, public: true },
  terms: { title: '이용 안내', component: Login, public: true },
  catalog: { title: '도시별 서비스', component: Catalog },
  product: { title: '이용권 상세', component: ProductPage },
  pay: { title: '모두타 페이', component: Wallet },
  'card-register': { title: '카드 등록', component: CardRegistration },
  checkout: { title: '결제', component: Checkout },
  payment: { title: '결제 결과', component: PaymentResult },
  'passes-owned': { title: '내 이용권', component: OwnedPasses },
  scan: { title: '자전거 대여', component: Scan },
  rental: { title: '대여 확인', component: Rental },
  unlock: { title: '잠금 해제', component: UnlockScreen },
  ride: { title: '이용 현황', component: RideScreen },
  'return-guide': { title: '반납 안내', component: ReturnGuide },
  result: { title: '이용 결과', component: Result },
  report: { title: '신고', component: Report },
  records: { title: '내역', component: Records },
  mileage: { title: '마일리지', component: Mileage },
  arrears: { title: '미납 요금', component: Arrears },
  account: { title: '계정 설정', component: Account },
  'migration-status': { title: '이관 진행 현황', component: MigrationStatus },
};

function dismissAfterAuth(id?: string, bike?: string) {
  const product = productFor(id);
  if (!product) {
    router.dismissTo('/');
    return;
  }
  router.dismissTo({
    pathname: '/citizen/[screen]',
    params: { screen: 'product', id: product.id, resumePurchase: '1', ...(product.tenant === bikeTenant && bike ? { bike } : {}) },
  });
}

function Login({ id, bike }: { id?: string; bike?: string }) {
  return (
    <AuthLogin
      onComplete={() => dismissAfterAuth(id, bike)}
      onSignUp={() => router.push({ pathname: '/citizen/[screen]', params: { screen: 'signup', ...(id ? { id } : {}), ...(bike ? { bike } : {}) } })}
    />
  );
}

function SignUpRoute({ id, bike, returnBack }: { id?: string; bike?: string; returnBack?: boolean }) {
  return (
    <SignUp
      onComplete={() => {
        if (returnBack) {
          router.back();
          return;
        }
        dismissAfterAuth(id, bike);
      }}
    />
  );
}

export default function CitizenRoute() {
  const { screen, id, bike, origin, resumePurchase, returnBack } = useLocalSearchParams<{
    screen: string; id?: string; bike?: string; origin?: string; resumePurchase?: string; returnBack?: string;
  }>();
  const cardOrigin = origin === 'product' || origin === 'checkout' || origin === 'rental' || origin === 'arrears' ? origin : 'pay';
  const session = useCitizen();
  const route = Object.prototype.hasOwnProperty.call(routes, screen) ? routes[screen as Screen] : undefined;
  if (!route) return <Page title="화면을 찾을 수 없어요"><HomeButton /></Page>;
  if (session.ready && screen === 'scan' && arrearsTotal(session.state) > 0) {
    return <Redirect href={{ pathname: '/citizen/[screen]', params: { screen: 'arrears' } }} />;
  }
  const Component = route.component;
  const showingRide = session.state.ride && (screen === 'rental' || (screen === 'unlock' && !session.state.unlock));
  const showingResult = screen === 'return-guide' && !session.state.ride;
  const needsLogin = !route.public && (!session.state.member || !session.state.consent);
  const title = needsLogin ? '로그인' : showingRide ? '이용 현황' : showingResult ? '이용 결과' : route.title;
  return (
    <>
      <Stack.Screen options={{ title }} />
      {!session.ready ? <Page title="이용 정보를 불러오는 중"><TextLine kind="muted">잠시만 기다려 주세요.</TextLine></Page> :
        needsLogin ? <AuthLogin onSignUp={() => router.push({ pathname: '/citizen/[screen]', params: { screen: 'signup', returnBack: '1' } })} /> :
        <Component key={screen + ':' + (id ?? '')} id={id} bike={isDemoBike(bike) ? bike : undefined} origin={cardOrigin} resumePurchase={resumePurchase === '1'} returnBack={returnBack === '1'} />}
    </>
  );
}
