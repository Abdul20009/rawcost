import { describe, expect, it } from 'vitest';
import {
  buildDefaultScenarios,
  calculateCustomsBreakdown,
  calculateDealCheck,
  calculateScenario,
  calculateVarianceReport,
} from './calculator.ts';
import type { DealCalculationInput, RateProvenance } from './types.ts';

const baseProvenance: RateProvenance = {
  dutySource: 'ECOWAS CET / Nigeria 2026 FPM',
  dutyEffectiveDate: '2026-01-01',
  cbnSource: "CBN Customs Duty Portal (B'Odogwu)",
  cbnEffectiveDate: '2026-12-22',
  parallelSource: 'Lagos Parallel Market Benchmark',
  parallelEffectiveDate: '2026-12-22',
  portSource: 'Lagos Clearing Benchmark Q4 2026',
  portEffectiveDate: '2026-12-01',
};

describe('calculateCustomsBreakdown', () => {
  it('matches the spec worked example exactly ($10,000 FOB, $2,000 freight/ins, 10% duty, 4% FCS -> $2,774.80)', () => {
    const result = calculateCustomsBreakdown({
      fobUsd: 10_000,
      freightUsd: 1_750,
      insuranceUsd: 250,
      customsFxRate: 1,
      valuationUplift: 1.0,
      dutyRate: 0.1,
      fobLevyType: 'FCS_4',
      isVatExempt: false,
    });

    expect(result.cifUsd).toBeCloseTo(12_000, 6);
    expect(result.importDutyNgn).toBeCloseTo(1_200, 6);
    expect(result.surchargeNgn).toBeCloseTo(84, 6);
    expect(result.fobLevyNgn).toBeCloseTo(400, 6);
    expect(result.etlsNgn).toBeCloseTo(60, 6);
    expect(result.vatNgn).toBeCloseTo(1_030.8, 6);
    expect(result.totalCustomsNgn).toBeCloseTo(2_774.8, 6);
  });

  it('scales linearly at CBN Customs FX = 1545 NGN/USD', () => {
    const result = calculateCustomsBreakdown({
      fobUsd: 10_000,
      freightUsd: 1_750,
      insuranceUsd: 250,
      customsFxRate: 1_545,
      valuationUplift: 1.0,
      dutyRate: 0.1,
      fobLevyType: 'FCS_4',
      isVatExempt: false,
    });

    expect(result.totalCustomsNgn).toBeCloseTo(2_774.8 * 1_545, 2);
  });

  it('handles 1% CISS levy toggle ($2,452.30)', () => {
    const result = calculateCustomsBreakdown({
      fobUsd: 10_000,
      freightUsd: 1_750,
      insuranceUsd: 250,
      customsFxRate: 1,
      valuationUplift: 1.0,
      dutyRate: 0.1,
      fobLevyType: 'CISS_1',
      isVatExempt: false,
    });

    // FOB levy drops from 400 to 100 (-300), VAT drops by 300 * 0.075 = 22.50 -> 2774.80 - 322.50 = 2452.30
    expect(result.fobLevyNgn).toBeCloseTo(100, 6);
    expect(result.vatNgn).toBeCloseTo(1_008.3, 6);
    expect(result.totalCustomsNgn).toBeCloseTo(2_452.3, 6);
  });

  it('handles VAT exemption ($1,744.00)', () => {
    const result = calculateCustomsBreakdown({
      fobUsd: 10_000,
      freightUsd: 1_750,
      insuranceUsd: 250,
      customsFxRate: 1,
      valuationUplift: 1.0,
      dutyRate: 0.1,
      fobLevyType: 'FCS_4',
      isVatExempt: true,
    });

    expect(result.vatNgn).toBe(0);
    expect(result.totalCustomsNgn).toBeCloseTo(1_744.0, 6);
  });

  it('handles 20% Customs valuation uplift ($3,329.76)', () => {
    const result = calculateCustomsBreakdown({
      fobUsd: 10_000,
      freightUsd: 1_750,
      insuranceUsd: 250,
      customsFxRate: 1,
      valuationUplift: 1.2,
      dutyRate: 0.1,
      fobLevyType: 'FCS_4',
      isVatExempt: false,
    });

    expect(result.totalCustomsNgn).toBeCloseTo(2_774.8 * 1.2, 4);
  });
});

