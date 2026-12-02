import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { products, tenants, type Product } from './data';
import { type } from './typography';
import { createOrder, open, passProduct, refundable, refundPass, resumeRental, updatePayment, usable, useCitizen } from './session';
import { Button, Card, Chip, color, Copy, Empty, Field, Icon, InfoRow, MenuRow, Page, TextLine, won } from './ui';

export function PassesHome() {
  return (
    <Page title="이용권" subtitle="자전거를 이용할 지역의 상품을 확인해 보세요." tab>
      <MenuRow title="내 이용권" detail="사용 가능한 이용권과 환불 상태 확인" icon="wallet" onPress={() => open('passes-owned')} />
      <TextLine kind="heading">구매할 지역</TextLine>
      {tenants.filter((tenant) => tenant.rental).map((tenant) => (
        <MenuRow key={tenant.id} title={tenant.name + ' 이용권'} detail="이 지역에서 사용할 수 있는 상품" icon="ticket"
          onPress={() => open('catalog', tenant.id)} />
      ))}
    </Page>
  );
}

export function Catalog({ id, bike }: { id?: string; bike?: string }) {
  const tenant = tenants.find((item) => item.id === id);
  if (!tenant || !tenant.rental) {
    return (
      <Page title="이용권을 구매할 수 없는 지역이에요">
        <Button secondary title="구매 가능한 지역 보기" onPress={() => router.navigate('/passes')} />
      </Page>
    );
  }
  return (
    <Page title={tenant.name + ' 이용권'} subtitle="첫 대여 시 시작 · 1회 60분 이용">
      <View style={styles.hero}>
        <View style={styles.heroIcon}><Icon name="ticket" tint="white" size={26} /></View>
        <View style={styles.heroContent}>
          <Copy style={styles.heroTitle}>{tenant.name}에서 이용</Copy>
          <Copy style={styles.heroCopy}>{bike ? '구매를 마치면 같은 자전거의 대여 확인으로 돌아갈 수 있어요.' : '상품을 선택하면 이용 조건과 금액을 확인할 수 있어요.'}</Copy>
        </View>
      </View>
      {products.map((product) => (
        <MenuRow key={product.id} icon="ticket" title={product.name} detail={won(product.price) + ' · 1회 ' + product.minutes + '분'}
          onPress={() => open('product', product.id, bike)} />
      ))}
      <MenuRow title="이용·반납 안내" icon="help" onPress={() => open('policy', tenant.id)} />
    </Page>
  );
}

function begin(product: Product | undefined, session: ReturnType<typeof useCitizen>, bike?: string) {
  const existing = session.state.payments.find((item) => item.productId === product?.id && (item.status === 'pending' || item.status === 'approving'));
  if (existing) {
    open(existing.status === 'pending' ? 'checkout' : 'payment', existing.id, bike);
    return;
  }
  const now = Date.now();
  const id = 'pay-' + now;
  session.change((value) => createOrder(value, id, product, now));
  open('checkout', id, bike);
}

export function ProductPage({ id, bike }: { id?: string; bike?: string }) {
  const session = useCitizen();
  const product = products.find((item) => item.id === id);
  if (!product) return <Page title="이용권을 찾을 수 없어요" />;
  const signedIn = session.state.member && session.state.consent;
  const blocked = signedIn && session.state.arrears > 0;
  return (
    <Page title={product.name} subtitle="한빛시 · 체험용 이용권">
      <Card>
        <Chip>첫 대여 시 시작</Chip>
        <TextLine kind="amount">{won(product.price)}</TextLine>
        <InfoRow label="유효 기간" value={product.days + '일'} />
        <InfoRow label="1회 이용 시간" value={product.minutes + '분'} />
        <TextLine kind="muted">유효 기간 동안 한 번에 한 대를 빌릴 수 있어요.</TextLine>
      </Card>
      <MenuRow title="이용·반납 안내" icon="help" onPress={() => open('policy', 'demo')} />
      {blocked ? <Empty title="현재 이용권을 구매할 수 없어요" description="미납 요금을 먼저 납부해 주세요." /> : null}
      <Button title={blocked ? '미납 요금 보기' : '구매 진행'} icon="ticket"
        onPress={() => {
          if (!signedIn) {
            open('login', product.id, bike);
            return;
          }
          if (blocked) {
            open('arrears', undefined, bike);
            return;
          }
          begin(product, session, bike);
        }} />
    </Page>
  );
}

