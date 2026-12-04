import { Link, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { cityServiceFor, cityServices, productFor, products, productUsage } from './city-passes';
import { bikeTenant } from './data';
import { beginPayment, openCardRegistration, PaymentCardPicker } from './pay';
import { cardLabel, payEnabled, paymentName, paymentStatusLabels, paymentTenant, paymentTitles } from './pay-model';
import { type } from './typography';
import { approveOrder, arrearsTotal, availableMileage, cancelOrder, open, ownedPassStatus, passProduct, refundable, refundPass, resumeRental, selectedCard, setOrderMileage, settle, useCitizen, useClock } from './session';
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
  const canPay = payEnabled(service.id) && service.mode === 'pass';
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
        <TextLine kind="muted">{canPay ? '모두타 페이로 이용권 결제를 체험할 수 있어요.' : '이용권 구매 방법은 운영사 공식 안내에서 확인할 수 있어요.'}</TextLine>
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

export function ProductPage({ id, bike, resumePurchase }: { id?: string; bike?: string; resumePurchase?: boolean }) {
  const session = useCitizen();
  const resumed = useRef(false);
  const product = productFor(id);
  const service = cityServiceFor(product?.tenant);
  const demo = product?.tenant === bikeTenant;
  const rentalBike = demo ? bike : undefined;
  const signedIn = session.state.member && session.state.consent;
  const canPay = !!service && payEnabled(service.id);
  const blocked = signedIn && arrearsTotal(session.state) > 0;

  useEffect(() => {
    if (!resumePurchase || resumed.current || !product || !canPay || !signedIn) return;
    resumed.current = true;
    router.setParams({ resumePurchase: '0' });
    if (blocked) open('arrears', undefined, rentalBike);
    else beginPayment(session, { kind: 'pass', product }, rentalBike);
  }, [blocked, canPay, product, rentalBike, resumePurchase, session, signedIn]);

  if (!product || !service) return <Page title="이용권을 찾을 수 없어요" />;
  const usage = productUsage(product);
  return (
    <Page title={product.name} subtitle={service.city + ' · ' + service.name}>
      <Card>
        <Chip tone={canPay ? 'green' : 'plain'}>{demo ? '첫 대여 시 시작' : canPay ? '체험 결제' : '요금 안내'}</Chip>
        <TextLine kind="amount">{won(product.price)}</TextLine>
        {product.days ? <InfoRow label="유효 기간" value={product.days + '일'} /> : null}
        {usage ? <InfoRow label="기본 이용" value={usage} /> : null}
        {service.mode === 'pass' && service.surcharge ? <TextLine kind="muted">{service.surcharge}</TextLine> : null}
        {!demo && canPay ? <TextLine kind="muted">이용권은 체험용으로 발급돼요. 실제 자전거 이용은 운영사에서 진행해 주세요.</TextLine> : null}
      </Card>
      {demo ? <MenuRow title="이용·반납 안내" icon="help" onPress={() => open('policy', bikeTenant)} /> : null}
      {service.source ? <Link href={service.source} style={styles.sourceLink}>운영사 공식 안내</Link> : null}
      {canPay && blocked ? <Empty title="현재 이용권을 구매할 수 없어요" description="미납 요금을 먼저 납부해 주세요." /> : null}
      {canPay ? <Button title={blocked ? '미납 요금 보기' : '구매 진행'} icon="ticket"
        onPress={() => {
          if (!signedIn) {
            open('login', product.id, rentalBike);
            return;
          }
          if (blocked) {
            open('arrears', undefined, rentalBike);
            return;
          }
          beginPayment(session, { kind: 'pass', product }, rentalBike);
        }} /> : null}
    </Page>
  );
}

export function Checkout({ id, bike }: { id?: string; bike?: string }) {
  const { state, change } = useCitizen();
  const payment = state.payments.find((item) => item.id === id);
  const [failure, setFailure] = useState(false);
  const [showSimulation, setShowSimulation] = useState(false);
  const [cardId, setCardId] = useState<string>();
  if (!payment) return <Page title="결제 정보를 찾을 수 없어요" />;
  if (payment.status !== 'pending') return <PaymentResult id={id} bike={bike} />;

  const card = selectedCard(state, cardId);
  const available = availableMileage(state);
  const max = Math.min(available, payment.amount);
  const amount = payment.amount - payment.points;
  const service = cityServiceFor(paymentTenant(payment));
  const addCard = () => openCardRegistration('checkout', payment.id, bike);
  const pointsUnavailable = payment.points > available;
  const canRemovePoints = payment.points === max && max > 0;
  const pointsActionDisabled = max === 0 && payment.points === 0;

  function submit(cancel: boolean) {
    if (!payment) return;
    if (!cancel && (!card || pointsUnavailable)) return;
    const now = Date.now();
    change((value) => {
      if (cancel) return cancelOrder(value, payment.id);
      return card ? approveOrder(value, payment.id, card.id, failure, now) : value;
    });
    router.replace({ pathname: '/citizen/[screen]', params: { screen: 'payment', id: payment.id, bike } });
  }

  return (
    <Page title="결제 확인"
      footer={
        <>
          <View style={styles.checkoutTotal}>
            <Copy style={styles.checkoutTotalLabel}>최종 결제 금액</Copy>
            <Copy style={styles.checkoutTotalValue}>{won(amount)}</Copy>
          </View>
          <Button title={!card ? '카드 등록' : amount === 0 ? '마일리지로 결제' : won(amount) + ' 결제'}
            disabled={!!card && pointsUnavailable} onPress={card ? () => submit(false) : addCard} />
          <TouchableOpacity accessibilityRole="button" style={[styles.checkoutAction, styles.checkoutCancel]} onPress={() => submit(true)}>
            <Copy style={styles.checkoutSubtle}>결제 취소</Copy>
          </TouchableOpacity>
        </>
      }>
      <View style={styles.checkoutSection}>
        <TextLine kind="heading">{paymentName(payment)}</TextLine>
        {service ? <TextLine kind="muted">{service.city + ' · ' + service.name}</TextLine> : null}
        <InfoRow label="상품 금액" value={won(payment.amount)} />
        <TextLine kind="muted">체험 결제이며 실제로 청구되지 않아요.</TextLine>
      </View>
      {card ? (
        <PaymentCardPicker layout="section" title="결제 카드" card={card} onSelect={setCardId} onAdd={addCard}
          description={amount === 0 ? '카드 청구액은 0원이에요.' : undefined} />
      ) : (
        <View style={styles.checkoutSection}>
          <TextLine kind="heading">결제 카드</TextLine>
          <TextLine kind="muted">카드를 등록한 뒤 이 주문으로 돌아올 수 있어요.</TextLine>
        </View>
      )}
      <View style={styles.checkoutSection}>
        <TextLine kind="heading">마일리지</TextLine>
        <InfoRow label="보유 마일리지" value={available.toLocaleString('ko-KR') + 'P'} />
        <Field label="사용할 마일리지" placeholder="0" keyboardType="number-pad"
          value={payment.points ? String(payment.points) : ''}
          onChangeText={(text) => change((value) => setOrderMileage(value, payment.id, Number(text.replace(/[^0-9]/g, ''))))} />
        {pointsUnavailable ? <TextLine kind="danger">사용 가능한 마일리지가 바뀌었어요. 금액을 다시 적용해 주세요.</TextLine> : null}
        <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: pointsActionDisabled }}
          style={styles.checkoutAction} disabled={pointsActionDisabled}
          onPress={() => change((value) => setOrderMileage(value, payment.id, canRemovePoints ? 0 : max))}>
          <Copy style={pointsActionDisabled ? styles.checkoutSubtle : styles.checkoutLink}>
            {canRemovePoints ? '마일리지 사용 안 함' : '마일리지 최대 적용'}
          </Copy>
        </TouchableOpacity>
      </View>
      {amount > 0 ? (
        <View>
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: showSimulation }} style={styles.checkoutAction}
            onPress={() => setShowSimulation((visible) => !visible)}>
            <Copy style={styles.checkoutSubtle}>{failure ? '체험 설정 · 승인 실패 선택됨' : '체험 설정'}</Copy>
          </TouchableOpacity>
          {showSimulation ? (
            <Button secondary title={failure ? '승인 성공으로 변경' : '카드 승인 실패 체험'} onPress={() => setFailure((enabled) => !enabled)} />
          ) : null}
        </View>
      ) : null}
    </Page>
  );
}

