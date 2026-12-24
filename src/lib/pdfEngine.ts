import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  PDFDocument,
  StandardFonts,
  degrees,
  rgb,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import type {
  Annotation,
  BookmarkItem,
  ExportOptions,
  SigningAuditEntry,
} from '../types';
import { sha256Hex } from './storage';

// Configure bundled offline PDF.js worker — zero CDN requests
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface LoadedPageMeta {
  pageIndex: number;
  widthPt: number;
  heightPt: number;
  rotation: number;
}

export interface SearchHit {
  pageIndex: number;
  snippet: string;
  matchIndex: number;
}

export async function destroyPdfProxy(
  pdf: pdfjsLib.PDFDocumentProxy | null | undefined
): Promise<void> {
  if (!pdf) return;
  try {
    await pdf.cleanup();
    const maybeDestroy = (pdf as unknown as { destroy?: () => Promise<void> })
      .destroy;
    if (typeof maybeDestroy === 'function') {
      await maybeDestroy.call(pdf);
    }
  } catch {
    // ignore cleanup errors on already-disposed proxy
  }
}

export async function openPdfJsDocument(data: ArrayBuffer) {
  const copy = data.slice(0);
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(copy),
    useSystemFonts: true,
  });
  return loadingTask.promise;
}

export async function getPdfMetadata(data: ArrayBuffer): Promise<{
  pageCount: number;
  pages: LoadedPageMeta[];
  outline: BookmarkItem[];
  title?: string;
  author?: string;
}> {
  const pdf = await openPdfJsDocument(data);
  const pages: LoadedPageMeta[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const p = await pdf.getPage(i);
    const vp = p.getViewport({ scale: 1 });
    pages.push({
      pageIndex: i - 1,
      widthPt: vp.width,
      heightPt: vp.height,
      rotation: p.rotate || 0,
    });
  }

  let outline: BookmarkItem[] = [];
  try {
    const rawOutline = await pdf.getOutline();
    if (rawOutline && rawOutline.length) {
      const flattened: BookmarkItem[] = [];
      for (const item of rawOutline) {
        let pageIndex = 0;
        if (item.dest) {
          try {
            const dest =
              typeof item.dest === 'string'
                ? await pdf.getDestination(item.dest)
                : item.dest;
            if (Array.isArray(dest) && dest[0]) {
              pageIndex = await pdf.getPageIndex(dest[0] as never);
            }
          } catch {
            pageIndex = 0;
          }
        }
        flattened.push({
          id: `outline-${flattened.length}-${pageIndex}`,
          title: item.title || `Page ${pageIndex + 1}`,
          pageIndex,
          createdAt: Date.now(),
        });
      }
      outline = flattened;
    }
  } catch {
    outline = [];
  }

  let title: string | undefined;
  let author: string | undefined;
  try {
    const info = await pdf.getMetadata();
    const d = info?.info as Record<string, unknown> | undefined;
    if (typeof d?.Title === 'string' && d.Title.trim()) title = d.Title.trim();
    if (typeof d?.Author === 'string' && d.Author.trim())
      author = d.Author.trim();
  } catch {
    // ignore
  }

  const pageCount = pdf.numPages;
  await destroyPdfProxy(pdf);
  return { pageCount, pages, outline, title, author };
}

export async function renderPageThumbnail(
  pdf: pdfjsLib.PDFDocumentProxy,
  pageIndex: number,
  targetWidth = 210
): Promise<string> {
  const page = await pdf.getPage(pageIndex + 1);
  const vp1 = page.getViewport({ scale: 1 });
  const scale = targetWidth / vp1.width;
  const vp = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(vp.width));
  canvas.height = Math.max(1, Math.floor(vp.height));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
  return canvas.toDataURL('image/jpeg', 0.8);
}

export async function generateFirstPageThumbnail(
  data: ArrayBuffer
): Promise<{ thumbnail: string; pageCount: number }> {
  const pdf = await openPdfJsDocument(data);
  const thumbnail = await renderPageThumbnail(pdf, 0, 260);
  const pageCount = pdf.numPages;
  await destroyPdfProxy(pdf);
  return { thumbnail, pageCount };
}

