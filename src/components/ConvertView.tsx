import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Download,
  FileImage,
  FilePlus2,
  FileText,
  FolderOpen,
  Layers,
  Scissors,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import {
  extractPdfPages,
  imagesToPdf,
  mergePdfs,
  parsePageRange,
  pdfToImages,
  pdfToStructuredFormat,
  splitPdfToZip,
  textToPdf,
} from '../lib/converters';
import { formatBytes, triggerDownload } from '../lib/storage';
import type { ConvertTab, PDFDocumentRecord } from '../types';

interface ConvertViewProps {
  initialTab?: ConvertTab;
  documents: PDFDocumentRecord[];
  activeDoc?: PDFDocumentRecord | null;
  onBack: () => void;
  onSaveGeneratedPdf: (name: string, data: ArrayBuffer) => Promise<void>;
  onToast: (msg: string) => void;
}

const TABS: Array<{
  id: ConvertTab;
  label: string;
  desc: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'images-to-pdf', label: 'Images to PDF', desc: 'Combine PNG, JPG, or WebP photos into a clean PDF', icon: FileImage },
  { id: 'merge-pdfs', label: 'Merge PDFs', desc: 'Join multiple PDFs with custom page ranges', icon: Layers },
  { id: 'split-pdf', label: 'Split & Extract', desc: 'Extract a page range or split into a ZIP archive', icon: Scissors },
  { id: 'pdf-to-images', label: 'PDF to Images', desc: 'Export pages as PNG or JPG at 72, 150, or 300 DPI', icon: FilePlus2 },
  { id: 'pdf-to-text', label: 'PDF to Word / Text', desc: 'Extract text to .doc, .md, .html, or .txt', icon: FileText },
  { id: 'text-to-pdf', label: 'Text to PDF', desc: 'Typeset notes or Markdown into a formatted PDF', icon: Type },
];

