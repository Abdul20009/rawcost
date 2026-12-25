export type TariffCategory = 'MOBILE_DEVICES' | 'PHONE_ACCESSORIES' | 'COMPUTER_PARTS' | 'SOLAR';
export type PortName = 'APAPA' | 'TINCAN' | 'LEKKI' | 'MMIA_AIR';
export type ShipmentMode = 'FCL_20FT' | 'FCL_40FT' | 'LCL' | 'AIR_CARGO';
export type ShipmentStatus = 'DEAL_CHECK' | 'IN_TRANSIT' | 'AT_PORT' | 'CLOSED';
export type DocumentType = 'INVOICE' | 'PACKING_LIST' | 'BOL' | 'FORM_M' | 'PAAR' | 'PERMIT';
export type DocumentStatus = 'MISSING' | 'UPLOADED' | 'VERIFIED' | 'MISMATCH';
export type AlertChannel = 'WHATSAPP' | 'EMAIL';

export interface TariffRate {
  id: number;
  hsCode: string;
  description: string;
  category: TariffCategory;
  dutyRate?: number;
  isVatExempt?: boolean;
  requiresPermit?: string | null;
  source: string;
  effectiveDate: string;
  updatedAt?: string;
}

export interface TariffSuggestion extends TariffRate {
  confidence: number;
  matchReason: string;
}

export interface TariffSuggestResponse {
  query: string;
  suggestions: TariffSuggestion[];
  needsAgentReview: boolean;
  noExactMatch?: boolean;
  rankingEngine: 'GEMINI_ASSIST' | 'DETERMINISTIC';
}

export interface ShipmentDocument {
  id: number;
  shipmentId: string;
  docType: DocumentType;
  status: DocumentStatus;
  notes: string | null;
  updatedAt: string;
}

export interface AlertLog {
  id: number;
  shipmentId: string;
  channel: AlertChannel;
  recipient: string;
  alertType: string;
  message: string;
  status: 'QUEUED' | 'SENT' | 'FAILED';
  createdAt: string;
}

export type DocumentExtractMode = 'SHIPMENT_DOC' | 'CLOSE_OUT_BILL';

export interface ExtractedShipmentDocFields {
  docTypeGuess: DocumentType | null;
  referenceNumber: string | null;
  fobUsd: number | null;
  freightUsd: number | null;
  insuranceUsd: number | null;
  hsCode: string | null;
  quantity: number | null;
  arrivalDate: string | null;
  summaryNote: string;
  detectedMismatches: string[];
}

export interface ExtractedCloseOutBillFields {
  actualCustomsNgn: number | null;
  actualPortTruckingNgn: number | null;
  actualDemurrageNgn: number | null;
  actualClearingDays: number | null;
  notes: string;
}

export interface DocumentExtractResponse {
  mode: DocumentExtractMode;
  engine: 'GEMINI_ASSIST' | 'DETERMINISTIC_PARSER';
  fileName: string;
  confidence: number;
  shipmentDocFields?: ExtractedShipmentDocFields;
  closeOutBillFields?: ExtractedCloseOutBillFields;
  warnings: string[];
}