describe('calculateScenario and break-even metrics', () => {
  const sampleDeal: DealCalculationInput = {
    quantity: 1_000,
    sellingPriceNgn: 36_000,
    fobUsd: 10_000,
    freightUsd: 1_750,
    insuranceUsd: 250,
    paidUsd: 3_600, // 30% deposit
    paidFxRate: 1_600,
    customsFxRate: 1_545,
    dutyRate: 0.1,
    isVatExempt: false,
    fobLevyType: 'FCS_4',
    targetMarginPct: 15,
    provenance: baseProvenance,
  };

  it('splits paid vs unpaid USD accurately and solves exact zero-profit break-even FX rate', () => {
    const scenario = calculateScenario('normal', sampleDeal, {
      label: 'Normal Case',
      fxScenario: 1_680,
      valuationUplift: 1.0,
      portAndTruckingNgn: 1_100_000,
      demurrageDays: 2,
      dailyDemurrageNgn: 65_000,
    });

    expect(scenario.paidUsd).toBe(3_600);
    expect(scenario.unpaidUsd).toBe(8_400);
    expect(scenario.goodsCostNgn).toBeCloseTo(3_600 * 1_600 + 8_400 * 1_680, 2);
    expect(scenario.breakEvenFxRate).not.toBeNull();

    // Plug break-even FX rate back into calculateScenario -> profit must be 0
    const atBreakEven = calculateScenario('normal', sampleDeal, {
      label: 'Break-Even FX',
      fxScenario: scenario.breakEvenFxRate!,
      valuationUplift: 1.0,
      portAndTruckingNgn: 1_100_000,
      demurrageDays: 2,
      dailyDemurrageNgn: 65_000,
    });
    expect(atBreakEven.profitNgn).toBeCloseTo(0, 2);
  });

  it('returns exact floor integer break-even delay days boundary', () => {
    const scenario = calculateScenario('normal', sampleDeal, {
      label: 'Normal Case',
      fxScenario: 1_680,
      valuationUplift: 1.0,
      portAndTruckingNgn: 1_100_000,
      demurrageDays: 2,
      dailyDemurrageNgn: 65_000,
    });

    expect(scenario.breakEvenDelayDays).not.toBeNull();
    const d = scenario.breakEvenDelayDays!;
    expect(d).toBeGreaterThan(0);

    const atDays = calculateScenario('normal', sampleDeal, {
      label: 'At Break-Even Day',
      fxScenario: 1_680,
      valuationUplift: 1.0,
      portAndTruckingNgn: 1_100_000,
      demurrageDays: d,
      dailyDemurrageNgn: 65_000,
    });
    const atDaysPlusOne = calculateScenario('normal', sampleDeal, {
      label: 'Past Break-Even Day',
      fxScenario: 1_680,
      valuationUplift: 1.0,
      portAndTruckingNgn: 1_100_000,
      demurrageDays: d + 1,
      dailyDemurrageNgn: 65_000,
    });

    expect(atDays.profitNgn).toBeGreaterThanOrEqual(0);
    expect(atDaysPlusOne.profitNgn).toBeLessThan(0);
  });

  it('returns null breakEvenFxRate when shipment is 100% paid', () => {
    const fullyPaidDeal: DealCalculationInput = { ...sampleDeal, paidUsd: 12_000 };
    const scenario = calculateScenario('good', fullyPaidDeal, {
      label: 'Good Case',
      fxScenario: 1_635,
      valuationUplift: 1.0,
      portAndTruckingNgn: 1_100_000,
      demurrageDays: 0,
      dailyDemurrageNgn: 65_000,
    });

    expect(scenario.unpaidUsd).toBe(0);
    expect(scenario.breakEvenFxRate).toBeNull();
  });
});

describe('calculateDealCheck decision signals', () => {
  const scenarios = buildDefaultScenarios(1_635, {
    portAndTruckingNgn: 1_100_000,
    dailyDemurrageNgn: 65_000,
  });

  const makeDeal = (sellingPriceNgn: number): DealCalculationInput => ({
    quantity: 1_000,
    sellingPriceNgn,
    fobUsd: 10_000,
    freightUsd: 1_750,
    insuranceUsd: 250,
    paidUsd: 3_600,
    paidFxRate: 1_600,
    customsFxRate: 1_545,
    dutyRate: 0.1,
    isVatExempt: false,
    fobLevyType: 'FCS_4',
    targetMarginPct: 15,
    provenance: baseProvenance,
  });

  it('returns BUY when normal margin meets target and bad case is profitable', () => {
    const res = calculateDealCheck(makeDeal(36_000), scenarios);
    expect(res.decision).toBe('BUY');
    expect(res.scenarios.normal.marginPct).toBeGreaterThanOrEqual(15);
    expect(res.scenarios.bad.profitNgn).toBeGreaterThan(0);
  });

  it('returns RENEGOTIATE when normal is profitable but bad case is negative or below target', () => {
    const res = calculateDealCheck(makeDeal(28_000), scenarios);
    expect(res.decision).toBe('RENEGOTIATE');
    expect(res.scenarios.normal.profitNgn).toBeGreaterThan(0);
  });

  it('returns SKIP when normal case loses money', () => {
    const res = calculateDealCheck(makeDeal(22_000), scenarios);
    expect(res.decision).toBe('SKIP');
    expect(res.scenarios.normal.profitNgn).toBeLessThanOrEqual(0);
  });

  it('builds line-by-line close-out variance report accurately', () => {
    const calc = calculateDealCheck(makeDeal(36_000), scenarios);
    const report = calculateVarianceReport({
      shipmentId: 'test-id',
      quantity: 1_000,
      normalScenario: calc.scenarios.normal,
      actualCustomsNgn: calc.scenarios.normal.customs.totalCustomsNgn + 200_000,
      actualPortTruckingNgn: 1_050_000,
      actualDemurrageNgn: 195_000,
    });

    expect(report.lines).toHaveLength(4);
    expect(report.lines[0].varianceNgn).toBeCloseTo(200_000, 2);
    expect(report.lines[1].varianceNgn).toBeCloseTo(-50_000, 2);
    expect(report.lines[2].varianceNgn).toBeCloseTo(65_000, 2);
    expect(report.totalVarianceNgn).toBeCloseTo(215_000, 2);
  });
});
