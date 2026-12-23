import { z } from 'zod';
import type {
  DocumentExtractMode,
  DocumentExtractResponse,
  DocumentType,
  ExtractedCloseOutBillFields,
  ExtractedShipmentDocFields,
} from '../../src/lib/types.ts';

export const ALLOWED_EXTRACT_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/csv',
]);

export const MAX_EXTRACT_BYTES = 6 * 1024 * 1024;

export interface ExpectedShipmentValues {
  hsCode: string;
  fobUsd: number;
  freightUsd: number;
  insuranceUsd: number;
  quantity: number;
}

export class InvalidDocumentUploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidDocumentUploadError';
  }
}

const shipmentDocGeminiSchema = z.object({
  docTypeGuess: z
    .enum(['INVOICE', 'PACKING_LIST', 'BOL', 'FORM_M', 'PAAR', 'PERMIT'])
    .nullable()
    .optional()
    .default(null),
  referenceNumber: z.string().max(120).nullable().optional().default(null),
  fobUsd: z.number().nonnegative().nullable().optional().default(null),
  freightUsd: z.number().nonnegative().nullable().optional().default(null),
  insuranceUsd: z.number().nonnegative().nullable().optional().default(null),
  hsCode: z.string().max(24).nullable().optional().default(null),
  quantity: z.number().int().positive().nullable().optional().default(null),
  arrivalDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional()
    .default(null),
  summaryNote: z.string().max(400).optional().default(''),
  confidence: z.number().min(0).max(100).optional().default(75),
});

const closeOutGeminiSchema = z.object({
  actualCustomsNgn: z.number().nonnegative().nullable().optional().default(null),
  actualPortTruckingNgn: z.number().nonnegative().nullable().optional().default(null),
  actualDemurrageNgn: z.number().nonnegative().nullable().optional().default(null),
  actualClearingDays: z.number().int().nonnegative().nullable().optional().default(null),
  notes: z.string().max(500).optional().default(''),
  confidence: z.number().min(0).max(100).optional().default(75),
});

