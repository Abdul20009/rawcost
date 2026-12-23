import 'dotenv/config';
import { count, eq } from 'drizzle-orm';
import { buildDefaultScenarios, calculateDealCheck } from '../../src/lib/calculator.ts';
import type { DocumentType, PortName, ShipmentMode, TariffCategory } from '../../src/lib/types.ts';
import { closeDb, db, dbTargetLabel } from './index.ts';
import {
  actualCosts,
  alertLogs,
  exchangeRates,
  portChargeBenchmarks,
  shipmentDocuments,
  shipments,
  tariffRates,
} from './schema.ts';

interface TariffSeed {
  hsCode: string;
  description: string;
  category: TariffCategory;
  dutyRate: string;
  isVatExempt: boolean;
  requiresPermit: string | null;
}

const TARIFF_SOURCE = 'ECOWAS CET / Nigeria 2026 FPM';
const TARIFF_EFFECTIVE_DATE = '2026-01-01';

const TARIFF_SEEDS: TariffSeed[] = [
  // PHONE_ACCESSORIES (10 items)
  { hsCode: '8504.40.90.00', description: 'USB-C & GaN Fast Wall Chargers / Power Adapters (Phone)', category: 'PHONE_ACCESSORIES', dutyRate: '0.1000', isVatExempt: false, requiresPermit: 'SONCAP' },
  { hsCode: '8507.60.10.00', description: 'Portable Power Banks (Lithium-ion Battery Packs)', category: 'PHONE_ACCESSORIES', dutyRate: '0.1000', isVatExempt: false, requiresPermit: 'SONCAP' },
  { hsCode: '8544.42.00.00', description: 'USB-C / Lightning Data & Charging Cables (with connectors)', category: 'PHONE_ACCESSORIES', dutyRate: '0.1500', isVatExempt: false, requiresPermit: 'SONCAP' },
  { hsCode: '8518.30.00.00', description: 'Wireless Earbuds, Bluetooth Earphones & Wired Headsets', category: 'PHONE_ACCESSORIES', dutyRate: '0.2000', isVatExempt: false, requiresPermit: 'SONCAP / NCC' },
  { hsCode: '3926.90.90.00', description: 'Silicone, TPU & Plastic Protective Phone Cases / Covers', category: 'PHONE_ACCESSORIES', dutyRate: '0.2000', isVatExempt: false, requiresPermit: null },
  { hsCode: '7007.19.00.00', description: 'Tempered Glass Screen Protectors for Smartphones', category: 'PHONE_ACCESSORIES', dutyRate: '0.1000', isVatExempt: false, requiresPermit: null },
  { hsCode: '8517.79.10.00', description: 'Replacement Smartphone LCD / OLED Display Modules', category: 'PHONE_ACCESSORIES', dutyRate: '0.0500', isVatExempt: false, requiresPermit: null },
  { hsCode: '8507.60.90.00', description: 'Internal Replacement Smartphone Lithium-ion Batteries', category: 'PHONE_ACCESSORIES', dutyRate: '0.1000', isVatExempt: false, requiresPermit: 'SONCAP' },
  { hsCode: '8504.40.91.00', description: 'Wireless Qi Charging Pads & Magnetic Car Chargers', category: 'PHONE_ACCESSORIES', dutyRate: '0.1000', isVatExempt: false, requiresPermit: 'SONCAP' },
  { hsCode: '8517.62.20.00', description: 'Smartwatches & Bluetooth Fitness Bands (Phone Companions)', category: 'PHONE_ACCESSORIES', dutyRate: '0.1000', isVatExempt: false, requiresPermit: 'NCC / SONCAP' },

  // COMPUTER_PARTS (10 items)
  { hsCode: '8471.70.10.00', description: 'Solid State Drives (NVMe / SATA SSD) & Internal Storage', category: 'COMPUTER_PARTS', dutyRate: '0.0500', isVatExempt: false, requiresPermit: null },
  { hsCode: '8473.30.10.00', description: 'Laptop & Desktop RAM Memory Modules (DDR4 / DDR5)', category: 'COMPUTER_PARTS', dutyRate: '0.0500', isVatExempt: false, requiresPermit: null },
  { hsCode: '8473.30.20.00', description: 'Computer Motherboards & System Mainboards', category: 'COMPUTER_PARTS', dutyRate: '0.0500', isVatExempt: false, requiresPermit: null },
  { hsCode: '8504.40.10.00', description: 'Laptop AC Power Adapters & Desktop PSU Units', category: 'COMPUTER_PARTS', dutyRate: '0.1000', isVatExempt: false, requiresPermit: 'SONCAP' },
  { hsCode: '8471.60.10.00', description: 'Computer Keyboards, Wireless Mice & Input Devices', category: 'COMPUTER_PARTS', dutyRate: '0.0500', isVatExempt: false, requiresPermit: null },
  { hsCode: '8528.52.00.00', description: 'LED / IPS Desktop Computer Monitors (Display Units)', category: 'COMPUTER_PARTS', dutyRate: '0.1000', isVatExempt: false, requiresPermit: 'SONCAP' },
  { hsCode: '8517.62.10.00', description: 'Wi-Fi 6 Routers, Ethernet Switches & Network Cards', category: 'COMPUTER_PARTS', dutyRate: '0.0500', isVatExempt: false, requiresPermit: 'NCC' },
  { hsCode: '8471.70.20.00', description: 'External USB Hard Drives & Portable SSDs', category: 'COMPUTER_PARTS', dutyRate: '0.0500', isVatExempt: false, requiresPermit: null },
  { hsCode: '8473.30.30.00', description: 'Graphics Cards (GPU), Cooling Fans & Laptop Hinges', category: 'COMPUTER_PARTS', dutyRate: '0.0500', isVatExempt: false, requiresPermit: null },
  { hsCode: '8507.60.20.00', description: 'Replacement Laptop Batteries (Lithium-ion)', category: 'COMPUTER_PARTS', dutyRate: '0.1000', isVatExempt: false, requiresPermit: 'SONCAP' },

  // SOLAR (10 items)
  { hsCode: '8541.43.00.00', description: 'Monocrystalline / Polycrystalline Solar PV Panels (Modules)', category: 'SOLAR', dutyRate: '0.0500', isVatExempt: true, requiresPermit: 'SONCAP' },
  { hsCode: '8504.40.20.00', description: 'Hybrid & Off-Grid Solar Inverters (Pure Sine Wave)', category: 'SOLAR', dutyRate: '0.0500', isVatExempt: true, requiresPermit: 'SONCAP' },
  { hsCode: '8507.60.30.00', description: 'LiFePO4 Solar Lithium Storage Batteries (Rack / Wall Mount)', category: 'SOLAR', dutyRate: '0.0500', isVatExempt: false, requiresPermit: 'SONCAP' },
  { hsCode: '8507.20.00.00', description: 'Tubular / AGM Deep-Cycle Lead-Acid Solar Batteries', category: 'SOLAR', dutyRate: '0.1000', isVatExempt: false, requiresPermit: 'SONCAP' },
  { hsCode: '8504.40.30.00', description: 'MPPT & PWM Solar Charge Controllers', category: 'SOLAR', dutyRate: '0.0500', isVatExempt: false, requiresPermit: 'SONCAP' },
  { hsCode: '8544.49.10.00', description: 'DC Solar PV Cables (4mm / 6mm UV-resistant Copper)', category: 'SOLAR', dutyRate: '0.1500', isVatExempt: false, requiresPermit: 'SONCAP' },
  { hsCode: '7610.90.10.00', description: 'Aluminum Solar Panel Mounting Rails, Clamps & Brackets', category: 'SOLAR', dutyRate: '0.1000', isVatExempt: false, requiresPermit: null },
  { hsCode: '9405.41.00.00', description: 'All-in-One Solar LED Street Lights & Flood Lights', category: 'SOLAR', dutyRate: '0.1000', isVatExempt: false, requiresPermit: 'SONCAP' },
  { hsCode: '8537.10.10.00', description: 'Solar DC Combiner Boxes, Surge Protectors & Breakers', category: 'SOLAR', dutyRate: '0.1000', isVatExempt: false, requiresPermit: 'SONCAP' },
  { hsCode: '8536.90.10.00', description: 'MC4 Solar Connectors & Branch Adapter Plugs', category: 'SOLAR', dutyRate: '0.1000', isVatExempt: false, requiresPermit: null },
];

