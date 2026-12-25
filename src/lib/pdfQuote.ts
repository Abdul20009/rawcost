import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { quote } from './quote.ts';

export function buildPdf(q: ReturnType<typeof quote>, logo: string) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const green: [number, number, number] = [5, 100, 77];
  const safe = (s: string) =>
    s
      .replaceAll('₦', 'NGN ')
      .replace(/[–—]/g, '-')
      .replace(/[^\x20-\x7e\xa0-\xff\n]/g, '?');
  if (safe(q.text).includes('?') && /[^\x20-\x7e\xa0-\xff\n₦–—]/.test(q.text))
    throw Error('Use Latin characters for the PDF, or share the full text instead.');
  const tables = [
    { head: ['Product', 'Qty', 'Per item', 'Landed'], body: q.products },
    { head: ['Expense', 'Estimate'], body: q.costs },
    { head: ['Quote details & assumptions'], body: q.notes.map((n) => [n]) },
  ];
  let y = 95;
  for (const table of tables) {
    autoTable(doc, {
      startY: y,
      margin: { top: 95, bottom: 60, left: 36, right: 36 },
      theme: 'striped',
      head: [table.head],
      body: table.body.map((row) => row.map(safe)),
      headStyles: { fillColor: green },
      styles: { fontSize: 10, cellPadding: 7, overflow: 'linebreak' },
      rowPageBreak: 'avoid',
    });
    y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 16;
  }
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFillColor(...green);
    doc.rect(0, 0, 596, 74, 'F');
    if (logo) doc.addImage(logo, 'PNG', 36, 14, 46, 46);
    doc.setFontSize(18);
    doc.setTextColor(255);
    doc.text(q.heading, logo ? 96 : 36, 44);
    doc.setFontSize(9);
    doc.setTextColor(...green);
    doc.text('RawCost   /   Planning estimate only   /   ' + i + ' of ' + pages, 36, 816);
  }
  return doc;
}
