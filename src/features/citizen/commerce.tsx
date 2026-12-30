import { Link, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from 'react-native';
import {
  getMyPaymentStatus,
  getTenantPassGuide,
  isBillingApiConfigured,
  listMyArrears,
  listMyPasses,
} from '@/features/billing/api';
import { getBillingPaymentErrorMessage } from '@/features/billing/errors';
import {
  ARREARS_REASON_LABELS,
  ARREARS_STATUS_LABELS,
  BILLING_BLOCK_REASON_LABELS,
  decodeRemotePaymentRouteId,
  formatDecimalWon,
  formatPaymentDateTime,
  PASS_DISPLAY_REASON_LABELS,
  PASS_DISPLAY_STATUS_LABELS,
  PASS_REFUND_BLOCK_REASON_LABELS,
  PASS_REFUND_RULE_LABELS,
  PAYMENT_STATUS_LABELS,
} from '@/features/billing/mappers';
import type {
  ArrearsItem,
  ArrearsQueryStatus,
  ArrearsSummary,
  MyPassItem,
  MyPaymentStatusDetail,
  PassScope,
  TenantPassGuide,
} from '@/features/billing/types';
import { getTenantDisplayName, tenantCodeForSlug } from '@/features/report/tenants';
import { cityServiceFor, cityServices, productFor, products, productUsage } from './city-passes';
import { bikeTenant } from './data';
import { beginPayment, openCardRegistration, PaymentCardPicker } from './pay';
import { cardLabel, payEnabled, paymentName, paymentStatusLabels, paymentTenant, paymentTitles } from './pay-model';
import { BrandChip, BrandEmblem, brandForTenant } from './regional-brands';
import { type } from './typography';
import { approveOrder, arrearsTotal, availableMileage, cancelOrder, open, ownedPassStatus, passProduct, refundable, refundPass, resumeRental, selectedCard, setOrderMileage, settle, useCitizen, useClock } from './session';
import { Button, Card, Chip, color, Copy, Empty, Field, Icon, InfoRow, MenuRow, Page, TextLine, won } from './ui';

const serviceFilters = [
  { id: 'all', title: '전체' },
  { id: 'pass', title: '유료' },
  { id: 'free', title: '무료' },
] as const;

export function PassesHome() {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<(typeof serviceFilters)[number]['id']>('all');
  const terms = query.trim().toLowerCase().split(/\s+/);
  const matches = cityServices.filter((service) => {
    const searchable = [service.city, service.name, service.area].join(' ').toLowerCase();
    return (filter === 'all' || service.mode === filter) && terms.every((term) => searchable.includes(term));
  });

  return (
    <Page title="이용권" tab>
      <MenuRow title="내 이용권" icon="wallet" onPress={() => open('passes-owned')} />
      <Field label="도시 또는 서비스 검색" placeholder="예: 서울, 따릉이, 대전, 타슈, 누비자" value={query}
        onChangeText={setQuery} returnKeyType="search" autoCorrect={false} />
      <View style={styles.filters}>
        {serviceFilters.map((item) => (
          <TouchableOpacity key={item.id} accessibilityRole="button" accessibilityState={{ selected: filter === item.id }}
            activeOpacity={0.75} style={[styles.filter, filter === item.id && styles.filterActive]} onPress={() => setFilter(item.id)}>
            <Copy style={[styles.filterText, filter === item.id && styles.filterTextActive]}>{item.title}</Copy>
          </TouchableOpacity>
        ))}
      </View>
      {matches.length ? <View style={styles.list}>
        <TextLine kind="heading">도시별 서비스</TextLine>
        {matches.map((service) => (
          <MenuRow
            key={service.id}
            leading={<BrandEmblem brand={brandForTenant(service.id)} size={36} />}
            title={service.name}
            detail={service.city + ' · ' + (service.mode === 'pass' ? '유료 이용' : service.fare)}
            onPress={() => open('catalog', service.id)}
          />
        ))}
      </View> : null}
      {!matches.length ? <Empty title="일치하는 서비스가 없어요" description="도시나 서비스 이름을 바꾸거나 전체 항목을 확인해 주세요." /> : null}
    </Page>
  );
}

export function Catalog({ id, bike }: { id?: string; bike?: string }) {
  const { state } = useCitizen();
  const service = cityServiceFor(id);
  const tenantCode = service ? tenantCodeForSlug(service.id) : undefined;
  const shouldLoadGuide = Boolean(
    tenantCode &&
      isBillingApiConfigured() &&
      state.authMode === 'api' &&
      state.member &&
      state.sessionType !== 'PROCESSING_RESTRICTED',
  );
  const [guide, setGuide] = useState<TenantPassGuide | null>(null);
  const [guideError, setGuideError] = useState<{ tenantCode: string; message: string } | null>(null);

  useEffect(() => {
    if (!shouldLoadGuide || !tenantCode) return;
    let active = true;
    getTenantPassGuide(tenantCode)
      .then((res) => {
        // API-BIL-04: 선택이 바뀌면 이전 지자체의 늦은 응답은 버린다.
        if (!active || res.tenantId !== tenantCode) return;
        setGuide(res);
        setGuideError(null);
      })
      .catch((err) => {
        if (!active) return;
        setGuide(null);
        setGuideError({ tenantCode, message: getBillingPaymentErrorMessage(err) });
      });
    return () => {
      active = false;
    };
  }, [shouldLoadGuide, tenantCode]);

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
  const brand = brandForTenant(service.id);
  return (
    <Page title={service.name} subtitle={service.city}>
      <View style={styles.hero}>
        <View style={styles.heroLogo}><BrandEmblem brand={brand} size={48} /></View>
        <View style={styles.heroContent}>
          <Copy style={styles.heroTitle}>{service.mode === 'pass' ? '이용권과 요금' : service.fare}</Copy>
          <Copy style={styles.heroCopy}>{demo && bike ? '구매를 마치면 같은 자전거의 대여 확인으로 돌아가요.' : service.purchase}</Copy>
        </View>
      </View>
      {shouldLoadGuide && guide && guide.tenantId === tenantCode ? (
        <Card>
          <View style={styles.badgeRow}>
            <Chip tone={guide.canRide ? 'green' : 'amber'}>
              {guide.canRide ? '대여 가능' : '대여 제한'}
            </Chip>
            <Chip tone={guide.canPurchase ? 'plain' : 'amber'}>
              {guide.canPurchase ? '구매 가능' : '구매 불가'}
            </Chip>
          </View>
          {guide.displayStatus ? (
            <InfoRow
              label="보유 이용권 상태"
              value={PASS_DISPLAY_STATUS_LABELS[guide.displayStatus]}
            />
          ) : null}
          {guide.expiresAt ? (
            <InfoRow label="만료 시각" value={formatPaymentDateTime(guide.expiresAt)} />
          ) : null}
          {guide.pendingOrderId ? (
            <TextLine kind="muted">결제 확인 중인 구매 주문이 있어요.</TextLine>
          ) : null}
          {guide.blockReasons.map((reason) => (
            <TextLine key={reason} kind="muted">
              • {BILLING_BLOCK_REASON_LABELS[reason]}
            </TextLine>
          ))}
          {guide.blockReasons.includes('ARREARS') ? (
            <Button
              title={
                guide.unpaidTotal
                  ? `미납 요금 ${formatDecimalWon(guide.unpaidTotal)} 확인`
                  : '미납 요금 확인'
              }
              secondary
              onPress={() => open('arrears')}
            />
          ) : null}
        </Card>
      ) : shouldLoadGuide && guideError && guideError.tenantCode === tenantCode ? (
        <Card>
          <TextLine kind="muted">{guideError.message}</TextLine>
        </Card>
      ) : null}
      {service.source ? <Link href={service.source} style={styles.sourceLink}>운영사 공식 안내</Link> : null}
      {options.length ? <>
        <TextLine kind="muted">{canPay ? '모두타 페이로 이용권 결제를 체험할 수 있어요.' : '이용권 구매 방법은 운영사 공식 안내에서 확인할 수 있어요.'}</TextLine>
        {sections.filter((section) => section.options.length).map((section) => (
          <View key={section.title} style={styles.list}>
            <TextLine kind="heading">{section.title}</TextLine>
            {section.options.map((product) => (
              <MenuRow key={product.id} leading={<BrandEmblem brand={brand} size={32} />} title={product.name}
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

function RemotePaymentStatusView({ paymentId }: { paymentId: string }) {
  const [detail, setDetail] = useState<MyPaymentStatusDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadSeq, setReloadSeq] = useState(0);

  useEffect(() => {
    let active = true;
    getMyPaymentStatus(paymentId)
      .then((data) => {
        if (!active) return;
        setDetail(data);
        setError('');
      })
      .catch((err) => {
        if (!active) return;
        setDetail(null);
        setError(getBillingPaymentErrorMessage(err, '결제 상태를 불러오지 못했어요.'));
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [paymentId, reloadSeq]);

  const handleRefresh = () => {
    setLoading(true);
    setError('');
    setReloadSeq((seq) => seq + 1);
  };

  if (loading) {
    return (
      <Page title="결제 상태">
        <Card>
          <View style={styles.loadingRow}>
            <ActivityIndicator color={color.accent} />
            <TextLine kind="muted">결제 상태를 확인하고 있어요.</TextLine>
          </View>
        </Card>
      </Page>
    );
  }

  if (error || !detail) {
    return (
      <Page title="결제 상태">
        <Empty title="결제 상태를 확인할 수 없어요" description={error || '결제 정보가 없어요.'} />
        <Button title="다시 확인" secondary onPress={handleRefresh} />
      </Page>
    );
  }

  const isPendingOrApproving = detail.status === 'PENDING' || detail.status === 'APPROVING';

  return (
    <Page title={PAYMENT_STATUS_LABELS[detail.status]} subtitle="모두타 페이">
      <Card>
        <Chip tone={detail.status === 'SUCCEEDED' ? 'green' : isPendingOrApproving ? 'amber' : 'plain'}>
          {PAYMENT_STATUS_LABELS[detail.status]}
        </Chip>
        <InfoRow label="결제 번호" value={detail.paymentId} />
        <InfoRow label="총 결제 금액" value={formatDecimalWon(detail.amount)} />
        <InfoRow label="카드 결제액" value={formatDecimalWon(detail.cardAmount)} />
        <InfoRow label="사용 마일리지" value={`${detail.mileageAmount.toLocaleString('ko-KR')}P`} />
        <InfoRow label="유효 시각" value={formatPaymentDateTime(detail.expiresAt)} />
        {detail.closedAt ? (
          <InfoRow label="처리 시각" value={formatPaymentDateTime(detail.closedAt)} />
        ) : null}
      </Card>
      {isPendingOrApproving ? (
        <Button title="상태 다시 확인" secondary onPress={handleRefresh} />
      ) : null}
      <Button title="결제 내역으로 돌아가기" secondary onPress={() => router.back()} />
    </Page>
  );
}

export function PaymentResult({ id, bike }: { id?: string; bike?: string }) {
  const { state, change } = useCitizen();
  const remotePaymentId = decodeRemotePaymentRouteId(id);
  if (remotePaymentId) {
    return <RemotePaymentStatusView key={remotePaymentId} paymentId={remotePaymentId} />;
  }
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

const REMOTE_PASS_SCOPE_OPTIONS: readonly { id: PassScope; label: string }[] = [
  { id: 'HOLDING', label: '보유 중' },
  { id: 'PAST', label: '지난 이용권' },
  { id: 'ALL', label: '전체' },
];

function RemoteOwnedPassesView({ isRestricted }: { isRestricted: boolean }) {
  const [scope, setScope] = useState<PassScope>('HOLDING');
  const [passes, setPasses] = useState<MyPassItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(!isRestricted);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [reloadSeq, setReloadSeq] = useState(0);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    if (isRestricted) return;
    let active = true;
    const seq = ++requestSeqRef.current;

    listMyPasses({ scope, size: 20 })
      .then((res) => {
        if (!active || requestSeqRef.current !== seq) return;
        setPasses(res.data);
        setNextCursor(res.page.nextCursor);
        setError('');
      })
      .catch((err) => {
        if (!active || requestSeqRef.current !== seq) return;
        setPasses([]);
        setNextCursor(null);
        setError(getBillingPaymentErrorMessage(err, '이용권 목록을 불러오지 못했어요.'));
      })
      .finally(() => {
        if (!active || requestSeqRef.current !== seq) return;
        setLoadingMore(false);
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isRestricted, scope, reloadSeq]);

  if (isRestricted) {
    return (
      <Page title="내 이용권">
        <Empty
          title="이용권 목록을 조회할 수 없어요"
          description="탈퇴 처리 중에는 진행 중인 반납과 미납 요금 납부만 이용할 수 있어요."
        />
      </Page>
    );
  }

  const handleSelectScope = (nextScope: PassScope) => {
    if (nextScope === scope) return;
    setLoadingMore(false);
    setLoading(true);
    setError('');
    setScope(nextScope);
  };

  const handleReload = () => {
    setLoadingMore(false);
    setLoading(true);
    setError('');
    setReloadSeq((seq) => seq + 1);
  };

  const handleLoadMore = async () => {
    if (!nextCursor || loadingMore) return;
    const seq = requestSeqRef.current;
    setLoadingMore(true);
    try {
      const res = await listMyPasses({ scope, cursor: nextCursor, size: 20 });
      if (requestSeqRef.current !== seq) return;
      setPasses((prev) => {
        const seen = new Set(prev.map((item) => item.passId ?? item.successionId ?? `${item.tenantId}:${item.productName}:${item.expiresAt}`));
        const appended = res.data.filter((item) => {
          const k = item.passId ?? item.successionId ?? `${item.tenantId}:${item.productName}:${item.expiresAt}`;
          return !seen.has(k);
        });
        return [...prev, ...appended];
      });
      setNextCursor(res.page.nextCursor);
    } catch (err) {
      if (requestSeqRef.current !== seq) return;
      setError(getBillingPaymentErrorMessage(err));
    } finally {
      if (requestSeqRef.current === seq) {
        setLoadingMore(false);
      }
    }
  };

  return (
    <Page title="내 이용권">
      <View style={styles.filters}>
        {REMOTE_PASS_SCOPE_OPTIONS.map((opt) => (
          <TouchableOpacity
            key={opt.id}
            accessibilityRole="button"
            accessibilityState={{ selected: scope === opt.id }}
            activeOpacity={0.75}
            style={[styles.filter, styles.ownedFilter, scope === opt.id && styles.filterActive]}
            onPress={() => handleSelectScope(opt.id)}
          >
            <Copy style={[styles.filterText, scope === opt.id && styles.filterTextActive]}>
              {opt.label}
            </Copy>
          </TouchableOpacity>
        ))}
        <TouchableOpacity
          accessibilityRole="button"
          activeOpacity={0.75}
          style={[styles.filter, styles.ownedFilter]}
          onPress={handleReload}
        >
          <Copy style={styles.filterText}>새로고침</Copy>
        </TouchableOpacity>
      </View>

      {loading ? (
        <Card>
          <View style={styles.loadingRow}>
            <ActivityIndicator color={color.accent} />
            <TextLine kind="muted">이용권 목록을 불러오고 있어요.</TextLine>
          </View>
        </Card>
      ) : error ? (
        <>
          <Empty title="이용권을 불러오지 못했어요" description={error} />
          <Button title="다시 불러오기" secondary onPress={handleReload} />
        </>
      ) : passes.length > 0 ? (
        <View style={styles.list}>
          {passes.map((item) => {
            const itemKey = item.passId ?? item.successionId ?? `${item.tenantId}:${item.productName}:${item.expiresAt}`;
            const statusTone =
              item.displayStatus === 'VALID' || item.displayStatus === 'UNUSED'
                ? 'green'
                : item.displayStatus === 'UNAVAILABLE' || item.displayStatus === 'REFUNDING'
                  ? 'amber'
                  : 'plain';
            return (
              <Card key={itemKey}>
                <View style={styles.badgeRow}>
                  <Chip tone={statusTone}>{PASS_DISPLAY_STATUS_LABELS[item.displayStatus]}</Chip>
                  {item.issueType === 'SUCCESSION' ? <Chip>승계</Chip> : null}
                </View>
                <TextLine kind="heading">{item.productName}</TextLine>
                <InfoRow
                  label="관할 지자체"
                  value={item.tenantName ?? getTenantDisplayName(item.tenantId)}
                />
                <InfoRow
                  label="이용 조건"
                  value={`1회 ${item.rideMinutes}분 · 유효 ${item.validDays}일`}
                />
                <InfoRow
                  label="가격"
                  value={item.price === 0 ? '무료 / 승계' : formatDecimalWon(item.price)}
                />
                {item.startedAt ? (
                  <InfoRow label="사용 시작" value={formatPaymentDateTime(item.startedAt)} />
                ) : item.entryType === 'PASS' ? (
                  <InfoRow label="사용 시작" value="첫 대여 시 시작" />
                ) : null}
                {item.expiresAt ? (
                  <InfoRow label="만료 시각" value={formatPaymentDateTime(item.expiresAt)} />
                ) : null}
                {item.displayReasons.map((reason) => (
                  <TextLine key={reason} kind="danger">
                    {PASS_DISPLAY_REASON_LABELS[reason]}
                  </TextLine>
                ))}
                {item.isRefundable && item.expectedRefundAmount !== null ? (
                  <InfoRow
                    label="예상 환불액"
                    value={`${formatDecimalWon(item.expectedRefundAmount)}${item.refundRule ? ` (${PASS_REFUND_RULE_LABELS[item.refundRule]})` : ''}`}
                  />
                ) : item.refundBlockReason ? (
                  <TextLine kind="muted">
                    {PASS_REFUND_BLOCK_REASON_LABELS[item.refundBlockReason]}
                  </TextLine>
                ) : null}
                {item.lastRefund ? (
                  <TextLine kind="muted">
                    최근 환불 시도: {formatDecimalWon(item.lastRefund.amount)} ({item.lastRefund.status})
                  </TextLine>
                ) : null}
              </Card>
            );
          })}
          {nextCursor ? (
            <Button title="더 보기" secondary busy={loadingMore} onPress={handleLoadMore} />
          ) : null}
        </View>
      ) : (
        <Empty
          title="해당하는 이용권이 없어요"
          description="도시별 서비스에서 이용권을 구매하면 이곳에 표시돼요."
        />
      )}
      <Button title="이용권 둘러보기" secondary onPress={() => router.dismissTo('/passes')} />
    </Page>
  );
}

export function OwnedPasses() {
  const { state, change } = useCitizen();
  const [filter, setFilter] = useState<OwnedPassStatus>('available');
  const [confirm, setConfirm] = useState<string | null>(null);
  const now = useClock();
  const isRemoteMode = isBillingApiConfigured() && state.authMode === 'api' && state.member;

  if (isRemoteMode) {
    return (
      <RemoteOwnedPassesView isRestricted={state.sessionType === 'PROCESSING_RESTRICTED'} />
    );
  }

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
                {service ? <BrandChip tenant={service.id} size="sm" /> : null}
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

function RemoteArrearsView() {
  const [statusFilter, setStatusFilter] = useState<ArrearsQueryStatus>('UNPAID');
  const [summary, setSummary] = useState<ArrearsSummary | null>(null);
  const [items, setItems] = useState<ArrearsItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [reloadSeq, setReloadSeq] = useState(0);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    let active = true;
    const seq = ++requestSeqRef.current;

    listMyArrears({ status: statusFilter, size: 20 })
      .then((res) => {
        if (!active || requestSeqRef.current !== seq) return;
        setSummary(res.data.summary);
        setItems(res.data.items);
        setNextCursor(res.page.nextCursor);
        setError('');
      })
      .catch((err) => {
        if (!active || requestSeqRef.current !== seq) return;
        setSummary(null);
        setItems([]);
        setNextCursor(null);
        setError(getBillingPaymentErrorMessage(err, '미납 내역을 불러오지 못했어요.'));
      })
      .finally(() => {
        if (!active || requestSeqRef.current !== seq) return;
        setLoadingMore(false);
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [statusFilter, reloadSeq]);

  const handleSelectStatus = (nextStatus: ArrearsQueryStatus) => {
    if (nextStatus === statusFilter) return;
    setLoadingMore(false);
    setLoading(true);
    setError('');
    setStatusFilter(nextStatus);
  };

  const handleReload = () => {
    setLoadingMore(false);
    setLoading(true);
    setError('');
    setReloadSeq((seq) => seq + 1);
  };

  const handleLoadMore = async () => {
    if (!nextCursor || loadingMore) return;
    const seq = requestSeqRef.current;
    setLoadingMore(true);
    try {
      const res = await listMyArrears({ status: statusFilter, cursor: nextCursor, size: 20 });
      if (requestSeqRef.current !== seq) return;
      setSummary(res.data.summary);
      setItems((prev) => {
        const seen = new Set(prev.map((item) => item.arrearsId));
        return [...prev, ...res.data.items.filter((item) => !seen.has(item.arrearsId))];
      });
      setNextCursor(res.page.nextCursor);
    } catch (err) {
      if (requestSeqRef.current !== seq) return;
      setError(getBillingPaymentErrorMessage(err));
    } finally {
      if (requestSeqRef.current === seq) {
        setLoadingMore(false);
      }
    }
  };

  return (
    <Page title="미납 요금">
      <View style={styles.filters}>
        {(
          [
            { id: 'UNPAID', label: '미납' },
            { id: 'ALL', label: '전체' },
          ] as const
        ).map((opt) => (
          <TouchableOpacity
            key={opt.id}
            accessibilityRole="button"
            accessibilityState={{ selected: statusFilter === opt.id }}
            activeOpacity={0.75}
            style={[styles.filter, styles.ownedFilter, statusFilter === opt.id && styles.filterActive]}
            onPress={() => handleSelectStatus(opt.id)}
          >
            <Copy style={[styles.filterText, statusFilter === opt.id && styles.filterTextActive]}>
              {opt.label}
            </Copy>
          </TouchableOpacity>
        ))}
        <TouchableOpacity
          accessibilityRole="button"
          activeOpacity={0.75}
          style={[styles.filter, styles.ownedFilter]}
          onPress={handleReload}
        >
          <Copy style={styles.filterText}>새로고침</Copy>
        </TouchableOpacity>
      </View>

      {loading ? (
        <Card>
          <View style={styles.loadingRow}>
            <ActivityIndicator color={color.accent} />
            <TextLine kind="muted">미납 내역을 불러오고 있어요.</TextLine>
          </View>
        </Card>
      ) : error ? (
        <>
          <Empty title="미납 내역을 불러오지 못했어요" description={error} />
          <Button title="다시 불러오기" secondary onPress={handleReload} />
        </>
      ) : (
        <>
          {summary && summary.unpaidCount > 0 ? (
            <Card>
              <View style={styles.badgeRow}>
                <Chip tone="amber">미납 {summary.unpaidCount}건</Chip>
                {summary.isRentalRestricted ? <Chip tone="red">대여 제한 중</Chip> : null}
              </View>
              <TextLine kind="amount">{formatDecimalWon(summary.unpaidTotal)}</TextLine>
              <TextLine kind="muted">
                모든 미납 요금을 납부하면 이용권 구매와 새 대여를 할 수 있어요.
              </TextLine>
              {summary.byTenant.map((t) => (
                <InfoRow
                  key={t.tenantId}
                  label={t.tenantName ?? getTenantDisplayName(t.tenantId)}
                  value={`${formatDecimalWon(t.unpaidTotal)} (${t.unpaidCount}건)`}
                />
              ))}
            </Card>
          ) : (
            <Empty
              title="미납 요금이 없어요"
              description="자동 결제에 실패한 초과 요금이 여기에 표시돼요."
            />
          )}

          {items.map((item) => (
            <Card key={item.arrearsId}>
              <View style={styles.badgeRow}>
                <Chip tone={item.status === 'UNPAID' ? 'amber' : 'plain'}>
                  {ARREARS_STATUS_LABELS[item.status]}
                </Chip>
                {item.activeArrearsPaymentId ? <Chip tone="amber">결제 확인 중</Chip> : null}
              </View>
              <TextLine kind="heading">{ARREARS_REASON_LABELS[item.reason]}</TextLine>
              <InfoRow label="관할 지자체" value={getTenantDisplayName(item.tenantId)} />
              <InfoRow label="확정 금액" value={formatDecimalWon(item.amount)} />
              <InfoRow label="발생 시각" value={formatPaymentDateTime(item.occurredAt)} />
              {item.paidAmount !== null ? (
                <InfoRow label="최초 납부액" value={formatDecimalWon(item.paidAmount)} />
              ) : null}
              {item.refundRequestedTotal > 0 || item.refundedTotal > 0 ? (
                <InfoRow
                  label="차액 환불"
                  value={`예정 ${formatDecimalWon(item.refundRequestedTotal)} / 완료 ${formatDecimalWon(item.refundedTotal)}`}
                />
              ) : null}
            </Card>
          ))}
          {nextCursor ? (
            <Button title="더 보기" secondary busy={loadingMore} onPress={handleLoadMore} />
          ) : null}
        </>
      )}
    </Page>
  );
}

export function Arrears({ bike }: { bike?: string }) {
  const session = useCitizen();
  const isRemoteMode =
    isBillingApiConfigured() && session.state.authMode === 'api' && session.state.member;
  if (isRemoteMode) {
    return <RemoteArrearsView />;
  }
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
  filter: { minHeight: 44, maxWidth: '100%', borderWidth: 1, borderColor: color.line, borderRadius: 10, backgroundColor: color.white, justifyContent: 'center', paddingVertical: 7, paddingHorizontal: 12 },
  ownedFilter: { minWidth: 44, paddingHorizontal: 9 },
  filterActive: { backgroundColor: color.soft, borderColor: color.accent },
  filterText: { ...type.label, color: color.muted, textAlign: 'center' },
  filterTextActive: { color: color.accent },
  sourceLink: { ...type.action, color: color.accent, textAlign: 'center', textDecorationLine: 'underline', padding: 12 },
  hero: { backgroundColor: color.accent, borderRadius: 12, padding: 19, gap: 14, flexDirection: 'row', alignItems: 'center' },
  heroLogo: { flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  heroContent: { flex: 1, minWidth: 0, gap: 5 },
  heroTitle: { ...type.heading, color: 'white' },
  heroCopy: { ...type.caption, color: '#E1F1E8' },
  resultIcon: { width: 52, height: 52, borderRadius: 17, backgroundColor: color.soft, alignItems: 'center', justifyContent: 'center' },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