const PORT_BENCHMARKS: Array<{
  portName: PortName;
  shipmentMode: ShipmentMode;
  portAndTruckingNgn: string;
  dailyDemurrageNgn: string;
  freeDaysDefault: number;
}> = [
  { portName: 'APAPA', shipmentMode: 'FCL_20FT', portAndTruckingNgn: '1150000.00', dailyDemurrageNgn: '68000.00', freeDaysDefault: 5 },
  { portName: 'APAPA', shipmentMode: 'FCL_40FT', portAndTruckingNgn: '1850000.00', dailyDemurrageNgn: '125000.00', freeDaysDefault: 5 },
  { portName: 'APAPA', shipmentMode: 'LCL', portAndTruckingNgn: '420000.00', dailyDemurrageNgn: '22000.00', freeDaysDefault: 5 },
  { portName: 'TINCAN', shipmentMode: 'FCL_20FT', portAndTruckingNgn: '1080000.00', dailyDemurrageNgn: '65000.00', freeDaysDefault: 5 },
  { portName: 'TINCAN', shipmentMode: 'FCL_40FT', portAndTruckingNgn: '1720000.00', dailyDemurrageNgn: '118000.00', freeDaysDefault: 5 },
  { portName: 'TINCAN', shipmentMode: 'LCL', portAndTruckingNgn: '390000.00', dailyDemurrageNgn: '20000.00', freeDaysDefault: 5 },
  { portName: 'LEKKI', shipmentMode: 'FCL_20FT', portAndTruckingNgn: '1280000.00', dailyDemurrageNgn: '58000.00', freeDaysDefault: 7 },
  { portName: 'LEKKI', shipmentMode: 'FCL_40FT', portAndTruckingNgn: '1980000.00', dailyDemurrageNgn: '108000.00', freeDaysDefault: 7 },
  { portName: 'LEKKI', shipmentMode: 'LCL', portAndTruckingNgn: '460000.00', dailyDemurrageNgn: '19000.00', freeDaysDefault: 7 },
];

