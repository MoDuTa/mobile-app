import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';
import { getRideDetailBySource, isRentalApiConfigured, issueRentTicket } from '@/features/rental/api';
import { getRentalErrorMessage, isDetailNotSwitchedError } from '@/features/rental/errors';
import {
  executeAuxiliaryReturnCheck,
  executeRemoteRentFlow,
  executeTempUnlockFlow,
} from '@/features/rental/flow';
import {
  decodeRemoteRideRouteId,
  END_REASON_LABELS,
  formatKoreanDateTime,
  formatRideDurationMinutes,
  formatRideFee,
  RENTAL_REPORT_RESOLUTION_LABELS,
  RENTAL_REPORT_STATUS_LABELS,
  RENTAL_REPORT_TYPE_LABELS,
  RENT_REQUEST_BADGE_LABELS,
  RENT_REQUEST_FAIL_REASON_LABELS,
  resolveStationDisplayName,
} from '@/features/rental/mappers';
import type { RentTicketResponse, RideDetail, RideDetailSource } from '@/features/rental/types';
import {
  DEFAULT_REPORT_TENANT_CODE,
  getTenantDisplayName,
  isValidBikeNo,
  normalizeBikeNoInput,
  REPORT_TENANT_OPTIONS,
} from '@/features/report/tenants';
import { isApiError } from '@/lib/api/errors';
import { bikeTenant, isDemoBike, tenantFor } from './data';
import { useStationFeed } from './station-feed';
import { type } from './typography';
import { openCardRegistration, PaymentCardPicker } from './pay';
import { cardLabel, demoOveragePolicy, overageFee } from './pay-model';
import { formatRideTime, rideTiming } from './ride-time';
import { arrearsTotal, finishRide, open, passProduct, requestRental, selectedCard, tripFeeStatus, tripPayment, usableForBike, useCitizen, useClock } from './session';
import { Button, Card, Chip, color, Copy, Empty, Field, HomeButton, Icon, InfoRow, MenuRow, Page, TextLine, won } from './ui';

export function Scan() {
  const { state } = useCitizen();
  const focused = useIsFocused();
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraFailed, setCameraFailed] = useState(false);
  const [number, setNumber] = useState('');
  const [tenantCode, setTenantCode] = useState(DEFAULT_REPORT_TENANT_CODE);
  const [error, setError] = useState('');
  const requested = useRef(false);
  const submitted = useRef(false);
  const isRemoteMode = isRentalApiConfigured() && state.authMode === 'api' && state.member;
  const cameraActive = focused && !!permission?.granted && !cameraFailed;

  useEffect(() => {
    if (Platform.OS === 'web' || !focused || permission?.status !== 'undetermined' || requested.current) return;
    requested.current = true;
    void requestPermission().catch(() => setCameraFailed(true));
  }, [focused, permission?.status, requestPermission]);

  function lookup(value: string) {
    const cleaned = value.trim().replace(/^moduta:/i, '');
    if (isRemoteMode) {
      const normalized = normalizeBikeNoInput(cleaned, tenantCode);
      if (!isValidBikeNo(normalized)) {
        setError(`자전거 번호를 ${tenantCode}-012345 또는 6자리 숫자로 입력해 주세요.`);
        return;
      }
      if (submitted.current) return;
      submitted.current = true;
      router.replace({ pathname: '/citizen/[screen]', params: { screen: 'rental', id: normalized } });
      return;
    }

    const bike = cleaned.padStart(6, '0');
    if (!isDemoBike(bike)) {
      setError('체험 자전거를 찾을 수 없어요. 예시 번호 012345를 입력해 보세요.');
      return;
    }
    if (submitted.current) return;
    submitted.current = true;
    router.replace({ pathname: '/citizen/[screen]', params: { screen: 'rental', id: bike } });
  }

  function enableCamera() {
    if (permission?.granted) {
      setCameraFailed(false);
      return;
    }
    void requestPermission().then(() => setCameraFailed(false)).catch(() => setCameraFailed(true));
  }

  return (
    <Page title="자전거 QR 대여" subtitle="자전거에 붙은 QR을 사각형 안에 맞춰 주세요.">
      <View style={styles.scanner}>
        {cameraActive ? (
          <CameraView style={StyleSheet.absoluteFill} barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => lookup(data)} onMountError={() => setCameraFailed(true)} />
        ) : null}
        <View pointerEvents="none" style={styles.scannerFrame}>{!cameraActive ? <Icon name="scan" size={48} tint="white" /> : null}</View>
      </View>
      {!cameraActive && (permission?.canAskAgain !== false || cameraFailed) ? (
        <Button title={cameraFailed ? '카메라 다시 열기' : '카메라 켜기'} icon="scan" secondary onPress={enableCamera} />
      ) : null}
      {cameraFailed || permission?.status === 'denied' ? <TextLine kind="muted">카메라를 사용할 수 없으면 자전거 번호를 입력해 주세요.</TextLine> : null}
      {isRemoteMode ? (
        <View style={styles.segment}>
          {REPORT_TENANT_OPTIONS.map((opt) => (
            <Pressable
              key={opt.code}
              accessibilityRole="button"
              accessibilityState={{ selected: opt.code === tenantCode }}
              onPress={() => {
                setTenantCode(opt.code);
                setError('');
              }}
              style={[styles.segmentItem, opt.code === tenantCode && styles.segmentActive]}
            >
              <Copy style={styles.segmentText}>{`${opt.name} (${opt.code})`}</Copy>
            </Pressable>
          ))}
        </View>
      ) : null}
      <Field
        label="자전거 번호"
        placeholder={isRemoteMode ? `예: ${tenantCode}-000123 또는 000123` : '체험 번호 012345'}
        keyboardType={isRemoteMode ? 'default' : 'number-pad'}
        autoCapitalize="none"
        value={number}
        onChangeText={(value) => { setNumber(value); setError(''); }}
        onSubmitEditing={() => lookup(number)}
      />
      {error ? <TextLine kind="danger">{error}</TextLine> : null}
      <Button title="자전거 확인" disabled={!number.trim()} onPress={() => lookup(number)} />
    </Page>
  );
}

