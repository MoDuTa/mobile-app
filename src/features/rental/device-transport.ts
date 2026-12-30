import { apiRequest } from '@/lib/api/client';
import type {
  DeviceCandidate,
  DevicePermitDeliveryResponse,
  DevicePermitTokenResponse,
  DeviceSessionRequestResponse,
  SignedPayloadBlob,
  SimulatorSessionRequestType,
} from './types';

/**
 * 자전거 단말 통신 추상화 인터페이스.
 * 1차 구현은 백엔드 Simulator 가상 단말 API(API-SIM-12~15)를 사용하며,
 * 추후 실제 BLE 통신 구현체로 교체할 수 있다.
 */
export interface DeviceTransport {
  findCandidates(bikeNo: string): Promise<DeviceCandidate[]>;
  sendPermitToken(
    candidateId: string,
    permitToken: SignedPayloadBlob,
  ): Promise<DevicePermitTokenResponse>;
  deliverPermit(
    candidateId: string,
    permit: SignedPayloadBlob,
    options?: { timeoutMs?: number },
  ): Promise<DevicePermitDeliveryResponse>;
  sendSessionRequest(params: {
    candidateId: string;
    requestType: SimulatorSessionRequestType;
    rentalId: string;
    proof: string;
  }): Promise<DeviceSessionRequestResponse>;
}

/**
 * Simulator API 기반 단말 통신 구현체
 * 기준: MoDuTa/backend@cfc039a2 docs/simulator/Simulator_API명세서.md (API-SIM-12~15)
 */
export class SimulatorDeviceTransport implements DeviceTransport {
  async findCandidates(bikeNo: string): Promise<DeviceCandidate[]> {
    const qs = new URLSearchParams({ bikeNo: bikeNo.trim() }).toString();
    const list = await apiRequest<DeviceCandidate[]>(`/me/simulator/candidates?${qs}`, {
      method: 'GET',
      auth: true,
    });
    return [...(Array.isArray(list) ? list : [])].sort((a, b) => a.order - b.order);
  }

  async sendPermitToken(
    candidateId: string,
    permitToken: SignedPayloadBlob,
  ): Promise<DevicePermitTokenResponse> {
    const encodedId = encodeURIComponent(candidateId.trim());
    return apiRequest<DevicePermitTokenResponse>(
      `/me/simulator/candidates/${encodedId}/permit-tokens`,
      {
        method: 'POST',
        auth: true,
        body: { permitToken },
      },
    );
  }

  async deliverPermit(
    candidateId: string,
    permit: SignedPayloadBlob,
    options?: { timeoutMs?: number },
  ): Promise<DevicePermitDeliveryResponse> {
    const encodedId = encodeURIComponent(candidateId.trim());
    return apiRequest<DevicePermitDeliveryResponse>(
      `/me/simulator/candidates/${encodedId}/permits`,
      {
        method: 'POST',
        auth: true,
        timeoutMs: options?.timeoutMs,
        body: { permit },
      },
    );
  }

  async sendSessionRequest(params: {
    candidateId: string;
    requestType: SimulatorSessionRequestType;
    rentalId: string;
    proof: string;
  }): Promise<DeviceSessionRequestResponse> {
    const encodedId = encodeURIComponent(params.candidateId.trim());
    return apiRequest<DeviceSessionRequestResponse>(
      `/me/simulator/candidates/${encodedId}/session-requests`,
      {
        method: 'POST',
        auth: true,
        body: {
          requestType: params.requestType,
          rentalId: params.rentalId,
          proof: params.proof,
        },
      },
    );
  }
}

export const defaultDeviceTransport: DeviceTransport = new SimulatorDeviceTransport();
