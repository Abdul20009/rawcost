import type {
  CustomsBreakdown,
  DealCalculationInput,
  DealCalculationResult,
  DecisionSignal,
  FobLevyType,
  PortChargeBenchmark,
  ScenarioInput,
  ScenarioKey,
  ScenarioResult,
  ScenarioSet,
  VarianceLine,
  VarianceReport,
} from './types.ts';

export const SURCHARGE_RATE = 0.07;
export const ETLS_RATE = 0.005;
export const VAT_RATE = 0.075;
export const FCS_RATE = 0.04;
export const CISS_RATE = 0.01;

export function getFobLevyRate(fobLevyType: FobLevyType): number {
  return fobLevyType === 'CISS_1' ? CISS_RATE : FCS_RATE;
}

export function calculateCustomsBreakdown(params: {
  fobUsd: number;
  freightUsd: number;
  insuranceUsd: number;
  customsFxRate: number;
  valuationUplift: number;
  dutyRate: number;
  fobLevyType: FobLevyType;
  isVatExempt: boolean;
}): CustomsBreakdown {
  const {
    fobUsd,
    freightUsd,
    insuranceUsd,
    customsFxRate,
    valuationUplift,
    dutyRate,
    fobLevyType,
    isVatExempt,
  } = params;

  const uplift = Math.max(1.0, valuationUplift);
  const cifUsd = fobUsd + freightUsd + insuranceUsd;
  const cifNgn = cifUsd * customsFxRate * uplift;
  const fobNgn = fobUsd * customsFxRate * uplift;

  const importDutyNgn = cifNgn * dutyRate;
  const surchargeNgn = SURCHARGE_RATE * importDutyNgn;
  const fobLevyRate = getFobLevyRate(fobLevyType);
  const fobLevyNgn = fobNgn * fobLevyRate;
  const etlsNgn = ETLS_RATE * cifNgn;
  const vatBaseNgn = cifNgn + importDutyNgn + surchargeNgn + fobLevyNgn + etlsNgn;
  const vatNgn = isVatExempt ? 0 : VAT_RATE * vatBaseNgn;
  const totalCustomsNgn = importDutyNgn + surchargeNgn + fobLevyNgn + etlsNgn + vatNgn;

  return {
    cifUsd,
    cifNgn,
    fobNgn,
    importDutyNgn,
    surchargeNgn,
    fobLevyType,
    fobLevyRate,
    fobLevyNgn,
    etlsNgn,
    vatBaseNgn,
    vatNgn,
    isVatExempt,
    totalCustomsNgn,
  };
}