function RemoteRentalConfirm({ bikeNo }: { bikeNo: string }) {
  const { remoteRental, refreshRemoteRental } = useCitizen();
  const [ticket, setTicket] = useState<RentTicketResponse | null>(null);
  const [loadingTicket, setLoadingTicket] = useState(true);
  const [ticketError, setTicketError] = useState<{ code?: string; message: string } | null>(null);
  const [reloadSeq, setReloadSeq] = useState(0);
  const [executing, setExecuting] = useState(false);
  const [flowNotice, setFlowNotice] = useState('');
  const [flowError, setFlowError] = useState<{ code?: string; message: string } | null>(null);

  useEffect(() => {
    let active = true;
    issueRentTicket(bikeNo)
      .then((res) => {
        if (!active) return;
        setTicket(res);
        setTicketError(null);
      })
      .catch((err) => {
        if (!active) return;
        setTicket(null);
        setTicketError({
          code: isApiError(err) ? err.code : undefined,
          message: getRentalErrorMessage(err, '대여 가능 여부를 확인하지 못했어요.'),
        });
      })
      .finally(() => {
        if (!active) return;
        setLoadingTicket(false);
      });
    return () => {
      active = false;
    };
  }, [bikeNo, reloadSeq]);

  if (remoteRental?.kind === 'active-rental') {
    return <RideScreen />;
  }

  const handleRetryTicket = () => {
    setLoadingTicket(true);
    setTicketError(null);
    setFlowNotice('');
    setFlowError(null);
    setReloadSeq((seq) => seq + 1);
  };

  if (loadingTicket) {
    return (
      <Page title="대여 확인" subtitle={`자전거 ${bikeNo}`}>
        <Card>
          <View style={styles.loadingRow}>
            <ActivityIndicator color={color.accent} />
            <TextLine kind="muted">대여 자격과 자전거 상태를 확인하고 있어요.</TextLine>
          </View>
        </Card>
      </Page>
    );
  }

  if (ticketError || !ticket) {
    const code = ticketError?.code;
    return (
      <Page title="대여할 수 없어요" subtitle={`자전거 ${bikeNo}`}>
        <Empty
          title="대여 사전 확인에 실패했어요"
          description={ticketError?.message || '잠시 후 다시 시도해 주세요.'}
        />
        {code === 'RNT_UNPAID_EXISTS' ? (
          <Button title="미납 요금 납부하기" onPress={() => open('arrears')} />
        ) : code === 'RNT_PASS_REQUIRED' ? (
          <Button title="이용권 구매하기" onPress={() => open('catalog')} />
        ) : code === 'RNT_SLOT_RENTAL_IN_PROGRESS' || code === 'RNT_SLOT_OCCUPIED_OTHER_TENANT' ? (
          <Button
            title="진행 중 대여 보기"
            onPress={async () => {
              await refreshRemoteRental();
              open('ride');
            }}
          />
        ) : code === 'RNT_SLOT_REQUEST_IN_PROGRESS' ? (
          <Button
            title="잠금 해제 상태 보기"
            onPress={async () => {
              await refreshRemoteRental();
              open('unlock');
            }}
          />
        ) : (
          <Button title="다시 확인" onPress={handleRetryTicket} />
        )}
        <Button title="다른 자전거 스캔" secondary onPress={() => open('scan')} />
      </Page>
    );
  }

  const isStatusCheck = ticket.result === 'STATUS_CHECK';

  const handleStartRent = async () => {
    if (executing) return;
    setExecuting(true);
    setFlowNotice('');
    setFlowError(null);
    try {
      const outcome = await executeRemoteRentFlow(ticket, bikeNo);
      if (outcome.kind === 'confirmed') {
        await refreshRemoteRental();
        router.replace({ pathname: '/citizen/[screen]', params: { screen: 'ride' } });
        return;
      }
      if (outcome.kind === 'pending') {
        await refreshRemoteRental();
        router.replace({
          pathname: '/citizen/[screen]',
          params: {
            screen: 'unlock',
            id: `notice:${encodeURIComponent(outcome.message)}`,
          },
        });
        return;
      }
      if (outcome.kind === 'status-checked') {
        setFlowNotice(outcome.message);
        return;
      }
      setFlowError({ code: outcome.code, message: outcome.message });
    } finally {
      setExecuting(false);
    }
  };

  return (
    <Page
      title={isStatusCheck ? '이전 대여 상태 확인' : '대여 확인'}
      subtitle={getTenantDisplayName(ticket.returnableTenantId)}
    >
      <Card>
        <Icon name="bike" size={32} />
        <InfoRow label="자전거 번호" value={bikeNo} />
        <InfoRow label="반납 가능 지역" value={getTenantDisplayName(ticket.returnableTenantId)} />
        {ticket.rideMinutes !== null ? (
          <InfoRow label="기본 이용 시간" value={`${ticket.rideMinutes}분`} />
        ) : null}
        {isStatusCheck ? (
          <TextLine kind="muted">
            이전 대여가 아직 끝나지 않은 자전거예요. 단말 상태를 확인해 서버에 전달한 뒤 다시 대여할 수 있어요.
          </TextLine>
        ) : (
          <TextLine kind="muted">잠금이 해제되면 이용 시간이 시작돼요.</TextLine>
        )}
      </Card>
      {flowNotice ? (
        <Card>
          <TextLine>{flowNotice}</TextLine>
        </Card>
      ) : null}
      {flowError ? (
        <View accessibilityLiveRegion="polite">
          <TextLine kind="danger">{flowError.message}</TextLine>
        </View>
      ) : null}
      {flowError?.code === 'RNT_UNPAID_EXISTS' ? (
        <Button title="미납 요금 납부하기" onPress={() => open('arrears')} />
      ) : flowError?.code === 'RNT_PASS_REQUIRED' ? (
        <Button title="이용권 구매하기" onPress={() => open('catalog')} />
      ) : flowError?.code === 'RNT_SLOT_RENTAL_IN_PROGRESS' ||
        flowError?.code === 'RNT_SLOT_OCCUPIED_OTHER_TENANT' ? (
        <Button
          title="진행 중 대여 보기"
          onPress={async () => {
            await refreshRemoteRental();
            open('ride');
          }}
        />
      ) : flowError?.code === 'RNT_SLOT_REQUEST_IN_PROGRESS' ||
        flowError?.code === 'RNT_ATTEMPT_CLOSED' ? (
        <Button
          title="대여 결과 확인하기"
          onPress={async () => {
            await refreshRemoteRental();
            open('unlock');
          }}
        />
      ) : flowError || flowNotice ? (
        <Button title="대여 다시 확인" onPress={handleRetryTicket} />
      ) : (
        <Button
          title={isStatusCheck ? '단말 상태 확인하기' : '잠금 해제 요청'}
          icon="lock"
          busy={executing}
          onPress={handleStartRent}
        />
      )}
      <Button title="다른 자전거 스캔" secondary onPress={() => open('scan')} />
    </Page>
  );
}

