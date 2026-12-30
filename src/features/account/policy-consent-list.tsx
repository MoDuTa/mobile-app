import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from 'react-native';
import { getUserErrorMessage } from '@/lib/api/errors';
import { type } from '@/features/citizen/typography';
import { Button, color, Copy, Icon, TextLine } from '@/features/citizen/ui';
import { getPolicyDocument, issueSignupPresentation } from './api';
import type {
  ConsentChoice,
  ConsentFlowType,
  ConsentSubmission,
  PolicyDocumentDetailResponse,
  PolicyPresentationDocument,
  SignupPresentationResponse,
} from './types';

const itemCodeLabels: Record<string, string> = {
  TERMS_OF_SERVICE: '서비스 이용약관 동의',
  PRIVACY_POLICY: '개인정보 수집 및 이용 동의',
  LOCATION_TERMS: '위치기반서비스 이용약관 동의',
  LOCAL_POLICY: '지자체 공공자전거 운영 정책 동의',
};

function labelForItem(doc: PolicyPresentationDocument, itemCode: string): string {
  const base = itemCodeLabels[itemCode] ?? itemCode;
  if (doc.documentType === 'LOCAL' && doc.tenantName) {
    return `${doc.tenantName} ${base}`;
  }
  return base;
}

function choiceKey(versionId: string, itemCode: string): string {
  return `${versionId}:${itemCode}`;
}

type DocBodyState =
  | { status: 'loading' }
  | { status: 'loaded'; detail: PolicyDocumentDetailResponse }
  | { status: 'error'; message: string };

type Props = {
  flowType: ConsentFlowType;
  flowId: string;
  onSubmissionChange: (submission: ConsentSubmission | null) => void;
};