export function PaymentResult({ id, bike }: { id?: string; bike?: string }) {
  const { state, change } = useCitizen();
  const payment = state.payments.find((item) => item.id === id);
  if (!payment) return <Page title="결제 정보를 찾을 수 없어요" />;
  const fulfilled = payment.fulfilled || !payment.fulfillAt;
  const paid = payment.status === 'paid';
  const refunded = payment.status === 'refunded';
  const product = productFor(payment.productId);
  const service = cityServiceFor(paymentTenant(payment));
  const arrearsCleared = paid && fulfilled && payment.kind === 'arrears' && arrearsTotal(state) === 0;
  const returnBike = paid && fulfilled && (product?.tenant === bikeTenant || arrearsCleared) ? bike : undefined;
  const processing = payment.status === 'approving' || (paid && !fulfilled);
  return (
    <Page title={paymentTitles[payment.status]} subtitle="모두타 페이 · 체험 결제">
      <Card>
        <View style={styles.resultIcon}><Icon name={paid || refunded ? 'check' : 'clock'} size={28} /></View>
        <TextLine kind="heading">{paymentName(payment)}</TextLine>
        {service ? <InfoRow label="자전거 서비스" value={service.city + ' · ' + service.name} /> : null}
        {payment.card ? <InfoRow label="결제 카드" value={cardLabel(payment.card)} /> : null}
        <InfoRow label={refunded ? '카드 결제 취소' : paid ? '카드 결제 금액' : '카드 결제 요청액'} value={won(payment.amount - payment.points)} />
        {payment.points || refunded ? <InfoRow label={refunded ? '반환 마일리지' : '사용 마일리지'} value={payment.points.toLocaleString('ko-KR') + 'P'} /> : null}
        <InfoRow label="결제 상태" value={paymentStatusLabels[payment.status]} />
        {paid && payment.kind === 'pass' ? <InfoRow label="이용권" value={fulfilled ? '발급 완료' : '발급 중'} /> : null}
        {paid && payment.kind === 'arrears' ? <InfoRow label="미납 요금" value={fulfilled ? '납부 완료' : '납부 반영 중'} /> : null}
      </Card>
      {processing ? <>
        <TextLine kind="muted">이 화면을 닫아도 결제 내역에서 결과를 확인할 수 있어요.</TextLine>
        <Button title="상태 다시 확인" secondary onPress={() => change((value) => settle(value, Date.now()))} />
      </> : returnBike ? <Button title="대여 확인으로 돌아가기" icon="bike" onPress={() => resumeRental(returnBike)} />
        : (paid || refunded) && payment.kind === 'pass' ? <Button title="내 이용권 보기" onPress={() => open('passes-owned')} />
        : arrearsCleared ? <Button title="자전거 QR 대여" icon="scan" onPress={() => router.replace({ pathname: '/citizen/[screen]', params: { screen: 'scan' } })} />
        : payment.kind === 'arrears' ? <Button title="미납 요금 보기" onPress={() => open('arrears', undefined, bike)} />
        : payment.kind === 'overage' && payment.rideId ? <Button title="반납 결과 보기" onPress={() => open('result', payment.rideId)} />
        : product ? <Button title="상품으로 돌아가기" onPress={() => router.dismissTo({ pathname: '/citizen/[screen]', params: { screen: 'product', id: product.id, bike } })} />
        : <Button title="지도 홈" onPress={() => router.dismissTo('/')} />}
    </Page>
  );
}