export const ConvertView: React.FC<ConvertViewProps> = ({
  initialTab = 'images-to-pdf',
  documents,
  activeDoc,
  onBack,
  onSaveGeneratedPdf,
  onToast,
}) => {
  const [tab, setTab] = useState<ConvertTab>(initialTab);
  const [busy, setBusy] = useState(false);

  // Images -> PDF state
  const [images, setImages] = useState<Array<{ id: string; name: string; dataUrl: string }>>([]);
  const [imgPageSize, setImgPageSize] = useState<'auto' | 'a4' | 'letter' | 'legal'>('letter');
  const [imgOrientation, setImgOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [imgMargin, setImgMargin] = useState(24);

  // Merge PDFs state
  const [mergeItems, setMergeItems] = useState<
    Array<{ id: string; name: string; data: ArrayBuffer; pageCount: number; range: string }>
  >(() =>
    activeDoc
      ? [
          {
            id: `m-${activeDoc.id}`,
            name: activeDoc.name,
            data: activeDoc.data,
            pageCount: activeDoc.pageCount,
            range: '',
          },
        ]
      : []
  );

  // Shared single PDF picker state for Split / PDF->Images / PDF->Text
  const [targetDocId, setTargetDocId] = useState<string>(
    activeDoc?.id || documents[0]?.id || ''
  );
  const [uploadedTarget, setUploadedTarget] = useState<{
    name: string;
    data: ArrayBuffer;
    pageCount: number;
  } | null>(null);

  // Split state
  const [splitMode, setSplitMode] = useState<'extract' | 'every'>('extract');
  const [splitRange, setSplitRange] = useState('1-2');
  const [splitEveryN, setSplitEveryN] = useState(1);

  // PDF -> Images state
  const [imgFormat, setImgFormat] = useState<'png' | 'jpeg'>('png');
  const [imgDpi, setImgDpi] = useState<72 | 150 | 300>(150);
  const [imgRange, setImgRange] = useState('');
  const [imgProgress, setImgProgress] = useState<number | null>(null);

  // PDF -> Text/Word state
  const [textFormat, setTextFormat] = useState<'doc' | 'md' | 'html' | 'txt'>('doc');
  const [extractedPreview, setExtractedPreview] = useState('');

  // Text -> PDF state
  const [textTitle, setTextTitle] = useState('Project Notes');
  const [textBody, setTextBody] = useState(
    '# Overview\n\nWrite or paste Markdown and plain text here to generate a crisp, multi-page PDF directly in your browser.\n\n## Key Benefits\n- Zero uploads or cloud processing\n- Works completely offline on mobile and desktop\n- Save straight to your local Folio PDF library'
  );
  const [textFontSize, setTextFontSize] = useState(11);
  const [textPageSize, setTextPageSize] = useState<'letter' | 'a4'>('letter');

  const resolveSingleTarget = () => {
    if (uploadedTarget) return uploadedTarget;
    const found = documents.find((d) => d.id === targetDocId);
    if (found) return { name: found.name, data: found.data, pageCount: found.pageCount };
    return null;
  };

  const readFileAsDataUrl = (file: File) =>
    new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result || ''));
      r.onerror = () => rej(r.error);
      r.readAsDataURL(file);
    });

  const handleAddImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const added = await Promise.all(
      files.map(async (f) => ({
        id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: f.name,
        dataUrl: await readFileAsDataUrl(f),
      }))
    );
    setImages((prev) => [...prev, ...added]);
    e.target.value = '';
  };

  const handleAddMergeFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const { PDFDocument } = await import('pdf-lib');
    const items: typeof mergeItems = [];
    for (const f of files) {
      const buf = await f.arrayBuffer();
      const loaded = await PDFDocument.load(buf.slice(0), { ignoreEncryption: true });
      items.push({
        id: `mf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: f.name,
        data: buf,
        pageCount: loaded.getPageCount(),
        range: '',
      });
    }
    setMergeItems((prev) => [...prev, ...items]);
    e.target.value = '';
  };

  const handleUploadSinglePdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const { PDFDocument } = await import('pdf-lib');
    const loaded = await PDFDocument.load(buf.slice(0), { ignoreEncryption: true });
    setUploadedTarget({ name: file.name, data: buf, pageCount: loaded.getPageCount() });
    e.target.value = '';
  };

  const runImagesToPdf = async (openInEditor: boolean) => {
    if (!images.length) return;
    setBusy(true);
    try {
      const bytes = await imagesToPdf(images, {
        pageSize: imgPageSize,
        orientation: imgOrientation,
        marginPt: imgMargin,
      });
      const outName = `images_combined_${new Date().toISOString().slice(0, 10)}.pdf`;
      if (openInEditor) {
        const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        await onSaveGeneratedPdf(outName, ab);
      } else {
        triggerDownload(bytes, outName, 'application/pdf');
        onToast(`Created ${outName} (${formatBytes(bytes.byteLength)})`);
      }
    } finally {
      setBusy(false);
    }
  };

  const runMerge = async (openInEditor: boolean) => {
    if (mergeItems.length < 2) {
      onToast('Add at least two PDFs to merge.');
      return;
    }
    setBusy(true);
    try {
      const bytes = await mergePdfs(
        mergeItems.map((m) => ({ data: m.data, range: m.range }))
      );
      const outName = `merged_${new Date().toISOString().slice(0, 10)}.pdf`;
      if (openInEditor) {
        const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        await onSaveGeneratedPdf(outName, ab);
      } else {
        triggerDownload(bytes, outName, 'application/pdf');
        onToast(`Merged ${mergeItems.length} PDFs (${formatBytes(bytes.byteLength)})`);
      }
    } finally {
      setBusy(false);
    }
  };

  const runSplit = async () => {
    const src = resolveSingleTarget();
    if (!src) return;
    setBusy(true);
    try {
      if (splitMode === 'extract') {
        const indices = parsePageRange(splitRange, src.pageCount);
        if (!indices.length) {
          onToast('Enter a valid page range.');
          return;
        }
        const bytes = await extractPdfPages(src.data, indices);
        const outName = `${src.name.replace(/\.pdf$/i, '')}_extracted.pdf`;
        triggerDownload(bytes, outName, 'application/pdf');
        onToast(`Extracted ${indices.length} page(s) to ${outName}`);
      } else {
        const zipBlob = await splitPdfToZip(src.data, src.name, splitEveryN);
        const outName = `${src.name.replace(/\.pdf$/i, '')}_split.zip`;
        triggerDownload(zipBlob, outName, 'application/zip');
        onToast(`Split PDF into ${outName}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const runPdfToImages = async () => {
    const src = resolveSingleTarget();
    if (!src) return;
    setBusy(true);
    setImgProgress(0);
    try {
      const res = await pdfToImages(
        src.data,
        src.name,
        imgFormat,
        imgDpi,
        imgRange,
        (pct) => setImgProgress(pct)
      );
      triggerDownload(
        res.blob,
        res.fileName,
        res.count === 1
          ? imgFormat === 'png'
            ? 'image/png'
            : 'image/jpeg'
          : 'application/zip'
      );
      onToast(`Exported ${res.count} page image(s) to ${res.fileName}`);
    } finally {
      setBusy(false);
      setTimeout(() => setImgProgress(null), 800);
    }
  };

  const runExtractPreview = async () => {
    const src = resolveSingleTarget();
    if (!src) return;
    setBusy(true);
    try {
      const res = await pdfToStructuredFormat(src.data, src.name, 'txt');
      setExtractedPreview(res.content);
    } finally {
      setBusy(false);
    }
  };

  const runPdfToTextDownload = async () => {
    const src = resolveSingleTarget();
    if (!src) return;
    setBusy(true);
    try {
      const res = await pdfToStructuredFormat(src.data, src.name, textFormat);
      const outName = `${src.name.replace(/\.pdf$/i, '')}.${res.ext}`;
      triggerDownload(res.content, outName, res.mime);
      onToast(`Downloaded ${outName}`);
    } finally {
      setBusy(false);
    }
  };

  const runTextToPdf = async (openInEditor: boolean) => {
    setBusy(true);
    try {
      const bytes = await textToPdf(textTitle, textBody, {
        fontSize: textFontSize,
        pageSize: textPageSize,
      });
      const safeBase = (textTitle.trim() || 'notes').replace(/[^a-zA-Z0-9_-]+/g, '_');
      const outName = `${safeBase}.pdf`;
      if (openInEditor) {
        const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        await onSaveGeneratedPdf(outName, ab);
      } else {
        triggerDownload(bytes, outName, 'application/pdf');
        onToast(`Created ${outName}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const singleSrc = resolveSingleTarget();

  const renderSourcePicker = () => (
    <div className="rounded-xl border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#18191C] dark:text-[#F0F2F5]">
          Source PDF
        </span>
        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer">
          <Upload className="w-3.5 h-3.5" />
          Upload from device
          <input
            type="file"
            accept="application/pdf,.pdf"
            onChange={handleUploadSinglePdf}
            className="hidden"
          />
        </label>
      </div>

      {documents.length > 0 && (
        <select
          value={uploadedTarget ? '__uploaded__' : targetDocId}
          onChange={(e) => {
            setUploadedTarget(null);
            setTargetDocId(e.target.value);
          }}
          className="w-full px-3 py-2 text-sm rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#121316] text-[#18191C] dark:text-[#F0F2F5]"
        >
          {uploadedTarget && (
            <option value="__uploaded__">
              Uploaded: {uploadedTarget.name} ({uploadedTarget.pageCount} pages)
            </option>
          )}
          {documents.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} ({d.pageCount} pages · {formatBytes(d.sizeBytes)})
            </option>
          ))}
        </select>
      )}

      {singleSrc && (
        <div className="text-xs text-[#646973] dark:text-[#9399A5] font-mono tabular-nums">
          Selected: {singleSrc.name} · {singleSrc.pageCount} page(s) ·{' '}
          {formatBytes(singleSrc.data.byteLength)}
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F5F7] dark:bg-[#121316] text-[#18191C] dark:text-[#F0F2F5]">
      <header className="sticky top-0 z-20 h-14 px-4 sm:px-6 bg-white dark:bg-[#1A1C21] border-b border-[#E2E4E8] dark:border-[#2B2E36] flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <span className="text-sm font-semibold truncate">
            Convert &amp; Combine Studio
          </span>
        </div>
        <span className="hidden sm:inline text-xs text-[#646973] dark:text-[#9399A5] whitespace-nowrap">
          100% offline processing · Files never leave your device
        </span>
      </header>

      <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6 flex-1">
        {/* Left tool rail */}
        <nav className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-visible pb-1 lg:pb-0">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg text-left transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-[#1A1C21] text-[#C83228] dark:text-[#E0463B] border border-[#E2E4E8] dark:border-[#2B2E36] font-semibold'
                    : 'text-[#4B505A] dark:text-[#C4C8D0] hover:bg-white/70 dark:hover:bg-[#1A1C21]/70 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="text-xs sm:text-sm">{t.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Active tool panel */}
        <main className="space-y-5 min-w-0">
          <div>
            <h1 className="text-xl font-semibold">
              {TABS.find((t) => t.id === tab)?.label}
            </h1>
            <p className="text-sm text-[#646973] dark:text-[#9399A5] mt-1">
              {TABS.find((t) => t.id === tab)?.desc}
            </p>
          </div>

          {tab === 'images-to-pdf' && (
            <div className="space-y-4">
              <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#CBD0D8] dark:border-[#3A3E48] bg-white dark:bg-[#1A1C21] p-8 cursor-pointer hover:border-[#C83228] transition-colors">
                <FileImage className="w-7 h-7 text-[#C83228] dark:text-[#E0463B] mb-2" />
                <span className="text-sm font-medium">Add images (PNG, JPG, WebP)</span>
                <span className="text-xs text-[#646973] dark:text-[#9399A5] mt-0.5">
                  Select multiple files at once
                </span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleAddImages}
                  className="hidden"
                />
              </label>

              {images.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {images.map((im, idx) => (
                    <div
                      key={im.id}
                      className="rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21] p-2 flex flex-col gap-1.5"
                    >
                      <img
                        src={im.dataUrl}
                        alt={im.name}
                        className="h-28 w-full object-contain bg-[#F4F5F7] dark:bg-[#121316] rounded"
                      />
                      <div className="text-[11px] truncate font-medium">{im.name}</div>
                      <div className="flex items-center justify-between text-[#646973] dark:text-[#9399A5]">
                        <div className="flex gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              setImages((prev) => {
                                const c = [...prev];
                                [c[idx - 1], c[idx]] = [c[idx], c[idx - 1]];
                                return c;
                              })
                            }
                            className="p-1 hover:text-[#18191C] dark:hover:text-white disabled:opacity-30 cursor-pointer"
                            title="Move left"
                          >
                            <ArrowUp className="w-3.5 h-3.5 -rotate-90" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === images.length - 1}
                            onClick={() =>
                              setImages((prev) => {
                                const c = [...prev];
                                [c[idx + 1], c[idx]] = [c[idx], c[idx + 1]];
                                return c;
                              })
                            }
                            className="p-1 hover:text-[#18191C] dark:hover:text-white disabled:opacity-30 cursor-pointer"
                            title="Move right"
                          >
                            <ArrowDown className="w-3.5 h-3.5 -rotate-90" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setImages((prev) => prev.filter((x) => x.id !== im.id))
                          }
                          className="p-1 hover:text-[#C83228] cursor-pointer"
                          title="Remove"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="rounded-xl border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21] p-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#646973] dark:text-[#9399A5] mb-1">
                    Page size
                  </label>
                  <select
                    value={imgPageSize}
                    onChange={(e) => setImgPageSize(e.target.value as typeof imgPageSize)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#121316]"
                  >
                    <option value="letter">US Letter</option>
                    <option value="a4">A4</option>
                    <option value="legal">Legal</option>
                    <option value="auto">Fit Image Dimensions</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#646973] dark:text-[#9399A5] mb-1">
                    Orientation
                  </label>
                  <select
                    value={imgOrientation}
                    disabled={imgPageSize === 'auto'}
                    onChange={(e) => setImgOrientation(e.target.value as typeof imgOrientation)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#121316] disabled:opacity-50"
                  >
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#646973] dark:text-[#9399A5] mb-1">
                    Margin ({imgMargin} pt)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={72}
                    step={6}
                    value={imgMargin}
                    disabled={imgPageSize === 'auto'}
                    onChange={(e) => setImgMargin(Number(e.target.value))}
                    className="w-full mt-2 accent-[#C83228]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={!images.length || busy}
                  onClick={() => runImagesToPdf(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#C83228] hover:bg-[#A92820] disabled:opacity-40 text-white cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Create &amp; Open in Editor
                </button>
                <button
                  type="button"
                  disabled={!images.length || busy}
                  onClick={() => runImagesToPdf(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21] disabled:opacity-40 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PDF
                </button>
              </div>
            </div>
          )}

          {tab === 'merge-pdfs' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#18191C] dark:bg-[#F0F2F5] text-white dark:text-[#18191C] cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Add PDFs from device
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    multiple
                    onChange={handleAddMergeFiles}
                    className="hidden"
                  />
                </label>
                {documents.length > 0 && (
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const found = documents.find((d) => d.id === e.target.value);
                      if (!found) return;
                      setMergeItems((prev) => [
                        ...prev,
                        {
                          id: `lib-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                          name: found.name,
                          data: found.data,
                          pageCount: found.pageCount,
                          range: '',
                        },
                      ]);
                      e.target.value = '';
                    }}
                    className="px-3 py-2 text-xs rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21]"
                  >
                    <option value="">+ Add from Local Library…</option>
                    {documents.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.pageCount}p)
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="rounded-xl border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21] divide-y divide-[#E2E4E8] dark:divide-[#2B2E36]">
                {mergeItems.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[#646973] dark:text-[#9399A5]">
                    Add two or more PDFs above to combine them in order.
                  </div>
                ) : (
                  mergeItems.map((m, idx) => (
                    <div
                      key={m.id}
                      className="p-3.5 flex flex-wrap items-center gap-3 justify-between"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium truncate">
                          {idx + 1}. {m.name}
                        </div>
                        <div className="text-xs text-[#646973] dark:text-[#9399A5] font-mono tabular-nums">
                          {m.pageCount} pages · {formatBytes(m.data.byteLength)}
                        </div>
                      </div>
                      <input
                        type="text"
                        value={m.range}
                        onChange={(e) =>
                          setMergeItems((prev) =>
                            prev.map((x) =>
                              x.id === m.id ? { ...x, range: e.target.value } : x
                            )
                          )
                        }
                        placeholder="All pages (e.g. 1-3, 5)"
                        className="w-44 px-2.5 py-1.5 text-xs rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#121316]"
                      />
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() =>
                            setMergeItems((prev) => {
                              const c = [...prev];
                              [c[idx - 1], c[idx]] = [c[idx], c[idx - 1]];
                              return c;
                            })
                          }
                          className="p-1.5 rounded hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === mergeItems.length - 1}
                          onClick={() =>
                            setMergeItems((prev) => {
                              const c = [...prev];
                              [c[idx + 1], c[idx]] = [c[idx], c[idx + 1]];
                              return c;
                            })
                          }
                          className="p-1.5 rounded hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setMergeItems((prev) => prev.filter((x) => x.id !== m.id))
                          }
                          className="p-1.5 rounded hover:text-[#C83228] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={mergeItems.length < 2 || busy}
                  onClick={() => runMerge(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#C83228] hover:bg-[#A92820] disabled:opacity-40 text-white cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Merge &amp; Open in Editor
                </button>
                <button
                  type="button"
                  disabled={mergeItems.length < 2 || busy}
                  onClick={() => runMerge(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21] disabled:opacity-40 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Merged PDF
                </button>
              </div>
            </div>
          )}

          {tab === 'split-pdf' && (
            <div className="space-y-4">
              {renderSourcePicker()}
              <div className="rounded-xl border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21] p-4 space-y-4">
                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F4F5F7] dark:bg-[#121316]">
                  <button
                    type="button"
                    onClick={() => setSplitMode('extract')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      splitMode === 'extract'
                        ? 'bg-white dark:bg-[#24272E] shadow-sm'
                        : 'text-[#646973] dark:text-[#9399A5]'
                    }`}
                  >
                    Extract range into 1 PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitMode('every')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      splitMode === 'every'
                        ? 'bg-white dark:bg-[#24272E] shadow-sm'
                        : 'text-[#646973] dark:text-[#9399A5]'
                    }`}
                  >
                    Split into ZIP archive
                  </button>
                </div>

                {splitMode === 'extract' ? (
                  <div>
                    <label className="block text-xs font-medium text-[#646973] dark:text-[#9399A5] mb-1">
                      Pages to extract (e.g. 1-2, 4)
                    </label>
                    <input
                      type="text"
                      value={splitRange}
                      onChange={(e) => setSplitRange(e.target.value)}
                      className="w-full max-w-xs px-3 py-2 text-sm font-mono rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#121316]"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-[#646973] dark:text-[#9399A5] mb-1">
                      Pages per output file
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={splitEveryN}
                      onChange={(e) => setSplitEveryN(Math.max(1, Number(e.target.value) || 1))}
                      className="w-32 px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#121316]"
                    />
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={!singleSrc || busy}
                onClick={runSplit}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#C83228] hover:bg-[#A92820] disabled:opacity-40 text-white cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {splitMode === 'extract' ? 'Extract PDF' : 'Split & Download ZIP'}
              </button>
            </div>
          )}

          {tab === 'pdf-to-images' && (
            <div className="space-y-4">
              {renderSourcePicker()}
              <div className="rounded-xl border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21] p-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#646973] dark:text-[#9399A5] mb-1">
                    Image format
                  </label>
                  <select
                    value={imgFormat}
                    onChange={(e) => setImgFormat(e.target.value as 'png' | 'jpeg')}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#121316]"
                  >
                    <option value="png">PNG (Lossless)</option>
                    <option value="jpeg">JPEG (Compact)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#646973] dark:text-[#9399A5] mb-1">
                    Resolution
                  </label>
                  <select
                    value={imgDpi}
                    onChange={(e) => setImgDpi(Number(e.target.value) as 72 | 150 | 300)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#121316]"
                  >
                    <option value={72}>72 DPI (Screen)</option>
                    <option value={150}>150 DPI (Balanced)</option>
                    <option value={300}>300 DPI (Print Quality)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#646973] dark:text-[#9399A5] mb-1">
                    Pages (optional)
                  </label>
                  <input
                    type="text"
                    value={imgRange}
                    onChange={(e) => setImgRange(e.target.value)}
                    placeholder="All pages"
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#121316]"
                  />
                </div>
              </div>
              {imgProgress !== null && (
                <div className="h-2 rounded-full bg-[#E2E4E8] dark:bg-[#2B2E36] overflow-hidden">
                  <div
                    className="h-full bg-[#C83228] transition-all"
                    style={{ width: `${imgProgress}%` }}
                  />
                </div>
              )}
              <button
                type="button"
                disabled={!singleSrc || busy}
                onClick={runPdfToImages}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#C83228] hover:bg-[#A92820] disabled:opacity-40 text-white cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {busy ? 'Rendering…' : 'Export Images'}
              </button>
            </div>
          )}

          {tab === 'pdf-to-text' && (
            <div className="space-y-4">
              {renderSourcePicker()}
              <div className="rounded-xl border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F4F5F7] dark:bg-[#121316]">
                  {[
                    { id: 'doc', label: 'Word (.doc)' },
                    { id: 'md', label: 'Markdown (.md)' },
                    { id: 'html', label: 'HTML (.html)' },
                    { id: 'txt', label: 'Plain Text (.txt)' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setTextFormat(f.id as typeof textFormat)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                        textFormat === f.id
                          ? 'bg-white dark:bg-[#24272E] shadow-sm'
                          : 'text-[#646973] dark:text-[#9399A5]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={!singleSrc || busy}
                    onClick={runExtractPreview}
                    className="px-3 py-2 text-xs font-medium rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
                  >
                    Preview Text
                  </button>
                  <button
                    type="button"
                    disabled={!singleSrc || busy}
                    onClick={runPdfToTextDownload}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#C83228] hover:bg-[#A92820] disabled:opacity-40 text-white cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export .{textFormat}
                  </button>
                </div>
              </div>
              {extractedPreview && (
                <textarea
                  readOnly
                  value={extractedPreview}
                  className="w-full h-72 p-4 rounded-xl border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21] font-mono text-xs leading-relaxed"
                />
              )}
            </div>
          )}

          {tab === 'text-to-pdf' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21] p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_130px_130px] gap-3">
                  <input
                    type="text"
                    value={textTitle}
                    onChange={(e) => setTextTitle(e.target.value)}
                    placeholder="Document title"
                    className="px-3 py-2 text-sm rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#121316]"
                  />
                  <select
                    value={textPageSize}
                    onChange={(e) => setTextPageSize(e.target.value as 'letter' | 'a4')}
                    className="px-3 py-2 text-xs rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#121316]"
                  >
                    <option value="letter">US Letter</option>
                    <option value="a4">A4</option>
                  </select>
                  <select
                    value={textFontSize}
                    onChange={(e) => setTextFontSize(Number(e.target.value))}
                    className="px-3 py-2 text-xs rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#121316]"
                  >
                    <option value={10}>10 pt</option>
                    <option value={11}>11 pt</option>
                    <option value={12}>12 pt</option>
                    <option value={14}>14 pt</option>
                  </select>
                </div>
                <textarea
                  value={textBody}
                  onChange={(e) => setTextBody(e.target.value)}
                  placeholder="Paste text or Markdown (# Heading, ## Subheading)…"
                  className="w-full h-72 p-3.5 text-sm rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#121316] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#C83228]/30"
                />
              </div>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={!textBody.trim() || busy}
                  onClick={() => runTextToPdf(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#C83228] hover:bg-[#A92820] disabled:opacity-40 text-white cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Create &amp; Open in Editor
                </button>
                <button
                  type="button"
                  disabled={!textBody.trim() || busy}
                  onClick={() => runTextToPdf(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21] disabled:opacity-40 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PDF
                </button>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