export async function extractAllPagesText(
  data: ArrayBuffer
): Promise<Array<{ pageIndex: number; text: string; lines: string[] }>> {
  const pdf = await openPdfJsDocument(data);
  const result: Array<{ pageIndex: number; text: string; lines: string[] }> = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const lines: string[] = [];
    let currentLine = '';
    let lastY: number | null = null;
    for (const item of content.items) {
      if (!('str' in item)) continue;
      const y = Array.isArray(item.transform) ? item.transform[5] : 0;
      if (lastY !== null && Math.abs(y - lastY) > 5) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = item.str;
      } else {
        currentLine += currentLine && !currentLine.endsWith(' ') && !item.str.startsWith(' ')
          ? ' ' + item.str
          : item.str;
      }
      if (item.hasEOL) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = '';
        lastY = null;
      } else {
        lastY = y;
      }
    }
    if (currentLine.trim()) lines.push(currentLine.trim());
    result.push({
      pageIndex: i - 1,
      text: lines.join('\n'),
      lines,
    });
  }
  await destroyPdfProxy(pdf);
  return result;
}

export async function searchPdfText(
  data: ArrayBuffer,
  query: string
): Promise<SearchHit[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const pages = await extractAllPagesText(data);
  const hits: SearchHit[] = [];
  for (const page of pages) {
    const lower = page.text.toLowerCase();
    let start = 0;
    let count = 0;
    while (count < 25) {
      const idx = lower.indexOf(q, start);
      if (idx === -1) break;
      const snipStart = Math.max(0, idx - 32);
      const snipEnd = Math.min(page.text.length, idx + q.length + 40);
      const snippet = page.text
        .slice(snipStart, snipEnd)
        .replace(/\s+/g, ' ')
        .trim();
      hits.push({
        pageIndex: page.pageIndex,
        snippet: (snipStart > 0 ? '…' : '') + snippet + (snipEnd < page.text.length ? '…' : ''),
        matchIndex: count,
      });
      start = idx + q.length;
      count++;
    }
  }
  return hits;
}

function hexToRgb(hex: string) {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) / 255;
    const g = parseInt(clean[1] + clean[1], 16) / 255;
    const b = parseInt(clean[2] + clean[2], 16) / 255;
    return rgb(r || 0, g || 0, b || 0);
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    return rgb(isNaN(r) ? 0 : r, isNaN(g) ? 0 : g, isNaN(b) ? 0 : b);
  }
  return rgb(0.1, 0.1, 0.12);
}

function dataUrlToBytes(dataUrl: string): { bytes: Uint8Array; isPng: boolean } {
  const [meta, b64] = dataUrl.split(',');
  const isPng = /image\/png/i.test(meta || '');
  const bin = atob(b64 || '');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return { bytes, isPng };
}

function sanitizePdfText(text: string): string {
  // Replace characters outside WinAnsi range so StandardFonts never throw
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '*')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '?');
}

async function pickFont(
  pdfDoc: PDFDocument,
  family: 'helvetica' | 'times' | 'courier',
  bold?: boolean,
  italic?: boolean,
  cache?: Record<string, PDFFont>
): Promise<PDFFont> {
  let key: StandardFonts = StandardFonts.Helvetica;
  if (family === 'helvetica') {
    key =
      bold && italic
        ? StandardFonts.HelveticaBoldOblique
        : bold
          ? StandardFonts.HelveticaBold
          : italic
            ? StandardFonts.HelveticaOblique
            : StandardFonts.Helvetica;
  } else if (family === 'times') {
    key =
      bold && italic
        ? StandardFonts.TimesRomanBoldItalic
        : bold
          ? StandardFonts.TimesRomanBold
          : italic
            ? StandardFonts.TimesRomanItalic
            : StandardFonts.TimesRoman;
  } else {
    key =
      bold && italic
        ? StandardFonts.CourierBoldOblique
        : bold
          ? StandardFonts.CourierBold
          : italic
            ? StandardFonts.CourierOblique
            : StandardFonts.Courier;
  }
  if (cache && cache[key]) return cache[key];
  const embedded = await pdfDoc.embedFont(key);
  if (cache) cache[key] = embedded;
  return embedded;
}

function wrapTextLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const safe = sanitizePdfText(text);
  const paragraphs = safe.split(/\r?\n/);
  const lines: string[] = [];
  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let curr = '';
    for (const word of words) {
      const candidate = curr ? `${curr} ${word}` : word;
      if (maxWidth > 12 && font.widthOfTextAtSize(candidate, fontSize) > maxWidth && curr) {
        lines.push(curr);
        curr = word;
      } else {
        curr = candidate;
      }
    }
    if (curr) lines.push(curr);
  }
  return lines;
}

export async function exportAnnotatedPdf(
  sourceData: ArrayBuffer,
  annotations: Annotation[],
  options: ExportOptions,
  auditLog: SigningAuditEntry[] = [],
  documentTitle = 'Document.pdf'
): Promise<Uint8Array> {
  const hasRedactions = annotations.some((a) => a.type === 'redact');
  const shouldRasterize =
    options.mode === 'compact' || options.mode === 'flattened' || hasRedactions;

  // For true permanent redaction OR compact/flattened export, rasterize pages
  // through PDF.js + canvas with redaction boxes physically burned over pixels.
  if (shouldRasterize) {
    const outDoc = await PDFDocument.create();
    const pdfJs = await openPdfJsDocument(sourceData);
    const scale = options.mode === 'compact' ? 1.5 : 2.0;
    const quality =
      options.mode === 'compact' ? options.compactQuality : 0.92;
    const fontCache: Record<string, PDFFont> = {};

    for (let i = 0; i < pdfJs.numPages; i++) {
      const p = await pdfJs.getPage(i + 1);
      const vp1 = p.getViewport({ scale: 1 });
      const vp = p.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(vp.width));
      canvas.height = Math.max(1, Math.floor(vp.height));
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await p.render({ canvasContext: ctx, viewport: vp, canvas }).promise;

      // Burn redactions permanently into raster pixels so underlying content is destroyed
      const pageRedactions = annotations.filter(
        (a) => a.pageIndex === i && a.type === 'redact'
      );
      for (const red of pageRedactions) {
        const rx = red.x * canvas.width;
        const ry = red.y * canvas.height;
        const rw = red.width * canvas.width;
        const rh = red.height * canvas.height;
        ctx.fillStyle = '#000000';
        ctx.fillRect(rx, ry, rw, rh);
      }

      const jpgDataUrl = canvas.toDataURL('image/jpeg', quality);
      const { bytes } = dataUrlToBytes(jpgDataUrl);
      const img = await outDoc.embedJpg(bytes);
      const page = outDoc.addPage([vp1.width, vp1.height]);
      page.drawImage(img, {
        x: 0,
        y: 0,
        width: vp1.width,
        height: vp1.height,
      });

      const pageAnns = annotations.filter(
        (a) => a.pageIndex === i && a.type !== 'redact'
      );
      await drawAnnotationsOnPage(outDoc, page, pageAnns, fontCache, false);
    }

    await destroyPdfProxy(pdfJs);
    await applyOverlaysAndAudit(outDoc, sourceData, options, auditLog, documentTitle);
    return outDoc.save();
  }

  // Standard editable vector + AcroForm export
  const pdfDoc = await PDFDocument.load(sourceData.slice(0), {
    ignoreEncryption: true,
  });
  const fontCache: Record<string, PDFFont> = {};
  const pages = pdfDoc.getPages();

  for (let i = 0; i < pages.length; i++) {
    const pageAnns = annotations.filter((a) => a.pageIndex === i);
    if (pageAnns.length > 0) {
      await drawAnnotationsOnPage(pdfDoc, pages[i], pageAnns, fontCache, true);
    }
  }

  await applyOverlaysAndAudit(pdfDoc, sourceData, options, auditLog, documentTitle);
  return pdfDoc.save();
}

