import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { productFor } from './city-passes';
import { cardLabel, demoCards, type PayCard } from './pay-model';
import { cardInUse, createOrder, outstandingOrder, registerCard, removeCard, setDefaultCard, useCitizen, type Order, type Screen, type Session } from './session';
import { type } from './typography';
import { Button, Card, Chip, color, Copy, Empty, Icon, MenuRow, Page, TextLine } from './ui';

export type CardOrigin = 'pay' | 'product' | 'checkout' | 'rental' | 'arrears';

export function openCardRegistration(origin: CardOrigin, id?: string, bike?: string) {
  router.push({ pathname: '/citizen/[screen]', params: { screen: 'card-register', origin, id, bike } });
}

export function beginPayment(session: Session, order: Order, bike?: string, newCard?: PayCard) {
  const state = newCard ? registerCard(session.state, newCard) : session.state;
  const existing = outstandingOrder(state, order);
  if (!state.cards.length && !existing) {
    const fromPass = order.kind === 'pass';
    openCardRegistration(fromPass ? 'product' : 'arrears', fromPass ? order.product.id : order.tenant, bike);
    return true;
  }

  const now = Date.now();
  const id = existing?.id ?? 'pay-' + now + '-' + (order.kind === 'pass' ? order.product.id : order.tenant);
  if (!existing && createOrder(state, id, order, now) === state) return false;
  session.change((value) => {
    const registered = newCard ? registerCard(value, newCard) : value;
    return existing ? registered : createOrder(registered, id, order, now);
  });
  const params = { screen: existing && existing.status !== 'pending' ? 'payment' : 'checkout', id, bike };
  const route = { pathname: '/citizen/[screen]' as const, params };
  if (newCard) router.replace(route);
  else router.push(route);
  return true;
}

function CardChoice({ card, selected, onPress }: { card: PayCard; selected: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} accessibilityLabel={cardLabel(card)}
      style={({ pressed }) => [styles.choice, selected && styles.selected, pressed && styles.pressed]} onPress={onPress}>
      <View style={styles.choiceLabel}>
        <Copy style={styles.cardTitle}>{card.issuer}</Copy>
        <Copy style={styles.cardTail}>끝 {card.last4}자리</Copy>
      </View>
      <View style={[styles.radio, selected && styles.radioSelected]}>
        {selected ? <Icon name="check" size={13} tint={color.white} /> : null}
      </View>
    </Pressable>
  );
}

export function PaymentCardPicker({ title, card, onSelect, onAdd, description, layout = 'card' }: {
  title: string; card?: PayCard; onSelect: (id: string) => void; onAdd: () => void; description?: string; layout?: 'card' | 'section';
}) {
  const { state } = useCitizen();
  const [showCards, setShowCards] = useState(false);
  const content = (
    <>
      <TextLine kind="heading">{title}</TextLine>
      {description ? <TextLine kind="muted">{description}</TextLine> : null}
      {card ? <>
        <MenuRow variant={layout === 'section' ? 'list' : 'card'}
          title={cardLabel(card)} detail={showCards ? '카드 선택 닫기' : '카드 변경'} icon="wallet" onPress={() => setShowCards(!showCards)} />
        {showCards ? <>
          {state.cards.map((option) => <CardChoice key={option.id} card={option} selected={option.id === card.id}
            onPress={() => { onSelect(option.id); setShowCards(false); }} />)}
          <Button title="새 카드 등록" secondary onPress={onAdd} />
        </> : null}
      </> : <Button title="카드 등록" secondary onPress={onAdd} />}
    </>
  );
  return layout === 'section' ? <View style={styles.pickerSection}>{content}</View> : <Card>{content}</Card>;
}

