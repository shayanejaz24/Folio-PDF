import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export async function createBlankPdf(
  pageSize: 'letter' | 'a4' | 'legal' = 'letter',
  pages = 1
): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create();
  const dims: [number, number] =
    pageSize === 'a4'
      ? [595.28, 841.89]
      : pageSize === 'legal'
        ? [612, 1008]
        : [612, 792];
  for (let i = 0; i < Math.max(1, pages); i++) {
    doc.addPage(dims);
  }
  doc.setTitle('Untitled Document');
  doc.setCreator('Folio PDF (Offline Local Editor)');
  const bytes = await doc.save();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export async function createSampleAgreementPdf(): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create();
  const font = await fontSafe(doc, StandardFonts.Helvetica);
  const fontBold = await fontSafe(doc, StandardFonts.HelveticaBold);
  const fontItalic = await fontSafe(doc, StandardFonts.HelveticaOblique);

  doc.setTitle('Master Services Agreement — Northstar Studio');
  doc.setAuthor('Folio PDF Sample');
  doc.setCreator('Folio PDF (Offline Local Editor)');

  const ink = rgb(0.11, 0.12, 0.14);
  const muted = rgb(0.38, 0.41, 0.46);
  const accent = rgb(0.78, 0.2, 0.16);
  const line = rgb(0.84, 0.86, 0.89);
  const surface = rgb(0.96, 0.97, 0.98);

  const W = 612;
  const H = 792;
  const margin = 54;

  const drawHeader = (page: ReturnType<PDFDocument['addPage']>, num: number, total: number) => {
    page.drawRectangle({ x: 0, y: H - 6, width: W, height: 6, color: accent });
    page.drawText('MASTER SERVICES AGREEMENT', {
      x: margin,
      y: H - 38,
      size: 8.5,
      font: fontBold,
      color: muted,
    });
    page.drawText(`Page ${num} of ${total}`, {
      x: W - margin - 52,
      y: H - 38,
      size: 8.5,
      font,
      color: muted,
    });
    page.drawLine({
      start: { x: margin, y: H - 46 },
      end: { x: W - margin, y: H - 46 },
      thickness: 0.75,
      color: line,
    });

    page.drawLine({
      start: { x: margin, y: 48 },
      end: { x: W - margin, y: 48 },
      thickness: 0.75,
      color: line,
    });
    page.drawText('Ref: NS-2026-MSA-014  |  Local Sample Document for Offline Editing & Signing', {
      x: margin,
      y: 34,
      size: 8,
      font,
      color: muted,
    });
  };

  // PAGE 1
  const p1 = doc.addPage([W, H]);
  drawHeader(p1, 1, 3);

  p1.drawText('Service Agreement', {
    x: margin,
    y: H - 94,
    size: 26,
    font: fontBold,
    color: ink,
  });
  p1.drawText('& Statement of Work', {
    x: margin,
    y: H - 122,
    size: 26,
    font: fontBold,
    color: accent,
  });

  p1.drawText(
    'This Master Services Agreement ("Agreement") is entered into effective January 15, 2027, by and between:',
    { x: margin, y: H - 158, size: 10.5, font, color: ink }
  );

  // Two party boxes
  const boxY = H - 246;
  const boxW = (W - margin * 2 - 18) / 2;
  p1.drawRectangle({ x: margin, y: boxY, width: boxW, height: 74, color: surface, borderColor: line, borderWidth: 0.8 });
  p1.drawText('PROVIDER', { x: margin + 12, y: boxY + 54, size: 8, font: fontBold, color: accent });
  p1.drawText('Northstar Design Systems LLC', { x: margin + 12, y: boxY + 37, size: 11, font: fontBold, color: ink });
  p1.drawText('420 Pine Street, Suite 600', { x: margin + 12, y: boxY + 23, size: 9, font, color: muted });
  p1.drawText('Seattle, WA 98101', { x: margin + 12, y: boxY + 11, size: 9, font, color: muted });

  const box2X = margin + boxW + 18;
  p1.drawRectangle({ x: box2X, y: boxY, width: boxW, height: 74, color: surface, borderColor: line, borderWidth: 0.8 });
  p1.drawText('CLIENT', { x: box2X + 12, y: boxY + 54, size: 8, font: fontBold, color: accent });
  p1.drawText('Redwood Meridian Logistics', { x: box2X + 12, y: boxY + 37, size: 11, font: fontBold, color: ink });
  p1.drawText('1180 Harbor Blvd, Floor 4', { x: box2X + 12, y: boxY + 23, size: 9, font, color: muted });
  p1.drawText('Portland, OR 97209', { x: box2X + 12, y: boxY + 11, size: 9, font, color: muted });

  const sections = [
    {
      title: '1. Scope of Engagement',
      body:
        'Provider agrees to deliver user experience architecture, cross-platform interface specifications, design system tokens, and offline workflow testing for Client\'s field dispatch application. Specific deliverables, milestone dates, and acceptance criteria are summarized in Schedule A on page two of this Agreement.',
    },
    {
      title: '2. Confidentiality & Local Data Privacy',
      body:
        'Each party acknowledges that confidential materials, technical specifications, pricing schedules, and draft contracts disclosed during this engagement shall remain strictly private. Neither party shall upload proprietary files to unauthorized third-party services without prior written consent from the disclosing party.',
    },
    {
      title: '3. Compensation & Payment Schedule',
      body:
        'Client shall pay Provider a fixed project fee of USD $28,500.00 invoiced across three equal milestones upon written acceptance of deliverables. Approved expenses shall be reimbursed at actual cost with itemized receipts attached. Undisputed invoices are payable net thirty (30) days from invoice date.',
    },
    {
      title: '4. Intellectual Property Rights',
      body:
        'Upon receipt of final payment for each milestone, all custom deliverables created exclusively for Client under Schedule A shall become the sole property of Client. Provider retains ownership of pre-existing utility scripts, internal tooling, and generalized know-how incorporated by reference.',
    },
  ];

  let y = boxY - 34;
  for (const s of sections) {
    p1.drawText(s.title, { x: margin, y, size: 12, font: fontBold, color: ink });
    y -= 17;
    y = drawWrapped(p1, s.body, margin, y, W - margin * 2, 10, 14.5, font, ink);
    y -= 16;
  }

  p1.drawRectangle({ x: margin, y: 74, width: W - margin * 2, height: 52, color: surface, borderColor: line, borderWidth: 0.75 });
  p1.drawText('Quick Start Tip', { x: margin + 12, y: 108, size: 9.5, font: fontBold, color: accent });
  p1.drawText(
    'Try highlighting Section 2, redacting the fee in Section 3, adding a sticky note, or signing on Page 3.',
    { x: margin + 12, y: 92, size: 9, font, color: ink }
  );
  p1.drawText(
    'Every edit and signature stays 100% offline inside your browser.',
    { x: margin + 12, y: 81, size: 8.5, font: fontItalic, color: muted }
  );

  // PAGE 2
  const p2 = doc.addPage([W, H]);
  drawHeader(p2, 2, 3);

  p2.drawText('Schedule A: Deliverables & Fee Summary', {
    x: margin,
    y: H - 84,
    size: 16,
    font: fontBold,
    color: ink,
  });
  p2.drawText('Milestone breakdown effective under Master Services Agreement NS-2026-MSA-014.', {
    x: margin,
    y: H - 103,
    size: 9.5,
    font,
    color: muted,
  });

  const rows = [
    ['M1', 'Discovery, Field Workflow Audit & Architecture', 'Feb 05, 2027', '$9,500.00'],
    ['M2', 'Design System, Dark Mode & Interactive Prototype', 'Mar 12, 2027', '$9,500.00'],
    ['M3', 'Cross-Platform QA, Handoff & Final Documentation', 'Apr 16, 2027', '$9,500.00'],
  ];

  const tTop = H - 132;
  p2.drawRectangle({ x: margin, y: tTop - 26, width: W - margin * 2, height: 26, color: ink });
  p2.drawText('ID', { x: margin + 10, y: tTop - 17, size: 8.5, font: fontBold, color: rgb(1, 1, 1) });
  p2.drawText('Deliverable Description', { x: margin + 52, y: tTop - 17, size: 8.5, font: fontBold, color: rgb(1, 1, 1) });
  p2.drawText('Target Date', { x: W - margin - 165, y: tTop - 17, size: 8.5, font: fontBold, color: rgb(1, 1, 1) });
  p2.drawText('Fee (USD)', { x: W - margin - 72, y: tTop - 17, size: 8.5, font: fontBold, color: rgb(1, 1, 1) });

  let ry = tTop - 26;
  rows.forEach((r, idx) => {
    const rowH = 32;
    ry -= rowH;
    p2.drawRectangle({
      x: margin,
      y: ry,
      width: W - margin * 2,
      height: rowH,
      color: idx % 2 === 1 ? surface : rgb(1, 1, 1),
      borderColor: line,
      borderWidth: 0.5,
    });
    p2.drawText(r[0], { x: margin + 10, y: ry + 11, size: 9.5, font: fontBold, color: accent });
    p2.drawText(r[1], { x: margin + 52, y: ry + 11, size: 9.5, font, color: ink });
    p2.drawText(r[2], { x: W - margin - 165, y: ry + 11, size: 9, font, color: muted });
    p2.drawText(r[3], { x: W - margin - 72, y: ry + 11, size: 9.5, font: fontBold, color: ink });
  });

  ry -= 34;
  p2.drawRectangle({ x: margin, y: ry, width: W - margin * 2, height: 34, color: surface, borderColor: line, borderWidth: 0.8 });
  p2.drawText('Total Agreement Value', { x: margin + 52, y: ry + 12, size: 10, font: fontBold, color: ink });
  p2.drawText('$28,500.00', { x: W - margin - 78, y: ry + 12, size: 10.5, font: fontBold, color: accent });

  let y2 = ry - 44;
  p2.drawText('5. Change Control & Review Checklist', { x: margin, y: y2, size: 12, font: fontBold, color: ink });
  y2 -= 18;
  y2 = drawWrapped(
    p2,
    'Any material adjustment to deliverables or delivery timeline shall be requested in writing via a mutually executed Change Order. Mark the applicable approval options below using the Fill & Sign checkmark tool:',
    margin,
    y2,
    W - margin * 2,
    10,
    14.5,
    font,
    ink
  );
  y2 -= 20;

  const checks = [
    'Client approves Milestone 1 discovery & field interviews schedule',
    'Include dark mode specification & keyboard shortcut parity matrix',
    'Deliver exported assets in offline-ready PDF & SVG formats',
    'Authorize electronic signing certificate appended to executed copy',
  ];
  for (const label of checks) {
    p2.drawRectangle({
      x: margin,
      y: y2 - 2,
      width: 13,
      height: 13,
      color: rgb(1, 1, 1),
      borderColor: muted,
      borderWidth: 1,
    });
    p2.drawText(label, { x: margin + 22, y: y2 + 1, size: 9.5, font, color: ink });
    y2 -= 26;
  }

  y2 -= 22;
  p2.drawText('6. Confidential Notes (Redaction Test Area)', { x: margin, y: y2, size: 12, font: fontBold, color: ink });
  y2 -= 18;
  y2 = drawWrapped(
    p2,
    'Internal Account Code: RM-9921-ALPHA   |   Direct Billing Contact: finance@redwood-example.local   |   Sandbox Token: DO-NOT-DISTRIBUTE-4815',
    margin,
    y2,
    W - margin * 2,
    9.5,
    14,
    font,
    muted
  );

  // PAGE 3 - EXECUTION & SIGNATURES
  const p3 = doc.addPage([W, H]);
  drawHeader(p3, 3, 3);

  p3.drawText('Execution & Signatures', {
    x: margin,
    y: H - 84,
    size: 18,
    font: fontBold,
    color: ink,
  });
  p3.drawText(
    'IN WITNESS WHEREOF, the authorized representatives of the parties have executed this Agreement as of the date written below.',
    { x: margin, y: H - 108, size: 9.5, font, color: muted }
  );

  const drawSigBlock = (
    topY: number,
    heading: string,
    org: string
  ) => {
    p3.drawRectangle({
      x: margin,
      y: topY - 190,
      width: W - margin * 2,
      height: 190,
      color: surface,
      borderColor: line,
      borderWidth: 0.85,
    });
    p3.drawText(heading, { x: margin + 18, y: topY - 24, size: 8.5, font: fontBold, color: accent });
    p3.drawText(org, { x: margin + 18, y: topY - 40, size: 12, font: fontBold, color: ink });

    // Signature line
    p3.drawLine({
      start: { x: margin + 18, y: topY - 118 },
      end: { x: margin + 318, y: topY - 118 },
      thickness: 1,
      color: ink,
    });
    p3.drawText('Signature', { x: margin + 18, y: topY - 131, size: 8, font, color: muted });

    // Date line
    p3.drawLine({
      start: { x: margin + 340, y: topY - 118 },
      end: { x: W - margin - 18, y: topY - 118 },
      thickness: 1,
      color: ink,
    });
    p3.drawText('Date', { x: margin + 340, y: topY - 131, size: 8, font, color: muted });

    // Printed name & title
    p3.drawLine({
      start: { x: margin + 18, y: topY - 166 },
      end: { x: margin + 258, y: topY - 166 },
      thickness: 0.75,
      color: muted,
    });
    p3.drawText('Printed Name', { x: margin + 18, y: topY - 178, size: 8, font, color: muted });

    p3.drawLine({
      start: { x: margin + 280, y: topY - 166 },
      end: { x: W - margin - 18, y: topY - 166 },
      thickness: 0.75,
      color: muted,
    });
    p3.drawText('Title / Role', { x: margin + 280, y: topY - 178, size: 8, font, color: muted });
  };

  drawSigBlock(H - 136, 'FOR PROVIDER', 'Northstar Design Systems LLC');
  drawSigBlock(H - 356, 'FOR CLIENT', 'Redwood Meridian Logistics');

  p3.drawText(
    'This document was generated locally by Folio PDF for offline editing, signing, redaction, and format conversion.',
    { x: margin, y: 120, size: 8.5, font: fontItalic, color: muted }
  );

  const bytes = await doc.save();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function fontSafe(doc: PDFDocument, name: StandardFonts) {
  return doc.embedFont(name);
}

function drawWrapped(
  page: ReturnType<PDFDocument['addPage']>,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  fontSize: number,
  lineHeight: number,
  font: Awaited<ReturnType<PDFDocument['embedFont']>>,
  color: ReturnType<typeof rgb>
): number {
  const words = text.split(/\s+/);
  let line = '';
  let currY = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(test, fontSize) > maxWidth && line) {
      page.drawText(line, { x, y: currY, size: fontSize, font, color });
      line = word;
      currY -= lineHeight;
    } else {
      line = test;
    }
  }
  if (line) {
    page.drawText(line, { x, y: currY, size: fontSize, font, color });
    currY -= lineHeight;
  }
  return currY;
}