export function Rental({ id }: { id?: string }) {
  const { state, change } = useCitizen();
  const [passId, selectPass] = useState<string>();
  const [cardId, selectCard] = useState<string>();
  const card = selectedCard(state, cardId);
  const due = arrearsTotal(state);
  const [showSimulation, setShowSimulation] = useState(false);
  const [outcome, setOutcome] = useState<'success' | 'failure' | 'timeout'>('success');
  const available = state.passes.filter((pass) => usableForBike(pass));
  const pass = available.find((item) => item.id === passId) ?? available[0];
  const isRemoteMode = isRentalApiConfigured() && state.authMode === 'api' && state.member;

  if (isRemoteMode) {
    if (!isValidBikeNo(id)) {
      return (
        <Page title="자전거를 찾을 수 없어요">
          <Button title="QR 대여" onPress={() => open('scan')} />
        </Page>
      );
    }
    return <RemoteRentalConfirm bikeNo={id} />;
  }

  if (!isDemoBike(id)) return <Page title="자전거를 찾을 수 없어요"><Button title="QR 대여" onPress={() => open('scan')} /></Page>;
  if (state.ride) return <RideScreen />;

  return (
    <Page title="대여 확인" subtitle={tenantFor(bikeTenant).name + ' · ' + tenantFor(bikeTenant).serviceName}>
      <Card>
        <Icon name="bike" size={32} />
        <InfoRow label="자전거 번호" value={id} />
        <TextLine kind="muted">잠금이 해제되면 이용 시간이 시작돼요.</TextLine>
        {pass ? <InfoRow label="기본 이용 시간" value={(passProduct(pass)?.minutes ?? 60) + '분'} /> : null}
      </Card>
      {due ? <Empty title="미납 요금이 있어요" description="모든 미납 요금을 납부한 뒤 새로 대여할 수 있어요." /> :
        !pass ? <Empty title="사용할 이용권이 필요해요" description="따릉이 이용권 구매 후 자전거를 대여할 수 있어요." /> :
        <Card>
          <TextLine kind="heading">사용할 이용권</TextLine>
          {available.map((item) => <Button key={item.id} title={(item.id === pass.id ? '✓ ' : '') + (passProduct(item)?.name ?? '이용권')} secondary onPress={() => selectPass(item.id)} />)}
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: showSimulation }}
            style={styles.simulationToggle} onPress={() => setShowSimulation((visible) => !visible)}>
            <TextLine kind="muted">{outcome === 'success' ? '체험 설정' : outcome === 'failure' ? '체험 설정 · 실패 선택됨' : '체험 설정 · 시간 초과 선택됨'}</TextLine>
          </Pressable>
          {showSimulation ? <View style={styles.segment}>
            {(['success', 'failure', 'timeout'] as const).map((mode, index) => <Pressable accessibilityRole="button" accessibilityState={{ selected: mode === outcome }} key={mode} onPress={() => setOutcome(mode)}
              style={[styles.segmentItem, mode === outcome && styles.segmentActive]}><Copy style={styles.segmentText}>{['성공', '실패', '시간 초과'][index]}</Copy></Pressable>)}
          </View> : null}
        </Card>}
      {!due && pass ? <PaymentCardPicker title="초과 요금 결제 카드" card={card} onSelect={selectCard}
        onAdd={() => openCardRegistration('rental', id)}
        description={'기본 시간을 넘기면 ' + demoOveragePolicy.intervalMinutes + '분마다 ' + won(demoOveragePolicy.rate) + '씩 결제돼요.'} /> : null}
      <Button title={due ? '미납 요금 보기' : !pass ? '이용권 보기' : '잠금 해제 요청'} icon="lock" disabled={!due && !!pass && !card}
        onPress={() => {
          if (due) { open('arrears', undefined, id); return; }
          if (!pass) { open('catalog', bikeTenant, id); return; }
          if (!card) return;
          const now = Date.now();
          change((value) => requestRental(value, id, pass.id, card.id, outcome, now));
          open('unlock');
        }} />
    </Page>
  );
}

