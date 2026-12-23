import { describe, expect, it } from 'vitest';
import type { TariffRate } from '../../src/lib/types.ts';
import { SMARTPHONE_HS_CODE, suggestTariffs } from './tariffSuggest.ts';

const TEST_CATALOG: TariffRate[] = [
  {
    id: 1,
    hsCode: SMARTPHONE_HS_CODE,
    description: 'Smartphones & Mobile Handsets (iPhone, Samsung, Android, etc.)',
    category: 'MOBILE_DEVICES',
    dutyRate: 0.1,
    isVatExempt: false,
    requiresPermit: 'NCC Type Approval, IMEI Registration & SONCAP',
    source: 'ECOWAS CET / Nigeria 2026 FPM (Indicative 5%–20% — confirm with agent)',
    effectiveDate: '2026-01-01',
  },
  {
    id: 2,
    hsCode: '8504.40.90.00',
    description: 'USB-C & GaN Fast Wall Chargers / Power Adapters (Phone)',
    category: 'PHONE_ACCESSORIES',
    dutyRate: 0.1,
    isVatExempt: false,
    requiresPermit: 'SONCAP',
    source: 'ECOWAS CET / Nigeria 2026 FPM',
    effectiveDate: '2026-01-01',
  },
  {
    id: 3,
    hsCode: '8518.30.00.00',
    description: 'Wireless Earbuds, Bluetooth Earphones & Wired Headsets',
    category: 'PHONE_ACCESSORIES',
    dutyRate: 0.2,
    isVatExempt: false,
    requiresPermit: 'SONCAP / NCC',
    source: 'ECOWAS CET / Nigeria 2026 FPM',
    effectiveDate: '2026-01-01',
  },
  {
    id: 4,
    hsCode: '3926.90.90.00',
    description: 'Silicone, TPU & Plastic Protective Phone Cases / Covers',
    category: 'PHONE_ACCESSORIES',
    dutyRate: 0.2,
    isVatExempt: false,
    requiresPermit: null,
    source: 'ECOWAS CET / Nigeria 2026 FPM',
    effectiveDate: '2026-01-01',
  },
  {
    id: 5,
    hsCode: '7007.19.00.00',
    description: 'Tempered Glass Screen Protectors for Smartphones',
    category: 'PHONE_ACCESSORIES',
    dutyRate: 0.1,
    isVatExempt: false,
    requiresPermit: null,
    source: 'ECOWAS CET / Nigeria 2026 FPM',
    effectiveDate: '2026-01-01',
  },
  {
    id: 6,
    hsCode: '8544.42.00.00',
    description: 'USB-C / Lightning Data & Charging Cables (with connectors)',
    category: 'PHONE_ACCESSORIES',
    dutyRate: 0.15,
    isVatExempt: false,
    requiresPermit: 'SONCAP',
    source: 'ECOWAS CET / Nigeria 2026 FPM',
    effectiveDate: '2026-01-01',
  },
  {
    id: 7,
    hsCode: '8471.70.10.00',
    description: 'Solid State Drives (NVMe / SATA SSD) & Internal Storage',
    category: 'COMPUTER_PARTS',
    dutyRate: 0.05,
    isVatExempt: false,
    requiresPermit: null,
    source: 'ECOWAS CET / Nigeria 2026 FPM',
    effectiveDate: '2026-01-01',
  },
  {
    id: 8,
    hsCode: '8541.43.00.00',
    description: 'Monocrystalline / Polycrystalline Solar PV Panels (Modules)',
    category: 'SOLAR',
    dutyRate: 0.05,
    isVatExempt: true,
    requiresPermit: 'SONCAP',
    source: 'ECOWAS CET / Nigeria 2026 FPM',
    effectiveDate: '2026-01-01',
  },
];

