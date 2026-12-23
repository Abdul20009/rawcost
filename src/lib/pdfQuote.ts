import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  formatDateShort,
  formatFxPdf,
  formatNgnPdf,
  formatPct,
  formatUsd,
  MODE_LABELS,
  PORT_LABELS,
} from './format.ts';
import type { AgentBranding, Shipment } from './types.ts';

export const QUOTE_DISCLAIMER =
  'Estimates are for planning only and are not official Nigeria Customs assessments.';

export function exportBrandedQuotePdf(shipment: Shipment, branding: AgentBranding): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;
  const calc = shipment.scenariosJson;
  const normal = calc.scenarios.normal;
  const good = calc.scenarios.good;
  const bad = calc.scenarios.bad;

  // Header band (modern fintech emerald)
  doc.setFillColor(5, 150, 105);
  doc.rect(0, 0, pageWidth, 92, 'F');

  let textStartX = margin;
  if (branding.logoDataUrl) {
    try {
      const format = branding.logoDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(margin, 20, 52, 52, 6, 6, 'F');
      doc.addImage(branding.logoDataUrl, format, margin + 4, 24, 44, 44);
      textStartX = margin + 66;
    } catch {
      textStartX = margin;
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(branding.agencyName || 'Licensed Clearing Agency', textStartX, 39);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    [
      branding.licenseNumber ? `License: ${branding.licenseNumber}` : null,
      branding.phone ? `Tel: ${branding.phone}` : null,
      branding.email || null,
    ]
      .filter(Boolean)
      .join('  |  '),
    textStartX,
    56,
  );
  if (branding.address) {
    doc.text(branding.address, textStartX, 70);
  }

  // Right side quote badge
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('LANDED COST QUOTE', pageWidth - margin, 36, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Ref: ${shipment.id.slice(0, 8).toUpperCase()}`, pageWidth - margin, 52, { align: 'right' });
  doc.text(`Issued: ${formatDateShort(new Date().toISOString())}`, pageWidth - margin, 66, {
    align: 'right',
  });

  let y = 118;

  // Client & Shipment Summary Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, pageWidth - margin * 2, 74, 6, 6, 'FD');

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(shipment.title, margin + 14, y + 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Client: ${shipment.clientName || 'Valued Importer'} ${shipment.clientPhone ? `(${shipment.clientPhone})` : ''}`, margin + 14, y + 37);
  doc.text(`HS Code: ${shipment.hsCode} (${shipment.agentVerifiedHs ? 'Agent Verified' : 'Pending Verification'})   |   Permit: ${shipment.tariff?.requiresPermit || 'None flagged'}`, margin + 14, y + 51);
  doc.text(`Route: China -> ${PORT_LABELS[shipment.portName]} (${MODE_LABELS[shipment.shipmentMode]})   |   Qty: ${shipment.quantity.toLocaleString('en-US')} units`, margin + 14, y + 65);

  // Decision Signal Pill inside box
  const badgeColor: [number, number, number] =
    calc.decision === 'BUY' ? [5, 150, 105] : calc.decision === 'RENEGOTIATE' ? [217, 119, 6] : [220, 38, 38];
  doc.setFillColor(...badgeColor);
  doc.roundedRect(pageWidth - margin - 108, y + 12, 94, 24, 5, 5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(calc.decision, pageWidth - margin - 61, y + 27.5, { align: 'center' });

  y += 92;

  // Scenario Comparison Table
  doc.setTextColor(5, 150, 105);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('1. Three-Scenario Profitability & Break-Even Analysis', margin, y);

  autoTable(doc, {
    startY: y + 8,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: { fillColor: [5, 150, 105], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
    bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    head: [['Metric', 'Good Case', 'Normal Case', 'Bad Case']],
    body: [
      ['Unpaid Balance FX Rate', formatFxPdf(good.fxScenario, 0), formatFxPdf(normal.fxScenario, 0), formatFxPdf(bad.fxScenario, 0)],
      ['Customs Valuation Uplift', `${((good.valuationUplift - 1) * 100).toFixed(0)}%`, `${((normal.valuationUplift - 1) * 100).toFixed(0)}%`, `${((bad.valuationUplift - 1) * 100).toFixed(0)}%`],
      ['Demurrage Days', `${good.demurrageDays} days`, `${normal.demurrageDays} days`, `${bad.demurrageDays} days`],
      ['Total Customs Payable', formatNgnPdf(good.customs.totalCustomsNgn), formatNgnPdf(normal.customs.totalCustomsNgn), formatNgnPdf(bad.customs.totalCustomsNgn)],
      ['Port, Trucking & Demurrage', formatNgnPdf(good.portTotalNgn), formatNgnPdf(normal.portTotalNgn), formatNgnPdf(bad.portTotalNgn)],
      ['Total Landed Cost', formatNgnPdf(good.totalLandedCostNgn), formatNgnPdf(normal.totalLandedCostNgn), formatNgnPdf(bad.totalLandedCostNgn)],
      ['Landed Cost / Unit', formatNgnPdf(good.costPerUnitNgn), formatNgnPdf(normal.costPerUnitNgn), formatNgnPdf(bad.costPerUnitNgn)],
      ['Expected Total Profit', formatNgnPdf(good.profitNgn), formatNgnPdf(normal.profitNgn), formatNgnPdf(bad.profitNgn)],
      ['Profit Margin (%)', formatPct(good.marginPct), formatPct(normal.marginPct), formatPct(bad.marginPct)],
      [
        'Break-Even Dollar Rate',
        good.breakEvenFxRate !== null ? formatFxPdf(good.breakEvenFxRate, 0) : 'Fully Paid',
        normal.breakEvenFxRate !== null ? formatFxPdf(normal.breakEvenFxRate, 0) : 'Fully Paid',
        bad.breakEvenFxRate !== null ? formatFxPdf(bad.breakEvenFxRate, 0) : 'Fully Paid',
      ],
      [
        'Break-Even Delay Days',
        good.breakEvenDelayDays !== null ? `${good.breakEvenDelayDays} days` : 'N/A',
        normal.breakEvenDelayDays !== null ? `${normal.breakEvenDelayDays} days` : 'N/A',
        bad.breakEvenDelayDays !== null ? `${bad.breakEvenDelayDays} days` : 'N/A',
      ],
    ],
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  y = ((doc as any).lastAutoTable?.finalY ?? y + 200) + 22;

  // Normal Case Customs Breakdown Table
  doc.setTextColor(5, 150, 105);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('2. Nigeria Customs Assessment Breakdown (Normal Case)', margin, y);

  const c = normal.customs;
  const dutyPct = `${(((shipment.tariff?.dutyRate ?? 0) * 100)).toFixed(1)}%`;
  const levyLabel = c.fobLevyType === 'CISS_1' ? 'CISS Levy (1% of FOB)' : 'FCS Levy (4% of FOB)';

  autoTable(doc, {
    startY: y + 8,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontSize: 8.5, fontStyle: 'bold' },
    bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
    head: [['Charge Line', 'Basis / Rate', 'Amount (NGN)']],
    body: [
      ['Assessed CIF Value', `${formatUsd(c.cifUsd)} @ ${formatFxPdf(shipment.customsFxRate, 0)}`, formatNgnPdf(c.cifNgn)],
      ['Import Duty (ID)', `${dutyPct} of CIF`, formatNgnPdf(c.importDutyNgn)],
      ['Surcharge', '7.0% of Import Duty', formatNgnPdf(c.surchargeNgn)],
      [levyLabel, `${(c.fobLevyRate * 100).toFixed(0)}% of FOB (${formatUsd(shipment.fobUsd)})`, formatNgnPdf(c.fobLevyNgn)],
      ['ETLS Levy', '0.5% of CIF', formatNgnPdf(c.etlsNgn)],
      ['Value Added Tax (VAT)', c.isVatExempt ? 'EXEMPT (0%)' : '7.5% of (CIF + Duty + Levies)', formatNgnPdf(c.vatNgn)],
      ['Total Customs Payable', 'Sum of statutory duties & levies', formatNgnPdf(c.totalCustomsNgn)],
    ],
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  y = ((doc as any).lastAutoTable?.finalY ?? y + 170) + 18;

  // Agent Notes & Rate Provenance
  doc.setTextColor(23, 26, 23);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('Rate Provenance & Notes', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(78, 86, 80);
  doc.text(`• Tariff Source: ${calc.provenance.dutySource} (Effective ${calc.provenance.dutyEffectiveDate})`, margin, y + 14);
  doc.text(`• Customs FX Source: ${calc.provenance.cbnSource} (Effective ${calc.provenance.cbnEffectiveDate})`, margin, y + 26);
  doc.text(`• Parallel FX Source: ${calc.provenance.parallelSource} (Effective ${calc.provenance.parallelEffectiveDate})`, margin, y + 38);
  doc.text(`• Port Benchmark: ${calc.provenance.portSource} (Effective ${calc.provenance.portEffectiveDate})`, margin, y + 50);

  if (shipment.agentNotes) {
    const noteLines = doc.splitTextToSize(
      `Agent Note: ${shipment.agentNotes}`,
      pageWidth - margin * 2,
    ) as string[];
    const noteHeight = noteLines.length * 11 + 8;
    if (y + 66 + noteHeight > pageHeight - 76) {
      doc.addPage();
      y = margin;
    } else {
      y += 66;
    }
    doc.text(noteLines, margin, y);
  }

  // Footer Disclaimer Box (exact spec text)
  const footerY = pageHeight - 62;
  doc.setFillColor(254, 243, 220);
  doc.setDrawColor(234, 179, 8);
  doc.roundedRect(margin, footerY, pageWidth - margin * 2, 34, 4, 4, 'FD');
  doc.setTextColor(120, 53, 15);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(QUOTE_DISCLAIMER, pageWidth / 2, footerY + 20, { align: 'center' });

  doc.setTextColor(108, 116, 109);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text('Generated with LandedNG Predictive Import Intelligence', pageWidth / 2, pageHeight - 16, {
    align: 'center',
  });

  const slug = shipment.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  doc.save(`quote-${slug || shipment.id.slice(0, 8)}.pdf`);
}