export function Checkout({ id, bike }: { id?: string; bike?: string }) {
  const { state, change } = useCitizen();
  const payment = state.payments.find((item) => item.id === id);
  const [failure, setFailure] = useState(false);
  if (!payment) return <Page title="결제 정보를 찾을 수 없어요" />;
  if (payment.status !== 'pending') return <PaymentResult id={id} bike={bike} />;
  const max = Math.min(state.balance, payment.amount);
  const amount = payment.amount - payment.points;
  const product = products.find((item) => item.id === payment.productId);
  function submit(cancel: boolean) {
    if (!payment) return;
    const now = Date.now();
    change((value) => updatePayment(value, payment.id, (item) => item.status !== 'pending' ? item :
      { ...item, status: cancel ? 'canceled' : 'approving', resolveAt: now + 1500, failure: failure && amount > 0 }));
    router.replace({ pathname: '/citizen/[screen]', params: { screen: 'payment', id: payment.id, ...(bike ? { bike } : {}) } });
  }
  return (
    <Page title="결제 확인" subtitle="테스트 결제 · 실제 청구 없음"
      footer={<><Button title={amount === 0 ? '포인트로 결제' : won(amount) + ' 결제'} icon="wallet" onPress={() => submit(false)} />
        <Button title="결제 취소" secondary onPress={() => submit(true)} /></>}>
      <Card>
        <TextLine kind="heading">{product?.name ?? '미납 요금'}</TextLine>
        <InfoRow label="이용 지역" value="한빛시" />
        <InfoRow label="상품 금액" value={won(payment.amount)} />
        <InfoRow label="마일리지 적용" value={'−' + won(payment.points)} />
        <InfoRow label="보유 마일리지" value={state.balance.toLocaleString('ko-KR') + 'P'} />
        <Button secondary title={payment.points ? '마일리지 사용 안 함' : '마일리지 최대 적용'} disabled={!max}
          onPress={() => change((value) => updatePayment(value, payment.id, (item) => item.status === 'pending' ? { ...item, points: item.points ? 0 : max } : item))} />
      </Card>
      <Card><TextLine kind="muted">결제할 금액</TextLine><TextLine kind="amount">{won(amount)}</TextLine></Card>
      <Field label="테스트 옵션" value={failure ? '실패' : '성공'} editable={false} />
      <Button secondary title={failure ? '성공 응답으로 변경' : '실패 응답으로 변경'} onPress={() => setFailure(!failure)} />
    </Page>
  );
}

const paymentTitles = { pending: '결제 대기 중', approving: '결제 결과를 확인하고 있어요', paid: '결제가 완료됐어요', failed: '결제에 실패했어요', canceled: '결제를 취소했어요', expired: '결제 시간이 지났어요' };