export function UnlockScreen({ id }: { id?: string }) {
  const { state, remoteRental, change, refreshRemoteRental } = useCitizen();
  const focused = useIsFocused();
  const now = useClock();
  const [refreshing, setRefreshing] = useState(false);
  const isRemoteMode = isRentalApiConfigured() && state.authMode === 'api' && state.member;
  const pendingNotice =
    id && id.startsWith('notice:')
      ? (() => {
          try {
            return decodeURIComponent(id.slice('notice:'.length));
          } catch {
            return '';
          }
        })()
      : '';

  useEffect(() => {
    if (!isRemoteMode || !focused) return;
    void refreshRemoteRental();
  }, [isRemoteMode, focused, refreshRemoteRental]);

  if (isRemoteMode) {
    const handleRefresh = async () => {
      setRefreshing(true);
      try {
        await refreshRemoteRental();
      } finally {
        setRefreshing(false);
      }
    };

    if (remoteRental?.kind === 'active-rental') {
      return <RideScreen />;
    }

    if (remoteRental === null) {
      return (
        <Page title="잠금 해제 확인 중">
          <Card>
            <View style={styles.loadingRow}>
              <ActivityIndicator color={color.accent} />
              <TextLine kind="muted">대여 요청 상태를 확인하고 있어요.</TextLine>
            </View>
          </Card>
        </Page>
      );
    }

    if (remoteRental.kind === 'unavailable') {
      return (
        <Page title="잠금 해제 상태를 확인할 수 없어요">
          <Empty title="대여 상태를 불러오지 못했어요" description={remoteRental.message} />
          <Button title="다시 확인" busy={refreshing} onPress={handleRefresh} />
        </Page>
      );
    }

    if (remoteRental.kind === 'none') {
      return (
        <Page title="잠금 해제 요청이 없어요">
          <Button title="QR 대여" onPress={() => open('scan')} />
          <HomeButton />
        </Page>
      );
    }

    const req = remoteRental.request;
    const isFailed = req.status === 'FAILED';
    const isConfirmed = req.status === 'CONFIRMED';
    const chipLabel = isFailed
      ? '해제 실패'
      : isConfirmed
        ? '대여 확정'
        : req.badge
          ? RENT_REQUEST_BADGE_LABELS[req.badge]
          : '응답 대기';
    const chipTone = isFailed ? 'red' : isConfirmed ? 'plain' : 'amber';
    const failMessage = req.failReason
      ? RENT_REQUEST_FAIL_REASON_LABELS[req.failReason]
      : '자전거 잠금이 열리지 않아 대여가 취소됐어요.';

    return (
      <Page
        title={isFailed ? '잠금 해제를 확인하지 못했어요' : isConfirmed ? '대여가 확정됐어요' : '잠금 해제 확인 중'}
        subtitle={getTenantDisplayName(remoteRental.slot.tenantId)}
      >
        <Card>
          <Chip tone={chipTone}>{chipLabel}</Chip>
          <InfoRow label="대여 요청 번호" value={req.rentRequestId} />
          {isFailed ? (
            <TextLine>{failMessage}</TextLine>
          ) : isConfirmed ? (
            <TextLine>대여가 확정됐어요. 이용 현황에서 진행 상태를 확인할 수 있어요.</TextLine>
          ) : (
            <TextLine>
              {pendingNotice ||
                (req.badge === 'ADMIN_CHECKING'
                  ? '확인 시간이 길어져 관리자가 대여 결과를 확인하고 있어요.'
                  : '잠금장치에서 응답이 오면 이용 상태를 확인할 수 있어요.')}
            </TextLine>
          )}
          {remoteRental.fromFallbackCache ? (
            <TextLine kind="muted">중앙 서버 연결이 지연돼 마지막으로 확인된 요청을 조회했어요.</TextLine>
          ) : null}
        </Card>
        {isConfirmed ? (
          <Button title="이용 현황 보기" onPress={() => open('ride')} />
        ) : (
          <Button title="상태 다시 확인" busy={refreshing} onPress={handleRefresh} />
        )}
        {isFailed ? <Button title="QR 대여 다시 시도" secondary onPress={() => open('scan')} /> : null}
        {req.canReportUnlockFailure ? (
          <Button title="해제 실패 신고" secondary onPress={() => open('report', 'unlock')} />
        ) : null}
      </Page>
    );
  }

  const request = state.unlock;
  if (!request && state.ride) return <RideScreen />;
  if (!request) return <Page title="잠금 해제 요청이 없어요"><Button title="QR 대여" onPress={() => open('scan')} /></Page>;
  const failed = now >= request.until && request.outcome !== 'success';
  return (
    <Page title={failed ? '잠금 해제를 확인하지 못했어요' : '잠금 해제 확인 중'} subtitle={'자전거 ' + request.bike}>
      <Card>
        <Chip tone={failed ? 'red' : 'amber'}>{failed ? '해제 실패' : '응답 대기'}</Chip>
        <TextLine>{failed ? '자전거가 잠겨 있는지 확인해 주세요.' : '잠금장치에서 응답이 오면 이용 상태를 확인할 수 있어요.'}</TextLine>
      </Card>
      {failed ? <>
        <Button title="다시 시도" onPress={() => {
          change((value) => ({ ...value, unlock: null }));
          router.replace({ pathname: '/citizen/[screen]', params: { screen: request.mode === 'resume' ? 'ride' : 'rental', id: request.bike } });
        }} />
        <Button title="해제 실패 신고" secondary onPress={() => open('report', 'unlock')} />
      </> : null}
    </Page>
  );
}