type OwnedPassStatus = ReturnType<typeof ownedPassStatus>;

const ownedPassStatuses: Record<OwnedPassStatus, { title: string; empty: string }> = {
  available: { title: '사용 가능', empty: '구매한 이용권 중 첫 이용 전인 이용권이 여기에 표시돼요.' },
  'in-use': { title: '사용 중', empty: '첫 대여를 시작한 뒤 유효 기간이 남은 이용권이 여기에 표시돼요.' },
  refunded: { title: '환불 완료', empty: '환불을 완료한 이용권이 여기에 표시돼요.' },
  expired: { title: '만료', empty: '유효 기간이 지난 이용권이 여기에 표시돼요.' },
};
const ownedPassFilters = Object.keys(ownedPassStatuses) as OwnedPassStatus[];

export function OwnedPasses() {
  const { state, change } = useCitizen();
  const [filter, setFilter] = useState<OwnedPassStatus>('available');
  const [confirm, setConfirm] = useState<string | null>(null);
  const now = useClock();
  const passes = state.passes.filter((pass) => ownedPassStatus(pass, now) === filter);
  const { title, empty } = ownedPassStatuses[filter];
  const paidOrders = new Map(state.payments.filter((payment) => payment.status === 'paid').map((payment) => [payment.id, payment]));

  return (
    <Page title="내 이용권">
      <View style={styles.filters}>
        {ownedPassFilters.map((status) => (
          <TouchableOpacity key={status} accessibilityRole="button" accessibilityState={{ selected: filter === status }} aria-pressed={filter === status}
            activeOpacity={0.75} style={[styles.filter, styles.ownedFilter, filter === status && styles.filterActive]}
            onPress={() => { setFilter(status); setConfirm(null); }}>
            <Copy style={[styles.filterText, filter === status && styles.filterTextActive]}>{ownedPassStatuses[status].title}</Copy>
          </TouchableOpacity>
        ))}
      </View>
      {passes.length ? (
        <View style={styles.list}>
          <TextLine kind="heading">{title + ' ' + passes.length + '장'}</TextLine>
          {passes.map((pass) => {
            const product = passProduct(pass);
            const service = cityServiceFor(product?.tenant);
            const demo = service?.id === bikeTenant;
            const period = product?.days ? product.days + '일' : (product ? productUsage(product) : undefined);
            const payment = paidOrders.get(pass.id);
            const canRefund = payment && refundable(pass, state, now);
            const confirming = confirm === pass.id;
            return (
              <Card key={pass.id}>
                <TextLine kind="heading">{product?.name ?? '이용권'}</TextLine>
                {service && !demo ? <Chip tone="plain">체험 발급</Chip> : null}
                {service ? <InfoRow label="자전거 서비스" value={service.city + ' · ' + service.name} /> : null}
                {demo && filter === 'available' ? <InfoRow label="이용 시작" value="첫 대여부터 시작" /> : null}
                {period ? <InfoRow label="이용 조건" value={period} /> : null}
                {canRefund ? <>
                  {confirming && payment ? <>
                    <InfoRow label="카드 결제 취소" value={won(payment.amount - payment.points)} />
                    <InfoRow label="반환 마일리지" value={payment.points.toLocaleString('ko-KR') + 'P'} />
                  </> : null}
                  <Button secondary title={confirming ? '환불 확인' : '환불 요청'} onPress={() => {
                    if (!confirming) { setConfirm(pass.id); return; }
                    change((value) => refundPass(value, pass.id));
                    setConfirm(null);
                    setFilter('refunded');
                  }} />
                </> : null}
              </Card>
            );
          })}
        </View>
      ) : <Empty title={filter === 'available' ? '사용 가능한 이용권이 없어요' : '해당하는 이용권이 없어요'} description={empty} />}
      <Button title="이용권 둘러보기" secondary onPress={() => router.dismissTo('/passes')} />
    </Page>
  );
}

