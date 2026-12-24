import JSZip from 'jszip';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import {
  destroyPdfProxy,
  extractAllPagesText,
  openPdfJsDocument,
} from './pdfEngine';

export function parsePageRange(input: string, maxPage: number): number[] {
  const clean = input.trim();
  if (!clean) return Array.from({ length: maxPage }, (_, i) => i);
  const result = new Set<number>();
  const parts = clean.split(',');
  for (const raw of parts) {
    const part = raw.trim();
    if (!part) continue;
    if (part.includes('-')) {
      const [aStr, bStr] = part.split('-');
      const a = Math.max(1, parseInt(aStr, 10) || 1);
      const b = Math.min(maxPage, parseInt(bStr, 10) || maxPage);
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) {
        result.add(i - 1);
      }
    } else {
      const n = parseInt(part, 10);
      if (n >= 1 && n <= maxPage) result.add(n - 1);
    }
  }
  return Array.from(result).sort((a, b) => a - b);
}

export async function mergePdfs(
  items: Array<{ data: ArrayBuffer; range?: string }>
): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  for (const item of items) {
    const src = await PDFDocument.load(item.data.slice(0), {
      ignoreEncryption: true,
    });
    const indices = parsePageRange(item.range || '', src.getPageCount());
    if (indices.length === 0) continue;
    const copied = await out.copyPages(src, indices);
    copied.forEach((p) => out.addPage(p));
  }
  out.setCreator('Folio PDF (Offline Local Editor)');
  return out.save();
}

export async function extractPdfPages(
  data: ArrayBuffer,
  indices: number[]
): Promise<Uint8Array> {
  const src = await PDFDocument.load(data.slice(0), { ignoreEncryption: true });
  const valid = indices.filter((i) => i >= 0 && i < src.getPageCount());
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, valid);
  copied.forEach((p) => out.addPage(p));
  return out.save();
}

export async function splitPdfToZip(
  data: ArrayBuffer,
  baseName: string,
  everyN = 1
): Promise<Blob> {
  const src = await PDFDocument.load(data.slice(0), { ignoreEncryption: true });
  const total = src.getPageCount();
  const zip = new JSZip();
  const safeBase = baseName.replace(/\.pdf$/i, '') || 'document';
  const step = Math.max(1, everyN);
  let part = 1;
  for (let start = 0; start < total; start += step) {
    const end = Math.min(total, start + step);
    const out = await PDFDocument.create();
    const idxs = Array.from({ length: end - start }, (_, k) => start + k);
    const copied = await out.copyPages(src, idxs);
    copied.forEach((p) => out.addPage(p));
    const bytes = await out.save();
    zip.file(
      step === 1
        ? `${safeBase}_page_${start + 1}.pdf`
        : `${safeBase}_part_${part}_p${start + 1}-${end}.pdf`,
      bytes
    );
    part++;
  }
  return zip.generateAsync({ type: 'blob' });
}

export interface PageEditPlanItem {
  sourceIndex: number; // -1 means insert blank page
  rotationDelta: number; // degrees multiple of 90
}