export function RideScreen() {
  const { state, remoteRental, change, refreshRemoteRental } = useCitizen();
  const focused = useIsFocused();
  const now = useClock();
  const [refreshing, setRefreshing] = useState(false);
  const [unlockingTemp, setUnlockingTemp] = useState(false);
  const [tempUnlockMessage, setTempUnlockMessage] = useState('');
  const [tempUnlockError, setTempUnlockError] = useState('');
  const isRemoteMode = isRentalApiConfigured() && state.authMode === 'api' && state.member;

  const overdueRefreshTriggeredRef = useRef<string | null>(null);
  const remoteActiveRentalId =
    isRemoteMode && remoteRental?.kind === 'active-rental' ? remoteRental.rental.rentalId : null;
  const remoteActiveStatus =
    isRemoteMode && remoteRental?.kind === 'active-rental' ? remoteRental.rental.status : null;
  const remoteActiveDueMs =
    isRemoteMode && remoteRental?.kind === 'active-rental'
      ? Date.parse(remoteRental.rental.dueAt)
      : NaN;

  useEffect(() => {
    if (!isRemoteMode || !focused) return;
    void refreshRemoteRental();
  }, [isRemoteMode, focused, refreshRemoteRental]);

  useEffect(() => {
    if (
      !isRemoteMode ||
      !remoteActiveRentalId ||
      remoteActiveStatus !== 'RIDING' ||
      Number.isNaN(remoteActiveDueMs) ||
      now <= remoteActiveDueMs ||
      overdueRefreshTriggeredRef.current === remoteActiveRentalId
    ) {
      return;
    }
    overdueRefreshTriggeredRef.current = remoteActiveRentalId;
    void refreshRemoteRental();
  }, [isRemoteMode, remoteActiveRentalId, remoteActiveStatus, remoteActiveDueMs, now, refreshRemoteRental]);

  if (isRemoteMode) {
    const handleRefresh = async () => {
      setRefreshing(true);
      try {
        await refreshRemoteRental();
      } finally {
        setRefreshing(false);
      }
    };

    if (remoteRental === null) {
      return (
        <Page title="이용 현황">
          <Card>
            <View style={styles.loadingRow}>
              <ActivityIndicator color={color.accent} />
              <TextLine kind="muted">진행 중인 대여 정보를 불러오고 있어요.</TextLine>
            </View>
          </Card>
        </Page>
      );
    }

    if (remoteRental.kind === 'unavailable') {
      return (
        <Page title="이용 현황">
          <Empty title="진행 중인 대여를 확인할 수 없어요" description={remoteRental.message} />
          <Button title="다시 확인" busy={refreshing} onPress={handleRefresh} />
        </Page>
      );
    }

    if (remoteRental.kind === 'rent-request') {
      return <UnlockScreen />;
    }

    if (remoteRental.kind === 'none') {
      return (
        <Page title="진행 중인 이용이 없어요">
          <Button title="이용 내역 보기" secondary onPress={() => open('records')} />
          <HomeButton />
        </Page>
      );
    }

    const active = remoteRental.rental;
    const startedMs = Date.parse(active.startedAt);
    const dueMs = Date.parse(active.dueAt);
    const elapsedMs = Number.isNaN(startedMs) ? 0 : Math.max(0, now - startedMs);
    const overdue = active.status === 'OVERDUE' || (!Number.isNaN(dueMs) && now > dueMs);
    const overdueMinutes = !Number.isNaN(dueMs) && now > dueMs ? Math.floor((now - dueMs) / 60_000) : 0;
    const isTempLocked = active.usageStatus === 'TEMP_LOCKED';
    const warningText = overdue && styles.heroWarningText;

    return (
      <Page
        title="이용 중"
        subtitle={`자전거 ${active.bikeNo} · ${getTenantDisplayName(active.tenantId)}`}
      >
        <View style={[styles.rideHero, overdue && styles.rideHeroOverdue]}>
          <View aria-hidden style={[styles.heroIcon, overdue && styles.heroIconOverdue]}>
            {overdue ? <Copy style={styles.heroWarningMark}>!</Copy> : <Icon name="clock" tint="white" size={28} />}
          </View>
          <Copy accessibilityLiveRegion="polite" style={[styles.heroLabel, warningText]}>
            {overdue ? '누적 이용 시간 · 대여 시간 초과' : '누적 이용 시간'}
          </Copy>
          <Copy style={[styles.heroTime, warningText]}>{formatRideTime(Math.floor(elapsedMs / 1_000))}</Copy>
          {overdue ? <Copy style={[styles.heroLabel, warningText]}>연체 경과 {overdueMinutes}분</Copy> : null}
          {isTempLocked ? <Copy style={[styles.heroNote, warningText]}>임시잠금 중에도 이용 시간이 계속돼요.</Copy> : null}
          {overdue ? (
            <Copy style={[styles.heroNote, warningText]}>
              {isTempLocked ? '임시잠금을 해제하고 반납해 주세요.' : '가까운 등록 대여소에 반납해 주세요.'}
            </Copy>
          ) : null}
        </View>
        <Card>
          <View style={styles.badgeRow}>
            <Chip tone={overdue ? 'red' : 'plain'}>{overdue ? '연체' : '이용 중'}</Chip>
            <Chip tone={isTempLocked ? 'amber' : 'plain'}>{isTempLocked ? '임시잠금' : '대여 중'}</Chip>
            {active.isTheftHold ? <Chip tone="amber">도난 보류</Chip> : null}
          </View>
          <InfoRow label="자전거 번호" value={active.bikeNo} />
          <InfoRow label="이용 시작" value={formatKoreanDateTime(active.startedAt)} />
          <InfoRow label="반납 예정" value={formatKoreanDateTime(active.dueAt)} />
          {active.estimatedOverFee !== null ? (
            <InfoRow label="예상 초과 요금" value={won(active.estimatedOverFee)} />
          ) : active.status === 'OVERDUE' ? (
            <InfoRow label="예상 초과 요금" value="요금 항목 확인 중" />
          ) : null}
          {active.isTheftHold ? (
            <InfoRow label="도난 전환 예정" value="보류" />
          ) : active.theftConvertAt ? (
            <InfoRow label="도난 전환 예정" value={formatKoreanDateTime(active.theftConvertAt)} />
          ) : null}
          {remoteRental.fromFallbackCache ? (
            <TextLine kind="muted">중앙 서버 연결이 지연돼 마지막으로 확인된 대여 정보를 조회했어요.</TextLine>
          ) : null}
          <TextLine kind="muted">같은 지자체의 등록 대여소라면 언제든 반납할 수 있어요.</TextLine>
        </Card>
        {tempUnlockMessage ? (
          <Card>
            <TextLine>{tempUnlockMessage}</TextLine>
          </Card>
        ) : null}
        {tempUnlockError ? (
          <View accessibilityLiveRegion="polite">
            <TextLine kind="danger">{tempUnlockError}</TextLine>
          </View>
        ) : null}
        {isTempLocked ? (
          <Button
            title="임시잠금 해제"
            icon="lock"
            busy={unlockingTemp}
            onPress={async () => {
              if (unlockingTemp) return;
              setUnlockingTemp(true);
              setTempUnlockMessage('');
              setTempUnlockError('');
              try {
                const outcome = await executeTempUnlockFlow({
                  tenantId: active.tenantId,
                  rentalId: active.rentalId,
                  bikeNo: active.bikeNo,
                });
                if (outcome.kind === 'unlocked') {
                  setTempUnlockMessage(outcome.message);
                  await refreshRemoteRental();
                } else {
                  setTempUnlockError(outcome.message);
                  await refreshRemoteRental();
                }
              } finally {
                setUnlockingTemp(false);
              }
            }}
          />
        ) : null}
        <Button title="상태 새로고침" secondary busy={refreshing} onPress={handleRefresh} />
        {active.canConfirmReturn ? (
          <Button title="반납 방법" icon="pin" onPress={() => open('return-guide')} />
        ) : null}
        {active.canReportReturnFailure ? (
          <Button title="반납 확인이 안 돼요" secondary onPress={() => open('report', 'return')} />
        ) : null}
        {active.canReportUnlockFailure ? (
          <Button title="잠금 해제 실패 신고" secondary onPress={() => open('report', 'unlock')} />
        ) : null}
      </Page>
    );
  }

  const ride = state.ride;
  if (!ride) return <Page title="진행 중인 이용이 없어요"><HomeButton /></Page>;
  const { elapsedMs, overdue } = rideTiming(ride, now);
  const warningText = overdue && styles.heroWarningText;
  return (
    <Page title="이용 중" subtitle={'자전거 ' + ride.bike + ' · 따릉이'}>
      <View style={[styles.rideHero, overdue && styles.rideHeroOverdue]}>
        <View aria-hidden style={[styles.heroIcon, overdue && styles.heroIconOverdue]}>
          {overdue ? <Copy style={styles.heroWarningMark}>!</Copy> : <Icon name="clock" tint="white" size={28} />}
        </View>
        <Copy accessibilityLiveRegion="polite" style={[styles.heroLabel, warningText]}>
          {overdue ? '누적 이용 시간 · 대여 시간 초과' : '누적 이용 시간'}
        </Copy>
        <Copy style={[styles.heroTime, warningText]}>{formatRideTime(Math.floor(elapsedMs / 1_000))}</Copy>
        {overdue ? <Copy style={[styles.heroLabel, warningText]}>연체 경과 {Math.floor((elapsedMs - ride.minutes * 60_000) / 60_000)}분</Copy> : null}
        {ride.temp ? <Copy style={[styles.heroNote, warningText]}>임시잠금 중에도 이용 시간이 계속돼요.</Copy> : null}
        {overdue ? <Copy style={[styles.heroNote, warningText]}>
          {ride.temp ? '임시잠금을 해제하고 반납해 주세요.' : '가까운 등록 대여소에 반납해 주세요.'}
        </Copy> : null}
      </View>
      <Card>
        <InfoRow label="이용 시작" value={new Date(ride.started).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })} />
        <InfoRow label="예상 초과 요금" value={won(overageFee(ride.minutes, elapsedMs, ride.policy))} />
        {ride.billing ? <InfoRow label="초과 요금 결제 카드" value={cardLabel(ride.billing.card)} /> : null}
        <TextLine kind="muted">같은 서비스의 등록 대여소라면 언제든 반납할 수 있어요.</TextLine>
      </Card>
      <Button title={ride.temp ? '임시잠금 해제' : '반납 방법'} icon={ride.temp ? 'lock' : 'pin'} onPress={() => {
        if (!ride.temp) { open('return-guide'); return; }
        const timestamp = Date.now();
        change((value) => !value.ride?.temp || value.unlock ? value : { ...value, unlock: { bike: ride.bike, until: timestamp + 1500, outcome: 'success', mode: 'resume', passId: '' } });
        open('unlock');
      }} />
      <Button title="반납 확인이 안 돼요" secondary onPress={() => open('report', 'return')} />
    </Page>
  );
}