export function PaymentResult({ id, bike }: { id?: string; bike?: string }) {
  const { state } = useCitizen();
  const payment = state.payments.find((item) => item.id === id);
  if (!payment) return <Page title="결제 정보를 찾을 수 없어요" />;
  const fulfilled = payment.fulfilled || !payment.fulfillAt;
  const paid = payment.status === 'paid';
  const returnBike = paid && fulfilled && bike;
  return (
    <Page title={paymentTitles[payment.status]} subtitle="테스트 결제 · 실제 청구 없음">
      <Card>
        <View style={styles.resultIcon}><Icon name={paid ? 'check' : 'clock'} size={28} /></View>
        <InfoRow label="결제 금액" value={won(payment.amount - payment.points)} />
        <InfoRow label="결제 상태" value={paymentTitles[payment.status]} />
        {paid ? <InfoRow label={payment.kind === 'pass' ? '이용권' : '미납 요금'} value={fulfilled ? payment.kind === 'pass' ? '발급 완료' : '납부 완료' : payment.kind === 'pass' ? '발급 중' : '납부 반영 중'} /> : null}
      </Card>
      {payment.status === 'approving' || (paid && !fulfilled) ? <TextLine kind="muted">이 화면을 닫아도 결제 내역에서 결과를 확인할 수 있어요.</TextLine>
        : returnBike ? <Button title="대여 확인으로 돌아가기" icon="bike" onPress={() => resumeRental(returnBike)} />
        : <Button title={paid && payment.kind === 'pass' ? '내 이용권 보기' : '지도 홈'} onPress={() => paid && payment.kind === 'pass' ? open('passes-owned') : router.dismissTo('/')} />}
    </Page>
  );
}

export function OwnedPasses() {
  const { state, change } = useCitizen();
  const [confirm, setConfirm] = useState<string | null>(null);
  return (
    <Page title="내 이용권">
      {state.passes.length ? state.passes.map((pass) => (
        <Card key={pass.id}>
          <Chip tone={usable(pass) ? 'green' : 'plain'}>{pass.refunded ? '환불 완료' : usable(pass) ? '이용 가능' : '만료'}</Chip>
          <TextLine kind="heading">{passProduct(pass)?.name}</TextLine>
          <InfoRow label="이용 지역" value="한빛시" />
          <InfoRow label="유효 기간" value={pass.firstUse ? '이용 시작됨' : '첫 대여부터 시작'} />
          {refundable(pass, state) ? <>
            {confirm === pass.id ? <TextLine kind="muted">테스트 결제를 환불하고 사용한 포인트를 돌려받아요.</TextLine> : null}
            <Button secondary title={confirm === pass.id ? '환불 확인' : '환불 요청'} onPress={() => {
              if (confirm !== pass.id) { setConfirm(pass.id); return; }
              change((value) => refundPass(value, pass.id));
              setConfirm(null);
            }} />
          </> : null}
        </Card>
      )) : <Empty title="보유한 이용권이 없어요" description="한빛시 이용권을 먼저 구매해 주세요." />}
      <Button title="이용권 둘러보기" secondary onPress={() => router.dismissTo('/passes')} />
    </Page>
  );
}

export function Arrears({ bike }: { bike?: string }) {
  const session = useCitizen();
  return (
    <Page title="미납 요금">
      {session.state.arrears > 0 ? <Card>
        <Chip tone="amber">납부 필요</Chip>
        <TextLine kind="amount">{won(session.state.arrears)}</TextLine>
        <InfoRow label="지자체" value="한빛시" />
        <TextLine kind="muted">모든 미납 요금을 납부하면 이용권 구매와 새 대여를 할 수 있어요.</TextLine>
        <Button title="미납 요금 결제" onPress={() => begin(undefined, session, bike)} />
      </Card> : <Empty title="미납 요금이 없어요" description="반납 시 확정된 초과 요금이 있으면 여기에 표시돼요." />}
      {!session.state.arrears && bike ? <Button title="대여 확인으로 돌아가기" onPress={() => resumeRental(bike)} /> : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: color.accent, borderRadius: 22, padding: 19, gap: 14, flexDirection: 'row', alignItems: 'center' },
  heroIcon: { width: 50, height: 50, borderRadius: 16, backgroundColor: '#FFFFFF22', alignItems: 'center', justifyContent: 'center' },
  heroContent: { flex: 1, minWidth: 0, gap: 5 },
  heroTitle: { ...type.heading, color: 'white' },
  heroCopy: { ...type.caption, color: '#E1F1E8' },
  resultIcon: { width: 52, height: 52, borderRadius: 17, backgroundColor: color.soft, alignItems: 'center', justifyContent: 'center' },
});
