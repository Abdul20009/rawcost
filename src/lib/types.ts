export type TariffCategory = 'MOBILE_DEVICES' | 'PHONE_ACCESSORIES' | 'COMPUTER_PARTS' | 'SOLAR';
export type PortName = 'APAPA' | 'TINCAN' | 'LEKKI' | 'MMIA_AIR';
export type ShipmentMode = 'FCL_20FT' | 'FCL_40FT' | 'LCL' | 'AIR_CARGO';
export type FobLevyType = 'FCS_4' | 'CISS_1';
export type ScenarioKey = 'good' | 'normal' | 'bad';
export type DecisionSignal = 'BUY' | 'RENEGOTIATE' | 'SKIP';
export type ShipmentStatus = 'DEAL_CHECK' | 'IN_TRANSIT' | 'AT_PORT' | 'CLOSED';
export type DocumentType = 'INVOICE' | 'PACKING_LIST' | 'BOL' | 'FORM_M' | 'PAAR' | 'PERMIT';
export type DocumentStatus = 'MISSING' | 'UPLOADED' | 'VERIFIED' | 'MISMATCH';
export type AlertChannel = 'WHATSAPP' | 'EMAIL';

export interface TariffRate {
  id: number;
  hsCode: string;
  description: string;
  category: TariffCategory;
  dutyRate: number;
  isVatExempt: boolean;
  requiresPermit: string | null;
  source: string;
  effectiveDate: string;
  updatedAt?: string;
}

export interface ExchangeRate {
  id: number;
  rateType: 'CBN_CUSTOMS' | 'PARALLEL_NGN';
  rate: number;
  source: string;
  effectiveDate: string;
  recordedAt?: string;
}

export interface PortChargeBenchmark {
  id: number;
  portName: PortName;
  shipmentMode: ShipmentMode;
  portAndTruckingNgn: number;
  dailyDemurrageNgn: number;
  freeDaysDefault: number;
  source: string;
  effectiveDate: string;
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

export interface RateProvenance {
  dutySource: string;
  dutyEffectiveDate: string;
  cbnSource: string;
  cbnEffectiveDate: string;
  parallelSource: string;
  parallelEffectiveDate: string;
  portSource: string;
  portEffectiveDate: string;
}

export interface ScenarioInput {
  label: string;
  fxScenario: number;
  valuationUplift: number;
  portAndTruckingNgn: number;
  demurrageDays: number;
  dailyDemurrageNgn: number;
}

export interface ScenarioSet {
  good: ScenarioInput;
  normal: ScenarioInput;
  bad: ScenarioInput;
}

export interface CustomsBreakdown {
  cifUsd: number;
  cifNgn: number;
  fobNgn: number;
  importDutyNgn: number;
  surchargeNgn: number;
  fobLevyType: FobLevyType;
  fobLevyRate: number;
  fobLevyNgn: number;
  etlsNgn: number;
  vatBaseNgn: number;
  vatNgn: number;
  isVatExempt: boolean;
  totalCustomsNgn: number;
}

export interface ScenarioResult extends ScenarioInput {
  key: ScenarioKey;
  customs: CustomsBreakdown;
  paidUsd: number;
  unpaidUsd: number;
  paidCostNgn: number;
  unpaidCostNgn: number;
  goodsCostNgn: number;
  demurrageTotalNgn: number;
  portTotalNgn: number;
  totalLandedCostNgn: number;
  costPerUnitNgn: number;
  revenueNgn: number;
  profitNgn: number;
  marginPct: number;
  breakEvenFxRate: number | null;
  profitAtZeroDemurrageNgn: number;
  breakEvenDelayDays: number | null;
}

export interface DealCalculationInput {
  quantity: number;
  sellingPriceNgn: number;
  fobUsd: number;
  freightUsd: number;
  insuranceUsd: number;
  paidUsd: number;
  paidFxRate: number;
  customsFxRate: number;
  dutyRate: number;
  isVatExempt: boolean;
  fobLevyType: FobLevyType;
  targetMarginPct: number;
  provenance: RateProvenance;
}

export interface DealCalculationResult {
  decision: DecisionSignal;
  decisionReason: string;
  targetMarginPct: number;
  scenarios: {
    good: ScenarioResult;
    normal: ScenarioResult;
    bad: ScenarioResult;
  };
  provenance: RateProvenance;
}

export interface ShipmentDocument {
  id: number;
  shipmentId: string;
  docType: DocumentType;
  status: DocumentStatus;
  notes: string | null;
  updatedAt: string;
}

export interface ActualCostRecord {
  id: number;
  shipmentId: string;
  actualCustomsNgn: number;
  actualPortTruckingNgn: number;
  actualDemurrageNgn: number;
  actualClearingDays: number | null;
  consentToAnonymize: boolean;
  notes: string | null;
  recordedAt: string;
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

export interface VarianceLine {
  key: 'customs' | 'port_trucking' | 'demurrage' | 'total_clearing';
  label: string;
  estimatedNgn: number;
  actualNgn: number;
  varianceNgn: number;
  variancePct: number;
}

export interface VarianceReport {
  shipmentId: string;
  lines: VarianceLine[];
  estimatedTotalLandedNgn: number;
  actualTotalLandedNgn: number;
  estimatedCostPerUnitNgn: number;
  actualCostPerUnitNgn: number;
  estimatedProfitNgn: number;
  actualProfitNgn: number;
  estimatedMarginPct: number;
  actualMarginPct: number;
  totalVarianceNgn: number;
  totalVariancePct: number;
}

export interface Shipment {
  id: string;
  title: string;
  hsCode: string;
  agentVerifiedHs: boolean;
  needsAgentReview: boolean;
  quantity: number;
  sellingPriceNgn: number;
  fobUsd: number;
  freightUsd: number;
  insuranceUsd: number;
  paidUsd: number;
  paidFxRate: number | null;
  customsFxRate: number;
  fobLevyType: FobLevyType;
  targetMarginPct: number;
  portName: PortName;
  shipmentMode: ShipmentMode;
  status: ShipmentStatus;
  arrivalDate: string | null;
  freeDays: number;
  clientName: string | null;
  clientPhone: string | null;
  whatsappPhone: string | null;
  contactEmail: string | null;
  agentNotes: string | null;
  scenariosJson: DealCalculationResult;
  createdAt: string;
  tariff?: TariffRate;
  documents?: ShipmentDocument[];
  actualCost?: ActualCostRecord | null;
  alerts?: AlertLog[];
  varianceReport?: VarianceReport | null;
}

export interface CalibrationPortStat {
  portName: PortName;
  sampleCount: number;
  avgCustomsVariancePct: number;
  avgPortTruckingVariancePct: number;
  avgDemurrageNgn: number;
  avgClearingDays: number | null;
}

export interface CalibrationStats {
  totalConsentedRecords: number;
  byPort: CalibrationPortStat[];
}

export interface RatesLatestResponse {
  cbnCustoms: ExchangeRate;
  parallelNgn: ExchangeRate;
  portBenchmarks: PortChargeBenchmark[];
  calibrationByPort?: CalibrationPortStat[];
}

export interface AgentBranding {
  agencyName: string;
  licenseNumber: string;
  phone: string;
  email: string;
  address: string;
  logoDataUrl: string | null;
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