export function ReturnGuide() {
  const { state, remoteRental, change, refreshRemoteRental } = useCitizen();
  const { stations } = useStationFeed();
  const [simulator, showSimulator] = useState(false);
  const [choosingStation, setChoosingStation] = useState(false);
  const [stationId, setStationId] = useState('seoul-gwanghwamun');
  const [checkingReturn, setCheckingReturn] = useState(false);
  const [returnNotice, setReturnNotice] = useState('');
  const returnStations = stations.filter((station) => station.tenant === bikeTenant).slice(0, 20);
  const selectedStation = returnStations.find((station) => station.id === stationId) ?? returnStations[0];
  const isRemoteMode = isRentalApiConfigured() && state.authMode === 'api' && state.member;
  const ride = state.ride;

  if (isRemoteMode) {
    if (remoteRental === null) {
      return (
        <Page title="반납 방법">
          <Card>
            <View style={styles.loadingRow}>
              <ActivityIndicator color={color.accent} />
              <TextLine kind="muted">반납 상태를 확인하고 있어요.</TextLine>
            </View>
          </Card>
        </Page>
      );
    }

    if (remoteRental.kind === 'unavailable') {
      return (
        <Page title="반납 방법">
          <Empty title="반납 상태를 확인할 수 없어요" description={remoteRental.message} />
          <Button
            title="다시 확인"
            busy={checkingReturn}
            onPress={async () => {
              setCheckingReturn(true);
              try {
                const next = await refreshRemoteRental();
                if (next?.kind === 'none') {
                  router.replace({ pathname: '/citizen/[screen]', params: { screen: 'records' } });
                }
              } finally {
                setCheckingReturn(false);
              }
            }}
          />
          <Button title="이용 상태 보기" secondary onPress={() => router.back()} />
        </Page>
      );
    }

    if (remoteRental.kind !== 'active-rental') {
      return (
        <Page title="반납이 완료됐어요">
          <Empty
            title="진행 중인 대여가 없어요"
            description="반납 처리가 완료됐어요. 이용 내역에서 상세 결과를 확인할 수 있어요."
          />
          <Button
            title="이용 내역 보기"
            onPress={() =>
              router.replace({ pathname: '/citizen/[screen]', params: { screen: 'records' } })
            }
          />
          <HomeButton />
        </Page>
      );
    }

    const active = remoteRental.rental;
    return (
      <Page title="반납 방법" subtitle={getTenantDisplayName(active.tenantId)}>
        <Card>
          <TextLine kind="heading">1. 관할 지자체 대여소에 세워 주세요</TextLine>
          <TextLine>{getTenantDisplayName(active.tenantId)}의 등록 대여소 어디서든 반납할 수 있어요.</TextLine>
          <TextLine kind="heading">2. 자전거의 레버를 잠그세요</TextLine>
          <TextLine>주차 구역에서 자전거 뒷바퀴의 잠금 레버를 끝까지 내려 주세요.</TextLine>
          <TextLine kind="heading">3. 반납 완료를 확인하세요</TextLine>
          <TextLine>잠금 뒤 아래 버튼으로 단말 잠금 기록과 서버 반납 상태를 확인할 수 있어요.</TextLine>
        </Card>
        {returnNotice ? (
          <Card>
            <TextLine>{returnNotice}</TextLine>
          </Card>
        ) : null}
        <Button
          title="반납 상태 확인"
          busy={checkingReturn}
          onPress={async () => {
            setCheckingReturn(true);
            setReturnNotice('');
            try {
              const aux = await executeAuxiliaryReturnCheck({
                tenantId: active.tenantId,
                rentalId: active.rentalId,
                bikeNo: active.bikeNo,
              });
              if (aux.kind === 'returned') {
                await refreshRemoteRental();
                router.replace({ pathname: '/citizen/[screen]', params: { screen: 'records' } });
                return;
              }
              if (aux.kind === 'lock-incomplete' || aux.kind === 'return-denied') {
                setReturnNotice(aux.message);
                await refreshRemoteRental();
                return;
              }
              const next = await refreshRemoteRental();
              if (next?.kind === 'none') {
                router.replace({ pathname: '/citizen/[screen]', params: { screen: 'records' } });
              } else {
                setReturnNotice(aux.message);
              }
            } finally {
              setCheckingReturn(false);
            }
          }}
        />
        <Button title="이용 상태 보기" secondary onPress={() => router.back()} />
        {active.canReportReturnFailure ? (
          <Button title="반납 확인이 안 돼요" secondary onPress={() => open('report', 'return')} />
        ) : null}
      </Page>
    );
  }

  if (!ride) return <Result />;

  function lockAtStation(now: number, overage = false, failure = false) {
    if (!ride || !selectedStation) return;
    change((value) => finishRide(value, ride.id, selectedStation.name, now, { overage, failure }));
    router.replace({ pathname: '/citizen/[screen]', params: { screen: 'result', id: ride.id } });
  }

  return (
    <Page title="반납 방법">
      <Card>
        <TextLine kind="heading">1. 따릉이 대여소에 세워 주세요</TextLine>
        <TextLine>서울시 내 따릉이 등록 대여소 어디서든 시간 제한 없이 반납할 수 있어요.</TextLine>
        <TextLine kind="heading">2. 자전거의 레버를 잠그세요</TextLine>
        <TextLine>주차 구역에서 자전거 뒷바퀴의 잠금 레버를 내려 주세요.</TextLine>
        <TextLine kind="heading">3. 반납 완료를 확인하세요</TextLine>
        <TextLine>앱에서 반납 완료 화면을 확인하면 이용이 끝나요.</TextLine>
      </Card>
      <Button title="이용 상태 보기" onPress={() => router.back()} />
      <Button title="반납 확인이 안 돼요" secondary onPress={() => open('report', 'return')} />
      <Button title={simulator ? '테스트 도구 닫기' : '잠금장치 체험 열기'} secondary onPress={() => showSimulator(!simulator)} />
      {simulator ? <Card>
        <Chip>테스트 전용</Chip>
        <TextLine kind="muted">가상 단말의 잠금 이벤트를 재현합니다.</TextLine>
        <MenuRow title="반납 대여소 선택" detail={selectedStation?.name} icon="pin" onPress={() => setChoosingStation(!choosingStation)} />
        {choosingStation ? returnStations.map((station) => (
          <MenuRow key={station.id} title={station.name} detail={station.id === stationId ? '선택됨' : undefined} icon="pin" onPress={() => {
            setStationId(station.id);
            setChoosingStation(false);
          }} />
        )) : null}
        <Button title="선택한 대여소에서 잠금" disabled={ride.temp || !selectedStation} onPress={() => lockAtStation(Date.now())} />
        <Button title="초과 요금 결제 체험" disabled={ride.temp || !selectedStation || !ride.billing} secondary onPress={() => lockAtStation(Date.now(), true)} />
        <Button title="초과 요금 결제 실패 체험" disabled={ride.temp || !selectedStation || !ride.billing} secondary onPress={() => lockAtStation(Date.now(), true, true)} />
        <Button title="대여소 밖에서 잠금" secondary onPress={() => {
          change((value) => ({ ...value, ride: value.ride && { ...value.ride, temp: true } }));
          router.back();
        }} />
      </Card> : null}
    </Page>
  );
}