function dateDaysAgo(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

async function seed() {
  console.log(`Seeding database (${dbTargetLabel})...`);
  console.log('Seeding tariff rates (30 items)...');
  for (const item of TARIFF_SEEDS) {
    await db
      .insert(tariffRates)
      .values({
        hsCode: item.hsCode,
        description: item.description,
        category: item.category,
        dutyRate: item.dutyRate,
        isVatExempt: item.isVatExempt,
        requiresPermit: item.requiresPermit,
        source: TARIFF_SOURCE,
        effectiveDate: TARIFF_EFFECTIVE_DATE,
      })
      .onConflictDoUpdate({
        target: tariffRates.hsCode,
        set: {
          description: item.description,
          category: item.category,
          dutyRate: item.dutyRate,
          isVatExempt: item.isVatExempt,
          requiresPermit: item.requiresPermit,
          source: TARIFF_SOURCE,
          effectiveDate: TARIFF_EFFECTIVE_DATE,
        },
      });
  }

  console.log('Seeding exchange rates...');
  const [{ value: fxCount }] = await db.select({ value: count() }).from(exchangeRates);
  if (fxCount === 0) {
    await db.insert(exchangeRates).values([
      {
        rateType: 'CBN_CUSTOMS',
        rate: '1545.00',
        source: "CBN Customs Duty Portal (B'Odogwu)",
        effectiveDate: '2026-12-22',
      },
      {
        rateType: 'PARALLEL_NGN',
        rate: '1635.00',
        source: 'Lagos Parallel Market Benchmark',
        effectiveDate: '2026-12-22',
      },
    ]);
  }

  console.log('Seeding Lagos port charge benchmarks (9 entries)...');
  const PORT_SOURCE = 'Lagos Clearing Benchmark Q4 2026';
  const PORT_DATE = '2026-12-01';
  for (const bm of PORT_BENCHMARKS) {
    await db
      .insert(portChargeBenchmarks)
      .values({
        portName: bm.portName,
        shipmentMode: bm.shipmentMode,
        portAndTruckingNgn: bm.portAndTruckingNgn,
        dailyDemurrageNgn: bm.dailyDemurrageNgn,
        freeDaysDefault: bm.freeDaysDefault,
        source: PORT_SOURCE,
        effectiveDate: PORT_DATE,
      })
      .onConflictDoUpdate({
        target: [portChargeBenchmarks.portName, portChargeBenchmarks.shipmentMode],
        set: {
          portAndTruckingNgn: bm.portAndTruckingNgn,
          dailyDemurrageNgn: bm.dailyDemurrageNgn,
          freeDaysDefault: bm.freeDaysDefault,
          source: PORT_SOURCE,
          effectiveDate: PORT_DATE,
        },
      });
  }

  // Seed 3 representative shipments only when shipments table is empty
  const [{ value: shipmentCount }] = await db.select({ value: count() }).from(shipments);
  if (shipmentCount === 0) {
    console.log('Seeding 3 sample shipments...');

    const findTariff = async (hs: string) => {
      const [row] = await db.select().from(tariffRates).where(eq(tariffRates.hsCode, hs));
      return row;
    };
    const findPort = async (port: PortName, mode: ShipmentMode) => {
      return PORT_BENCHMARKS.find((b) => b.portName === port && b.shipmentMode === mode)!;
    };

    const cbnFx = 1545;
    const parallelFx = 1635;

    // 1. AT_PORT shipment: 65W GaN Chargers -> Tin Can 20ft FCL
    const chargerTariff = await findTariff('8504.40.90.00');
    const tincan20 = await findPort('TINCAN', 'FCL_20FT');
    const chargerCalc = calculateDealCheck(
      {
        quantity: 2000,
        sellingPriceNgn: 17500,
        fobUsd: 10000,
        freightUsd: 1750,
        insuranceUsd: 250,
        paidUsd: 3600,
        paidFxRate: 1600,
        customsFxRate: cbnFx,
        dutyRate: Number(chargerTariff.dutyRate),
        isVatExempt: chargerTariff.isVatExempt,
        fobLevyType: 'FCS_4',
        targetMarginPct: 15,
        provenance: {
          dutySource: chargerTariff.source,
          dutyEffectiveDate: chargerTariff.effectiveDate,
          cbnSource: "CBN Customs Duty Portal (B'Odogwu)",
          cbnEffectiveDate: '2026-12-22',
          parallelSource: 'Lagos Parallel Market Benchmark',
          parallelEffectiveDate: '2026-12-22',
          portSource: PORT_SOURCE,
          portEffectiveDate: PORT_DATE,
        },
      },
      buildDefaultScenarios(parallelFx, {
        portAndTruckingNgn: Number(tincan20.portAndTruckingNgn),
        dailyDemurrageNgn: Number(tincan20.dailyDemurrageNgn),
      }),
    );

    const [atPortShipment] = await db
      .insert(shipments)
      .values({
        title: '65W GaN Fast Chargers (Batch #TC-204)',
        hsCode: chargerTariff.hsCode,
        agentVerifiedHs: true,
        needsAgentReview: false,
        quantity: 2000,
        sellingPriceNgn: '17500.00',
        fobUsd: '10000.00',
        freightUsd: '1750.00',
        insuranceUsd: '250.00',
        paidUsd: '3600.00',
        paidFxRate: '1600.00',
        customsFxRate: '1545.00',
        fobLevyType: 'FCS_4',
        targetMarginPct: '15.00',
        portName: 'TINCAN',
        shipmentMode: 'FCL_20FT',
        status: 'AT_PORT',
        arrivalDate: dateDaysAgo(4),
        freeDays: 5,
        clientName: 'Ikeja Gadget Hub Ltd',
        clientPhone: '+2348035550192',
        whatsappPhone: '+2348035550192',
        contactEmail: 'ops@ikejagadgethub.ng',
        agentNotes: 'Confirmed 8504.40.90.00 with Tin Can examiner. SONCAP PC renewal pending.',
        scenariosJson: chargerCalc,
      })
      .returning();

    const docEntries: Array<{ docType: DocumentType; status: string; notes: string }> = [
      { docType: 'INVOICE', status: 'VERIFIED', notes: 'Matches Form M FOB value ($10,000.00).' },
      { docType: 'PACKING_LIST', status: 'VERIFIED', notes: '40 cartons, 50 units each.' },
      { docType: 'BOL', status: 'UPLOADED', notes: 'Telex release pending final freight confirmation.' },
      { docType: 'FORM_M', status: 'VERIFIED', notes: 'FX locked at ₦1,545.00/$ on Form M date.' },
      { docType: 'PAAR', status: 'MISMATCH', notes: 'PAAR assessed uplift at +15%; contest with invoice proof.' },
      { docType: 'PERMIT', status: 'MISSING', notes: 'SONCAP certificate required before terminal exit.' },
    ];
    await db.insert(shipmentDocuments).values(
      docEntries.map((d) => ({
        shipmentId: atPortShipment.id,
        docType: d.docType,
        status: d.status,
        notes: d.notes,
      })),
    );

    await db.insert(alertLogs).values([
      {
        shipmentId: atPortShipment.id,
        channel: 'WHATSAPP',
        recipient: '+2348035550192',
        alertType: 'DOC_MISMATCH',
        message: 'URGENT [TC-204]: PAAR shows a valuation mismatch (+15%). Share supplier invoice proof with clearing agent immediately.',
        status: 'QUEUED',
      },
      {
        shipmentId: atPortShipment.id,
        channel: 'WHATSAPP',
        recipient: '+2348035550192',
        alertType: 'FREE_DAY_WARNING',
        message: 'FREE-DAY ALERT [TC-204]: Only 1 free day left at Tin Can Island. Demurrage starts at ₦65,000/day tomorrow.',
        status: 'QUEUED',
      },
    ]);

    // 2. DEAL_CHECK shipment needing Agent HS Review: 550W Solar Panels -> Lekki 20ft FCL
    const solarTariff = await findTariff('8541.43.00.00');
    const lekki20 = await findPort('LEKKI', 'FCL_20FT');
    const solarCalc = calculateDealCheck(
      {
        quantity: 220,
        sellingPriceNgn: 175000,
        fobUsd: 16500,
        freightUsd: 2400,
        insuranceUsd: 300,
        paidUsd: 5760,
        paidFxRate: 1620,
        customsFxRate: cbnFx,
        dutyRate: Number(solarTariff.dutyRate),
        isVatExempt: solarTariff.isVatExempt,
        fobLevyType: 'FCS_4',
        targetMarginPct: 14,
        provenance: {
          dutySource: solarTariff.source,
          dutyEffectiveDate: solarTariff.effectiveDate,
          cbnSource: "CBN Customs Duty Portal (B'Odogwu)",
          cbnEffectiveDate: '2026-12-22',
          parallelSource: 'Lagos Parallel Market Benchmark',
          parallelEffectiveDate: '2026-12-22',
          portSource: PORT_SOURCE,
          portEffectiveDate: PORT_DATE,
        },
      },
      buildDefaultScenarios(parallelFx, {
        portAndTruckingNgn: Number(lekki20.portAndTruckingNgn),
        dailyDemurrageNgn: Number(lekki20.dailyDemurrageNgn),
      }),
    );

    await db.insert(shipments).values({
      title: '550W Mono Solar PV Panels (Alaba Stock)',
      hsCode: solarTariff.hsCode,
      agentVerifiedHs: false,
      needsAgentReview: true,
      quantity: 220,
      sellingPriceNgn: '175000.00',
      fobUsd: '16500.00',
      freightUsd: '2400.00',
      insuranceUsd: '300.00',
      paidUsd: '5760.00',
      paidFxRate: '1620.00',
      customsFxRate: '1545.00',
      fobLevyType: 'FCS_4',
      targetMarginPct: '14.00',
      portName: 'LEKKI',
      shipmentMode: 'FCL_20FT',
      status: 'DEAL_CHECK',
      arrivalDate: null,
      freeDays: lekki20.freeDaysDefault,
      clientName: 'SunGrid Wholesale Nigeria',
      clientPhone: '+2348091112405',
      whatsappPhone: '+2348091112405',
      contactEmail: 'procurement@sungrid.ng',
      agentNotes: 'Verify VAT exemption eligibility for 8541.43.00.00 solar modules under 2026 FPM.',
      scenariosJson: solarCalc,
    });

    // 3. CLOSED shipment with Estimate vs Actual & anonymization consent: NVMe SSDs -> Apapa LCL
    const ssdTariff = await findTariff('8471.70.10.00');
    const apapaLcl = await findPort('APAPA', 'LCL');
    const ssdCalc = calculateDealCheck(
      {
        quantity: 400,
        sellingPriceNgn: 82000,
        fobUsd: 13200,
        freightUsd: 650,
        insuranceUsd: 150,
        paidUsd: 7000,
        paidFxRate: 1595,
        customsFxRate: cbnFx,
        dutyRate: Number(ssdTariff.dutyRate),
        isVatExempt: ssdTariff.isVatExempt,
        fobLevyType: 'FCS_4',
        targetMarginPct: 12,
        provenance: {
          dutySource: ssdTariff.source,
          dutyEffectiveDate: ssdTariff.effectiveDate,
          cbnSource: "CBN Customs Duty Portal (B'Odogwu)",
          cbnEffectiveDate: '2026-12-22',
          parallelSource: 'Lagos Parallel Market Benchmark',
          parallelEffectiveDate: '2026-12-22',
          portSource: PORT_SOURCE,
          portEffectiveDate: PORT_DATE,
        },
      },
      buildDefaultScenarios(parallelFx, {
        portAndTruckingNgn: Number(apapaLcl.portAndTruckingNgn),
        dailyDemurrageNgn: Number(apapaLcl.dailyDemurrageNgn),
      }),
    );

    const [closedShipment] = await db
      .insert(shipments)
      .values({
        title: '1TB NVMe Gen4 SSDs (Computer Village)',
        hsCode: ssdTariff.hsCode,
        agentVerifiedHs: true,
        needsAgentReview: false,
        quantity: 400,
        sellingPriceNgn: '82000.00',
        fobUsd: '13200.00',
        freightUsd: '650.00',
        insuranceUsd: '150.00',
        paidUsd: '7000.00',
        paidFxRate: '1595.00',
        customsFxRate: '1545.00',
        fobLevyType: 'FCS_4',
        targetMarginPct: '12.00',
        portName: 'APAPA',
        shipmentMode: 'LCL',
        status: 'CLOSED',
        arrivalDate: dateDaysAgo(16),
        freeDays: 5,
        clientName: 'ByteBridge Distributors',
        clientPhone: '+2348024448810',
        whatsappPhone: '+2348024448810',
        contactEmail: 'accounts@bytebridge.ng',
        agentNotes: 'Cleared smoothly with zero PAAR dispute.',
        scenariosJson: ssdCalc,
      })
      .returning();

    const closedDocs: DocumentType[] = ['INVOICE', 'PACKING_LIST', 'BOL', 'FORM_M', 'PAAR', 'PERMIT'];
    await db.insert(shipmentDocuments).values(
      closedDocs.map((dt) => ({
        shipmentId: closedShipment.id,
        docType: dt,
        status: 'VERIFIED',
        notes: 'Cleared and archived.',
      })),
    );

    await db.insert(actualCosts).values({
      shipmentId: closedShipment.id,
      actualCustomsNgn: (ssdCalc.scenarios.normal.customs.totalCustomsNgn * 1.035).toFixed(2),
      actualPortTruckingNgn: '458000.00',
      actualDemurrageNgn: '66000.00',
      actualClearingDays: 8,
      consentToAnonymize: true,
      notes: '3 extra days due to Apapa LCL consolidation stripping delay.',
    });
  }

  console.log('Seed completed successfully.');
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