export function calculateScenario(
  key: ScenarioKey,
  deal: DealCalculationInput,
  scenario: ScenarioInput,
): ScenarioResult {
  const safeQty = Math.max(1, deal.quantity);
  const cifUsd = deal.fobUsd + deal.freightUsd + deal.insuranceUsd;
  const clampedPaidUsd = Math.max(0, Math.min(deal.paidUsd, cifUsd));
  const unpaidUsd = Math.max(0, cifUsd - clampedPaidUsd);

  const customs = calculateCustomsBreakdown({
    fobUsd: deal.fobUsd,
    freightUsd: deal.freightUsd,
    insuranceUsd: deal.insuranceUsd,
    customsFxRate: deal.customsFxRate,
    valuationUplift: scenario.valuationUplift,
    dutyRate: deal.dutyRate,
    fobLevyType: deal.fobLevyType,
    isVatExempt: deal.isVatExempt,
  });

  const paidCostNgn = clampedPaidUsd * deal.paidFxRate;
  const unpaidCostNgn = unpaidUsd * scenario.fxScenario;
  const goodsCostNgn = paidCostNgn + unpaidCostNgn;

  const demurrageTotalNgn = Math.max(0, scenario.demurrageDays) * Math.max(0, scenario.dailyDemurrageNgn);
  const portTotalNgn = Math.max(0, scenario.portAndTruckingNgn) + demurrageTotalNgn;

  const totalLandedCostNgn = goodsCostNgn + customs.totalCustomsNgn + portTotalNgn;
  const costPerUnitNgn = totalLandedCostNgn / safeQty;
  const revenueNgn = safeQty * deal.sellingPriceNgn;
  const profitNgn = revenueNgn - totalLandedCostNgn;
  const marginPct = revenueNgn > 0 ? (profitNgn / revenueNgn) * 100 : 0;

  // Break-Even Dollar Rate on unpaid USD balance
  const breakEvenFxRate =
    unpaidUsd > 0
      ? (revenueNgn - paidCostNgn - customs.totalCustomsNgn - portTotalNgn) / unpaidUsd
      : null;

  // Break-Even Delay Days before net profit hits zero (evaluated from 0 demurrage days)
  const profitAtZeroDemurrageNgn =
    revenueNgn - (goodsCostNgn + customs.totalCustomsNgn + Math.max(0, scenario.portAndTruckingNgn));
  let breakEvenDelayDays: number | null;
  if (scenario.dailyDemurrageNgn <= 0) {
    breakEvenDelayDays = null;
  } else if (profitAtZeroDemurrageNgn > 0) {
    breakEvenDelayDays = Math.floor(profitAtZeroDemurrageNgn / scenario.dailyDemurrageNgn);
  } else {
    breakEvenDelayDays = 0;
  }

  return {
    ...scenario,
    key,
    customs,
    paidUsd: clampedPaidUsd,
    unpaidUsd,
    paidCostNgn,
    unpaidCostNgn,
    goodsCostNgn,
    demurrageTotalNgn,
    portTotalNgn,
    totalLandedCostNgn,
    costPerUnitNgn,
    revenueNgn,
    profitNgn,
    marginPct,
    breakEvenFxRate,
    profitAtZeroDemurrageNgn,
    breakEvenDelayDays,
  };
}

export function buildDefaultScenarios(
  parallelFxRate: number,
  benchmark: Pick<PortChargeBenchmark, 'portAndTruckingNgn' | 'dailyDemurrageNgn'>,
): ScenarioSet {
  return {
    good: {
      label: 'Good Case',
      fxScenario: Math.round(parallelFxRate),
      valuationUplift: 1.0,
      portAndTruckingNgn: Math.round(benchmark.portAndTruckingNgn),
      demurrageDays: 0,
      dailyDemurrageNgn: Math.round(benchmark.dailyDemurrageNgn),
    },
    normal: {
      label: 'Normal Case',
      fxScenario: Math.round(parallelFxRate * 1.05),
      valuationUplift: 1.0,
      portAndTruckingNgn: Math.round(benchmark.portAndTruckingNgn),
      demurrageDays: 2,
      dailyDemurrageNgn: Math.round(benchmark.dailyDemurrageNgn),
    },
    bad: {
      label: 'Bad Case',
      fxScenario: Math.round(parallelFxRate * 1.15),
      valuationUplift: 1.2,
      portAndTruckingNgn: Math.round(benchmark.portAndTruckingNgn * 1.15),
      demurrageDays: 7,
      dailyDemurrageNgn: Math.round(benchmark.dailyDemurrageNgn),
    },
  };
}

export function evaluateDecisionSignal(
  normal: Pick<ScenarioResult, 'profitNgn' | 'marginPct'>,
  bad: Pick<ScenarioResult, 'profitNgn'>,
  targetMarginPct: number,
): { decision: DecisionSignal; reason: string } {
  if (normal.profitNgn <= 0) {
    return {
      decision: 'SKIP',
      reason: `Normal case projects a net loss (${normal.marginPct.toFixed(1)}% margin). Re-price or walk away before wiring funds.`,
    };
  }
  if (normal.marginPct >= targetMarginPct && bad.profitNgn > 0) {
    return {
      decision: 'BUY',
      reason: `Normal margin (${normal.marginPct.toFixed(1)}%) clears your ${targetMarginPct.toFixed(1)}% target and stays profitable in the Bad case.`,
    };
  }
  if (bad.profitNgn <= 0) {
    return {
      decision: 'RENEGOTIATE',
      reason: `Normal case is profitable (${normal.marginPct.toFixed(1)}%), but the Bad case turns negative. Renegotiate FOB, freight, or FX terms.`,
    };
  }
  return {
    decision: 'RENEGOTIATE',
    reason: `Normal margin (${normal.marginPct.toFixed(1)}%) is below your ${targetMarginPct.toFixed(1)}% target. Push supplier price down or raise selling price.`,
  };
}

