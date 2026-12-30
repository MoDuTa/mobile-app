import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from 'react-native';
import {
  compareReportNewestFirst,
  createReport,
  createReportIdempotencyKey,
  getMyReportDetail,
  isReportApiConfigured,
  listMyReportsAcrossTenants,
  loadStoredReportAuth,
  subscribeReportAuth,
  type ReportSessionType,
} from '@/features/report/api';
import {
  getReportErrorMessage,
  shouldKeepIdempotencyKeyForRetry,
} from '@/features/report/errors';
import {
  BREAKDOWN_SUBTYPE_OPTIONS,
  CLOSE_REASON_LABELS,
  decodeRemoteReportRouteId,
  encodeRemoteReportRouteId,
  formatKoreanDateTime,
  formatReportTitle,
  INTAKE_RESULT_NOTES,
  INTAKE_STATUS_META,
  REPORT_STATUS_META,
} from '@/features/report/mappers';
import {
  DEFAULT_REPORT_TENANT_CODE,
  extractTenantCodeFromScopedId,
  getTenantDisplayName,
  isValidBikeNo,
  mergeQueryTenantCodes,
  normalizeBikeNoInput,
  REPORT_TENANT_OPTIONS,
  SUBMITTED_TENANTS_STORAGE_KEY,
  tenantCodeForSlug,
  tenantOptionForCode,
} from '@/features/report/tenants';
import type {
  BreakdownSubType,
  CreateReportRequest,
  CreateReportResult,
  MyReportDetail,
  MyReportSummary,
  ReportStatus,
  ReportType,
  TenantLoadFailure,
} from '@/features/report/types';
import { bikeTenant, stations } from './data';
import { open, useCitizen, useClock, type DemoReport } from './session';
import { type } from './typography';
import {
  Button,
  Card,
  Chip,
  color,
  Copy,
  Empty,
  Field,
  InfoRow,
  MenuRow,
  Page,
  TextLine,
  type IconName,
} from './ui';

// Report spec (API-RPT-01): BREAKDOWN(BRAKE/PEDAL/LOCK/OTHER), LOSS(분실·도난), INQUIRY(기타 문의)
const categories = [
  { id: 'fault', title: '자전거 고장', detail: '브레이크, 페달, 잠금장치 등', icon: 'bike' },
  { id: 'loss', title: '자전거 분실·도난', detail: '빌린 자전거의 위치를 찾을 수 없거나 도난이 의심돼요.', icon: 'lock' },
  { id: 'inquiry', title: '기타 문의', detail: '이용·요금·서비스 관련 일반 문의', icon: 'help' },
] as const satisfies readonly { id: string; title: string; detail: string; icon: IconName }[];

const STATUS_FILTER_OPTIONS: readonly { id: ReportStatus | 'ALL'; label: string }[] = [
  { id: 'ALL', label: '전체 상태' },
  { id: 'RECEIVED', label: '접수' },
  { id: 'IN_PROGRESS', label: '처리 중' },
  { id: 'CLOSED', label: '종료' },
];

const TYPE_FILTER_OPTIONS: readonly { id: ReportType | 'ALL'; label: string }[] = [
  { id: 'ALL', label: '전체 유형' },
  { id: 'USAGE_RETURN', label: '이용·반납' },
  { id: 'BREAKDOWN', label: '고장' },
  { id: 'LOSS', label: '분실' },
  { id: 'INQUIRY', label: '기타 문의' },
];

type RemoteAuthState = {
  ready: boolean;
  accessToken: string | null;
  sessionType: ReportSessionType | null;
};

