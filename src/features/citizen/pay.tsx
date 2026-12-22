import { router } from 'expo-router';
import { createOrder, outstandingOrder, type Order, type Session } from './session';

// Backend Payment/Billing spec: 카드 등록/관리 없이 주문 생성 후 모의 결제(API-PAY-01)로 바로 진입
export function beginPayment(session: Session, order: Order, bike?: string) {
  const state = session.state;
  const existing = outstandingOrder(state, order);
  const now = Date.now();
  const id = existing?.id ?? 'pay-' + now + '-' + (order.kind === 'pass' ? order.product.id : order.tenant);
  if (!existing && createOrder(state, id, order, now) === state) return false;
  session.change((value) => (existing ? value : createOrder(value, id, order, now)));
  const params = { screen: existing && existing.status !== 'pending' ? 'payment' : 'checkout', id, bike };
  router.push({ pathname: '/citizen/[screen]', params });
  return true;
}