export function Wallet() {
  const { state, change } = useCitizen();
  const [deleteId, setDeleteId] = useState<string>();
  const [nextId, setNextId] = useState<string>();
  const deleting = state.cards.find((card) => card.id === deleteId);
  const alternatives = state.cards.filter((card) => card.id !== deleteId);
  const chooseReplacement = !!deleting && deleting.id === state.defaultCardId && alternatives.length > 0;
  const locked = !!deleting && cardInUse(state, deleting.id);

  return (
    <Page title="모두타 페이" subtitle="이용권과 초과 요금을 결제할 카드를 관리해요."
      footer={<Button icon="wallet" title="카드 등록" onPress={() => openCardRegistration('pay')} />}>
      <View style={styles.hero}>
        <View style={styles.heroIcon}><Icon name="wallet" size={28} tint={color.white} /></View>
        <Copy style={styles.heroText}>등록 카드 {state.cards.length}장</Copy>
        <Copy style={styles.heroDetail}>기본 카드는 다음 결제와 대여에 먼저 선택돼요.</Copy>
      </View>
      {state.cards.length === 0 ? <Empty title="등록한 카드가 없어요" description="체험 카드를 등록하면 이용권을 구매할 수 있어요." /> : null}
      {state.cards.map((card) => {
        const isDefault = card.id === state.defaultCardId;
        const inUse = cardInUse(state, card.id);
        return (
          <Card key={card.id}>
            {isDefault ? <Chip>기본 카드</Chip> : null}
            <TextLine kind="heading">{card.issuer}</TextLine>
            <TextLine kind="muted">끝 {card.last4}자리</TextLine>
            {inUse ? <TextLine kind="muted">진행 중인 대여 또는 결제가 끝나면 삭제할 수 있어요.</TextLine> : null}
            {!isDefault ? <Button title="기본 카드로 설정" secondary onPress={() => change((value) => setDefaultCard(value, card.id))} /> : null}
            <Button title="카드 삭제" disabled={inUse} secondary onPress={() => { setDeleteId(card.id); setNextId(undefined); }} />
            {deleteId === card.id ? <>
              <TextLine kind="muted">{chooseReplacement ? '삭제 후 사용할 기본 카드를 선택해 주세요.' : '이 카드를 등록 목록에서 삭제할까요?'}</TextLine>
              {chooseReplacement ? alternatives.map((option) => <CardChoice key={option.id} card={option} selected={option.id === nextId}
                onPress={() => setNextId(option.id)} />) : null}
              <Button title="카드 삭제 확인" disabled={locked || (chooseReplacement && !nextId)} onPress={() => {
                change((value) => removeCard(value, card.id, nextId));
                setDeleteId(undefined);
              }} />
              <Button title="삭제 취소" secondary onPress={() => setDeleteId(undefined)} />
            </> : null}
          </Card>
        );
      })}
    </Page>
  );
}

export function CardRegistration({ id, bike, origin = 'pay' }: { id?: string; bike?: string; origin?: CardOrigin }) {
  const session = useCitizen();
  const [selected, setSelected] = useState<string>();
  const [failure, setFailure] = useState(false);
  const [error, setError] = useState(false);
  const submitted = useRef(false);
  const options = demoCards.filter((card) => !session.state.cards.some((saved) => saved.id === card.id));
  const card = options.find((item) => item.id === selected) ?? options[0];

  function returnToOrigin() {
    const screen: Screen = origin;
    router.dismissTo({ pathname: '/citizen/[screen]', params: { screen, id, bike } });
  }

  function confirm() {
    if (!card || submitted.current) return;
    if (failure) { setError(true); return; }
    submitted.current = true;
    const product = origin === 'product' ? productFor(id) : undefined;
    const order: Order | undefined = product ? { kind: 'pass', product }
      : origin === 'arrears' && id ? { kind: 'arrears', tenant: id } : undefined;
    if (order && beginPayment(session, order, bike, card)) return;
    session.change((value) => registerCard(value, card));
    returnToOrigin();
  }

  return (
    <Page title="카드 등록" subtitle="등록한 카드는 이용권 결제와 반납 후 초과 요금 결제에 사용돼요.">
      <Card>
        <Chip tone="plain">체험용</Chip>
        <TextLine kind="heading">등록할 카드 선택</TextLine>
        <TextLine kind="muted">예시 카드를 선택해 카드 등록을 체험해 보세요.</TextLine>
        {options.map((option) => <CardChoice key={option.id} card={option} selected={card?.id === option.id} onPress={() => {
          setSelected(option.id);
          setError(false);
        }} />)}
        {options.length === 0 ? <TextLine>모든 예시 카드가 이미 등록돼 있어요.</TextLine> : null}
      </Card>
      {card ? <Button title={failure ? '인증 응답을 성공으로 변경' : '인증 실패 체험'} secondary onPress={() => {
        setFailure(!failure); setError(false);
      }} /> : null}
      {error ? <View accessibilityLiveRegion="polite"><TextLine kind="danger">카드 인증에 실패했어요. 응답을 변경하고 다시 시도해 주세요.</TextLine></View> : null}
      <Button title="카드 인증하고 등록" icon="wallet" disabled={!card} onPress={confirm} />
      <Button title="등록 취소" secondary onPress={returnToOrigin} />
    </Page>
  );
}

const styles = StyleSheet.create({
  pickerSection: { gap: 8 },
  hero: { backgroundColor: color.accent, padding: 20, borderRadius: 22, gap: 8 },
  heroIcon: { width: 48, height: 48, borderRadius: 15, backgroundColor: '#FFFFFF24', alignItems: 'center', justifyContent: 'center' },
  heroText: { ...type.heading, color: color.white },
  heroDetail: { ...type.caption, color: '#E2F2E9' },
  choice: { minHeight: 60, borderWidth: 1, borderRadius: 14, borderColor: color.line, flexDirection: 'row', alignItems: 'center', padding: 12, gap: 12 },
  selected: { borderColor: color.accent, backgroundColor: color.soft },
  pressed: { opacity: 0.78 },
  choiceLabel: { flex: 1, minWidth: 0, gap: 2 },
  cardTitle: { ...type.action, color: color.ink },
  cardTail: { ...type.caption, color: color.muted },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: color.muted, alignItems: 'center', justifyContent: 'center' },
  radioSelected: { borderColor: color.accent, backgroundColor: color.accent },
});