export async function applyPageOrganizePlan(
  data: ArrayBuffer,
  plan: PageEditPlanItem[]
): Promise<ArrayBuffer> {
  const src = await PDFDocument.load(data.slice(0), { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const firstPage = src.getPageCount() > 0 ? src.getPage(0) : null;
  const blankDims: [number, number] = firstPage
    ? [firstPage.getWidth(), firstPage.getHeight()]
    : [612, 792];

  for (const step of plan) {
    if (step.sourceIndex === -1) {
      const p = out.addPage(blankDims);
      if (step.rotationDelta) {
        p.setRotation(degrees(((step.rotationDelta % 360) + 360) % 360));
      }
    } else if (step.sourceIndex >= 0 && step.sourceIndex < src.getPageCount()) {
      const [copied] = await out.copyPages(src, [step.sourceIndex]);
      const curr = copied.getRotation().angle || 0;
      const next = (((curr + step.rotationDelta) % 360) + 360) % 360;
      copied.setRotation(degrees(next));
      out.addPage(copied);
    }
  }
  const bytes = await out.save();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export async function imagesToPdf(
  files: Array<{ name: string; dataUrl: string }>,
  options: {
    pageSize: 'auto' | 'a4' | 'letter' | 'legal';
    orientation: 'portrait' | 'landscape';
    marginPt: number;
  }
): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const baseDims: Record<string, [number, number]> = {
    a4: [595.28, 841.89],
    letter: [612, 792],
    legal: [612, 1008],
  };

  for (const file of files) {
    const normalized = await rasterFileToPngOrJpg(file.dataUrl);
    const img = normalized.isPng
      ? await out.embedPng(normalized.bytes)
      : await out.embedJpg(normalized.bytes);
    const iw = img.width;
    const ih = img.height;

    let pw = iw;
    let ph = ih;
    if (options.pageSize !== 'auto') {
      const [w, h] = baseDims[options.pageSize];
      if (options.orientation === 'landscape') {
        pw = Math.max(w, h);
        ph = Math.min(w, h);
      } else {
        pw = Math.min(w, h);
        ph = Math.max(w, h);
      }
    }
    const page = out.addPage([pw, ph]);
    const margin = options.pageSize === 'auto' ? 0 : options.marginPt;
    const maxW = Math.max(20, pw - margin * 2);
    const maxH = Math.max(20, ph - margin * 2);
    const scale = Math.min(maxW / iw, maxH / ih, 1e6);
    const drawW = options.pageSize === 'auto' ? pw : iw * scale;
    const drawH = options.pageSize === 'auto' ? ph : ih * scale;
    page.drawImage(img, {
      x: (pw - drawW) / 2,
      y: (ph - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  }
  return out.save();
}

async function rasterFileToPngOrJpg(
  dataUrl: string
): Promise<{ bytes: Uint8Array; isPng: boolean }> {
  const mime = dataUrl.slice(5, dataUrl.indexOf(';')).toLowerCase();
  if (mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/jpg') {
    const b64 = dataUrl.split(',')[1] || '';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes, isPng: mime === 'image/png' };
  }
  // Convert WebP or other browser-supported format to PNG via canvas
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const outUrl = c.toDataURL('image/png');
      const b64 = outUrl.split(',')[1] || '';
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      resolve({ bytes, isPng: true });
    };
    img.onerror = () => reject(new Error('Could not decode image'));
    img.src = dataUrl;
  });
}

export async function pdfToImages(
  data: ArrayBuffer,
  baseName: string,
  format: 'png' | 'jpeg',
  dpi: 72 | 150 | 300,
  range: string,
  onProgress?: (pct: number) => void
): Promise<{ blob: Blob; fileName: string; count: number }> {
  const pdf = await openPdfJsDocument(data);
  const indices = parsePageRange(range, pdf.numPages);
  const scale = dpi / 72;
  const safeBase = baseName.replace(/\.pdf$/i, '') || 'document';
  const ext = format === 'jpeg' ? 'jpg' : 'png';
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';

  if (indices.length === 1) {
    const page = await pdf.getPage(indices[0] + 1);
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(vp.width));
    canvas.height = Math.max(1, Math.floor(vp.height));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
    const blob = await new Promise<Blob>((res) =>
      canvas.toBlob((b) => res(b!), mime, 0.92)
    );
    await destroyPdfProxy(pdf);
    onProgress?.(100);
    return {
      blob,
      fileName: `${safeBase}_page_${indices[0] + 1}.${ext}`,
      count: 1,
    };
  }

  const zip = new JSZip();
  for (let i = 0; i < indices.length; i++) {
    const pageIdx = indices[i];
    const page = await pdf.getPage(pageIdx + 1);
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(vp.width));
    canvas.height = Math.max(1, Math.floor(vp.height));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
    const blob = await new Promise<Blob>((res) =>
      canvas.toBlob((b) => res(b!), mime, 0.92)
    );
    zip.file(`${safeBase}_page_${String(pageIdx + 1).padStart(3, '0')}.${ext}`, blob);
    onProgress?.(Math.round(((i + 1) / indices.length) * 100));
  }
  await destroyPdfProxy(pdf);
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  return {
    blob: zipBlob,
    fileName: `${safeBase}_${dpi}dpi_${ext}.zip`,
    count: indices.length,
  };
}