function useReportAuth(): RemoteAuthState {
  const [auth, setAuth] = useState<RemoteAuthState>({
    ready: !isReportApiConfigured(),
    accessToken: null,
    sessionType: null,
  });

  useEffect(() => {
    if (!isReportApiConfigured()) {
      return;
    }
    let active = true;
    loadStoredReportAuth().then((stored) => {
      if (!active) return;
      setAuth({
        ready: true,
        accessToken: stored?.accessToken ?? null,
        sessionType: stored?.sessionType ?? null,
      });
    });
    const unsubscribe = subscribeReportAuth((session) => {
      if (!active) return;
      setAuth({
        ready: true,
        accessToken: session?.accessToken ?? null,
        sessionType: session?.sessionType ?? null,
      });
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return auth;
}

async function resolveCurrentCoordinates(fallback?: { latitude: number; longitude: number }): Promise<{
  latitude: number;
  longitude: number;
} | null> {
  try {
    let permission = await Location.getForegroundPermissionsAsync();
    if (!permission.granted && permission.canAskAgain) {
      permission = await Location.requestForegroundPermissionsAsync();
    }
    if (permission.granted) {
      const last = await Location.getLastKnownPositionAsync({ maxAge: 60_000 });
      if (last) {
        return { latitude: last.coords.latitude, longitude: last.coords.longitude };
      }
      const current = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      return { latitude: current.coords.latitude, longitude: current.coords.longitude };
    }
  } catch {
    // Fall back to station coordinates when GPS lookup is unavailable.
  }
  return fallback ?? null;
}

function RemoteReportDetailView({
  tenantId,
  reportId,
  isAuthenticated,
}: {
  tenantId: string;
  reportId: string;
  isAuthenticated: boolean;
}) {
  const [detail, setDetail] = useState<MyReportDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadSeq, setReloadSeq] = useState(0);

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }
    let active = true;
    getMyReportDetail({ tenantId, reportId })
      .then((data) => {
        if (!active) return;
        setDetail(data);
        setError('');
      })
      .catch((err) => {
        if (!active) return;
        setDetail(null);
        setError(getReportErrorMessage(err, '신고 상세 정보를 불러오지 못했어요.'));
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, reportId, tenantId, reloadSeq]);

  const handleRetry = () => {
    if (!isAuthenticated) {
      setError('로그인이 필요합니다. 다시 로그인해 주세요.');
      return;
    }
    setLoading(true);
    setError('');
    setReloadSeq((seq) => seq + 1);
  };

  if (!isAuthenticated) {
    return (
      <Page title="신고 상세">
        <Empty
          title="신고를 조회할 수 없어요"
          description="로그인이 필요합니다. 다시 로그인해 주세요."
        />
        <Button title="다시 불러오기" secondary onPress={handleRetry} />
      </Page>
    );
  }

  if (loading) {
    return (
      <Page title="신고 상세">
        <Card>
          <View style={reportStyles.loadingRow}>
            <ActivityIndicator color={color.accent} />
            <TextLine kind="muted">신고 정보를 불러오고 있어요.</TextLine>
          </View>
        </Card>
      </Page>
    );
  }

  if (error || !detail) {
    return (
      <Page title="신고 상세">
        <Empty
          title="신고를 조회할 수 없어요"
          description={error || '존재하지 않거나 조회 권한이 없는 신고예요.'}
        />
        <Button title="다시 불러오기" secondary onPress={handleRetry} />
      </Page>
    );
  }

  const statusMeta = REPORT_STATUS_META[detail.status];
  const intakeMeta = INTAKE_STATUS_META[detail.intakeStatus];

  return (
    <Page title="신고 상세">
      <Card>
        <View style={reportStyles.badgeRow}>
          <Chip tone={statusMeta.tone}>{statusMeta.label}</Chip>
          {detail.intakeStatus === 'PENDING' ? (
            <Chip tone={intakeMeta.tone}>{intakeMeta.label}</Chip>
          ) : null}
          {detail.closeReason ? (
            <Chip tone="plain">{CLOSE_REASON_LABELS[detail.closeReason]}</Chip>
          ) : null}
        </View>
        {detail.isCorrectionPending ? (
          <TextLine kind="muted">이용·반납 기록 확인 및 보정 진행 중이에요.</TextLine>
        ) : null}
        <InfoRow label="접수 번호" value={detail.reportId} />
        <InfoRow label="관할 지자체" value={getTenantDisplayName(detail.tenantId)} />
        <InfoRow label="신고 유형" value={formatReportTitle(detail.reportType, detail.subType)} />
        {detail.bikeNo ? <InfoRow label="자전거 번호" value={detail.bikeNo} /> : null}
        {detail.rentalId ? <InfoRow label="대여 번호" value={detail.rentalId} /> : null}
        {typeof detail.locationLat === 'number' && typeof detail.locationLng === 'number' ? (
          <InfoRow
            label="신고 위치"
            value={`${detail.locationLat.toFixed(5)}, ${detail.locationLng.toFixed(5)}`}
          />
        ) : null}
        <InfoRow label="접수 시각" value={formatKoreanDateTime(detail.receivedAt)} />
      </Card>
      <Card>
        <TextLine kind="heading">신고 내용</TextLine>
        <TextLine>{detail.content || '입력된 상세 내용이 없어요.'}</TextLine>
      </Card>
      <Card>
        <TextLine kind="heading">담당자 답변</TextLine>
        {detail.publicReply ? (
          <>
            <TextLine>{detail.publicReply}</TextLine>
            {detail.repliedAt ? (
              <TextLine kind="muted">{formatKoreanDateTime(detail.repliedAt)} 답변</TextLine>
            ) : null}
          </>
        ) : (
          <TextLine kind="muted">담당자가 확인 중이에요. 답변이 등록되면 이곳에서 확인할 수 있어요.</TextLine>
        )}
      </Card>
    </Page>
  );
}

export function Report({ id }: { id?: string }) {
  const { state, remoteRental, change } = useCitizen();
  const auth = useReportAuth();
  const apiConfigured = isReportApiConfigured();
  const isRemoteMode = apiConfigured && Boolean(auth.accessToken);
  const isWithdrawing = auth.sessionType === 'PROCESSING_RESTRICTED';

  const remoteActiveRide =
    isRemoteMode && remoteRental?.kind === 'active-rental'
      ? { id: remoteRental.rental.rentalId, bike: remoteRental.rental.bikeNo }
      : undefined;
  const effectiveRide = remoteActiveRide ?? state.ride;
  const remotePendingUnlockRequest =
    isRemoteMode &&
    remoteRental?.kind === 'rent-request' &&
    remoteRental.request.canReportUnlockFailure
      ? remoteRental
      : undefined;
  const remoteActiveUnlockReport =
    isRemoteMode &&
    remoteRental?.kind === 'active-rental' &&
    remoteRental.rental.canReportUnlockFailure
      ? remoteRental.rental
      : undefined;

  const remoteDetailTarget = decodeRemoteReportRouteId(id);
  const category = categories.find((item) => item.id === id);
  const existingReport = id ? state.reports.find((item) => item.id === id) : undefined;
  const isFault = category?.id === 'fault';
  const isLoss = category?.id === 'loss';
  const isInquiry = category?.id === 'inquiry';

  const [content, setContent] = useState('');
  const [bike, setBike] = useState(() => (isFault ? (effectiveRide?.bike ?? '') : ''));
  const [faultPart, setFaultPart] = useState<BreakdownSubType>();
  const [selectedTenantCode, setSelectedTenantCode] = useState<string>(() =>
    tenantCodeForSlug(bikeTenant),
  );
  const [showTenants, setShowTenants] = useState(false);
  const [stationId, setStationId] = useState<string>();
  const [showStations, setShowStations] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedDemo, setSubmittedDemo] = useState<DemoReport>();
  const [submittedRemote, setSubmittedRemote] = useState<{
    result: CreateReportResult;
    tenantId: string;
    request: CreateReportRequest;
    idempotencyKey: string;
  }>();
  const [rechecking, setRechecking] = useState(false);

  // API-RPT-02 목록 상태
  const [statusFilter, setStatusFilter] = useState<ReportStatus | 'ALL'>('ALL');
  const [typeFilter, setTypeFilter] = useState<ReportType | 'ALL'>('ALL');
  const [remoteReports, setRemoteReports] = useState<MyReportSummary[]>([]);
  const [failedTenants, setFailedTenants] = useState<TenantLoadFailure[]>([]);
  const [nextCursorsByTenant, setNextCursorsByTenant] = useState<Record<string, string | null>>({});
  const [loadingList, setLoadingList] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasLoadedList, setHasLoadedList] = useState(false);
  const [listReloadSeq, setListReloadSeq] = useState(0);

  const submittingLock = useRef(false);
  const pendingIdempotencyKey = useRef<string | null>(null);
  const listRequestSeqRef = useRef(0);

  const isReturn = id === 'return';
  const isUnlock = id === 'unlock';
  const contextual = isReturn || isUnlock;
  const request = state.unlock;
  const now = useClock(!!request && request.outcome !== 'success');
  const failedUnlock =
    request && request.outcome !== 'success' && now >= request.until ? request : undefined;
  const returnRide = isReturn ? effectiveRide : undefined;
  const lossRide = isLoss ? effectiveRide : undefined;
  const unlock = isUnlock ? failedUnlock : undefined;
  const unlockPendingRequest = isUnlock ? remotePendingUnlockRequest : undefined;
  const unlockActiveRental = isUnlock ? remoteActiveUnlockReport : undefined;
  const relatedKey = returnRide
    ? 'return:' + returnRide.id
    : unlockPendingRequest
      ? 'unlock:req:' + unlockPendingRequest.request.rentRequestId
      : unlockActiveRental
        ? 'unlock:active:' + unlockActiveRental.rentalId
        : unlock
          ? 'unlock:' + unlock.bike + ':' + unlock.until
          : undefined;
  const relatedBike =
    returnRide?.bike ?? unlockActiveRental?.bikeNo ?? unlock?.bike ?? lossRide?.bike;
  const demoReceipt =
    submittedDemo ??
    (relatedKey ? state.reports.find((report) => report.relatedKey === relatedKey) : undefined);

  const isIndexScreen = !remoteDetailTarget && !existingReport && !contextual && !category;

  useEffect(() => {
    if (!isIndexScreen || !isRemoteMode || isWithdrawing) return;
    let active = true;
    const seq = ++listRequestSeqRef.current;

    (async () => {
      let extraTenants: string[] = [];
      try {
        const raw = await AsyncStorage.getItem(SUBMITTED_TENANTS_STORAGE_KEY);
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            extraTenants = parsed.filter((v): v is string => typeof v === 'string');
          }
        }
      } catch {
        extraTenants = [];
      }
      if (!active || listRequestSeqRef.current !== seq) return;
      setLoadingMore(false);
      const tenantIds = mergeQueryTenantCodes(extraTenants);
      const res = await listMyReportsAcrossTenants({
        tenantIds,
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        reportType: typeFilter === 'ALL' ? undefined : typeFilter,
        size: 20,
      });
      if (!active || listRequestSeqRef.current !== seq) return;
      setRemoteReports(res.items);
      setFailedTenants(res.failedTenants);
      setNextCursorsByTenant(res.nextCursorsByTenant);
      setHasLoadedList(true);
    })().finally(() => {
      if (!active || listRequestSeqRef.current !== seq) return;
      setLoadingMore(false);
      setLoadingList(false);
    });
    return () => {
      active = false;
    };
  }, [isIndexScreen, isRemoteMode, isWithdrawing, statusFilter, typeFilter, listReloadSeq]);

  const reloadRemoteReports = () => {
    setLoadingMore(false);
    setLoadingList(true);
    setListReloadSeq((seq) => seq + 1);
  };

  const loadMoreRemoteReports = async () => {
    if (!isRemoteMode || isWithdrawing || loadingMore) return;
    const seq = listRequestSeqRef.current;
    setLoadingMore(true);
    try {
      const tenantIds = mergeQueryTenantCodes(Object.keys(nextCursorsByTenant));
      const queriedSet = new Set(
        tenantIds.filter((tenantId) => nextCursorsByTenant[tenantId] !== null),
      );
      const res = await listMyReportsAcrossTenants({
        tenantIds,
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        reportType: typeFilter === 'ALL' ? undefined : typeFilter,
        size: 20,
        cursorsByTenant: nextCursorsByTenant,
      });
      if (listRequestSeqRef.current !== seq) return;
      setRemoteReports((prev) => {
        const existingIds = new Set(prev.map((item) => `${item.tenantId}:${item.reportId}`));
        const appended = res.items.filter(
          (item) => !existingIds.has(`${item.tenantId}:${item.reportId}`),
        );
        return [...prev, ...appended].sort(compareReportNewestFirst);
      });
      setFailedTenants((prev) => [
        ...prev.filter((fail) => !queriedSet.has(fail.tenantId)),
        ...res.failedTenants,
      ]);
      setNextCursorsByTenant(res.nextCursorsByTenant);
    } finally {
      if (listRequestSeqRef.current === seq) {
        setLoadingMore(false);
      }
    }
  };

  const invalidateIdempotencyKey = () => {
    pendingIdempotencyKey.current = null;
  };

  if (remoteDetailTarget) {
    if (!auth.ready) {
      return (
        <Page title="신고 상세">
          <Card>
            <View style={reportStyles.loadingRow}>
              <ActivityIndicator color={color.accent} />
              <TextLine kind="muted">인증 정보를 확인하고 있어요.</TextLine>
            </View>
          </Card>
        </Page>
      );
    }
    if (isWithdrawing) {
      return (
        <Page title="신고 상세">
          <Empty
            title="신고 내역을 조회할 수 없어요"
            description="탈퇴 처리 중에는 내 신고 내역과 상세 조회가 제한돼요."
          />
        </Page>
      );
    }
    return (
      <RemoteReportDetailView
        tenantId={remoteDetailTarget.tenantId}
        reportId={remoteDetailTarget.reportId}
        isAuthenticated={isRemoteMode}
      />
    );
  }

  if (existingReport && !submittedDemo) {
    const status = REPORT_STATUS_META[existingReport.status ?? 'RECEIVED'];
    const stationName = existingReport.stationId
      ? stations.find((station) => station.id === existingReport.stationId)?.name ??
        existingReport.stationId
      : undefined;
    return (
      <Page title="신고 상세">
        <Card>
          <Chip tone={status.tone}>{status.label}</Chip>
          <InfoRow label="접수 번호" value={existingReport.id} />
          <InfoRow label="신고 유형" value={existingReport.label} />
          {existingReport.bike ? <InfoRow label="자전거 번호" value={existingReport.bike} /> : null}
          {stationName ? <InfoRow label="대여소" value={stationName} /> : null}
          {existingReport.createdAt ? (
            <InfoRow label="접수 시각" value={formatKoreanDateTime(existingReport.createdAt)} />
          ) : null}
        </Card>
        <Card>
          <TextLine kind="heading">신고 내용</TextLine>
          <TextLine>{existingReport.content || '입력된 상세 내용이 없어요.'}</TextLine>
        </Card>
        <Card>
          <TextLine kind="heading">담당자 답변</TextLine>
          {existingReport.reply ? (
            <>
              <TextLine>{existingReport.reply}</TextLine>
              {existingReport.repliedAt ? (
                <TextLine kind="muted">{formatKoreanDateTime(existingReport.repliedAt)} 답변</TextLine>
              ) : null}
            </>
          ) : (
            <TextLine kind="muted">담당자가 확인 중이에요. 답변이 등록되면 이곳에서 확인할 수 있어요.</TextLine>
          )}
        </Card>
      </Page>
    );
  }

  if (submittedRemote) {
    const { result, tenantId, request: originalRequest, idempotencyKey } = submittedRemote;
    const isPending = result.httpStatus === 202 || result.data.intakeStatus === 'PENDING';
    const intakeMeta = INTAKE_STATUS_META[result.data.intakeStatus];
    const intakeNote = result.data.intakeResult
      ? INTAKE_RESULT_NOTES[result.data.intakeResult]
      : undefined;

    const handleRecheckPending = async () => {
      if (!auth.accessToken || rechecking) return;
      setRechecking(true);
      setError('');
      try {
        const nextResult = await createReport({
          tenantId,
          idempotencyKey,
          accessToken: auth.accessToken,
          body: originalRequest,
        });
        if (nextResult.httpStatus !== 202 && nextResult.data.intakeStatus !== 'PENDING') {
          pendingIdempotencyKey.current = null;
        }
        setSubmittedRemote({
          result: nextResult,
          tenantId,
          request: originalRequest,
          idempotencyKey,
        });
      } catch (err) {
        const message = getReportErrorMessage(err);
        if (!shouldKeepIdempotencyKeyForRetry(err)) {
          // 확정 거절(예: 404 RPT_BIKE_NOT_REGISTERED) 시 멱등 키를 초기화하고 입력 폼으로 복귀
          pendingIdempotencyKey.current = null;
          setSubmittedRemote(undefined);
        }
        setError(message);
      } finally {
        setRechecking(false);
      }
    };

    return (
      <Page title={isPending ? '신고 접수를 확인하고 있어요' : '신고가 접수됐어요'}>
        <Card>
          <Chip tone={intakeMeta.tone}>{intakeMeta.label}</Chip>
          <InfoRow label="접수 번호" value={result.data.reportId} />
          <InfoRow label="관할 지자체" value={getTenantDisplayName(result.data.tenantId)} />
          <InfoRow
            label="신고 유형"
            value={formatReportTitle(result.data.reportType, result.data.subType)}
          />
          {result.data.bikeNo ? <InfoRow label="자전거 번호" value={result.data.bikeNo} /> : null}
          {result.data.rentalId ? <InfoRow label="대여 번호" value={result.data.rentalId} /> : null}
          <InfoRow label="접수 시각" value={formatKoreanDateTime(result.data.receivedAt)} />
          {isPending ? (
            <TextLine kind="muted">
              대여 시스템 반영 결과를 확인하고 있어요. 잠시 후 아래 버튼으로 다시 확인하거나 내 신고 내역에서 확인할 수 있어요.
            </TextLine>
          ) : intakeNote ? (
            <TextLine kind="muted">{intakeNote}</TextLine>
          ) : null}
          {result.data.isTheftHold ? (
            <TextLine kind="muted">확인 완료 전까지 도난 전환이 보류되며, 이용 상태가 유지돼요.</TextLine>
          ) : null}
        </Card>
        {error ? (
          <View accessibilityLiveRegion="polite">
            <TextLine kind="danger">{error}</TextLine>
          </View>
        ) : null}
        {isPending ? (
          <Button
            title="접수 상태 다시 확인"
            busy={rechecking}
            onPress={handleRecheckPending}
          />
        ) : !isWithdrawing ? (
          <Button
            title="신고 상세 보기"
            onPress={() =>
              open('report', encodeRemoteReportRouteId(result.data.tenantId, result.data.reportId))
            }
          />
        ) : null}
        <Button
          title={isReturn ? '이용 상태 보기' : isUnlock ? '잠금 해제 상태 보기' : '내 정보로 돌아가기'}
          secondary
          onPress={() => {
            if (contextual) {
              router.dismissTo({
                pathname: '/citizen/[screen]',
                params: { screen: isReturn ? 'ride' : 'unlock' },
              });
            } else {
              router.dismissTo('/profile');
            }
          }}
        />
      </Page>
    );
  }

  if (demoReceipt) {
    return (
      <Page title="체험 신고가 접수됐어요">
        <Card>
          <Chip>체험 접수</Chip>
          <InfoRow label="접수 번호" value={demoReceipt.id} />
          <InfoRow label="신고 유형" value={demoReceipt.label} />
          {demoReceipt.bike ? <InfoRow label="자전거 번호" value={demoReceipt.bike} /> : null}
          {demoReceipt.stationId ? (
            <InfoRow
              label="대여소"
              value={
                stations.find((station) => station.id === demoReceipt.stationId)?.name ??
                demoReceipt.stationId
              }
            />
          ) : null}
          {isReturn ? (
            <TextLine kind="muted">잠금 및 반납이 확인될 때까지 이용 상태가 계속돼요.</TextLine>
          ) : null}
        </Card>
        <Button
          title={isReturn ? '이용 상태 보기' : isUnlock ? '잠금 해제 상태 보기' : '내 정보로 돌아가기'}
          onPress={() => {
            if (contextual) {
              router.dismissTo({
                pathname: '/citizen/[screen]',
                params: { screen: isReturn ? 'ride' : 'unlock' },
              });
            } else {
              router.dismissTo('/profile');
            }
          }}
        />
      </Page>
    );
  }

  if (isWithdrawing && !isReturn && (contextual || category)) {
    return (
      <Page title="신고할 수 없는 상태예요">
        <Empty
          title="탈퇴 처리 중에는 반납 확인 실패 신고만 가능해요"
          description="현재 계정은 탈퇴 처리 중이에요. 미반납 대여 확인이 필요할 때만 반납 확인 실패 신고를 접수할 수 있어요."
        />
        {effectiveRide ? (
          <Button title="반납 확인 실패 신고하기" onPress={() => open('report', 'return')} />
        ) : null}
      </Page>
    );
  }

  if (contextual && !relatedKey) {
    return (
      <Page title={isReturn ? '신고할 이용 내역이 없어요' : '신고할 잠금 해제 실패가 없어요'}>
        <Button title="다른 유형 신고하기" onPress={() => open('report')} />
      </Page>
    );
  }

  if (isIndexScreen) {
    const myLocalReports = [...state.reports].reverse();
    const hasMoreRemote = Object.values(nextCursorsByTenant).some((cursor) => Boolean(cursor));

    return (
      <Page title="신고하기">
        {isWithdrawing ? (
          <Card>
            <Chip tone="amber">탈퇴 처리 중</Chip>
            <TextLine kind="muted">
              탈퇴 처리 중에는 반납 확인 실패 신고만 접수할 수 있고, 내 신고 내역 조회는 제한돼요.
            </TextLine>
          </Card>
        ) : null}
        {effectiveRide ? (
          <MenuRow
            title="반납 확인이 안 돼요"
            detail="현재 이용 중인 자전거의 반납 문제"
            icon="clock"
            onPress={() => open('report', 'return')}
          />
        ) : null}
        {!isWithdrawing && (failedUnlock || remotePendingUnlockRequest || remoteActiveUnlockReport) ? (
          <MenuRow
            title="잠금 해제에 실패했어요"
            detail="마지막 잠금 해제 요청의 문제"
            icon="lock"
            onPress={() => open('report', 'unlock')}
          />
        ) : null}
        {!isWithdrawing
          ? categories.map((item) => (
              <MenuRow
                key={item.id}
                title={item.title}
                detail={item.detail}
                icon={item.icon}
                onPress={() => open('report', item.id)}
              />
            ))
          : null}

        {!isWithdrawing ? (
          <View style={reportStyles.historySection}>
            <Copy accessibilityRole="header" style={reportStyles.sectionTitle}>
              내 신고 내역
              {isRemoteMode
                ? remoteReports.length
                  ? ` (${remoteReports.length})`
                  : ''
                : myLocalReports.length
                  ? ` (${myLocalReports.length})`
                  : ''}
            </Copy>

            {isRemoteMode ? (
              <>
                <View style={reportStyles.filterRow}>
                  {STATUS_FILTER_OPTIONS.map((opt) => {
                    const active = statusFilter === opt.id;
                    return (
                      <TouchableOpacity
                        key={opt.id}
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        onPress={() => {
                          if (active) return;
                          setLoadingMore(false);
                          setLoadingList(true);
                          setStatusFilter(opt.id);
                        }}
                        style={[reportStyles.filterChip, active && reportStyles.filterChipActive]}
                      >
                        <Copy
                          style={[
                            reportStyles.filterLabel,
                            active && reportStyles.filterLabelActive,
                          ]}
                        >
                          {opt.label}
                        </Copy>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <View style={reportStyles.filterRow}>
                  {TYPE_FILTER_OPTIONS.map((opt) => {
                    const active = typeFilter === opt.id;
                    return (
                      <TouchableOpacity
                        key={opt.id}
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        onPress={() => {
                          if (active) return;
                          setLoadingMore(false);
                          setLoadingList(true);
                          setTypeFilter(opt.id);
                        }}
                        style={[reportStyles.filterChip, active && reportStyles.filterChipActive]}
                      >
                        <Copy
                          style={[
                            reportStyles.filterLabel,
                            active && reportStyles.filterLabelActive,
                          ]}
                        >
                          {opt.label}
                        </Copy>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {failedTenants.length > 0 ? (
                  <Card>
                    <Chip tone="amber">일부 지자체 불러오지 못함</Chip>
                    {failedTenants.map((fail) => (
                      <TextLine key={fail.tenantId} kind="muted">
                        {fail.label}: 불러오지 못함 ({fail.message})
                      </TextLine>
                    ))}
                    <Button
                      title="다시 불러오기"
                      secondary
                      onPress={reloadRemoteReports}
                    />
                  </Card>
                ) : null}

                {loadingList || !hasLoadedList ? (
                  <Card>
                    <View style={reportStyles.loadingRow}>
                      <ActivityIndicator color={color.accent} />
                      <TextLine kind="muted">신고 내역을 불러오고 있어요.</TextLine>
                    </View>
                  </Card>
                ) : remoteReports.length > 0 ? (
                  <>
                    {remoteReports.map((item) => {
                      const statusMeta = REPORT_STATUS_META[item.status];
                      const statusValue =
                        item.intakeStatus === 'PENDING'
                          ? INTAKE_STATUS_META.PENDING.label
                          : statusMeta.label;
                      const metaParts = [
                        getTenantDisplayName(item.tenantId),
                        item.bikeNo ? `자전거 ${item.bikeNo}` : undefined,
                        item.isCorrectionPending ? '이용·반납 기록 확인 및 보정 진행 중' : undefined,
                        item.closeReason ? CLOSE_REASON_LABELS[item.closeReason] : undefined,
                        item.hasReply ? '답변 완료' : '답변 대기',
                      ]
                        .filter(Boolean)
                        .join(' · ');
                      return (
                        <MenuRow
                          key={`${item.tenantId}:${item.reportId}`}
                          title={formatReportTitle(item.reportType, item.subType)}
                          detail={metaParts}
                          value={statusValue}
                          icon="help"
                          onPress={() =>
                            open('report', encodeRemoteReportRouteId(item.tenantId, item.reportId))
                          }
                        />
                      );
                    })}
                    {hasMoreRemote ? (
                      <Button
                        title="더 보기"
                        secondary
                        busy={loadingMore}
                        onPress={loadMoreRemoteReports}
                      />
                    ) : null}
                  </>
                ) : failedTenants.length === 0 ? (
                  <Empty
                    title="접수한 신고 내역이 없어요"
                    description="위 유형에서 신고를 접수하면 처리 상태와 담당자 답변을 여기에서 확인할 수 있어요."
                  />
                ) : null}
              </>
            ) : myLocalReports.length ? (
              myLocalReports.map((item) => {
                const status = REPORT_STATUS_META[item.status ?? 'RECEIVED'];
                const metaParts = [
                  item.id,
                  item.bike ? `자전거 ${item.bike}` : undefined,
                  item.reply ? '답변 완료' : '답변 대기',
                ]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <MenuRow
                    key={item.id}
                    title={item.label}
                    detail={metaParts}
                    value={status.label}
                    icon="help"
                    onPress={() => open('report', item.id)}
                  />
                );
              })
            ) : (
              <Empty
                title="접수한 신고 내역이 없어요"
                description="위 유형에서 신고를 접수하면 처리 상태와 담당자 답변을 여기에서 확인할 수 있어요."
              />
            )}
          </View>
        ) : null}
      </Page>
    );
  }

  const faultPartLabel = BREAKDOWN_SUBTYPE_OPTIONS.find((p) => p.id === faultPart)?.label;
  const label = isReturn
    ? '반납 확인 실패'
    : isUnlock
      ? '잠금 해제 실패'
      : category?.title ?? '';
  const selectedStation = stations.find((station) => station.id === stationId);
  const returnRentalTenantCode = returnRide ? extractTenantCodeFromScopedId(returnRide.id) : undefined;
  const returnStationTenantSlug = tenantOptionForCode(returnRentalTenantCode)?.slug ?? bikeTenant;
  const availableStations = stations
    .filter((station) => station.tenant === returnStationTenantSlug)
    .slice(0, 20);
  const needsBikeInput = isFault || (isLoss && !lossRide);
  const needsTenantSelector = isInquiry || needsBikeInput;

  async function submit() {
    const description = content.trim();
    const rawBike = bike.trim();

    if (isReturn && !apiConfigured && !selectedStation) {
      setError('대여소를 선택해 주세요.');
      setShowStations(true);
      return;
    }

    let normalizedBikeNo: string | undefined;
    if (needsBikeInput) {
      if (!rawBike) {
        setError('자전거 번호를 입력해 주세요. (예: 001-012345 또는 6자리 숫자)');
        return;
      }
      normalizedBikeNo = normalizeBikeNoInput(rawBike, selectedTenantCode);
      if (!isValidBikeNo(normalizedBikeNo)) {
        setError('자전거 번호는 001-012345 또는 6자리 숫자로 입력해 주세요.');
        return;
      }
    }

    if (isFault && !faultPart) {
      setError('고장 부위를 선택해 주세요.');
      return;
    }

    // Report API 명세 2.1 (D-RPT-22): USAGE_RETURN은 선택(입력 시 5~500자), 그 외는 필수(5~500자)
    if (contextual) {
      if (description.length > 0 && (description.length < 5 || description.length > 500)) {
        setError('신고 내용을 입력할 때는 5자 이상 500자 이하로 작성해 주세요.');
        return;
      }
    } else if (description.length < 5 || description.length > 500) {
      setError(
        isInquiry
          ? '문의 내용은 5자 이상 500자 이하로 입력해 주세요.'
          : '신고 내용은 5자 이상 500자 이하로 입력해 주세요.',
      );
      return;
    }

    if (submittingLock.current) return;
    submittingLock.current = true;
    setSubmitting(true);
    setError('');

    try {
      // API 주소가 설정되어 있으면 체험 저장으로 폴백하지 않는다.
      if (isReportApiConfigured()) {
        if (!auth.accessToken) {
          setError('로그인이 필요해요. 다시 로그인한 뒤 신고를 접수해 주세요.');
          return;
        }
        let targetTenantId = selectedTenantCode || DEFAULT_REPORT_TENANT_CODE;
        let payload: CreateReportRequest | null = null;

        if (isReturn && returnRide) {
          const rentalTenant = extractTenantCodeFromScopedId(returnRide.id);
          // TODO(rental API 연동): 현재 체험 rental.id가 `{tenantId}-{uuid}` 형식이 아닐 수 있어
          // 백엔드 형식 대여 ID가 있을 때만 실서버로 전송하고, 로컬 체험 대여는 아래 체험 저장으로 폴백한다.
          if (rentalTenant) {
            targetTenantId = rentalTenant;
            const coords = await resolveCurrentCoordinates(
              selectedStation
                ? { latitude: selectedStation.latitude, longitude: selectedStation.longitude }
                : undefined,
            );
            if (!coords) {
              setError('신고 위치 좌표를 확인할 수 없어요. 대여소를 선택하거나 위치 권한을 허용해 주세요.');
              return;
            }
            const scopedStationId =
              selectedStation && extractTenantCodeFromScopedId(selectedStation.id) === targetTenantId
                ? selectedStation.id
                : undefined;
            payload = {
              reportType: 'USAGE_RETURN',
              subType: 'RETURN_ISSUE',
              rentalId: returnRide.id,
              locationLat: coords.latitude,
              locationLng: coords.longitude,
              ...(description ? { content: description } : {}),
              ...(scopedStationId ? { lockedStationId: scopedStationId } : {}),
            };
          }
        } else if (isUnlock && (remotePendingUnlockRequest || remoteActiveUnlockReport || unlock)) {
          if (remotePendingUnlockRequest) {
            targetTenantId = remotePendingUnlockRequest.slot.tenantId;
            const coords = await resolveCurrentCoordinates();
            payload = {
              reportType: 'USAGE_RETURN',
              subType: 'UNLOCK_FAIL',
              unlockTarget: 'RENT_REQUEST',
              rentRequestId: remotePendingUnlockRequest.request.rentRequestId,
              ...(description ? { content: description } : {}),
              ...(coords ? { locationLat: coords.latitude, locationLng: coords.longitude } : {}),
            };
          } else if (remoteActiveUnlockReport) {
            targetTenantId = remoteActiveUnlockReport.tenantId;
            const coords = await resolveCurrentCoordinates();
            payload =
              remoteActiveUnlockReport.usageStatus === 'TEMP_LOCKED'
                ? {
                    reportType: 'USAGE_RETURN',
                    subType: 'UNLOCK_FAIL',
                    unlockTarget: 'TEMP_LOCK',
                    rentalId: remoteActiveUnlockReport.rentalId,
                    ...(description ? { content: description } : {}),
                    ...(coords ? { locationLat: coords.latitude, locationLng: coords.longitude } : {}),
                  }
                : {
                    reportType: 'USAGE_RETURN',
                    subType: 'UNLOCK_FAIL',
                    unlockTarget: 'RENT_REQUEST',
                    rentRequestId: remoteActiveUnlockReport.rentalId,
                    ...(description ? { content: description } : {}),
                    ...(coords ? { locationLat: coords.latitude, locationLng: coords.longitude } : {}),
                  };
          } else if (unlock) {
            const unlockTenant = extractTenantCodeFromScopedId(
              unlock.mode === 'resume' ? effectiveRide?.id : undefined,
            );
            if (unlock.mode === 'resume' && effectiveRide && unlockTenant) {
              targetTenantId = unlockTenant;
              const coords = await resolveCurrentCoordinates();
              payload = {
                reportType: 'USAGE_RETURN',
                subType: 'UNLOCK_FAIL',
                unlockTarget: 'TEMP_LOCK',
                rentalId: effectiveRide.id,
                ...(description ? { content: description } : {}),
                ...(coords ? { locationLat: coords.latitude, locationLng: coords.longitude } : {}),
              };
            }
          }
        } else if (isFault && faultPart && normalizedBikeNo) {
          targetTenantId = extractTenantCodeFromScopedId(normalizedBikeNo) ?? targetTenantId;
          payload = {
            reportType: 'BREAKDOWN',
            subType: faultPart,
            bikeNo: normalizedBikeNo,
            content: description,
          };
        } else if (isLoss) {
          if (lossRide) {
            const rentalTenant = extractTenantCodeFromScopedId(lossRide.id);
            if (rentalTenant) {
              targetTenantId = rentalTenant;
              payload = {
                reportType: 'LOSS',
                rentalId: lossRide.id,
                content: description,
              };
            }
          } else if (normalizedBikeNo) {
            targetTenantId = extractTenantCodeFromScopedId(normalizedBikeNo) ?? targetTenantId;
            payload = {
              reportType: 'LOSS',
              bikeNo: normalizedBikeNo,
              content: description,
            };
          }
        } else if (isInquiry) {
          payload = {
            reportType: 'INQUIRY',
            content: description,
          };
        }

        if (payload) {
          const idempotencyKey = pendingIdempotencyKey.current ?? createReportIdempotencyKey();
          pendingIdempotencyKey.current = idempotencyKey;
          try {
            const result = await createReport({
              tenantId: targetTenantId,
              idempotencyKey,
              accessToken: auth.accessToken,
              body: payload,
            });
            if (result.httpStatus !== 202 && result.data.intakeStatus !== 'PENDING') {
              pendingIdempotencyKey.current = null;
            }
            try {
              const rawTenants = await AsyncStorage.getItem(SUBMITTED_TENANTS_STORAGE_KEY);
              const parsedTenants: unknown = rawTenants ? JSON.parse(rawTenants) : [];
              const prevList = Array.isArray(parsedTenants)
                ? parsedTenants.filter((v): v is string => typeof v === 'string')
                : [];
              const nextList = mergeQueryTenantCodes([...prevList, targetTenantId]);
              await AsyncStorage.setItem(SUBMITTED_TENANTS_STORAGE_KEY, JSON.stringify(nextList));
            } catch {
              // Ignore local tenant cache write failure.
            }
            setSubmittedRemote({
              result,
              tenantId: targetTenantId,
              request: payload,
              idempotencyKey,
            });
            return;
          } catch (err) {
            if (!shouldKeepIdempotencyKeyForRetry(err)) {
              pendingIdempotencyKey.current = null;
            }
            setError(getReportErrorMessage(err));
            return;
          }
        }
        setError('이 신고 유형은 대여 API 연동 준비 중이에요. 잠시 후 다시 이용해 주세요.');
        return;
      }

      // API 미설정(체험 모드) 폴백
      const report: DemoReport = {
        id: 'R-' + Date.now().toString(36).toUpperCase(),
        label: isFault && faultPartLabel ? `${label} (${faultPartLabel})` : label,
        relatedKey,
        bike: isInquiry ? undefined : (relatedBike ?? normalizedBikeNo),
        stationId: selectedStation?.id,
        content: description || undefined,
        createdAt: Date.now(),
        status: 'RECEIVED',
      };
      change((value) =>
        relatedKey && value.reports.some((item) => item.relatedKey === relatedKey)
          ? value
          : { ...value, reports: [...value.reports, report] },
      );
      setSubmittedDemo(report);
    } finally {
      submittingLock.current = false;
      setSubmitting(false);
    }
  }

  return (
    <Page
      title={label}
      subtitle={
        isReturn
          ? '자전거를 세운 대여소를 선택해 주세요.'
          : isInquiry
            ? '문의할 담당 지자체를 선택해 주세요.'
            : undefined
      }
    >
      {relatedBike ? (
        <Card>
          <InfoRow label="자전거 번호" value={relatedBike} />
          {isReturn ? (
            <TextLine kind="muted">
              현재 위치 또는 선택한 대여소 좌표를 신고 위치로 함께 전달해요.
            </TextLine>
          ) : null}
          {lossRide ? (
            <TextLine kind="muted">현재 이용 중인 자전거로 자동 연결됐어요.</TextLine>
          ) : null}
        </Card>
      ) : null}

      {needsTenantSelector ? (
        <>
          <MenuRow
            title={
              isInquiry
                ? `담당 지자체: ${getTenantDisplayName(selectedTenantCode)}`
                : `자전거 지역: ${getTenantDisplayName(selectedTenantCode)}`
            }
            detail={showTenants ? '지자체 선택 닫기' : '지자체 변경'}
            icon="pin"
            onPress={() => setShowTenants(!showTenants)}
          />
          {showTenants
            ? REPORT_TENANT_OPTIONS.map((opt) => (
                <MenuRow
                  key={opt.code}
                  title={`${opt.name} (${opt.serviceName})`}
                  detail={`지자체 코드 ${opt.code}`}
                  value={opt.code === selectedTenantCode ? '선택됨' : undefined}
                  icon="pin"
                  onPress={() => {
                    if (opt.code !== selectedTenantCode) {
                      setSelectedTenantCode(opt.code);
                      invalidateIdempotencyKey();
                    }
                    setShowTenants(false);
                    setError('');
                  }}
                />
              ))
            : null}
        </>
      ) : null}

      {isReturn ? (
        <>
          <MenuRow
            title={
              selectedStation?.name ??
              (apiConfigured ? '잠근 대여소 선택 (선택)' : '대여소 선택 (필수)')
            }
            icon="pin"
            detail={
              selectedStation
                ? showStations
                  ? '대여소 선택 닫기'
                  : '대여소 변경'
                : undefined
            }
            onPress={() => setShowStations(!showStations)}
          />
          {showStations
            ? availableStations.map((station) => (
                <MenuRow
                  key={station.id}
                  title={station.name}
                  detail={station.address}
                  icon="pin"
                  onPress={() => {
                    if (station.id !== stationId) {
                      setStationId(station.id);
                      invalidateIdempotencyKey();
                    }
                    setShowStations(false);
                    setError('');
                  }}
                />
              ))
            : null}
        </>
      ) : needsBikeInput ? (
        <Field
          label="자전거 번호 (필수)"
          placeholder={`예: ${selectedTenantCode}-012345 또는 012345`}
          autoCapitalize="none"
          maxLength={10}
          value={bike}
          onChangeText={(value) => {
            setBike(value);
            setError('');
            invalidateIdempotencyKey();
          }}
        />
      ) : null}

      {isFault ? (
        <Card>
          <TextLine kind="heading">고장 부위 선택 (필수)</TextLine>
          <View style={reportStyles.partRow}>
            {BREAKDOWN_SUBTYPE_OPTIONS.map((part) => {
              const active = faultPart === part.id;
              return (
                <TouchableOpacity
                  key={part.id}
                  activeOpacity={0.78}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    if (part.id !== faultPart) {
                      setFaultPart(part.id);
                      invalidateIdempotencyKey();
                    }
                    setError('');
                  }}
                  style={[reportStyles.partChip, active && reportStyles.partChipActive]}
                >
                  <Copy style={[reportStyles.partLabel, active && reportStyles.partLabelActive]}>
                    {active ? `✓ ${part.label}` : part.label}
                  </Copy>
                </TouchableOpacity>
              );
            })}
          </View>
        </Card>
      ) : null}

      <Field
        label={
          contextual
            ? '신고 내용 (선택, 입력 시 5~500자)'
            : isInquiry
              ? '문의 내용 (필수, 5~500자)'
              : '신고 내용 (필수, 5~500자)'
        }
        placeholder={
          isInquiry
            ? '이용·요금·서비스 관련 문의 내용을 5자 이상 입력해 주세요.'
            : '어떤 문제가 있었는지 5자 이상 알려 주세요.'
        }
        multiline
        maxLength={500}
        value={content}
        onChangeText={(value) => {
          setContent(value);
          setError('');
          invalidateIdempotencyKey();
        }}
      />
      {error ? (
        <View accessibilityLiveRegion="polite">
          <TextLine kind="danger">{error}</TextLine>
        </View>
      ) : null}
      {!apiConfigured ? (
        <TextLine kind="muted">
          API 서버가 연결되지 않아 체험 신고로 이 기기에 저장돼요.
        </TextLine>
      ) : !auth.accessToken ? (
        <TextLine kind="muted">
          신고를 접수하려면 로그인이 필요해요. 다시 로그인한 뒤 이용해 주세요.
        </TextLine>
      ) : null}
      <Button
        title={apiConfigured ? '신고 접수' : '체험 신고 접수'}
        busy={submitting}
        disabled={apiConfigured && !auth.accessToken}
        onPress={submit}
      />
    </Page>
  );
}

const reportStyles = StyleSheet.create({
  historySection: { paddingTop: 8, gap: 8 },
  sectionTitle: { ...type.label, color: color.muted, paddingBottom: 2 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  filterChip: {
    minHeight: 34,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipActive: {
    borderColor: color.accent,
    backgroundColor: color.soft,
  },
  filterLabel: { ...type.caption, color: color.muted },
  filterLabelActive: { color: color.accent, fontWeight: '600' },
  partRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  partChip: {
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  partChipActive: {
    borderColor: color.accent,
    backgroundColor: color.soft,
  },
  partLabel: { ...type.label, color: color.ink },
  partLabelActive: { color: color.accent },
});
