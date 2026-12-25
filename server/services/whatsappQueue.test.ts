import { describe, expect, it } from 'vitest';
import {
  buildShipmentDeskAlertMessage,
  evaluateAutomatedAlertCandidate,
  hasAlertRecipient,
} from './whatsappQueue.ts';

const NOW = new Date('2026-12-23T12:00:00Z');

describe('hasAlertRecipient', () => {
  it('returns false when both whatsappPhone and contactEmail are blank', () => {
    expect(hasAlertRecipient(null, null)).toBe(false);
    expect(hasAlertRecipient('   ', '')).toBe(false);
    expect(hasAlertRecipient('+2348035550192', null)).toBe(true);
    expect(hasAlertRecipient(null, 'ops@example.ng')).toBe(true);
  });
});

describe('buildShipmentDeskAlertMessage', () => {
  it('reports active demurrage when past free period', () => {
    const built = buildShipmentDeskAlertMessage(
      {
        title: 'GaN Chargers',
        portName: 'TINCAN',
        arrivalDate: '2026-12-16', // 7 days ago
        freeDays: 5,
        dailyDemurrageNgn: 65000,
        documents: [{ docType: 'INVOICE', status: 'VERIFIED' }],
      },
      NOW,
    );
    expect(built.alertType).toBe('DEMURRAGE_ACTIVE');
    expect(built.message).toContain('DEMURRAGE ACTIVE');
    expect(built.message).toContain('2 days past free period');
  });

  it('reports free-day warning when <= 2 free days remain', () => {
    const built = buildShipmentDeskAlertMessage(
      {
        title: 'GaN Chargers',
        portName: 'TINCAN',
        arrivalDate: '2026-12-19', // 4 days ago, 5 free days -> 1 left
        freeDays: 5,
        dailyDemurrageNgn: 65000,
        documents: [{ docType: 'INVOICE', status: 'VERIFIED' }],
      },
      NOW,
    );
    expect(built.alertType).toBe('FREE_DAY_WARNING');
    expect(built.message).toContain('1 free day remaining');
  });

  it('reports mismatch, missing docs, and healthy states', () => {
    const mismatch = buildShipmentDeskAlertMessage(
      {
        title: 'Solar Panels',
        portName: 'LEKKI',
        arrivalDate: null,
        freeDays: 7,
        dailyDemurrageNgn: 58000,
        documents: [{ docType: 'PAAR', status: 'MISMATCH' }],
      },
      NOW,
    );
    expect(mismatch.alertType).toBe('DOC_MISMATCH');

    const missing = buildShipmentDeskAlertMessage(
      {
        title: 'Solar Panels',
        portName: 'LEKKI',
        arrivalDate: null,
        freeDays: 7,
        dailyDemurrageNgn: 58000,
        documents: [{ docType: 'PERMIT', status: 'MISSING' }],
      },
      NOW,
    );
    expect(missing.alertType).toBe('DOC_MISSING');

    const healthy = buildShipmentDeskAlertMessage(
      {
        title: 'Solar Panels',
        portName: 'LEKKI',
        arrivalDate: '2026-12-23',
        freeDays: 7,
        dailyDemurrageNgn: 58000,
        documents: [{ docType: 'INVOICE', status: 'VERIFIED' }],
      },
      NOW,
    );
    expect(healthy.alertType).toBe('STATUS_DIGEST');
    expect(healthy.message).toContain('No checklist warnings');
  });
});

it('counts Lagos days across midnight and charges only beyond free time', () => {
  const p = {
    title: 'Test',
    portName: 'APAPA' as const,
    arrivalDate: '2026-12-21',
    freeDays: 2,
    dailyDemurrageNgn: 500,
    documents: [],
  };
  expect(buildShipmentDeskAlertMessage(p, new Date('2026-12-23T22:59:00Z')).alertType).toBe(
    'FREE_DAY_WARNING',
  );
  expect(buildShipmentDeskAlertMessage(p, new Date('2026-12-23T23:00:00Z')).alertType).toBe(
    'DEMURRAGE_ACTIVE',
  );
});
describe('evaluateAutomatedAlertCandidate', () => {
  const baseParams = {
    shipmentId: 'ship-1',
    title: '65W GaN Chargers',
    status: 'AT_PORT' as const,
    portName: 'TINCAN' as const,
    arrivalDate: '2026-12-19', // 4 days elapsed, 1 free day remaining
    freeDays: 5,
    dailyDemurrageNgn: 65000,
    whatsappPhone: '+2348035550192',
    contactEmail: null,
    documents: [{ docType: 'INVOICE' as const, status: 'VERIFIED' as const }],
    recentAlerts: [] as Array<{ alertType: string; createdAt: Date | string }>,
  };

  it('triggers FREE_DAY_WARNING at 1 free day remaining', () => {
    const res = evaluateAutomatedAlertCandidate(baseParams, NOW);
    expect(res?.alertType).toBe('FREE_DAY_WARNING');
  });

  it('suppresses duplicate alert type within 24 hours', () => {
    const res = evaluateAutomatedAlertCandidate(
      {
        ...baseParams,
        recentAlerts: [{ alertType: 'FREE_DAY_WARNING', createdAt: '2026-12-23T06:00:00Z' }],
      },
      NOW,
    );
    expect(res).toBeNull();
  });

  it('escalates to DEMURRAGE_ACTIVE even when FREE_DAY_WARNING fired <24h ago', () => {
    const res = evaluateAutomatedAlertCandidate(
      {
        ...baseParams,
        arrivalDate: '2026-12-17', // 6 days elapsed -> overdue
        recentAlerts: [{ alertType: 'FREE_DAY_WARNING', createdAt: '2026-12-23T01:00:00Z' }],
      },
      NOW,
    );
    expect(res?.alertType).toBe('DEMURRAGE_ACTIVE');
  });

  it('skips shipments with no WhatsApp or email contact', () => {
    const res = evaluateAutomatedAlertCandidate(
      {
        ...baseParams,
        whatsappPhone: null,
        contactEmail: null,
      },
      NOW,
    );
    expect(res).toBeNull();
  });

  it('triggers DOC_MISMATCH for IN_TRANSIT shipments', () => {
    const res = evaluateAutomatedAlertCandidate(
      {
        ...baseParams,
        status: 'IN_TRANSIT',
        arrivalDate: '2027-01-10',
        documents: [{ docType: 'PAAR', status: 'MISMATCH' }],
      },
      NOW,
    );
    expect(res?.alertType).toBe('DOC_MISMATCH');
  });
});