async function drawAnnotationsOnPage(
  pdfDoc: PDFDocument,
  page: PDFPage,
  pageAnns: Annotation[],
  fontCache: Record<string, PDFFont>,
  useAcroForms: boolean
) {
  const { width: pw, height: ph } = page.getSize();
  const form = useAcroForms ? pdfDoc.getForm() : null;

  for (const ann of pageAnns) {
    const ax = ann.x * pw;
    const ayTop = ann.y * ph;
    const aw = ann.width * pw;
    const ah = ann.height * ph;
    const ay = ph - ayTop - ah;
    const opacity = Math.max(0.05, Math.min(1, ann.opacity ?? 1));

    if (ann.type === 'whiteout') {
      page.drawRectangle({
        x: ax,
        y: ay,
        width: aw,
        height: ah,
        color: hexToRgb(ann.color || '#FFFFFF'),
        opacity,
      });
    } else if (ann.type === 'highlight') {
      page.drawRectangle({
        x: ax,
        y: ay,
        width: aw,
        height: ah,
        color: hexToRgb(ann.color || '#FACC15'),
        opacity: Math.min(opacity, 0.42),
      });
    } else if (ann.type === 'redact') {
      page.drawRectangle({
        x: ax,
        y: ay,
        width: aw,
        height: ah,
        color: rgb(0, 0, 0),
        opacity: 1,
      });
      if (ann.label) {
        const font = await pickFont(pdfDoc, 'courier', true, false, fontCache);
        const fs = Math.max(6, Math.min(10, ah * 0.45));
        page.drawText(sanitizePdfText(ann.label), {
          x: ax + 4,
          y: ay + ah / 2 - fs / 3,
          size: fs,
          font,
          color: rgb(1, 1, 1),
        });
      }
    } else if (ann.type === 'rect') {
      page.drawRectangle({
        x: ax,
        y: ay,
        width: aw,
        height: ah,
        color: ann.filled ? hexToRgb(ann.color) : undefined,
        borderColor: hexToRgb(ann.strokeColor || ann.color),
        borderWidth: ann.strokeWidth ?? 1.5,
        opacity: ann.filled ? opacity * 0.2 : 0,
        borderOpacity: opacity,
      });
    } else if (ann.type === 'circle') {
      page.drawEllipse({
        x: ax + aw / 2,
        y: ay + ah / 2,
        xScale: Math.max(1, aw / 2),
        yScale: Math.max(1, ah / 2),
        color: ann.filled ? hexToRgb(ann.color) : undefined,
        borderColor: hexToRgb(ann.strokeColor || ann.color),
        borderWidth: ann.strokeWidth ?? 1.5,
        opacity: ann.filled ? opacity * 0.2 : 0,
        borderOpacity: opacity,
      });
    } else if (ann.type === 'line' || ann.type === 'arrow') {
      const sx = ann.x * pw;
      const sy = ph - ann.y * ph;
      const ex = ann.x2 * pw;
      const ey = ph - ann.y2 * ph;
      const col = hexToRgb(ann.color);
      const sw = ann.strokeWidth || 2;
      page.drawLine({
        start: { x: sx, y: sy },
        end: { x: ex, y: ey },
        thickness: sw,
        color: col,
        opacity,
      });
      if (ann.type === 'arrow') {
        const angle = Math.atan2(ey - sy, ex - sx);
        const headLen = Math.max(9, sw * 4);
        const leftX = ex - headLen * Math.cos(angle - Math.PI / 6);
        const leftY = ey - headLen * Math.sin(angle - Math.PI / 6);
        const rightX = ex - headLen * Math.cos(angle + Math.PI / 6);
        const rightY = ey - headLen * Math.sin(angle + Math.PI / 6);
        page.drawLine({ start: { x: ex, y: ey }, end: { x: leftX, y: leftY }, thickness: sw, color: col, opacity });
        page.drawLine({ start: { x: ex, y: ey }, end: { x: rightX, y: rightY }, thickness: sw, color: col, opacity });
      }
    } else if (ann.type === 'draw') {
      const col = hexToRgb(ann.color);
      const sw = ann.strokeWidth || 2;
      for (let j = 1; j < ann.points.length; j++) {
        const p0 = ann.points[j - 1];
        const p1 = ann.points[j];
        page.drawLine({
          start: { x: p0.x * pw, y: ph - p0.y * ph },
          end: { x: p1.x * pw, y: ph - p1.y * ph },
          thickness: sw,
          color: col,
          opacity,
        });
      }
    } else if (ann.type === 'text' || ann.type === 'date' || ann.type === 'formText') {
      if (ann.type === 'formText' && form) {
        try {
          const tf = form.createTextField(ann.fieldName || `field_${ann.id}`);
          tf.setText(sanitizePdfText(ann.text || ''));
          tf.addToPage(page, {
            x: ax,
            y: ay,
            width: Math.max(24, aw),
            height: Math.max(18, ah),
            borderWidth: 0.75,
            borderColor: rgb(0.45, 0.5, 0.58),
            backgroundColor: rgb(0.97, 0.98, 1),
          });
          continue;
        } catch {
          // fallback to drawn text
        }
      }

      if (ann.backgroundColor && ann.backgroundColor !== 'transparent') {
        page.drawRectangle({
          x: ax,
          y: ay,
          width: aw,
          height: ah,
          color: hexToRgb(ann.backgroundColor),
          opacity: 1,
        });
      }
      const font = await pickFont(
        pdfDoc,
        ann.fontFamily || 'helvetica',
        ann.bold,
        ann.italic,
        fontCache
      );
      const fontSize = ann.fontSize || 12;
      const lineH = fontSize * 1.3;
      const lines = wrapTextLines(ann.text || '', font, fontSize, Math.max(20, aw - 4));
      let ty = ph - ayTop - fontSize;
      for (const line of lines) {
        page.drawText(line, {
          x: ax + 2,
          y: ty,
          size: fontSize,
          font,
          color: hexToRgb(ann.color || '#18191C'),
          opacity,
        });
        ty -= lineH;
      }
    } else if (ann.type === 'stamp') {
      const col = hexToRgb(ann.color || '#C83228');
      const boldFont = await pickFont(pdfDoc, 'helvetica', true, false, fontCache);
      const subFont = await pickFont(pdfDoc, 'helvetica', false, false, fontCache);
      const rotDeg = ann.rotation ?? -8;
      if (ann.style === 'solid') {
        page.drawRectangle({
          x: ax,
          y: ay,
          width: aw,
          height: ah,
          color: col,
          opacity: Math.min(opacity, 0.92),
          rotate: degrees(rotDeg),
        });
      } else {
        page.drawRectangle({
          x: ax,
          y: ay,
          width: aw,
          height: ah,
          borderColor: col,
          borderWidth: 2.5,
          opacity: 0,
          borderOpacity: opacity,
          rotate: degrees(rotDeg),
        });
      }
      const stampText = sanitizePdfText(ann.text.toUpperCase());
      const fs = Math.max(8, Math.min(20, ah * 0.42));
      const tw = boldFont.widthOfTextAtSize(stampText, fs);
      page.drawText(stampText, {
        x: ax + Math.max(4, (aw - tw) / 2),
        y: ay + ah * (ann.subtext ? 0.5 : 0.36),
        size: fs,
        font: boldFont,
        color: ann.style === 'solid' ? rgb(1, 1, 1) : col,
        opacity,
        rotate: degrees(rotDeg),
      });
      if (ann.subtext) {
        const st = sanitizePdfText(ann.subtext);
        const sfs = Math.max(6, fs * 0.45);
        const stw = subFont.widthOfTextAtSize(st, sfs);
        page.drawText(st, {
          x: ax + Math.max(4, (aw - stw) / 2),
          y: ay + ah * 0.2,
          size: sfs,
          font: subFont,
          color: ann.style === 'solid' ? rgb(1, 1, 1) : col,
          opacity: opacity * 0.9,
          rotate: degrees(rotDeg),
        });
      }
    } else if (ann.type === 'image' || ann.type === 'sign') {
      try {
        const { bytes, isPng } = dataUrlToBytes(ann.dataUrl);
        const img = isPng
          ? await pdfDoc.embedPng(bytes)
          : await pdfDoc.embedJpg(bytes);
        page.drawImage(img, {
          x: ax,
          y: ay,
          width: aw,
          height: ah,
          opacity,
        });
      } catch {
        // skip invalid image
      }
    } else if (
      ann.type === 'check' ||
      ann.type === 'cross' ||
      ann.type === 'dot' ||
      ann.type === 'formCheck'
    ) {
      if (ann.type === 'formCheck' && form) {
        try {
          const cb = form.createCheckBox(ann.fieldName || `check_${ann.id}`);
          if (ann.checked !== false) cb.check();
          cb.addToPage(page, {
            x: ax,
            y: ay,
            width: Math.max(12, aw),
            height: Math.max(12, ah),
            borderWidth: 1,
            borderColor: hexToRgb(ann.color || '#18191C'),
          });
          continue;
        } catch {
          // fallback
        }
      }
      const col = hexToRgb(ann.color || '#18191C');
      const sw = Math.max(1.8, Math.min(aw, ah) * 0.14);
      if (ann.type === 'check' || ann.type === 'formCheck') {
        page.drawLine({
          start: { x: ax + aw * 0.16, y: ay + ah * 0.5 },
          end: { x: ax + aw * 0.42, y: ay + ah * 0.2 },
          thickness: sw,
          color: col,
          opacity,
        });
        page.drawLine({
          start: { x: ax + aw * 0.42, y: ay + ah * 0.2 },
          end: { x: ax + aw * 0.86, y: ay + ah * 0.82 },
          thickness: sw,
          color: col,
          opacity,
        });
      } else if (ann.type === 'cross') {
        page.drawLine({
          start: { x: ax + aw * 0.2, y: ay + ah * 0.2 },
          end: { x: ax + aw * 0.8, y: ay + ah * 0.8 },
          thickness: sw,
          color: col,
          opacity,
        });
        page.drawLine({
          start: { x: ax + aw * 0.8, y: ay + ah * 0.2 },
          end: { x: ax + aw * 0.2, y: ay + ah * 0.8 },
          thickness: sw,
          color: col,
          opacity,
        });
      } else {
        page.drawEllipse({
          x: ax + aw / 2,
          y: ay + ah / 2,
          xScale: aw * 0.34,
          yScale: ah * 0.34,
          color: col,
          opacity,
        });
      }
    } else if (ann.type === 'note') {
      // Draw subtle sticky note marker icon
      const col = hexToRgb(ann.color || '#F59E0B');
      const size = Math.max(16, Math.min(24, Math.max(aw, ah)));
      page.drawRectangle({
        x: ax,
        y: ph - ayTop - size,
        width: size,
        height: size,
        color: col,
        borderColor: rgb(0.25, 0.2, 0.05),
        borderWidth: 0.75,
        opacity: 0.95,
      });
      const font = await pickFont(pdfDoc, 'helvetica', true, false, fontCache);
      page.drawText('N', {
        x: ax + size * 0.3,
        y: ph - ayTop - size * 0.7,
        size: size * 0.55,
        font,
        color: rgb(1, 1, 1),
      });
    }
  }
}