export function calculateDealCheck(
  deal: DealCalculationInput,
  scenarioInputs: ScenarioSet,
): DealCalculationResult {
  const good = calculateScenario('good', deal, scenarioInputs.good);
  const normal = calculateScenario('normal', deal, scenarioInputs.normal);
  const bad = calculateScenario('bad', deal, scenarioInputs.bad);
  const { decision, reason } = evaluateDecisionSignal(normal, bad, deal.targetMarginPct);

  return {
    decision,
    decisionReason: reason,
    targetMarginPct: deal.targetMarginPct,
    scenarios: { good, normal, bad },
    provenance: deal.provenance,
  };
}

function makeVarianceLine(
  key: VarianceLine['key'],
  label: string,
  estimatedNgn: number,
  actualNgn: number,
): VarianceLine {
  const varianceNgn = actualNgn - estimatedNgn;
  const variancePct = estimatedNgn > 0 ? (varianceNgn / estimatedNgn) * 100 : actualNgn > 0 ? 100 : 0;
  return {
    key,
    label,
    estimatedNgn,
    actualNgn,
    varianceNgn,
    variancePct,
  };
}

export function calculateVarianceReport(params: {
  shipmentId: string;
  quantity: number;
  normalScenario: ScenarioResult;
  actualCustomsNgn: number;
  actualPortTruckingNgn: number;
  actualDemurrageNgn: number;
}): VarianceReport {
  const { shipmentId, quantity, normalScenario, actualCustomsNgn, actualPortTruckingNgn, actualDemurrageNgn } = params;
  const safeQty = Math.max(1, quantity);

  const estCustoms = normalScenario.customs.totalCustomsNgn;
  const estPort = normalScenario.portAndTruckingNgn;
  const estDemurrage = normalScenario.demurrageTotalNgn;

  const estClearingTotal = estCustoms + estPort + estDemurrage;
  const actClearingTotal = actualCustomsNgn + actualPortTruckingNgn + actualDemurrageNgn;

  const lines: VarianceLine[] = [
    makeVarianceLine('customs', 'Nigeria Customs Duty & Levies', estCustoms, actualCustomsNgn),
    makeVarianceLine('port_trucking', 'Port, Terminal & Trucking', estPort, actualPortTruckingNgn),
    makeVarianceLine('demurrage', 'Demurrage & Storage', estDemurrage, actualDemurrageNgn),
    makeVarianceLine('total_clearing', 'Total Clearing & Port Costs', estClearingTotal, actClearingTotal),
  ];

  const estimatedTotalLandedNgn = normalScenario.totalLandedCostNgn;
  const actualTotalLandedNgn = normalScenario.goodsCostNgn + actClearingTotal;

  const estimatedCostPerUnitNgn = estimatedTotalLandedNgn / safeQty;
  const actualCostPerUnitNgn = actualTotalLandedNgn / safeQty;

  const estimatedProfitNgn = normalScenario.revenueNgn - estimatedTotalLandedNgn;
  const actualProfitNgn = normalScenario.revenueNgn - actualTotalLandedNgn;

  const estimatedMarginPct =
    normalScenario.revenueNgn > 0 ? (estimatedProfitNgn / normalScenario.revenueNgn) * 100 : 0;
  const actualMarginPct =
    normalScenario.revenueNgn > 0 ? (actualProfitNgn / normalScenario.revenueNgn) * 100 : 0;

  const totalVarianceNgn = actualTotalLandedNgn - estimatedTotalLandedNgn;
  const totalVariancePct =
    estimatedTotalLandedNgn > 0 ? (totalVarianceNgn / estimatedTotalLandedNgn) * 100 : 0;

  return {
    shipmentId,
    lines,
    estimatedTotalLandedNgn,
    actualTotalLandedNgn,
    estimatedCostPerUnitNgn,
    actualCostPerUnitNgn,
    estimatedProfitNgn,
    actualProfitNgn,
    estimatedMarginPct,
    actualMarginPct,
    totalVarianceNgn,
    totalVariancePct,
  };
}