export async function pdfToStructuredFormat(
  data: ArrayBuffer,
  title: string,
  format: 'txt' | 'md' | 'html' | 'doc'
): Promise<{ content: string; mime: string; ext: string }> {
  const pages = await extractAllPagesText(data);
  const safeTitle = title.replace(/\.pdf$/i, '') || 'document';

  if (format === 'txt') {
    const content = pages
      .map((p) => `--- Page ${p.pageIndex + 1} ---\n\n${p.text}`)
      .join('\n\n\n');
    return { content, mime: 'text/plain;charset=utf-8', ext: 'txt' };
  }

  if (format === 'md') {
    const content =
      `# ${safeTitle}\n\n` +
      pages
        .map((p) => `## Page ${p.pageIndex + 1}\n\n${p.lines.join('\n\n')}`)
        .join('\n\n---\n\n');
    return { content, mime: 'text/markdown;charset=utf-8', ext: 'md' };
  }

  const escapeHtml = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const body = pages
    .map(
      (p) =>
        `<section style="margin-bottom:28px;page-break-after:always;">` +
        `<h2 style="font-size:13pt;color:#444;border-bottom:1px solid #ddd;padding-bottom:4px;">Page ${p.pageIndex + 1}</h2>` +
        p.lines.map((l) => `<p style="margin:6px 0;line-height:1.5;">${escapeHtml(l)}</p>`).join('') +
        `</section>`
    )
    .join('\n');

  if (format === 'html') {
    const content = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(safeTitle)}</title><style>body{font-family:Arial,sans-serif;max-width:800px;margin:32px auto;padding:0 24px;color:#18191C;}</style></head><body><h1>${escapeHtml(safeTitle)}</h1>${body}</body></html>`;
    return { content, mime: 'text/html;charset=utf-8', ext: 'html' };
  }

  // Word-compatible .doc (opens cleanly in MS Word, LibreOffice, Google Docs)
  const docContent =
    `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">` +
    `<head><meta charset="utf-8"><title>${escapeHtml(safeTitle)}</title></head>` +
    `<body style="font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#18191C;"><h1>${escapeHtml(safeTitle)}</h1>${body}</body></html>`;
  return { content: docContent, mime: 'application/msword', ext: 'doc' };
}

export async function textToPdf(
  title: string,
  text: string,
  options: { fontSize: number; pageSize: 'letter' | 'a4' }
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const [W, H] = options.pageSize === 'a4' ? [595.28, 841.89] : [612, 792];
  const margin = 56;
  const maxW = W - margin * 2;
  const fs = options.fontSize || 11;
  const lh = fs * 1.48;

  const sanitize = (s: string) =>
    s
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/\u2026/g, '...')
      .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '?');

  let page = doc.addPage([W, H]);
  let y = H - margin;

  if (title.trim()) {
    page.drawText(sanitize(title.trim()), {
      x: margin,
      y: y - 14,
      size: 18,
      font: bold,
      color: rgb(0.11, 0.12, 0.14),
    });
    y -= 36;
    page.drawLine({
      start: { x: margin, y: y + 8 },
      end: { x: W - margin, y: y + 8 },
      thickness: 0.75,
      color: rgb(0.84, 0.86, 0.89),
    });
    y -= 8;
  }

  const paragraphs = sanitize(text).split(/\r?\n/);
  for (const raw of paragraphs) {
    const isHeading = raw.startsWith('# ');
    const isSub = raw.startsWith('## ');
    const activeFont = isHeading || isSub ? bold : font;
    const activeSize = isHeading ? fs + 5 : isSub ? fs + 2.5 : fs;
    const content = isHeading ? raw.slice(2) : isSub ? raw.slice(3) : raw;

    if (!content.trim()) {
      y -= lh * 0.75;
      if (y < margin) {
        page = doc.addPage([W, H]);
        y = H - margin;
      }
      continue;
    }

    const words = content.split(/\s+/);
    let line = '';
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (activeFont.widthOfTextAtSize(next, activeSize) > maxW && line) {
        if (y < margin + activeSize) {
          page = doc.addPage([W, H]);
          y = H - margin;
        }
        page.drawText(line, {
          x: margin,
          y,
          size: activeSize,
          font: activeFont,
          color: rgb(0.11, 0.12, 0.14),
        });
        y -= isHeading || isSub ? activeSize * 1.4 : lh;
        line = word;
      } else {
        line = next;
      }
    }
    if (line) {
      if (y < margin + activeSize) {
        page = doc.addPage([W, H]);
        y = H - margin;
      }
      page.drawText(line, {
        x: margin,
        y,
        size: activeSize,
        font: activeFont,
        color: rgb(0.11, 0.12, 0.14),
      });
      y -= isHeading || isSub ? activeSize * 1.55 : lh;
    }
  }

  doc.setTitle(title || 'Converted Document');
  return doc.save();
}
