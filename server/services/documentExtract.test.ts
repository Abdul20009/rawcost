import { afterEach, describe, expect, it } from 'vitest';
import {
  detectShipmentDocMismatches,
  extractDocumentFields,
  InvalidDocumentUploadError,
  parseDocumentTextDeterministically,
} from './documentExtract.ts';

describe('detectShipmentDocMismatches', () => {
  const expected = {
    hsCode: '8504.40.90.00',
    fobUsd: 10000,
    freightUsd: 1750,
    insuranceUsd: 250,
    quantity: 1000,
  };

  it('returns empty array when extracted values match deal', () => {
    const mismatches = detectShipmentDocMismatches(
      {
        hsCode: '8504.40.90.00',
        fobUsd: 10050, // 0.5% within 1% tolerance
        freightUsd: 1770, // within $25 & 5%
        insuranceUsd: 250,
        quantity: 1000,
      },
      expected,
    );
    expect(mismatches).toEqual([]);
  });

  it('flags HS code, FOB, freight, and quantity mismatches', () => {
    const mismatches = detectShipmentDocMismatches(
      {
        hsCode: '8504.40.20.00',
        fobUsd: 11200,
        freightUsd: 1950,
        insuranceUsd: 250,
        quantity: 950,
      },
      expected,
    );
    expect(mismatches).toHaveLength(4);
    expect(mismatches[0]).toContain('HS code mismatch');
    expect(mismatches[1]).toContain('FOB mismatch');
    expect(mismatches[1]).toContain('+12.0%');
    expect(mismatches[2]).toContain('Freight mismatch');
    expect(mismatches[3]).toContain('Quantity mismatch');
  });
});

describe('parseDocumentTextDeterministically', () => {
  it('parses a commercial invoice text and flags FOB mismatch', () => {
    const invoiceText = `
      COMMERCIAL INVOICE
      Invoice No: INV-2026-8841
      HS Code: 8504.40.90.00
      Quantity: 1,000 units
      FOB Value: USD 11,500.00
      Ocean Freight: $1,750.00
      Marine Insurance: USD 250.00
      Arrival Date: 2026-12-28
    `;

    const result = parseDocumentTextDeterministically('SHIPMENT_DOC', invoiceText, {
      hsCode: '8504.40.90.00',
      fobUsd: 10000,
      freightUsd: 1750,
      insuranceUsd: 250,
      quantity: 1000,
    });

    expect(result.shipmentDocFields?.docTypeGuess).toBe('INVOICE');
    expect(result.shipmentDocFields?.referenceNumber).toBe('INV-2026-8841');
    expect(result.shipmentDocFields?.hsCode).toBe('8504.40.90.00');
    expect(result.shipmentDocFields?.quantity).toBe(1000);
    expect(result.shipmentDocFields?.fobUsd).toBe(11500);
    expect(result.shipmentDocFields?.freightUsd).toBe(1750);
    expect(result.shipmentDocFields?.insuranceUsd).toBe(250);
    expect(result.shipmentDocFields?.arrivalDate).toBe('2026-12-28');
    expect(result.shipmentDocFields?.detectedMismatches).toHaveLength(1);
    expect(result.shipmentDocFields?.detectedMismatches[0]).toContain('+15.0%');
  });

  it('parses close-out clearing bill with itemized shipping line, terminal, and trucking', () => {
    const billText = `
      LAGOS CLEARING CLOSE-OUT STATEMENT
      Customs Duty & Levies: NGN 4,450,000.00
      Shipping Line Charges: NGN 320,000
      Terminal Charges: ₦480,000
      Trucking: NGN 350,000
      Demurrage: NGN 130,000
      Clearing Days: 7
    `;

    const result = parseDocumentTextDeterministically('CLOSE_OUT_BILL', billText);
    expect(result.closeOutBillFields?.actualCustomsNgn).toBe(4450000);
    expect(result.closeOutBillFields?.actualPortTruckingNgn).toBe(1150000);
    expect(result.closeOutBillFields?.actualDemurrageNgn).toBe(130000);
    expect(result.closeOutBillFields?.actualClearingDays).toBe(7);
    expect(result.warnings).toEqual([]);
  });
});

describe('extractDocumentFields', () => {
  const originalKey = process.env.GEMINI_API_KEY;

  afterEach(() => {
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
  });

  it('returns clear warning for binary PDF when GEMINI_API_KEY is unset', async () => {
    delete process.env.GEMINI_API_KEY;
    const fakePdfBase64 = Buffer.from('%PDF-1.4 fake content').toString('base64');

    const result = await extractDocumentFields({
      mode: 'CLOSE_OUT_BILL',
      fileName: 'bill.pdf',
      mimeType: 'application/pdf',
      base64Data: fakePdfBase64,
    });

    expect(result.engine).toBe('DETERMINISTIC_PARSER');
    expect(result.confidence).toBe(0);
    expect(result.closeOutBillFields?.actualCustomsNgn).toBeNull();
    expect(result.warnings[0]).toContain('GEMINI_API_KEY');
  });

  it('rejects unsupported MIME types', async () => {
    await expect(
      extractDocumentFields({
        mode: 'SHIPMENT_DOC',
        fileName: 'script.exe',
        mimeType: 'application/octet-stream',
        base64Data: Buffer.from('abc').toString('base64'),
      }),
    ).rejects.toBeInstanceOf(InvalidDocumentUploadError);
  });
});