export function PolicyConsentList({ flowType, flowId, onSubmissionChange }: Props) {
  const [presentation, setPresentation] = useState<SignupPresentationResponse | null>(null);
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>({});
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [docBodies, setDocBodies] = useState<Record<string, DocBodyState>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadSeq, setReloadSeq] = useState(0);

  useEffect(() => {
    let active = true;
    async function fetchPresentation() {
      try {
        const data = await issueSignupPresentation({ flowType, flowId });
        if (!active) return;
        const initialMap: Record<string, boolean> = {};
        for (const doc of data.documents) {
          for (const item of doc.items) {
            initialMap[choiceKey(doc.versionId, item.itemCode)] = false;
          }
        }
        setPresentation(data);
        setCheckedMap(initialMap);
        setExpandedKey(null);
        setDocBodies({});
        setError('');
      } catch (err) {
        if (!active) return;
        setPresentation(null);
        setError(getUserErrorMessage(err, '약관 목록을 불러오지 못했어요. 다시 시도해 주세요.'));
      } finally {
        if (active) setLoading(false);
      }
    }
    void fetchPresentation();
    return () => {
      active = false;
    };
  }, [flowId, flowType, reloadSeq]);

  function handleRetry() {
    setLoading(true);
    setError('');
    onSubmissionChange(null);
    setReloadSeq((prev) => prev + 1);
  }

  async function toggleDetail(k: string, doc: PolicyPresentationDocument) {
    if (expandedKey === k) {
      setExpandedKey(null);
      return;
    }
    setExpandedKey(k);
    const existing = docBodies[doc.versionId];
    if (existing && (existing.status === 'loading' || existing.status === 'loaded')) {
      return;
    }
    setDocBodies((prev) => ({ ...prev, [doc.versionId]: { status: 'loading' } }));
    try {
      const detail = await getPolicyDocument(doc.documentPath);
      setDocBodies((prev) => ({ ...prev, [doc.versionId]: { status: 'loaded', detail } }));
    } catch (err) {
      setDocBodies((prev) => ({
        ...prev,
        [doc.versionId]: {
          status: 'error',
          message: getUserErrorMessage(err, '약관 원문을 불러오지 못했어요. 다시 시도해 주세요.'),
        },
      }));
    }
  }

  useEffect(() => {
    if (!presentation) {
      onSubmissionChange(null);
      return;
    }
    const choices: ConsentChoice[] = [];
    let allRequiredChecked = true;
    for (const doc of presentation.documents) {
      for (const item of doc.items) {
        const isAgreed = Boolean(checkedMap[choiceKey(doc.versionId, item.itemCode)]);
        if (item.isRequired && !isAgreed) {
          allRequiredChecked = false;
        }
        choices.push({ versionId: doc.versionId, itemCode: item.itemCode, isAgreed });
      }
    }
    if (!allRequiredChecked || choices.length === 0) {
      onSubmissionChange(null);
      return;
    }
    onSubmissionChange({
      flowType,
      flowId,
      presentationId: presentation.presentationId,
      choices,
    });
  }, [checkedMap, flowId, flowType, onSubmissionChange, presentation]);

  if (loading) {
    return (
      <View style={styles.stateBox}>
        <ActivityIndicator color={color.accent} />
        <TextLine kind="muted">필수 약관 목록을 불러오고 있어요...</TextLine>
      </View>
    );
  }

  if (error || !presentation) {
    return (
      <View style={styles.stateBox}>
        <TextLine kind="danger">{error || '약관 목록을 불러오지 못했어요.'}</TextLine>
        <Button title="약관 목록 다시 불러오기" secondary onPress={handleRetry} />
      </View>
    );
  }

  const allKeys = presentation.documents.flatMap((doc) =>
    doc.items.map((item) => choiceKey(doc.versionId, item.itemCode)),
  );
  const allChecked = allKeys.length > 0 && allKeys.every((k) => checkedMap[k]);

  function toggleAll() {
    const next = !allChecked;
    const updated: Record<string, boolean> = {};
    for (const k of allKeys) {
      updated[k] = next;
    }
    setCheckedMap(updated);
  }

  function toggleOne(k: string) {
    setCheckedMap((prev) => ({ ...prev, [k]: !prev[k] }));
  }

  return (
    <View style={styles.box}>
      <TouchableOpacity
        accessibilityRole="checkbox"
        accessibilityState={{ checked: allChecked }}
        activeOpacity={0.77}
        onPress={toggleAll}
        style={styles.allRow}
      >
        <View style={[styles.checkbox, allChecked && styles.checkboxChecked]}>
          {allChecked ? <Icon name="check" size={14} tint={color.white} /> : null}
        </View>
        <View style={styles.rowCopy}>
          <Copy style={styles.allLabel}>필수 약관 전체 동의</Copy>
          <Copy style={styles.allCaption}>서비스 이용에 필요한 필수 약관 및 지자체 운영 정책에 모두 동의합니다.</Copy>
        </View>
      </TouchableOpacity>

      <View style={styles.divider} />

      {presentation.documents.map((doc) =>
        doc.items.map((item) => {
          const k = choiceKey(doc.versionId, item.itemCode);
          const checked = Boolean(checkedMap[k]);
          const isOpen = expandedKey === k;
          const bodyState = docBodies[doc.versionId];
          const label = labelForItem(doc, item.itemCode);
          return (
            <View key={k} style={styles.itemWrap}>
              <View style={styles.itemRow}>
                <TouchableOpacity
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                  activeOpacity={0.77}
                  onPress={() => toggleOne(k)}
                  style={styles.itemTouch}
                >
                  <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
                    {checked ? <Icon name="check" size={14} tint={color.white} /> : null}
                  </View>
                  <Copy style={styles.itemLabel}>
                    <Copy style={styles.reqTag}>{item.isRequired ? '[필수] ' : '[선택] '}</Copy>
                    {label}
                  </Copy>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`${label} 원문 ${isOpen ? '접기' : '보기'}`}
                  activeOpacity={0.7}
                  onPress={() => { void toggleDetail(k, doc); }}
                  style={styles.detailToggle}
                >
                  <Copy style={styles.detailToggleText}>{isOpen ? '접기' : '보기'}</Copy>
                </TouchableOpacity>
              </View>
              {isOpen ? (
                <View style={styles.bodyBox}>
                  {bodyState?.status === 'loading' ? (
                    <View style={styles.bodyLoading}>
                      <ActivityIndicator size="small" color={color.accent} />
                      <Copy style={styles.bodyMuted}>약관 원문을 불러오고 있어요...</Copy>
                    </View>
                  ) : bodyState?.status === 'error' ? (
                    <View style={styles.bodyError}>
                      <TextLine kind="danger">{bodyState.message}</TextLine>
                      <Button
                        title="원문 다시 불러오기"
                        secondary
                        onPress={() => {
                          setDocBodies((prev) => {
                            const { [doc.versionId]: _drop, ...rest } = prev;
                            return rest;
                          });
                          void toggleDetail(k, doc);
                        }}
                      />
                    </View>
                  ) : bodyState?.status === 'loaded' ? (
                    bodyState.detail.status === 'CANCELLED' ? (
                      <Copy style={styles.bodyMuted}>취소된 문서 버전입니다. 약관 목록을 새로 불러와 주세요.</Copy>
                    ) : (
                      <Copy style={styles.bodyText}>
                        {bodyState.detail.body || bodyState.detail.summary || '표시할 약관 원문이 없습니다.'}
                      </Copy>
                    )
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        }),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stateBox: {
    padding: 18,
    gap: 12,
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: color.line,
  },
  box: {
    backgroundColor: color.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: color.line,
    padding: 14,
    gap: 10,
  },
  allRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  rowCopy: { flexDirection: 'column', flex: 1, minWidth: 0, gap: 2 },
  allLabel: { ...type.action, color: color.ink },
  allCaption: { ...type.caption, color: color.muted },
  divider: { height: 1, backgroundColor: color.line, marginVertical: 2 },
  itemWrap: { gap: 6 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemTouch: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  detailToggle: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  detailToggleText: { ...type.label, color: color.accent, fontSize: 13 },
  checkbox: {
    width: 22,
    height: 22,
    flexShrink: 0,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: color.muted,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.white,
  },
  checkboxChecked: { backgroundColor: color.accent, borderColor: color.accent },
  itemLabel: { ...type.body, color: color.ink, flex: 1, minWidth: 0 },
  reqTag: { ...type.label, color: color.accent },
  bodyBox: {
    padding: 12,
    borderRadius: 10,
    backgroundColor: color.soft,
    gap: 8,
  },
  bodyLoading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bodyError: { gap: 8 },
  bodyMuted: { ...type.caption, color: color.muted },
  bodyText: { ...type.caption, color: color.ink, lineHeight: 20 },
});