export function Arrears({ bike }: { bike?: string }) {
  const session = useCitizen();
  const total = arrearsTotal(session.state);
  const tenants = [...new Set(session.state.debts.map((debt) => debt.tenant))];
  return (
    <Page title="미납 요금">
      {total > 0 ? (
        <Card>
          <Chip tone="amber">납부 필요</Chip>
          <TextLine kind="amount">{won(total)}</TextLine>
          <TextLine kind="muted">모든 미납 요금을 납부하면 이용권 구매와 새 대여를 할 수 있어요.</TextLine>
        </Card>
      ) : <Empty title="미납 요금이 없어요" description="자동 결제에 실패한 초과 요금이 여기에 표시돼요." />}
      {tenants.map((tenant) => {
        const service = cityServiceFor(tenant);
        const label = service ? service.city + ' · ' + service.name : tenant;
        const due = arrearsTotal(session.state, tenant);
        return (
          <Card key={tenant}>
            <TextLine kind="heading">{label}</TextLine>
            <InfoRow label="납부할 요금" value={won(due)} />
            <Button title={won(due) + ' 납부하기'} onPress={() => beginPayment(session, { kind: 'arrears', tenant }, bike)} />
          </Card>
        );
      })}
      {!total && bike ? <Button title="대여 확인으로 돌아가기" onPress={() => resumeRental(bike)} /> : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  checkoutSection: { gap: 8, paddingBottom: 15, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line },
  checkoutAction: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44, paddingVertical: 6 },
  checkoutCancel: { alignSelf: 'stretch', alignItems: 'center' },
  checkoutLink: { ...type.label, color: color.accent },
  checkoutSubtle: { ...type.label, color: color.muted },
  checkoutTotal: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 12, rowGap: 2 },
  checkoutTotalLabel: { ...type.label, color: color.muted },
  checkoutTotalValue: { ...type.amount, fontSize: 26, lineHeight: 34, flexShrink: 1, color: color.ink },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filter: { minHeight: 44, maxWidth: '100%', borderWidth: 1, borderColor: color.line, borderRadius: 22, backgroundColor: color.white, justifyContent: 'center', paddingVertical: 7, paddingHorizontal: 12 },
  ownedFilter: { minWidth: 44, paddingHorizontal: 9 },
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