function base64ToBytes(rawBase64: string): Uint8Array {
  const cleaned = rawBase64.replace(/\s+/g, '');
  let binary: string;
  try {
    binary = atob(cleaned);
  } catch {
    throw new InvalidDocumentUploadError('Uploaded file could not be decoded.');
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8').decode(bytes);
}

function parseNumericToken(raw: string): number | null {
  const cleaned = raw.replace(/[\s,]/g, '');
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function normalizeHsDigits(code: string): string {
  return code.replace(/[^0-9]/g, '');
}

export function detectShipmentDocMismatches(
  extracted: Pick<
    ExtractedShipmentDocFields,
    'fobUsd' | 'freightUsd' | 'insuranceUsd' | 'hsCode' | 'quantity'
  >,
  expected: ExpectedShipmentValues,
): string[] {
  const mismatches: string[] = [];

  if (extracted.hsCode) {
    const extDigits = normalizeHsDigits(extracted.hsCode);
    const expDigits = normalizeHsDigits(expected.hsCode);
    if (extDigits.length > 0 && expDigits.length > 0) {
      const matches =
        extDigits.length === expDigits.length
          ? extDigits === expDigits
          : extDigits.length < expDigits.length
            ? expDigits.startsWith(extDigits)
            : extDigits.startsWith(expDigits);
      if (!matches) {
        mismatches.push(
          `HS code mismatch: document shows ${extracted.hsCode}, deal uses ${expected.hsCode}.`,
        );
      }
    }
  }

  if (extracted.fobUsd !== null && expected.fobUsd > 0) {
    const delta = extracted.fobUsd - expected.fobUsd;
    const pct = (Math.abs(delta) / expected.fobUsd) * 100;
    if (pct > 1) {
      const sign = delta > 0 ? '+' : '-';
      mismatches.push(
        `FOB mismatch: document shows $${extracted.fobUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} vs deal $${expected.fobUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (${sign}${pct.toFixed(1)}%).`,
      );
    }
  }

  if (extracted.freightUsd !== null) {
    const absDelta = Math.abs(extracted.freightUsd - expected.freightUsd);
    const pct =
      expected.freightUsd > 0
        ? (absDelta / expected.freightUsd) * 100
        : absDelta > 0
          ? 100
          : 0;
    if (pct > 5 && absDelta > 25) {
      const sign = extracted.freightUsd > expected.freightUsd ? '+' : '-';
      mismatches.push(
        `Freight mismatch: document shows $${extracted.freightUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} vs deal $${expected.freightUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (${sign}${pct.toFixed(1)}%).`,
      );
    }
  }

  if (extracted.quantity !== null && extracted.quantity !== expected.quantity) {
    mismatches.push(
      `Quantity mismatch: document shows ${extracted.quantity.toLocaleString('en-US')} units vs deal ${expected.quantity.toLocaleString('en-US')} units.`,
    );
  }

  return mismatches;
}

function guessDocTypeFromText(text: string): DocumentType | null {
  const lower = text.toLowerCase();
  if (/\bpaar\b|pre-arrival assessment/i.test(lower)) return 'PAAR';
  if (/\bform\s*m\b/i.test(lower)) return 'FORM_M';
  if (/\bbill of lading\b|\bb\/l\b|\bbol\b/i.test(lower)) return 'BOL';
  if (/\bpacking list\b/i.test(lower)) return 'PACKING_LIST';
  if (/\bsoncap\b|\bnafdac\b|\bpermit\b|\bncc\b/i.test(lower)) return 'PERMIT';
  if (/\bcommercial invoice\b|\binvoice\b|\bfob\b/i.test(lower)) return 'INVOICE';
  return null;
}

function matchUsdLine(text: string, labelPattern: string): number | null {
  const regex = new RegExp(
    `(?:${labelPattern})[^\\n\\r0-9]{0,28}(?:usd|\\$)?\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)`,
    'i',
  );
  const match = text.match(regex);
  return match ? parseNumericToken(match[1]) : null;
}

function matchNgnLine(text: string, labelPattern: string): number | null {
  const regex = new RegExp(
    `(?:${labelPattern})[^\\n\\r0-9]{0,36}(?:ngn|₦|n)?\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)`,
    'i',
  );
  const match = text.match(regex);
  return match ? parseNumericToken(match[1]) : null;
}

export function parseDocumentTextDeterministically(
  mode: DocumentExtractMode,
  textContent: string,
  expectedShipment?: ExpectedShipmentValues,
): {
  confidence: number;
  shipmentDocFields?: ExtractedShipmentDocFields;
  closeOutBillFields?: ExtractedCloseOutBillFields;
  warnings: string[];
} {
  const warnings: string[] = [];

  if (mode === 'SHIPMENT_DOC') {
    const docTypeGuess = guessDocTypeFromText(textContent);

    const refMatch = textContent.match(
      /(?:invoice\s*(?:no\.?|number|#)|bill of lading\s*(?:no\.?|#)|b\/l\s*(?:no\.?|#)|form\s*m\s*(?:no\.?|#)|paar\s*(?:no\.?|#)|soncap\s*(?:no\.?|#)|ref(?:erence)?\s*(?:no\.?|#|:))\s*[:#-]?\s*([A-Z0-9][A-Z0-9/-]{2,40})/i,
    );
    const referenceNumber = refMatch ? refMatch[1].trim() : null;

    const fobUsd = matchUsdLine(textContent, '\\bfob(?:\\s+(?:value|price|total))?');
    const freightUsd = matchUsdLine(
      textContent,
      '(?:ocean\\s+|air\\s+)?\\bfreight(?:\\s+(?:cost|charge|total))?',
    );
    const insuranceUsd = matchUsdLine(
      textContent,
      '(?:marine\\s+)?\\binsurance(?:\\s+(?:cost|charge|total))?',
    );

    const hsMatch =
      textContent.match(/\bhs(?:\s*code)?[^0-9]{0,12}(\d{4}\.\d{2}(?:\.\d{2}(?:\.\d{2})?)?)\b/i) ??
      textContent.match(/\b(\d{4}\.\d{2}\.\d{2}(?:\.\d{2})?)\b/);
    const hsCode = hsMatch ? hsMatch[1] : null;

    const qtyMatch = textContent.match(
      /\b(?:quantity|qty|total\s+units|units)[^0-9]{0,16}([0-9][0-9,]*)\b/i,
    );
    const qtyRaw = qtyMatch ? parseNumericToken(qtyMatch[1]) : null;
    const quantity = qtyRaw !== null && Number.isInteger(qtyRaw) && qtyRaw > 0 ? qtyRaw : null;

    const dateMatch = textContent.match(
      /\b(?:arrival(?:\s+date)?|eta)[^0-9]{0,16}(\d{4}-\d{2}-\d{2})\b/i,
    );
    const arrivalDate = dateMatch ? dateMatch[1] : null;

    const foundCount = [
      docTypeGuess,
      referenceNumber,
      fobUsd,
      freightUsd,
      insuranceUsd,
      hsCode,
      quantity,
      arrivalDate,
    ].filter((v) => v !== null).length;

    const baseFields = {
      docTypeGuess,
      referenceNumber,
      fobUsd,
      freightUsd,
      insuranceUsd,
      hsCode,
      quantity,
      arrivalDate,
    };

    const detectedMismatches = expectedShipment
      ? detectShipmentDocMismatches(baseFields, expectedShipment)
      : [];

    const summaryParts: string[] = [];
    if (referenceNumber) summaryParts.push(`Ref: ${referenceNumber}`);
    if (hsCode) summaryParts.push(`HS: ${hsCode}`);
    if (fobUsd !== null) summaryParts.push(`FOB: $${fobUsd.toLocaleString('en-US')}`);
    if (freightUsd !== null) summaryParts.push(`Freight: $${freightUsd.toLocaleString('en-US')}`);
    if (quantity !== null) summaryParts.push(`Qty: ${quantity.toLocaleString('en-US')}`);
    if (arrivalDate) summaryParts.push(`Arrival: ${arrivalDate}`);

    const summaryNote =
      summaryParts.length > 0
        ? `Extracted (${summaryParts.join(' · ')})`
        : 'No structured invoice fields detected in text.';

    if (foundCount === 0) {
      warnings.push('No recognizable invoice/shipping fields were found in the uploaded text.');
    }

    return {
      confidence: foundCount === 0 ? 0 : Math.min(92, 35 + foundCount * 10),
      shipmentDocFields: {
        ...baseFields,
        summaryNote,
        detectedMismatches,
      },
      warnings,
    };
  }

  const actualCustomsNgn = matchNgnLine(
    textContent,
    '(?:actual\\s+)?(?:customs(?:\\s+duty(?:\\s*(?:&|and)\\s*levies)?)?|import\\s+duty|assessment\\s+total)',
  );

  const combinedPortTrucking = matchNgnLine(
    textContent,
    '(?:actual\\s+)?(?:port[\\s,/&]+(?:terminal[\\s,/&]+)?trucking|total\\s+port\\s*(?:&|and)\\s*trucking|port\\s*(?:&|and)\\s*handling)',
  );

  let actualPortTruckingNgn: number | null = combinedPortTrucking;
  if (actualPortTruckingNgn === null) {
    const shippingLine = matchNgnLine(textContent, 'shipping\\s+line(?:\\s+(?:charges?|fees?|do))?');
    const terminalFee = matchNgnLine(textContent, 'terminal(?:\\s+(?:charges?|fees?|handling|thc))?');
    const truckingFee = matchNgnLine(textContent, '(?:trucking|haulage|local\\s+transport)');
    const genericPort = matchNgnLine(textContent, '\\bport\\s+(?:charges?|fees?)');

    const distinctParts = [shippingLine, terminalFee, truckingFee, genericPort].filter(
      (v): v is number => v !== null,
    );
    if (distinctParts.length > 0) {
      actualPortTruckingNgn = distinctParts.reduce((sum, v) => sum + v, 0);
    }
  }

  const actualDemurrageNgn = matchNgnLine(
    textContent,
    '(?:actual\\s+)?(?:demurrage|storage(?:\\s+(?:charges?|fees?))?)',
  );

  const daysMatch =
    textContent.match(/(?:clearing\s+days|total\s+days|days\s+to\s+clear)[^0-9]{0,16}(\d{1,3})\b/i) ??
    textContent.match(/\b(\d{1,3})\s*(?:clearing\s+)?days\b/i);
  const actualClearingDays = daysMatch ? Number(daysMatch[1]) : null;

  const foundCount = [
    actualCustomsNgn,
    actualPortTruckingNgn,
    actualDemurrageNgn,
    actualClearingDays,
  ].filter((v) => v !== null).length;

  const noteParts: string[] = [];
  if (actualCustomsNgn !== null) noteParts.push(`Customs: ₦${actualCustomsNgn.toLocaleString('en-US')}`);
  if (actualPortTruckingNgn !== null) {
    noteParts.push(`Port/Trucking: ₦${actualPortTruckingNgn.toLocaleString('en-US')}`);
  }
  if (actualDemurrageNgn !== null) {
    noteParts.push(`Demurrage: ₦${actualDemurrageNgn.toLocaleString('en-US')}`);
  }
  if (actualClearingDays !== null) noteParts.push(`Clearing days: ${actualClearingDays}`);

  if (foundCount === 0) {
    warnings.push('No recognizable NGN bill amounts were found in the uploaded text.');
  }

  return {
    confidence: foundCount === 0 ? 0 : Math.min(92, 30 + foundCount * 15),
    closeOutBillFields: {
      actualCustomsNgn,
      actualPortTruckingNgn,
      actualDemurrageNgn,
      actualClearingDays,
      notes:
        noteParts.length > 0
          ? `Extracted from bill: ${noteParts.join(' · ')}`
          : 'No amounts matched automatically — please enter paid totals manually.',
    },
    warnings,
  };
}

function buildGeminiPrompt(mode: DocumentExtractMode): string {
  if (mode === 'SHIPMENT_DOC') {
    return [
      'You are a bounded document field extractor for China-to-Lagos import paperwork.',
      'ONLY extract literal values printed on the document. NEVER calculate duties, taxes, FX conversions, or sums.',
      'If a field is missing or unreadable, return null.',
      'Return ONLY JSON matching:',
      '{"docTypeGuess":"INVOICE"|"PACKING_LIST"|"BOL"|"FORM_M"|"PAAR"|"PERMIT"|null,"referenceNumber":string|null,"fobUsd":number|null,"freightUsd":number|null,"insuranceUsd":number|null,"hsCode":string|null,"quantity":integer|null,"arrivalDate":"YYYY-MM-DD"|null,"summaryNote":string,"confidence":0-100}',
    ].join('\n');
  }

  return [
    'You are a bounded receipt field extractor for Nigerian port clearing close-out bills.',
    'ONLY extract literal NGN amounts and clearing days printed on the bill. NEVER calculate duties, tax percentages, margins, or totals.',
    'If a field is missing or unreadable, return null.',
    'For actualPortTruckingNgn, only return a printed port/terminal/trucking/shipping-line total if shown on the bill.',
    'Return ONLY JSON matching:',
    '{"actualCustomsNgn":number|null,"actualPortTruckingNgn":number|null,"actualDemurrageNgn":number|null,"actualClearingDays":integer|null,"notes":string,"confidence":0-100}',
  ].join('\n');
}

async function tryGeminiExtraction(params: {
  mode: DocumentExtractMode;
  mimeType: string;
  base64Data: string;
  decodedText?: string;
  geminiApiKey?: string;
  expectedShipment?: ExpectedShipmentValues;
}): Promise<{
  confidence: number;
  shipmentDocFields?: ExtractedShipmentDocFields;
  closeOutBillFields?: ExtractedCloseOutBillFields;
} | null> {
  const apiKey = params.geminiApiKey?.trim();
  if (!apiKey) return null;

  const isText = params.mimeType === 'text/plain' || params.mimeType === 'text/csv';
  const prompt = buildGeminiPrompt(params.mode);

  const parts = isText
    ? [
        { text: prompt },
        { text: `Document text:\n${(params.decodedText ?? '').slice(0, 20000)}` },
      ]
    : [
        { text: prompt },
        { inlineData: { mimeType: params.mimeType, data: params.base64Data } },
      ];

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
        signal: AbortSignal.timeout(12000),
      },
    );

    if (!res.ok) return null;
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return null;
    const parsedJson = JSON.parse(text) as unknown;

    if (params.mode === 'SHIPMENT_DOC') {
      const checked = shipmentDocGeminiSchema.safeParse(parsedJson);
      if (!checked.success) return null;
      const d = checked.data;
      const detectedMismatches = params.expectedShipment
        ? detectShipmentDocMismatches(
            {
              fobUsd: d.fobUsd,
              freightUsd: d.freightUsd,
              insuranceUsd: d.insuranceUsd,
              hsCode: d.hsCode,
              quantity: d.quantity,
            },
            params.expectedShipment,
          )
        : [];
      return {
        confidence: d.confidence,
        shipmentDocFields: {
          docTypeGuess: d.docTypeGuess,
          referenceNumber: d.referenceNumber,
          fobUsd: d.fobUsd,
          freightUsd: d.freightUsd,
          insuranceUsd: d.insuranceUsd,
          hsCode: d.hsCode,
          quantity: d.quantity,
          arrivalDate: d.arrivalDate,
          summaryNote: d.summaryNote,
          detectedMismatches,
        },
      };
    }

    const checked = closeOutGeminiSchema.safeParse(parsedJson);
    if (!checked.success) return null;
    const c = checked.data;
    return {
      confidence: c.confidence,
      closeOutBillFields: {
        actualCustomsNgn: c.actualCustomsNgn,
        actualPortTruckingNgn: c.actualPortTruckingNgn,
        actualDemurrageNgn: c.actualDemurrageNgn,
        actualClearingDays: c.actualClearingDays,
        notes: c.notes,
      },
    };
  } catch {
    return null;
  }
}

export async function extractDocumentFields(params: {
  mode: DocumentExtractMode;
  fileName: string;
  mimeType: string;
  base64Data: string;
  geminiApiKey?: string;
  expectedShipment?: ExpectedShipmentValues;
}): Promise<DocumentExtractResponse> {
  const normalizedMime = params.mimeType.split(';')[0].trim().toLowerCase();
  if (!ALLOWED_EXTRACT_MIME_TYPES.has(normalizedMime)) {
    throw new InvalidDocumentUploadError(
      `Unsupported file type "${params.mimeType}". Allowed: PNG, JPEG, WEBP, PDF, TXT, CSV.`,
    );
  }

  const rawBase64 = params.base64Data.includes(',')
    ? params.base64Data.slice(params.base64Data.indexOf(',') + 1).trim()
    : params.base64Data.trim();

  if (!rawBase64) {
    throw new InvalidDocumentUploadError('Uploaded file content is empty.');
  }

  const decodedBytes = base64ToBytes(rawBase64);
  if (decodedBytes.byteLength === 0) {
    throw new InvalidDocumentUploadError('Uploaded file could not be decoded.');
  }
  if (decodedBytes.byteLength > MAX_EXTRACT_BYTES) {
    throw new InvalidDocumentUploadError(
      `File exceeds the 6 MB upload limit (${(decodedBytes.byteLength / (1024 * 1024)).toFixed(1)} MB received).`,
    );
  }

  const isText = normalizedMime === 'text/plain' || normalizedMime === 'text/csv';
  const decodedText = isText ? decodeUtf8(decodedBytes) : undefined;
  const hasGeminiKey = Boolean(params.geminiApiKey?.trim());

  if (hasGeminiKey) {
    const geminiResult = await tryGeminiExtraction({
      mode: params.mode,
      mimeType: normalizedMime,
      base64Data: rawBase64.replace(/\s+/g, ''),
      decodedText,
      geminiApiKey: params.geminiApiKey,
      expectedShipment: params.expectedShipment,
    });
    if (geminiResult) {
      return {
        mode: params.mode,
        engine: 'GEMINI_ASSIST',
        fileName: params.fileName,
        confidence: geminiResult.confidence,
        shipmentDocFields: geminiResult.shipmentDocFields,
        closeOutBillFields: geminiResult.closeOutBillFields,
        warnings: [],
      };
    }
  }

  if (isText) {
    const parsed = parseDocumentTextDeterministically(
      params.mode,
      decodedText ?? '',
      params.expectedShipment,
    );
    const warnings = hasGeminiKey
      ? ['Automated reading was unavailable; used basic text parser instead.', ...parsed.warnings]
      : parsed.warnings;

    return {
      mode: params.mode,
      engine: 'DETERMINISTIC_PARSER',
      fileName: params.fileName,
      confidence: parsed.confidence,
      shipmentDocFields: parsed.shipmentDocFields,
      closeOutBillFields: parsed.closeOutBillFields,
      warnings,
    };
  }

  const binaryWarning = hasGeminiKey
    ? 'Could not read this PDF or image automatically. Please enter the numbers manually or upload a .txt/.csv file.'
    : 'Automated PDF/image reading requires GEMINI_API_KEY to be configured. Upload a .txt/.csv file or enter the numbers manually.';

  if (params.mode === 'SHIPMENT_DOC') {
    return {
      mode: params.mode,
      engine: 'DETERMINISTIC_PARSER',
      fileName: params.fileName,
      confidence: 0,
      shipmentDocFields: {
        docTypeGuess: null,
        referenceNumber: null,
        fobUsd: null,
        freightUsd: null,
        insuranceUsd: null,
        hsCode: null,
        quantity: null,
        arrivalDate: null,
        summaryNote: '',
        detectedMismatches: [],
      },
      warnings: [binaryWarning],
    };
  }

  return {
    mode: params.mode,
    engine: 'DETERMINISTIC_PARSER',
    fileName: params.fileName,
    confidence: 0,
    closeOutBillFields: {
      actualCustomsNgn: null,
      actualPortTruckingNgn: null,
      actualDemurrageNgn: null,
      actualClearingDays: null,
      notes: '',
    },
    warnings: [binaryWarning],
  };
}