describe('suggestTariffs', () => {
  it('matches "iphone 18 pro max" to Smartphones (8517.13.00.00) and never to accessories', async () => {
    const res = await suggestTariffs({
      query: 'iphone 18 pro max',
      category: 'PHONE_ACCESSORIES',
      catalog: TEST_CATALOG,
    });

    expect(res.noExactMatch).toBe(false);
    expect(res.needsAgentReview).toBe(true);
    expect(res.suggestions[0]?.hsCode).toBe(SMARTPHONE_HS_CODE);
    expect(res.suggestions.some((s) => s.category === 'PHONE_ACCESSORIES')).toBe(false);
    expect(res.suggestions.some((s) => s.hsCode === '3926.90.90.00')).toBe(false);
    expect(res.suggestions.some((s) => s.hsCode === '7007.19.00.00')).toBe(false);
    expect(res.suggestions.some((s) => s.hsCode === '8518.30.00.00')).toBe(false);
  });

  it('matches other smartphone brands and aliases to 8517.13.00.00 without accessories', async () => {
    const queries = [
      'samsung galaxy s26 ultra',
      'tecno camon 40',
      'infinix note',
      'redmi xiaomi android handset',
      'google pixel 10 pro max',
      'oppo vivo mobile phone',
    ];

    for (const query of queries) {
      const res = await suggestTariffs({ query, catalog: TEST_CATALOG });
      expect(res.suggestions[0]?.hsCode, `query: ${query}`).toBe(SMARTPHONE_HS_CODE);
      expect(res.noExactMatch, `query: ${query}`).toBe(false);
      expect(res.suggestions.some((s) => s.category === 'PHONE_ACCESSORIES')).toBe(false);
    }
  });

  it('matches phone accessories only when explicit accessory keywords are present', async () => {
    const caseRes = await suggestTariffs({
      query: 'iphone silicone case cover',
      catalog: TEST_CATALOG,
    });
    expect(caseRes.suggestions[0]?.hsCode).toBe('3926.90.90.00');
    expect(caseRes.noExactMatch).toBe(false);

    const glassRes = await suggestTariffs({
      query: 'tempered glass screen protector for iphone',
      catalog: TEST_CATALOG,
    });
    expect(glassRes.suggestions[0]?.hsCode).toBe('7007.19.00.00');

    const chargerRes = await suggestTariffs({
      query: '65W USB-C GaN Chargers',
      catalog: TEST_CATALOG,
    });
    expect(chargerRes.suggestions[0]?.hsCode).toBe('8504.40.90.00');

    const earbudsRes = await suggestTariffs({
      query: 'wireless earbuds airpods',
      catalog: TEST_CATALOG,
    });
    expect(earbudsRes.suggestions[0]?.hsCode).toBe('8518.30.00.00');
  });

  it('does not match "pro" substring inside "protective" or "protector"', async () => {
    const res = await suggestTariffs({
      query: 'pro widget',
      catalog: TEST_CATALOG,
    });
    expect(res.suggestions.some((s) => s.hsCode === '3926.90.90.00')).toBe(false);
    expect(res.suggestions.some((s) => s.hsCode === '7007.19.00.00')).toBe(false);
    expect(res.noExactMatch).toBe(true);
    expect(res.needsAgentReview).toBe(true);
  });

  it('returns safe noExactMatch fallback for unrecognized products', async () => {
    const res = await suggestTariffs({
      query: 'ceramic coffee mugs wholesale',
      category: 'PHONE_ACCESSORIES',
      catalog: TEST_CATALOG,
    });
    expect(res.noExactMatch).toBe(true);
    expect(res.needsAgentReview).toBe(true);
    expect(res.suggestions).toHaveLength(0);
  });

  it('still supports direct HS code prefix lookup', async () => {
    const res = await suggestTariffs({
      query: '392690',
      catalog: TEST_CATALOG,
    });
    expect(res.suggestions[0]?.hsCode).toBe('3926.90.90.00');
    expect(res.noExactMatch).toBe(false);
  });
});