function RemoteRideDetailView({
  detailSource,
  tenantId,
  rideId,
}: {
  detailSource: RideDetailSource;
  tenantId: string;
  rideId: string;
}) {
  const [detail, setDetail] = useState<RideDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notSwitched, setNotSwitched] = useState(false);
  const [reloadSeq, setReloadSeq] = useState(0);

  useEffect(() => {
    let active = true;
    getRideDetailBySource(detailSource, tenantId, rideId)
      .then((data) => {
        if (!active) return;
        setDetail(data);
        setError('');
        setNotSwitched(false);
      })
      .catch((err) => {
        if (!active) return;
        setDetail(null);
        setNotSwitched(isDetailNotSwitchedError(err));
        setError(getRentalErrorMessage(err, '이용 내역 상세를 불러오지 못했어요.'));
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [detailSource, tenantId, rideId, reloadSeq]);

  const handleRetry = () => {
    setLoading(true);
    setError('');
    setNotSwitched(false);
    setReloadSeq((seq) => seq + 1);
  };

  if (loading) {
    return (
      <Page title="이용 상세">
        <Card>
          <View style={styles.loadingRow}>
            <ActivityIndicator color={color.accent} />
            <TextLine kind="muted">이용 상세 정보를 불러오고 있어요.</TextLine>
          </View>
        </Card>
      </Page>
    );
  }

  if (error || !detail) {
    return (
      <Page title="이용 상세">
        <Empty
          title="이용 상세를 불러올 수 없어요"
          description={error || '이용 내역 정보를 확인할 수 없어요.'}
        />
        {notSwitched ? (
          <Button title="이용 내역 목록으로 돌아가기" onPress={() => router.back()} />
        ) : null}
        <Button title="다시 불러오기" secondary onPress={handleRetry} />
      </Page>
    );
  }

  const rentStationLabel = resolveStationDisplayName(detail.rentStationId, detail.rentStationName);
  const returnStationLabel = detail.returnStationId
    ? resolveStationDisplayName(detail.returnStationId, detail.returnStationName)
    : '-';

  return (
    <Page title="이용 상세" subtitle={getTenantDisplayName(detail.tenantId)}>
      <Card>
        <View style={styles.badgeRow}>
          <Chip tone={detail.endReason === 'RETURNED' ? 'plain' : 'amber'}>
            {END_REASON_LABELS[detail.endReason]}
          </Chip>
          {detailSource === 'CENTRAL' ? <Chip>보존 이력</Chip> : null}
        </View>
        <InfoRow label="이용 번호" value={detail.rideId} />
        <InfoRow label="자전거 번호" value={detail.bikeNo} />
        <InfoRow label="대여 대여소" value={rentStationLabel} />
        <InfoRow label="반납 대여소" value={returnStationLabel} />
        <InfoRow label="이용 시작" value={formatKoreanDateTime(detail.startedAt)} />
        <InfoRow label="이용 종료" value={formatKoreanDateTime(detail.endedAt)} />
        <InfoRow label="이용 시간" value={formatRideDurationMinutes(detail.startedAt, detail.endedAt)} />
      </Card>
      <Card>
        <TextLine kind="heading">요금 정보</TextLine>
        <InfoRow label="확정 요금" value={formatRideFee(detail.feeAmount, detail.legacyFeeUnit)} />
        {/* TODO(billing·mileage API 연동): 결제 상태(API-BIL-08) 및 적립 마일리지(API-MIL-08) 연동 시 표시 */}
        <TextLine kind="muted">결제 상태와 적립 마일리지는 결제·마일리지 내역에서 확인할 수 있어요.</TextLine>
      </Card>
      {detail.reports.length > 0 ? (
        <Card>
          <TextLine kind="heading">신고 및 처리 이력</TextLine>
          {detail.reports.map((rep) => (
            <View key={rep.reportId} style={styles.reportItem}>
              <InfoRow
                label={RENTAL_REPORT_TYPE_LABELS[rep.reportType]}
                value={RENTAL_REPORT_STATUS_LABELS[rep.status]}
              />
              <TextLine kind="muted">신고 시각: {formatKoreanDateTime(rep.reportedAt)}</TextLine>
              {rep.resolution ? (
                <TextLine kind="muted">
                  처리 결과: {RENTAL_REPORT_RESOLUTION_LABELS[rep.resolution]}
                  {rep.resolvedAt ? ` (${formatKoreanDateTime(rep.resolvedAt)})` : ''}
                </TextLine>
              ) : null}
            </View>
          ))}
        </Card>
      ) : null}
      <HomeButton />
      <Button secondary title="이용 내역 보기" onPress={() => open('records')} />
    </Page>
  );
}

export function Result({ id }: { id?: string }) {
  const { state } = useCitizen();
  const remoteTarget = decodeRemoteRideRouteId(id);
  if (remoteTarget) {
    return (
      <RemoteRideDetailView
        detailSource={remoteTarget.detailSource}
        tenantId={remoteTarget.tenantId}
        rideId={remoteTarget.rideId}
      />
    );
  }
  const trip = id ? state.trips.find((item) => item.id === id) : state.trips[0];
  if (!trip) return <Page title="이용 결과를 찾을 수 없어요"><HomeButton /></Page>;
  const feeStatus = tripFeeStatus(state, trip);
  const payment = tripPayment(state, trip);
  const feeTitle = {
    none: '추가 결제 없음', processing: '초과 요금 결제 확인 중', paid: '초과 요금 결제 완료', due: '미납 요금 발생',
    unknown: '이전 이용의 초과 요금',
  }[feeStatus];
  return (
    <Page title="반납이 완료됐어요" subtitle={trip.station}>
      <Card>
        <Chip tone={feeStatus === 'due' || feeStatus === 'processing' ? 'amber' : 'plain'}>{feeTitle}</Chip>
        {trip.fee ? <>
          <TextLine kind="amount">{won(trip.fee)}</TextLine>
          <InfoRow label="자전거 서비스" value="서울특별시 · 따릉이" />
        </> : null}
        {payment?.card ? <InfoRow label="결제 카드" value={cardLabel(payment.card)} /> : null}
        {feeStatus === 'processing' ? <TextLine kind="muted">결제 결과가 확인되면 이용 내역에 반영돼요.</TextLine> : null}
        {feeStatus === 'due' ? <Button title="미납 요금 결제" onPress={() => open('arrears')} /> : null}
      </Card>
      <Card>
        <TextLine kind="heading">이용 내역</TextLine>
        <InfoRow label="반납 시각" value={new Date(trip.ended).toLocaleTimeString('ko-KR')} />
        <InfoRow label="이용 시간" value={Math.floor((trip.ended - trip.started) / 60_000) + '분'} />
        <InfoRow label="적립 마일리지" value={'+' + trip.points + 'P'} />
      </Card>
      <HomeButton />
      <Button secondary title="이용 내역 보기" onPress={() => open('records')} />
    </Page>
  );
}

const styles = StyleSheet.create({
  scanner: { height: 256, borderRadius: 22, overflow: 'hidden', backgroundColor: '#122E28', justifyContent: 'center', alignItems: 'center' },
  scannerFrame: { width: 155, height: 155, borderWidth: 2, borderColor: '#BDE2C9', borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  simulationToggle: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  segment: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  segmentItem: { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: color.line, paddingHorizontal: 11, alignItems: 'center', justifyContent: 'center' },
  segmentActive: { backgroundColor: color.soft, borderColor: color.accent },
  segmentText: { ...type.label, color: color.ink, flexShrink: 1 },
  rideHero: { backgroundColor: color.accent, borderRadius: 24, borderWidth: 1, borderColor: 'transparent', padding: 24, alignItems: 'center', gap: 9 },
  rideHeroOverdue: { backgroundColor: color.dangerBg, borderColor: '#E9B8BE' },
  heroIcon: { backgroundColor: '#FFFFFF25', borderRadius: 16, width: 49, height: 49, alignItems: 'center', justifyContent: 'center' },
  heroIconOverdue: { backgroundColor: '#F5D2D7' },
  heroWarningMark: { ...type.heading, color: color.danger, fontSize: 27, lineHeight: 32 },
  heroTime: { ...type.amount, color: 'white', fontSize: 51, lineHeight: 62, textAlign: 'center' },
  heroLabel: { ...type.label, color: '#E2F2E9', textAlign: 'center' },
  heroNote: { ...type.caption, color: '#E2F2E9', textAlign: 'center' },
  heroWarningText: { color: color.danger },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  reportItem: { paddingTop: 6, borderTopWidth: 1, borderTopColor: color.line, gap: 4 },
});
