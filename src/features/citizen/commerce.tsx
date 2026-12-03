import { Link, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { cityServiceFor, cityServices, productFor, products, productUsage, type Product } from './city-passes';
import { bikeTenant } from './data';
import { type } from './typography';
import { createOrder, open, passProduct, refundable, refundPass, resumeRental, updatePayment, usable, useCitizen, useClock } from './session';
import { Button, Card, Chip, color, Copy, Empty, Field, Icon, InfoRow, MenuRow, Page, TextLine, won } from './ui';

const serviceFilters = [
  { id: 'all', title: '전체' },
  { id: 'pass', title: '유료' },
  { id: 'free', title: '무료' },
  { id: 'metered', title: '시간제' },
] as const;

export function PassesHome() {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<(typeof serviceFilters)[number]['id']>('all');
  const terms = query.trim().toLowerCase().split(/\s+/);
  const matches = cityServices.filter((service) => {
    const searchable = [service.city, service.name, service.area].join(' ').toLowerCase();
    return (filter === 'all' || service.mode === filter) && terms.every((term) => searchable.includes(term));
  });
  const publicServices = matches.filter((service) => service.id !== bikeTenant);
  const demo = matches.find((service) => service.id === bikeTenant);

  return (
    <Page title="이용권" subtitle="도시별 자전거 서비스와 이용 요금을 비교해 보세요." tab>
      <MenuRow title="내 이용권" icon="wallet" onPress={() => open('passes-owned')} />
      <Field label="도시 또는 서비스 검색" placeholder="예: 서울, 따릉이, 누비자" value={query}
        onChangeText={setQuery} returnKeyType="search" autoCorrect={false} />
      <View style={styles.filters}>
        {serviceFilters.map((item) => (
          <TouchableOpacity key={item.id} accessibilityRole="button" accessibilityState={{ selected: filter === item.id }}
            activeOpacity={0.75} style={[styles.filter, filter === item.id && styles.filterActive]} onPress={() => setFilter(item.id)}>
            <Copy style={[styles.filterText, filter === item.id && styles.filterTextActive]}>{item.title}</Copy>
          </TouchableOpacity>
        ))}
      </View>
      {publicServices.length ? <View style={styles.list}>
        <TextLine kind="heading">도시별 서비스</TextLine>
        {publicServices.map((service) => (
          <MenuRow key={service.id} icon={service.mode === 'pass' ? 'ticket' : 'bike'}
            title={service.name} detail={service.city + ' · ' + (service.mode === 'pass' ? '유료 이용' : service.fare)}
            onPress={() => open('catalog', service.id)} />
        ))}
      </View> : null}
      {demo ? <View style={styles.list}>
        <TextLine kind="heading">QR 대여 체험</TextLine>
        <MenuRow title={demo.name} detail={demo.city + ' · 가상 지역'} icon="scan"
          onPress={() => open('catalog', demo.id)} />
      </View> : null}
      {!matches.length ? <Empty title="일치하는 서비스가 없어요" description="도시나 서비스 이름을 바꾸거나 전체 항목을 확인해 주세요." /> : null}
    </Page>
  );
}

export function Catalog({ id, bike }: { id?: string; bike?: string }) {
  const service = cityServiceFor(id);
  if (!service) {
    return (
      <Page title="서비스를 찾을 수 없어요">
        <Button secondary title="도시별 서비스 보기" onPress={() => router.navigate('/passes')} />
      </Page>
    );
  }
  const demo = service.id === bikeTenant;
  const options = products.filter((product) => product.tenant === service.id);
  const sections = [
    { title: '일일권·1회 이용', options: options.filter((product) => (product.days ?? 0) <= 1) },
    { title: '정기권', options: options.filter((product) => (product.days ?? 0) > 1) },
  ];
  return (
    <Page title={service.name} subtitle={service.city}>
      <View style={styles.hero}>
        <View style={styles.heroIcon}><Icon name={service.mode === 'pass' ? 'ticket' : 'bike'} tint="white" size={26} /></View>
        <View style={styles.heroContent}>
          <Copy style={styles.heroTitle}>{service.mode === 'pass' ? '이용권과 요금' : service.fare}</Copy>
          <Copy style={styles.heroCopy}>{demo && bike ? '구매를 마치면 같은 자전거의 대여 확인으로 돌아가요.' : service.purchase}</Copy>
        </View>
      </View>
      {service.source ? <Link href={service.source} style={styles.sourceLink}>운영사 공식 안내</Link> : null}
      {options.length ? <>
        <TextLine kind="muted">표시된 상품은 체험 결제용입니다. 실제 이용은 운영사에서 진행해 주세요.</TextLine>
        {sections.filter((section) => section.options.length).map((section) => (
          <View key={section.title} style={styles.list}>
            <TextLine kind="heading">{section.title}</TextLine>
            {section.options.map((product) => (
              <MenuRow key={product.id} icon="ticket" title={product.name}
                detail={[won(product.price), productUsage(product)].filter(Boolean).join(' · ')}
                onPress={() => open('product', product.id, demo ? bike : undefined)} />
            ))}
          </View>
        ))}
      </> : null}
      {service.mode === 'pass' && service.surcharge ? <Card>
        <TextLine kind="heading">초과 요금</TextLine>
        <TextLine>{service.surcharge}</TextLine>
      </Card> : null}
      {demo ? <MenuRow title="이용·반납 안내" icon="help" onPress={() => open('policy', bikeTenant)} /> : null}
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
  const product = productFor(id);
  const service = cityServiceFor(product?.tenant);
  if (!product || !service) return <Page title="이용권을 찾을 수 없어요" />;
  const demo = product.tenant === bikeTenant;
  const rentalBike = demo ? bike : undefined;
  const usage = productUsage(product);
  const signedIn = session.state.member && session.state.consent;
  const blocked = signedIn && session.state.arrears > 0;
  return (
    <Page title={product.name} subtitle={service.city + ' · ' + service.name}>
      <Card>
        <Chip>{demo ? '첫 대여 시 시작' : '체험 결제'}</Chip>
        <TextLine kind="amount">{won(product.price)}</TextLine>
        {product.days ? <InfoRow label="유효 기간" value={product.days + '일'} /> : null}
        {usage ? <InfoRow label="기본 이용" value={usage} /> : null}
        {service.mode === 'pass' && service.surcharge ? <TextLine kind="muted">{service.surcharge}</TextLine> : null}
        {!demo ? <TextLine kind="muted">구매 결과는 체험용으로 발급돼요. 실제 요금 결제와 대여는 운영사에서 진행해 주세요.</TextLine> : null}
      </Card>
      {demo ? <MenuRow title="이용·반납 안내" icon="help" onPress={() => open('policy', bikeTenant)} /> : null}
      {service.source ? <Link href={service.source} style={styles.sourceLink}>운영사 공식 안내</Link> : null}
      {blocked ? <Empty title="현재 이용권을 구매할 수 없어요" description="미납 요금을 먼저 납부해 주세요." /> : null}
      <Button title={blocked ? '미납 요금 보기' : '구매 진행'} icon="ticket"
        onPress={() => {
          if (!signedIn) {
            open('login', product.id, rentalBike);
            return;
          }
          if (blocked) {
            open('arrears', undefined, rentalBike);
            return;
          }
          begin(product, session, rentalBike);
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
  const product = productFor(payment.productId);
  const service = cityServiceFor(product?.tenant ?? bikeTenant);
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
        <InfoRow label="이용 지역" value={service?.city ?? '한빛시'} />
        {service && product ? <InfoRow label="자전거 서비스" value={service.name} /> : null}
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
  const product = productFor(payment.productId);
  const service = cityServiceFor(product?.tenant);
  const returnBike = paid && fulfilled && (payment.kind === 'arrears' || product?.tenant === bikeTenant) && bike;
  return (
    <Page title={paymentTitles[payment.status]} subtitle="테스트 결제 · 실제 청구 없음">
      <Card>
        <View style={styles.resultIcon}><Icon name={paid ? 'check' : 'clock'} size={28} /></View>
        {service && product ? <>
          <InfoRow label="자전거 서비스" value={service.city + ' · ' + service.name} />
          <InfoRow label="상품" value={product.name} />
        </> : null}
        <InfoRow label="결제 금액" value={won(payment.amount - payment.points)} />
        <InfoRow label="결제 상태" value={paymentTitles[payment.status]} />
        {paid ? <InfoRow label={payment.kind === 'pass' ? '이용권' : '미납 요금'} value={fulfilled ? payment.kind === 'pass' ? '발급 완료' : '납부 완료' : payment.kind === 'pass' ? '발급 중' : '납부 반영 중'} /> : null}
      </Card>
      {payment.status === 'approving' || (paid && !fulfilled) ? <TextLine kind="muted">이 화면을 닫아도 결제 내역에서 결과를 확인할 수 있어요.</TextLine>
        : returnBike ? <Button title="대여 확인으로 돌아가기" icon="bike" onPress={() => resumeRental(returnBike)} />
        : paid && payment.kind === 'pass' ? <Button title="내 이용권 보기" onPress={() => open('passes-owned')} />
        : product ? <Button title="상품으로 돌아가기" onPress={() => router.dismissTo({ pathname: '/citizen/[screen]', params: { screen: 'product', id: product.id, ...(bike ? { bike } : {}) } })} />
        : <Button title="지도 홈" onPress={() => router.dismissTo('/')} />}
    </Page>
  );
}

export function OwnedPasses() {
  const { state, change } = useCitizen();
  const [confirm, setConfirm] = useState<string | null>(null);
  const now = useClock();
  return (
    <Page title="내 이용권">
      {state.passes.length ? state.passes.map((pass) => {
        const product = passProduct(pass);
        const service = cityServiceFor(product?.tenant);
        const demo = service?.id === bikeTenant;
        const active = usable(pass, now);
        const period = product?.days ? product.days + '일' : (product ? productUsage(product) : undefined);
        return (
          <Card key={pass.id}>
            <Chip tone={active ? 'green' : 'plain'}>{pass.refunded ? '환불 완료' : !active ? '만료' : demo ? '이용 가능' : '체험 발급'}</Chip>
            <TextLine kind="heading">{product?.name ?? '이용권'}</TextLine>
            {service ? <InfoRow label="자전거 서비스" value={service.city + ' · ' + service.name} /> : null}
            {demo ? <InfoRow label="이용 시작" value={pass.firstUse ? '이용 시작됨' : '첫 대여부터 시작'} /> : null}
            {period ? <InfoRow label="이용 조건" value={period} /> : null}
            {refundable(pass, state, now) ? <>
              {confirm === pass.id ? <TextLine kind="muted">테스트 결제를 환불하고 사용한 포인트를 돌려받아요.</TextLine> : null}
              <Button secondary title={confirm === pass.id ? '환불 확인' : '환불 요청'} onPress={() => {
                if (confirm !== pass.id) { setConfirm(pass.id); return; }
                change((value) => refundPass(value, pass.id));
                setConfirm(null);
              }} />
            </> : null}
          </Card>
        );
      }) : <Empty title="보유한 이용권이 없어요" description="도시별 서비스에서 이용권을 찾아보세요." />}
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
  list: { gap: 8 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filter: { minHeight: 44, maxWidth: '100%', borderWidth: 1, borderColor: color.line, borderRadius: 22, backgroundColor: color.white, justifyContent: 'center', paddingVertical: 7, paddingHorizontal: 12 },
  filterActive: { backgroundColor: color.soft, borderColor: color.accent },
  filterText: { ...type.label, color: color.muted, textAlign: 'center' },
  filterTextActive: { color: color.accent },
  sourceLink: { ...type.action, color: color.accent, textAlign: 'center', textDecorationLine: 'underline', padding: 12 },
  hero: { backgroundColor: color.accent, borderRadius: 22, padding: 19, gap: 14, flexDirection: 'row', alignItems: 'center' },
  heroIcon: { width: 50, height: 50, borderRadius: 16, backgroundColor: '#FFFFFF22', alignItems: 'center', justifyContent: 'center' },
  heroContent: { flex: 1, minWidth: 0, gap: 5 },
  heroTitle: { ...type.heading, color: 'white' },
  heroCopy: { ...type.caption, color: '#E1F1E8' },
  resultIcon: { width: 52, height: 52, borderRadius: 17, backgroundColor: color.soft, alignItems: 'center', justifyContent: 'center' },
});
