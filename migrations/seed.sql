-- Idempotent starter seed data for RawCost (Cloudflare D1 / SQLite)

-- ECOWAS CET starter HS codes (1 MOBILE_DEVICES, 10 PHONE_ACCESSORIES, 10 COMPUTER_PARTS, 10 SOLAR)
INSERT INTO tariff_rates (hs_code, description, category, duty_rate, is_vat_exempt, requires_permit, source, effective_date) VALUES
  ('8517.13.00.00', 'Smartphones & Mobile Handsets (iPhone, Samsung, Android, etc.)', 'MOBILE_DEVICES', 0.1000, 0, 'NCC Type Approval, IMEI Registration & SONCAP', 'ECOWAS CET / Nigeria 2026 FPM (Indicative 5%–20% — confirm with agent)', '2026-01-01'),
  ('8504.40.90.00', 'USB-C & GaN Fast Wall Chargers / Power Adapters (Phone)', 'PHONE_ACCESSORIES', 0.1000, 0, 'SONCAP', 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8507.60.10.00', 'Portable Power Banks (Lithium-ion Battery Packs)', 'PHONE_ACCESSORIES', 0.1000, 0, 'SONCAP', 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8544.42.00.00', 'USB-C / Lightning Data & Charging Cables (with connectors)', 'PHONE_ACCESSORIES', 0.1500, 0, 'SONCAP', 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8518.30.00.00', 'Wireless Earbuds, Bluetooth Earphones & Wired Headsets', 'PHONE_ACCESSORIES', 0.2000, 0, 'SONCAP / NCC', 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('3926.90.90.00', 'Silicone, TPU & Plastic Protective Phone Cases / Covers', 'PHONE_ACCESSORIES', 0.2000, 0, NULL, 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('7007.19.00.00', 'Tempered Glass Screen Protectors for Smartphones', 'PHONE_ACCESSORIES', 0.1000, 0, NULL, 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8517.79.10.00', 'Replacement Smartphone LCD / OLED Display Modules', 'PHONE_ACCESSORIES', 0.0500, 0, NULL, 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8507.60.90.00', 'Internal Replacement Smartphone Lithium-ion Batteries', 'PHONE_ACCESSORIES', 0.1000, 0, 'SONCAP', 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8504.40.91.00', 'Wireless Qi Charging Pads & Magnetic Car Chargers', 'PHONE_ACCESSORIES', 0.1000, 0, 'SONCAP', 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8517.62.20.00', 'Smartwatches & Bluetooth Fitness Bands (Phone Companions)', 'PHONE_ACCESSORIES', 0.1000, 0, 'NCC / SONCAP', 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),

  ('8471.70.10.00', 'Solid State Drives (NVMe / SATA SSD) & Internal Storage', 'COMPUTER_PARTS', 0.0500, 0, NULL, 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8473.30.10.00', 'Laptop & Desktop RAM Memory Modules (DDR4 / DDR5)', 'COMPUTER_PARTS', 0.0500, 0, NULL, 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8473.30.20.00', 'Computer Motherboards & System Mainboards', 'COMPUTER_PARTS', 0.0500, 0, NULL, 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8504.40.10.00', 'Laptop AC Power Adapters & Desktop PSU Units', 'COMPUTER_PARTS', 0.1000, 0, 'SONCAP', 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8471.60.10.00', 'Computer Keyboards, Wireless Mice & Input Devices', 'COMPUTER_PARTS', 0.0500, 0, NULL, 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8528.52.00.00', 'LED / IPS Desktop Computer Monitors (Display Units)', 'COMPUTER_PARTS', 0.1000, 0, 'SONCAP', 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8517.62.10.00', 'Wi-Fi 6 Routers, Ethernet Switches & Network Cards', 'COMPUTER_PARTS', 0.0500, 0, 'NCC', 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8471.70.20.00', 'External USB Hard Drives & Portable SSDs', 'COMPUTER_PARTS', 0.0500, 0, NULL, 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8473.30.30.00', 'Graphics Cards (GPU), Cooling Fans & Laptop Hinges', 'COMPUTER_PARTS', 0.0500, 0, NULL, 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8507.60.20.00', 'Replacement Laptop Batteries (Lithium-ion)', 'COMPUTER_PARTS', 0.1000, 0, 'SONCAP', 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),

  ('8541.43.00.00', 'Monocrystalline / Polycrystalline Solar PV Panels (Modules)', 'SOLAR', 0.0500, 1, 'SONCAP', 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8504.40.20.00', 'Hybrid & Off-Grid Solar Inverters (Pure Sine Wave)', 'SOLAR', 0.0500, 1, 'SONCAP', 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8507.60.30.00', 'LiFePO4 Solar Lithium Storage Batteries (Rack / Wall Mount)', 'SOLAR', 0.0500, 0, 'SONCAP', 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8507.20.00.00', 'Tubular / AGM Deep-Cycle Lead-Acid Solar Batteries', 'SOLAR', 0.1000, 0, 'SONCAP', 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8504.40.30.00', 'MPPT & PWM Solar Charge Controllers', 'SOLAR', 0.0500, 0, 'SONCAP', 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8544.49.10.00', 'DC Solar PV Cables (4mm / 6mm UV-resistant Copper)', 'SOLAR', 0.1500, 0, 'SONCAP', 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('7610.90.10.00', 'Aluminum Solar Panel Mounting Rails, Clamps & Brackets', 'SOLAR', 0.1000, 0, NULL, 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('9405.41.00.00', 'All-in-One Solar LED Street Lights & Flood Lights', 'SOLAR', 0.1000, 0, 'SONCAP', 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8537.10.10.00', 'Solar DC Combiner Boxes, Surge Protectors & Breakers', 'SOLAR', 0.1000, 0, 'SONCAP', 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01'),
  ('8536.90.10.00', 'MC4 Solar Connectors & Branch Adapter Plugs', 'SOLAR', 0.1000, 0, NULL, 'ECOWAS CET / Nigeria 2026 FPM', '2026-01-01')
ON CONFLICT(hs_code) DO UPDATE SET
  description = excluded.description,
  category = excluded.category,
  duty_rate = excluded.duty_rate,
  is_vat_exempt = excluded.is_vat_exempt,
  requires_permit = excluded.requires_permit,
  source = excluded.source,
  effective_date = excluded.effective_date;

-- Baseline exchange rates (only inserted when absent)
INSERT INTO exchange_rates (rate_type, rate, source, effective_date)
SELECT 'CBN_CUSTOMS', 1545.00, 'CBN Customs Duty Portal (B''Odogwu)', '2026-12-22'
WHERE NOT EXISTS (SELECT 1 FROM exchange_rates WHERE rate_type = 'CBN_CUSTOMS');

INSERT INTO exchange_rates (rate_type, rate, source, effective_date)
SELECT 'PARALLEL_NGN', 1635.00, 'Lagos Parallel Market Benchmark', '2026-12-22'
WHERE NOT EXISTS (SELECT 1 FROM exchange_rates WHERE rate_type = 'PARALLEL_NGN');

-- Lagos port & air cargo charge benchmarks
INSERT INTO port_charge_benchmarks (port_name, shipment_mode, port_and_trucking_ngn, daily_demurrage_ngn, free_days_default, source, effective_date) VALUES
  ('APAPA', 'FCL_20FT', 1150000.00, 68000.00, 5, 'Lagos Clearing Benchmark Q4 2026', '2026-12-01'),
  ('APAPA', 'FCL_40FT', 1850000.00, 125000.00, 5, 'Lagos Clearing Benchmark Q4 2026', '2026-12-01'),
  ('APAPA', 'LCL', 420000.00, 22000.00, 5, 'Lagos Clearing Benchmark Q4 2026', '2026-12-01'),
  ('TINCAN', 'FCL_20FT', 1080000.00, 65000.00, 5, 'Lagos Clearing Benchmark Q4 2026', '2026-12-01'),
  ('TINCAN', 'FCL_40FT', 1720000.00, 118000.00, 5, 'Lagos Clearing Benchmark Q4 2026', '2026-12-01'),
  ('TINCAN', 'LCL', 390000.00, 20000.00, 5, 'Lagos Clearing Benchmark Q4 2026', '2026-12-01'),
  ('LEKKI', 'FCL_20FT', 1280000.00, 58000.00, 7, 'Lagos Clearing Benchmark Q4 2026', '2026-12-01'),
  ('LEKKI', 'FCL_40FT', 1980000.00, 108000.00, 7, 'Lagos Clearing Benchmark Q4 2026', '2026-12-01'),
  ('LEKKI', 'LCL', 460000.00, 19000.00, 7, 'Lagos Clearing Benchmark Q4 2026', '2026-12-01'),
  ('MMIA_AIR', 'AIR_CARGO', 350000.00, 15000.00, 3, 'MMIA Air Cargo Editable Estimate Q4 2026', '2026-12-01')
ON CONFLICT(port_name, shipment_mode) DO UPDATE SET
  port_and_trucking_ngn = excluded.port_and_trucking_ngn,
  daily_demurrage_ngn = excluded.daily_demurrage_ngn,
  free_days_default = excluded.free_days_default,
  source = excluded.source,
  effective_date = excluded.effective_date;

-- 3 Representative sample shipments (idempotent via INSERT OR IGNORE)
INSERT OR IGNORE INTO shipments (
  id, title, hs_code, agent_verified_hs, needs_agent_review, quantity, selling_price_ngn,
  fob_usd, freight_usd, insurance_usd, paid_usd, paid_fx_rate, customs_fx_rate,
  fob_levy_type, target_margin_pct, port_name, shipment_mode, status, arrival_date, free_days,
  client_name, client_phone, whatsapp_phone, contact_email, agent_notes, scenarios_json
) VALUES (
  '11111111-1111-4111-8111-111111111111',
  '65W GaN Fast Chargers (Batch #TC-204)',
  '8504.40.90.00', 1, 0, 2000, 17500.00,
  10000.00, 1750.00, 250.00, 3600.00, 1600.00, 1545.00,
  'FCS_4', 15.00, 'TINCAN', 'FCL_20FT', 'AT_PORT', date('now', '-4 days'), 5,
  'Ikeja Gadget Hub Ltd', '+2348035550192', '+2348035550192', 'ops@ikejagadgethub.ng',
  'Confirmed 8504.40.90.00 with Tin Can examiner. SONCAP PC renewal pending.',
  '{"decision":"BUY","decisionReason":"Normal margin (26.6%) clears your 15.0% target and stays profitable in the Bad case.","targetMarginPct":15,"scenarios":{"good":{"label":"Good Case","fxScenario":1635,"valuationUplift":1,"portAndTruckingNgn":1080000,"demurrageDays":0,"dailyDemurrageNgn":65000,"key":"good","customs":{"cifUsd":12000,"cifNgn":18540000,"fobNgn":15450000,"importDutyNgn":1854000,"surchargeNgn":129780.00000000001,"fobLevyType":"FCS_4","fobLevyRate":0.04,"fobLevyNgn":618000,"etlsNgn":92700,"vatBaseNgn":21234480,"vatNgn":1592586,"isVatExempt":false,"totalCustomsNgn":4287066},"paidUsd":3600,"unpaidUsd":8400,"paidCostNgn":5760000,"unpaidCostNgn":13734000,"goodsCostNgn":19494000,"demurrageTotalNgn":0,"portTotalNgn":1080000,"totalLandedCostNgn":24861066,"costPerUnitNgn":12430.533,"revenueNgn":35000000,"profitNgn":10138934,"marginPct":28.968382857142856,"breakEvenFxRate":2842.0159523809525,"profitAtZeroDemurrageNgn":10138934,"breakEvenDelayDays":155},"normal":{"label":"Normal Case","fxScenario":1717,"valuationUplift":1,"portAndTruckingNgn":1080000,"demurrageDays":2,"dailyDemurrageNgn":65000,"key":"normal","customs":{"cifUsd":12000,"cifNgn":18540000,"fobNgn":15450000,"importDutyNgn":1854000,"surchargeNgn":129780.00000000001,"fobLevyType":"FCS_4","fobLevyRate":0.04,"fobLevyNgn":618000,"etlsNgn":92700,"vatBaseNgn":21234480,"vatNgn":1592586,"isVatExempt":false,"totalCustomsNgn":4287066},"paidUsd":3600,"unpaidUsd":8400,"paidCostNgn":5760000,"unpaidCostNgn":14422800,"goodsCostNgn":20182800,"demurrageTotalNgn":130000,"portTotalNgn":1210000,"totalLandedCostNgn":25679866,"costPerUnitNgn":12839.933,"revenueNgn":35000000,"profitNgn":9320134,"marginPct":26.628954285714286,"breakEvenFxRate":2826.5397619047617,"profitAtZeroDemurrageNgn":9450134,"breakEvenDelayDays":145},"bad":{"label":"Bad Case","fxScenario":1880,"valuationUplift":1.2,"portAndTruckingNgn":1242000,"demurrageDays":7,"dailyDemurrageNgn":65000,"key":"bad","customs":{"cifUsd":12000,"cifNgn":22248000,"fobNgn":18540000,"importDutyNgn":2224800,"surchargeNgn":155736.00000000003,"fobLevyType":"FCS_4","fobLevyRate":0.04,"fobLevyNgn":741600,"etlsNgn":111240,"vatBaseNgn":25481376,"vatNgn":1911103.2,"isVatExempt":false,"totalCustomsNgn":5144479.2},"paidUsd":3600,"unpaidUsd":8400,"paidCostNgn":5760000,"unpaidCostNgn":15792000,"goodsCostNgn":21552000,"demurrageTotalNgn":455000,"portTotalNgn":1697000,"totalLandedCostNgn":28393479.2,"costPerUnitNgn":14196.739599999999,"revenueNgn":35000000,"profitNgn":6606520.800000001,"marginPct":18.875773714285714,"breakEvenFxRate":2666.4905714285715,"profitAtZeroDemurrageNgn":7061520.800000001,"breakEvenDelayDays":108}},"provenance":{"dutySource":"ECOWAS CET / Nigeria 2026 FPM","dutyEffectiveDate":"2026-01-01","cbnSource":"CBN Customs Duty Portal (B''Odogwu)","cbnEffectiveDate":"2026-12-22","parallelSource":"Lagos Parallel Market Benchmark","parallelEffectiveDate":"2026-12-22","portSource":"Lagos Clearing Benchmark Q4 2026","portEffectiveDate":"2026-12-01"}}'
);

INSERT OR IGNORE INTO shipments (
  id, title, hs_code, agent_verified_hs, needs_agent_review, quantity, selling_price_ngn,
  fob_usd, freight_usd, insurance_usd, paid_usd, paid_fx_rate, customs_fx_rate,
  fob_levy_type, target_margin_pct, port_name, shipment_mode, status, arrival_date, free_days,
  client_name, client_phone, whatsapp_phone, contact_email, agent_notes, scenarios_json
) VALUES (
  '22222222-2222-4222-8222-222222222222',
  '550W Mono Solar PV Panels (Alaba Stock)',
  '8541.43.00.00', 0, 1, 220, 175000.00,
  16500.00, 2400.00, 300.00, 5760.00, 1620.00, 1545.00,
  'FCS_4', 14.00, 'LEKKI', 'FCL_20FT', 'DEAL_CHECK', NULL, 7,
  'SunGrid Wholesale Nigeria', '+2348091112405', '+2348091112405', 'procurement@sungrid.ng',
  'Verify VAT exemption eligibility for 8541.43.00.00 solar modules under 2026 FPM.',
  '{"decision":"RENEGOTIATE","decisionReason":"Normal case is profitable (5.0%), but the Bad case turns negative. Renegotiate FOB, freight, or FX terms.","targetMarginPct":14,"scenarios":{"good":{"label":"Good Case","fxScenario":1635,"valuationUplift":1,"portAndTruckingNgn":1280000,"demurrageDays":0,"dailyDemurrageNgn":58000,"key":"good","customs":{"cifUsd":19200,"cifNgn":29664000,"fobNgn":25492500,"importDutyNgn":1483200,"surchargeNgn":103824.00000000001,"fobLevyType":"FCS_4","fobLevyRate":0.04,"fobLevyNgn":1019700,"etlsNgn":148320,"vatBaseNgn":32419044,"vatNgn":0,"isVatExempt":true,"totalCustomsNgn":2755044},"paidUsd":5760,"unpaidUsd":13440,"paidCostNgn":9331200,"unpaidCostNgn":21974400,"goodsCostNgn":31305600,"demurrageTotalNgn":0,"portTotalNgn":1280000,"totalLandedCostNgn":35340644,"costPerUnitNgn":160639.29090909092,"revenueNgn":38500000,"profitNgn":3159356,"marginPct":8.20611948051948,"breakEvenFxRate":1870.071130952381,"profitAtZeroDemurrageNgn":3159356,"breakEvenDelayDays":54},"normal":{"label":"Normal Case","fxScenario":1717,"valuationUplift":1,"portAndTruckingNgn":1280000,"demurrageDays":2,"dailyDemurrageNgn":58000,"key":"normal","customs":{"cifUsd":19200,"cifNgn":29664000,"fobNgn":25492500,"importDutyNgn":1483200,"surchargeNgn":103824.00000000001,"fobLevyType":"FCS_4","fobLevyRate":0.04,"fobLevyNgn":1019700,"etlsNgn":148320,"vatBaseNgn":32419044,"vatNgn":0,"isVatExempt":true,"totalCustomsNgn":2755044},"paidUsd":5760,"unpaidUsd":13440,"paidCostNgn":9331200,"unpaidCostNgn":23076480,"goodsCostNgn":32407680,"demurrageTotalNgn":116000,"portTotalNgn":1396000,"totalLandedCostNgn":36558724,"costPerUnitNgn":166176.0181818182,"revenueNgn":38500000,"profitNgn":1941276,"marginPct":5.042275324675324,"breakEvenFxRate":1861.4401785714285,"profitAtZeroDemurrageNgn":2057276,"breakEvenDelayDays":35},"bad":{"label":"Bad Case","fxScenario":1880,"valuationUplift":1.2,"portAndTruckingNgn":1472000,"demurrageDays":7,"dailyDemurrageNgn":58000,"key":"bad","customs":{"cifUsd":19200,"cifNgn":35596800,"fobNgn":30591000,"importDutyNgn":1779840,"surchargeNgn":124588.80000000002,"fobLevyType":"FCS_4","fobLevyRate":0.04,"fobLevyNgn":1223640,"etlsNgn":177984,"vatBaseNgn":38902852.8,"vatNgn":0,"isVatExempt":true,"totalCustomsNgn":3306052.8},"paidUsd":5760,"unpaidUsd":13440,"paidCostNgn":9331200,"unpaidCostNgn":25267200,"goodsCostNgn":34598400,"demurrageTotalNgn":406000,"portTotalNgn":1878000,"totalLandedCostNgn":39782452.8,"costPerUnitNgn":180829.3309090909,"revenueNgn":38500000,"profitNgn":-1282452.799999997,"marginPct":-3.3310462337662257,"breakEvenFxRate":1784.5794047619047,"profitAtZeroDemurrageNgn":-876452.799999997,"breakEvenDelayDays":0}},"provenance":{"dutySource":"ECOWAS CET / Nigeria 2026 FPM","dutyEffectiveDate":"2026-01-01","cbnSource":"CBN Customs Duty Portal (B''Odogwu)","cbnEffectiveDate":"2026-12-22","parallelSource":"Lagos Parallel Market Benchmark","parallelEffectiveDate":"2026-12-22","portSource":"Lagos Clearing Benchmark Q4 2026","portEffectiveDate":"2026-12-01"}}'
);

INSERT OR IGNORE INTO shipments (
  id, title, hs_code, agent_verified_hs, needs_agent_review, quantity, selling_price_ngn,
  fob_usd, freight_usd, insurance_usd, paid_usd, paid_fx_rate, customs_fx_rate,
  fob_levy_type, target_margin_pct, port_name, shipment_mode, status, arrival_date, free_days,
  client_name, client_phone, whatsapp_phone, contact_email, agent_notes, scenarios_json
) VALUES (
  '33333333-3333-4333-8333-333333333333',
  '1TB NVMe Gen4 SSDs (Computer Village)',
  '8471.70.10.00', 1, 0, 400, 82000.00,
  13200.00, 650.00, 150.00, 7000.00, 1595.00, 1545.00,
  'FCS_4', 12.00, 'APAPA', 'LCL', 'CLOSED', date('now', '-16 days'), 5,
  'ByteBridge Distributors', '+2348024448810', '+2348024448810', 'accounts@bytebridge.ng',
  'Cleared smoothly with zero PAAR dispute.',
  '{"decision":"BUY","decisionReason":"Normal margin (16.1%) clears your 12.0% target and stays profitable in the Bad case.","targetMarginPct":12,"scenarios":{"good":{"label":"Good Case","fxScenario":1635,"valuationUplift":1,"portAndTruckingNgn":420000,"demurrageDays":0,"dailyDemurrageNgn":22000,"key":"good","customs":{"cifUsd":14000,"cifNgn":21630000,"fobNgn":20394000,"importDutyNgn":1081500,"surchargeNgn":75705,"fobLevyType":"FCS_4","fobLevyRate":0.04,"fobLevyNgn":815760,"etlsNgn":108150,"vatBaseNgn":23711115,"vatNgn":1778333.625,"isVatExempt":false,"totalCustomsNgn":3859448.625},"paidUsd":7000,"unpaidUsd":7000,"paidCostNgn":11165000,"unpaidCostNgn":11445000,"goodsCostNgn":22610000,"demurrageTotalNgn":0,"portTotalNgn":420000,"totalLandedCostNgn":26889448.625,"costPerUnitNgn":67223.6215625,"revenueNgn":32800000,"profitNgn":5910551.375,"marginPct":18.019973704268295,"breakEvenFxRate":2479.364482142857,"profitAtZeroDemurrageNgn":5910551.375,"breakEvenDelayDays":268},"normal":{"label":"Normal Case","fxScenario":1717,"valuationUplift":1,"portAndTruckingNgn":420000,"demurrageDays":2,"dailyDemurrageNgn":22000,"key":"normal","customs":{"cifUsd":14000,"cifNgn":21630000,"fobNgn":20394000,"importDutyNgn":1081500,"surchargeNgn":75705,"fobLevyType":"FCS_4","fobLevyRate":0.04,"fobLevyNgn":815760,"etlsNgn":108150,"vatBaseNgn":23711115,"vatNgn":1778333.625,"isVatExempt":false,"totalCustomsNgn":3859448.625},"paidUsd":7000,"unpaidUsd":7000,"paidCostNgn":11165000,"unpaidCostNgn":12019000,"goodsCostNgn":23184000,"demurrageTotalNgn":44000,"portTotalNgn":464000,"totalLandedCostNgn":27507448.625,"costPerUnitNgn":68768.6215625,"revenueNgn":32800000,"profitNgn":5292551.375,"marginPct":16.13582736280488,"breakEvenFxRate":2473.078767857143,"profitAtZeroDemurrageNgn":5336551.375,"breakEvenDelayDays":242},"bad":{"label":"Bad Case","fxScenario":1880,"valuationUplift":1.2,"portAndTruckingNgn":483000,"demurrageDays":7,"dailyDemurrageNgn":22000,"key":"bad","customs":{"cifUsd":14000,"cifNgn":25956000,"fobNgn":24472800,"importDutyNgn":1297800,"surchargeNgn":90846.00000000001,"fobLevyType":"FCS_4","fobLevyRate":0.04,"fobLevyNgn":978912,"etlsNgn":129780,"vatBaseNgn":28453338,"vatNgn":2134000.35,"isVatExempt":false,"totalCustomsNgn":4631338.35},"paidUsd":7000,"unpaidUsd":7000,"paidCostNgn":11165000,"unpaidCostNgn":13160000,"goodsCostNgn":24325000,"demurrageTotalNgn":154000,"portTotalNgn":637000,"totalLandedCostNgn":29593338.35,"costPerUnitNgn":73983.345875,"revenueNgn":32800000,"profitNgn":3206661.6499999985,"marginPct":9.776407469512192,"breakEvenFxRate":2338.094521428571,"profitAtZeroDemurrageNgn":3360661.6499999985,"breakEvenDelayDays":152}},"provenance":{"dutySource":"ECOWAS CET / Nigeria 2026 FPM","dutyEffectiveDate":"2026-01-01","cbnSource":"CBN Customs Duty Portal (B''Odogwu)","cbnEffectiveDate":"2026-12-22","parallelSource":"Lagos Parallel Market Benchmark","parallelEffectiveDate":"2026-12-22","portSource":"Lagos Clearing Benchmark Q4 2026","portEffectiveDate":"2026-12-01"}}'
);

-- Documents for AT_PORT sample shipment (idempotent)
INSERT INTO shipment_documents (shipment_id, doc_type, status, notes)
SELECT '11111111-1111-4111-8111-111111111111', 'INVOICE', 'VERIFIED', 'Matches Form M FOB value ($10,000.00).'
WHERE NOT EXISTS (SELECT 1 FROM shipment_documents WHERE shipment_id = '11111111-1111-4111-8111-111111111111' AND doc_type = 'INVOICE');

INSERT INTO shipment_documents (shipment_id, doc_type, status, notes)
SELECT '11111111-1111-4111-8111-111111111111', 'PACKING_LIST', 'VERIFIED', '40 cartons, 50 units each.'
WHERE NOT EXISTS (SELECT 1 FROM shipment_documents WHERE shipment_id = '11111111-1111-4111-8111-111111111111' AND doc_type = 'PACKING_LIST');

INSERT INTO shipment_documents (shipment_id, doc_type, status, notes)
SELECT '11111111-1111-4111-8111-111111111111', 'BOL', 'UPLOADED', 'Telex release pending final freight confirmation.'
WHERE NOT EXISTS (SELECT 1 FROM shipment_documents WHERE shipment_id = '11111111-1111-4111-8111-111111111111' AND doc_type = 'BOL');

INSERT INTO shipment_documents (shipment_id, doc_type, status, notes)
SELECT '11111111-1111-4111-8111-111111111111', 'FORM_M', 'VERIFIED', 'FX locked at ₦1,545.00/$ on Form M date.'
WHERE NOT EXISTS (SELECT 1 FROM shipment_documents WHERE shipment_id = '11111111-1111-4111-8111-111111111111' AND doc_type = 'FORM_M');

INSERT INTO shipment_documents (shipment_id, doc_type, status, notes)
SELECT '11111111-1111-4111-8111-111111111111', 'PAAR', 'MISMATCH', 'PAAR assessed uplift at +15%; contest with invoice proof.'
WHERE NOT EXISTS (SELECT 1 FROM shipment_documents WHERE shipment_id = '11111111-1111-4111-8111-111111111111' AND doc_type = 'PAAR');

INSERT INTO shipment_documents (shipment_id, doc_type, status, notes)
SELECT '11111111-1111-4111-8111-111111111111', 'PERMIT', 'MISSING', 'SONCAP certificate required before terminal exit.'
WHERE NOT EXISTS (SELECT 1 FROM shipment_documents WHERE shipment_id = '11111111-1111-4111-8111-111111111111' AND doc_type = 'PERMIT');

-- Sample alerts for AT_PORT shipment (idempotent)
INSERT INTO alert_logs (shipment_id, channel, recipient, alert_type, message, status)
SELECT '11111111-1111-4111-8111-111111111111', 'WHATSAPP', '+2348035550192', 'DOC_MISMATCH', 'URGENT [TC-204]: PAAR shows a valuation mismatch (+15%). Share supplier invoice proof with clearing agent immediately.', 'QUEUED'
WHERE NOT EXISTS (SELECT 1 FROM alert_logs WHERE shipment_id = '11111111-1111-4111-8111-111111111111' AND alert_type = 'DOC_MISMATCH');

INSERT INTO alert_logs (shipment_id, channel, recipient, alert_type, message, status)
SELECT '11111111-1111-4111-8111-111111111111', 'WHATSAPP', '+2348035550192', 'FREE_DAY_WARNING', 'FREE-DAY ALERT [TC-204]: Only 1 free day left at Tin Can Island. Demurrage starts at ₦65,000/day tomorrow.', 'QUEUED'
WHERE NOT EXISTS (SELECT 1 FROM alert_logs WHERE shipment_id = '11111111-1111-4111-8111-111111111111' AND alert_type = 'FREE_DAY_WARNING');

-- Documents for CLOSED sample shipment (idempotent)
INSERT INTO shipment_documents (shipment_id, doc_type, status, notes)
SELECT '33333333-3333-4333-8333-333333333333', 'INVOICE', 'VERIFIED', 'Cleared and archived.'
WHERE NOT EXISTS (SELECT 1 FROM shipment_documents WHERE shipment_id = '33333333-3333-4333-8333-333333333333' AND doc_type = 'INVOICE');

INSERT INTO shipment_documents (shipment_id, doc_type, status, notes)
SELECT '33333333-3333-4333-8333-333333333333', 'PACKING_LIST', 'VERIFIED', 'Cleared and archived.'
WHERE NOT EXISTS (SELECT 1 FROM shipment_documents WHERE shipment_id = '33333333-3333-4333-8333-333333333333' AND doc_type = 'PACKING_LIST');

INSERT INTO shipment_documents (shipment_id, doc_type, status, notes)
SELECT '33333333-3333-4333-8333-333333333333', 'BOL', 'VERIFIED', 'Cleared and archived.'
WHERE NOT EXISTS (SELECT 1 FROM shipment_documents WHERE shipment_id = '33333333-3333-4333-8333-333333333333' AND doc_type = 'BOL');

INSERT INTO shipment_documents (shipment_id, doc_type, status, notes)
SELECT '33333333-3333-4333-8333-333333333333', 'FORM_M', 'VERIFIED', 'Cleared and archived.'
WHERE NOT EXISTS (SELECT 1 FROM shipment_documents WHERE shipment_id = '33333333-3333-4333-8333-333333333333' AND doc_type = 'FORM_M');

INSERT INTO shipment_documents (shipment_id, doc_type, status, notes)
SELECT '33333333-3333-4333-8333-333333333333', 'PAAR', 'VERIFIED', 'Cleared and archived.'
WHERE NOT EXISTS (SELECT 1 FROM shipment_documents WHERE shipment_id = '33333333-3333-4333-8333-333333333333' AND doc_type = 'PAAR');

INSERT INTO shipment_documents (shipment_id, doc_type, status, notes)
SELECT '33333333-3333-4333-8333-333333333333', 'PERMIT', 'VERIFIED', 'Cleared and archived.'
WHERE NOT EXISTS (SELECT 1 FROM shipment_documents WHERE shipment_id = '33333333-3333-4333-8333-333333333333' AND doc_type = 'PERMIT');

-- Actual close-out bill for CLOSED sample shipment (gives APAPA calibration n=1)
INSERT OR IGNORE INTO actual_costs (
  shipment_id, actual_customs_ngn, actual_port_trucking_ngn, actual_demurrage_ngn,
  actual_clearing_days, consent_to_anonymize, notes
) VALUES (
  '33333333-3333-4333-8333-333333333333',
  3994529.33, 458000.00, 66000.00, 8, 1,
  '3 extra days due to Apapa LCL consolidation stripping delay.'
);
