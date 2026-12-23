import type {
  ActualCostRecord,
  AlertLog,
  CalibrationStats,
  DocumentExtractResponse,
  DocumentStatus,
  FobLevyType,
  PortName,
  RatesLatestResponse,
  ScenarioSet,
  Shipment,
  ShipmentDocument,
  ShipmentMode,
  ShipmentStatus,
  TariffCategory,
  TariffRate,
  TariffSuggestResponse,
  VarianceReport,
} from './types.ts';

const API_BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? '')
  .trim()
  .replace(/\/+$/, '');

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body?.error) message = body.error;
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }

  return (await res.json()) as T;
}

export const api = {
  getRatesLatest: () => request<RatesLatestResponse>('/api/rates/latest'),

  getTariffs: (category?: TariffCategory) =>
    request<{ tariffs: TariffRate[] }>(
      category ? `/api/tariffs?category=${encodeURIComponent(category)}` : '/api/tariffs',
    ),

  suggestTariffs: (query: string, category?: TariffCategory) =>
    request<TariffSuggestResponse>('/api/tariffs/suggest', {
      method: 'POST',
      body: JSON.stringify({ query, category }),
    }),

  createDealCheck: (payload: {
    title: string;
    hsCode: string;
    needsAgentReview: boolean;
    quantity: number;
    sellingPriceNgn: number;
    fobUsd: number;
    freightUsd: number;
    insuranceUsd: number;
    paidUsd: number;
    paidFxRate: number;
    customsFxRate: number;
    fobLevyType: FobLevyType;
    targetMarginPct: number;
    portName: PortName;
    shipmentMode: ShipmentMode;
    customPortAndTruckingNgn?: number;
    parallelFxRate: number;
    applyCalibration?: boolean;
    clientName?: string | null;
    clientPhone?: string | null;
    whatsappPhone?: string | null;
    contactEmail?: string | null;
  }) =>
    request<Shipment>('/api/deal-check', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getShipments: (status?: ShipmentStatus) =>
    request<{ shipments: Shipment[] }>(
      status ? `/api/shipments?status=${encodeURIComponent(status)}` : '/api/shipments',
    ),

  getShipment: (id: string) => request<Shipment>(`/api/shipments/${id}`),

  updateScenarios: (
    id: string,
    payload: { scenarios: ScenarioSet; targetMarginPct?: number; fobLevyType?: FobLevyType },
  ) =>
    request<Shipment>(`/api/shipments/${id}/scenarios`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  updateShipmentStatus: (
    id: string,
    payload: {
      status: ShipmentStatus;
      arrivalDate?: string | null;
      freeDays?: number;
      whatsappPhone?: string | null;
      contactEmail?: string | null;
    },
  ) =>
    request<Shipment>(`/api/shipments/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  updateDocument: (
    shipmentId: string,
    docId: number,
    payload: { status: DocumentStatus; notes?: string | null },
  ) =>
    request<{ document: ShipmentDocument }>(`/api/shipments/${shipmentId}/documents/${docId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  extractShipmentDocument: (
    shipmentId: string,
    docId: number,
    payload: { fileName: string; mimeType: string; base64Data: string },
  ) =>
    request<DocumentExtractResponse>(
      `/api/shipments/${shipmentId}/documents/${docId}/extract`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  extractCloseOutBill: (
    shipmentId: string,
    payload: { fileName: string; mimeType: string; base64Data: string },
  ) =>
    request<DocumentExtractResponse>(
      `/api/shipments/${shipmentId}/close-out/extract`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  runAlertSweep: () =>
    request<{ checked: number; alertsQueued: number; alerts: AlertLog[] }>(
      '/api/alerts/run-sweep',
      {
        method: 'POST',
      },
    ),

  triggerAlert: (
    shipmentId: string,
    payload: { whatsappPhone?: string | null; contactEmail?: string | null; customMessage?: string },
  ) =>
    request<{ alert: AlertLog }>(`/api/shipments/${shipmentId}/alerts/trigger`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  closeOutShipment: (
    shipmentId: string,
    payload: {
      actualCustomsNgn: number;
      actualPortTruckingNgn: number;
      actualDemurrageNgn: number;
      actualClearingDays: number | null;
      consentToAnonymize: boolean;
      notes?: string | null;
    },
  ) =>
    request<{
      shipment: Shipment;
      actualCost: ActualCostRecord;
      varianceReport: VarianceReport;
      calibrationStats: CalibrationStats;
    }>(`/api/shipments/${shipmentId}/close-out`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  saveAgentReview: (
    shipmentId: string,
    payload: {
      hsCode: string;
      clientName?: string | null;
      clientPhone?: string | null;
      agentNotes?: string | null;
      agentVerifiedHs: boolean;
    },
  ) =>
    request<Shipment>(`/api/shipments/${shipmentId}/agent-review`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getCalibrationStats: () => request<CalibrationStats>('/api/calibration/stats'),
};
