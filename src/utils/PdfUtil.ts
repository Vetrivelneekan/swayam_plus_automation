import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Generates a small, valid synthetic PDF file (<2 KB) labeled as a PREPROD AUTOMATION TEST SAMPLE.
 * Used for Learner Resume, Partner Due Diligence, MOU, and Employer EOI uploads — zero real personal docs.
 */
export function createSyntheticPdf(filename: string, label: string): string {
  const outDir = path.join(os.tmpdir(), 'swayam-pw-pdfs');
  fs.mkdirSync(outDir, { recursive: true });
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const fullPath = path.join(outDir, safeName.endsWith('.pdf') ? safeName : `${safeName}.pdf`);

  const safeLabel = label.replace(/[()\\]/g, ' ').slice(0, 90);
  const stream = `BT /F1 12 Tf 40 740 Td (PREPROD AUTOMATION TEST SAMPLE - ${safeLabel}) Tj ET`;

  const objects: string[] = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 612 792] /Contents 5 0 R >> endobj',
    '4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    `5 0 obj << /Length ${Buffer.byteLength(stream, 'utf8')} >> stream\n${stream}\nendstream endobj`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += `${obj}\n`;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

  fs.writeFileSync(fullPath, pdf, 'utf8');
  return fullPath;
}