async function applyOverlaysAndAudit(
  pdfDoc: PDFDocument,
  sourceData: ArrayBuffer,
  options: ExportOptions,
  auditLog: SigningAuditEntry[],
  documentTitle: string
) {
  const pages = pdfDoc.getPages();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const monoFont = await pdfDoc.embedFont(StandardFonts.Courier);

  if (options.watermark.enabled && options.watermark.text.trim()) {
    const wmText = sanitizePdfText(options.watermark.text.trim());
    const col = hexToRgb(options.watermark.color || '#646973');
    const fs = options.watermark.fontSize || 52;
    const angle = degrees(options.watermark.angle ?? -38);
    for (const p of pages) {
      const { width, height } = p.getSize();
      const tw = boldFont.widthOfTextAtSize(wmText, fs);
      p.drawText(wmText, {
        x: width / 2 - tw * 0.36,
        y: height / 2 + tw * 0.2,
        size: fs,
        font: boldFont,
        color: col,
        opacity: Math.max(0.05, Math.min(0.6, options.watermark.opacity || 0.16)),
        rotate: angle,
      });
    }
  }

  if (options.pageNumbers.enabled) {
    const total = pages.length;
    const fs = options.pageNumbers.fontSize || 9;
    pages.forEach((p, idx) => {
      const { width, height } = p.getSize();
      const label =
        options.pageNumbers.format === 'bates'
          ? `${sanitizePdfText(options.pageNumbers.batesPrefix || 'DOC')}-${String(idx + 1).padStart(5, '0')}`
          : options.pageNumbers.format === 'number-only'
            ? `${idx + 1}`
            : `Page ${idx + 1} of ${total}`;
      const tw = font.widthOfTextAtSize(label, fs);
      let tx = width / 2 - tw / 2;
      let ty = 18;
      if (options.pageNumbers.position === 'bottom-right') {
        tx = width - tw - 28;
        ty = 18;
      } else if (options.pageNumbers.position === 'top-right') {
        tx = width - tw - 28;
        ty = height - 24;
      }
      p.drawText(label, {
        x: tx,
        y: ty,
        size: fs,
        font,
        color: rgb(0.32, 0.35, 0.4),
      });
    });
  }

  if (options.includeAuditPage) {
    const sourceHash = await sha256Hex(sourceData);
    const certPage = pdfDoc.addPage([612, 792]);
    const margin = 54;
    const ink = rgb(0.11, 0.12, 0.14);
    const muted = rgb(0.38, 0.41, 0.46);
    const accent = rgb(0.78, 0.2, 0.16);
    const line = rgb(0.84, 0.86, 0.89);

    certPage.drawRectangle({ x: 0, y: 786, width: 612, height: 6, color: accent });
    certPage.drawText('LOCAL ELECTRONIC SIGNING CERTIFICATE', {
      x: margin,
      y: 742,
      size: 9,
      font: boldFont,
      color: accent,
    });
    certPage.drawText('Document Integrity & Audit Trail', {
      x: margin,
      y: 716,
      size: 20,
      font: boldFont,
      color: ink,
    });
    certPage.drawLine({
      start: { x: margin, y: 700 },
      end: { x: 612 - margin, y: 700 },
      thickness: 0.75,
      color: line,
    });

    let y = 670;
    const writeKV = (k: string, v: string, mono = false) => {
      certPage.drawText(k, { x: margin, y, size: 8.5, font: boldFont, color: muted });
      certPage.drawText(sanitizePdfText(v), {
        x: margin + 150,
        y,
        size: mono ? 8 : 9.5,
        font: mono ? monoFont : font,
        color: ink,
      });
      y -= 20;
    };

    writeKV('Document Title', documentTitle);
    writeKV('Certificate Generated', new Date().toISOString());
    writeKV('Total Signed Pages', String(pages.length));
    writeKV('Processing Mode', '100% Offline Local Browser Engine (Folio PDF)');
    writeKV('Original SHA-256 Digest', sourceHash.slice(0, 32), true);
    certPage.drawText(sourceHash.slice(32), {
      x: margin + 150,
      y: y + 8,
      size: 8,
      font: monoFont,
      color: ink,
    });
    y -= 22;

    certPage.drawLine({
      start: { x: margin, y },
      end: { x: 612 - margin, y },
      thickness: 0.75,
      color: line,
    });
    y -= 26;

    certPage.drawText('Recorded Signing Events', {
      x: margin,
      y,
      size: 12,
      font: boldFont,
      color: ink,
    });
    y -= 22;

    const entries =
      auditLog.length > 0
        ? auditLog
        : [
            {
              id: 'export',
              signerName: options.signerName || 'Local Document User',
              reason: 'Document approved and exported locally',
              location: 'Local Device',
              signedAt: new Date().toISOString(),
              pageIndex: 0,
              sha256Before: sourceHash,
            },
          ];

    for (const entry of entries.slice(0, 12)) {
      certPage.drawRectangle({
        x: margin,
        y: y - 48,
        width: 612 - margin * 2,
        height: 54,
        color: rgb(0.96, 0.97, 0.98),
        borderColor: line,
        borderWidth: 0.7,
      });
      certPage.drawText(`${sanitizePdfText(entry.signerName)}  ·  Page ${entry.pageIndex + 1}`, {
        x: margin + 12,
        y: y - 14,
        size: 9.5,
        font: boldFont,
        color: ink,
      });
      certPage.drawText(`Reason: ${sanitizePdfText(entry.reason || 'Approval')}  |  Location: ${sanitizePdfText(entry.location || 'Local Device')}`, {
        x: margin + 12,
        y: y - 28,
        size: 8.5,
        font,
        color: muted,
      });
      certPage.drawText(`Timestamp: ${entry.signedAt}`, {
        x: margin + 12,
        y: y - 41,
        size: 8,
        font: monoFont,
        color: muted,
      });
      y -= 66;
      if (y < 90) break;
    }

    certPage.drawText(
      'Notice: This integrity certificate was generated locally in your browser without a third-party Certificate Authority.',
      { x: margin, y: 46, size: 7.5, font, color: muted }
    );
  }
}
