import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Copy,
  FilePlus2,
  FileText,
  FolderOpen,
  Keyboard,
  LayoutGrid,
  Moon,
  Search,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatBytes } from '../lib/storage';
import type { ConvertTab, PDFDocumentRecord } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface LibraryViewProps {
  documents: PDFDocumentRecord[];
  storageBytes: number;
  signatureCount: number;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenFilePicker: () => void;
  onDropFiles: (files: FileList) => void;
  onCreateBlank: () => void;
  onCreateSample: () => void;
  onSelectDocument: (id: string) => void;
  onOrganizeDocument: (id: string) => void;
  onDuplicateDocument: (id: string) => void;
  onDeleteDocument: (id: string) => void;
  onClearAll: () => void;
  onOpenConvert: (tab?: ConvertTab) => void;
  onOpenShortcuts: () => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  documents,
  storageBytes,
  signatureCount,
  theme,
  onToggleTheme,
  onOpenFilePicker,
  onDropFiles,
  onCreateBlank,
  onCreateSample,
  onSelectDocument,
  onOrganizeDocument,
  onDuplicateDocument,
  onDeleteDocument,
  onClearAll,
  onOpenConvert,
  onOpenShortcuts,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'signed' | 'drafts'>('all');
  const [isDragging, setIsDragging] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return documents.filter((d) => {
      if (filter === 'signed' && !d.signed) return false;
      if (filter === 'drafts' && d.signed) return false;
      if (q && !d.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [documents, query, filter]);

  const formatDate = (ts: number) => {
    const d = new Date(ts);
    return d.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  return (
    <div
      className="min-h-screen flex flex-col bg-[#F4F5F7] dark:bg-[#121316] text-[#18191C] dark:text-[#F0F2F5]"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files?.length) onDropFiles(e.dataTransfer.files);
      }}
    >
      {/* Clean 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-20 h-16 px-5 sm:px-8 bg-white dark:bg-[#1A1C21] border-b border-[#E2E4E8] dark:border-[#2B2E36] flex items-center justify-between gap-8">
        <span className="text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
          Folio PDF
        </span>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#646973] dark:text-[#9399A5]">
          <button
            type="button"
            onClick={() => onOpenConvert('images-to-pdf')}
            className="hover:text-[#18191C] dark:hover:text-[#F0F2F5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Convert
          </button>
          <button
            type="button"
            onClick={() => onOpenConvert('merge-pdfs')}
            className="hover:text-[#18191C] dark:hover:text-[#F0F2F5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Merge
          </button>
          <button
            type="button"
            onClick={() => onOpenConvert('split-pdf')}
            className="hover:text-[#18191C] dark:hover:text-[#F0F2F5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Split
          </button>
          <button
            type="button"
            onClick={onOpenShortcuts}
            className="hover:text-[#18191C] dark:hover:text-[#F0F2F5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Shortcuts
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenFilePicker}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#C83228] hover:bg-[#A92820] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>Open PDF</span>
          </button>
        </div>
      </header>

      <main className="max-w-6xl w-full mx-auto px-5 sm:px-8 py-8 flex-1 space-y-8">
        {/* Hero Workspace Drop Area */}
        <section
          className={`rounded-xl border transition-colors p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 ${
            isDragging
              ? 'border-[#C83228] bg-[#C83228]/5'
              : 'border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21]'
          }`}
        >
          <div className="max-w-xl space-y-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight [text-wrap:balance]">
              Edit, sign, and convert PDFs offline.
            </h1>
            <p className="text-sm text-[#646973] dark:text-[#9399A5] leading-relaxed">
              Every document, redaction, and saved signature stays strictly inside your device&apos;s browser storage across Android, iOS, Windows, and Mac.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onCreateBlank}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] transition-colors cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                New Blank PDF
              </button>
              <button
                type="button"
                onClick={() => onOpenConvert('images-to-pdf')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] transition-colors cursor-pointer"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                Convert &amp; Merge
              </button>
              <button
                type="button"
                onClick={onCreateSample}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] transition-colors cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                Sample Contract
              </button>
              <PWAInstallButton />
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenFilePicker}
            className="lg:w-72 rounded-xl border border-dashed border-[#CBD0D8] dark:border-[#3A3E48] hover:border-[#C83228] bg-[#F9FAFB] dark:bg-[#121316] p-6 flex flex-col items-center justify-center text-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <Upload className="w-6 h-6 text-[#C83228] dark:text-[#E0463B]" />
            <span className="text-sm font-medium">Drop a PDF or image here</span>
            <span className="text-xs text-[#646973] dark:text-[#9399A5]">
              or click to browse local files
            </span>
          </button>
        </section>

        {/* Quick Conversion Shortcuts Row */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Images to PDF', sub: 'PNG, JPG, WebP', tab: 'images-to-pdf' as ConvertTab },
            { label: 'Merge PDFs', sub: 'Combine with ranges', tab: 'merge-pdfs' as ConvertTab },
            { label: 'Split & Extract', sub: 'Save pages or ZIP', tab: 'split-pdf' as ConvertTab },
            { label: 'PDF to Word / Text', sub: '.doc, .md, .html, .txt', tab: 'pdf-to-text' as ConvertTab },
          ].map((item) => (
            <button
              key={item.tab}
              type="button"
              onClick={() => onOpenConvert(item.tab)}
              className="p-4 rounded-xl border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21] text-left hover:border-[#C83228]/60 transition-colors cursor-pointer"
            >
              <div className="text-sm font-semibold">{item.label}</div>
              <div className="text-xs text-[#646973] dark:text-[#9399A5] mt-0.5">
                {item.sub}
              </div>
            </button>
          ))}
        </section>

        {/* Local Documents Vault */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-4">
              <h2 className="text-lg font-semibold">Local Documents</h2>
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#E9EBEF] dark:bg-[#1A1C21]">
                {(['all', 'signed', 'drafts'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer ${
                      filter === f
                        ? 'bg-white dark:bg-[#2A2D36] text-[#18191C] dark:text-[#F0F2F5] shadow-sm'
                        : 'text-[#646973] dark:text-[#9399A5]'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#9399A5]" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search local files…"
                  className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21] w-48 sm:w-56 focus:outline-none focus:ring-2 focus:ring-[#C83228]/30"
                />
              </div>
              <button
                type="button"
                onClick={onToggleTheme}
                title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                className="p-2 rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21] hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
                aria-label="Toggle theme"
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4" />
                ) : (
                  <Moon className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#CBD0D8] dark:border-[#2B2E36] bg-white/60 dark:bg-[#1A1C21]/60 py-14 text-center space-y-3">
              <p className="text-sm text-[#646973] dark:text-[#9399A5]">
                {documents.length === 0
                  ? 'No local documents saved yet.'
                  : 'No documents match your search or filter.'}
              </p>
              {documents.length === 0 && (
                <button
                  type="button"
                  onClick={onCreateSample}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#C83228] hover:bg-[#A92820] text-white cursor-pointer"
                >
                  Open Sample Agreement
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {filtered.map((doc) => (
                <article
                  key={doc.id}
                  onClick={() => onSelectDocument(doc.id)}
                  className="group rounded-xl border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21] overflow-hidden flex flex-col hover:border-[#C83228]/60 transition-colors cursor-pointer"
                >
                  <div className="aspect-[4/3] bg-[#EBEDF0] dark:bg-[#121316] p-3 flex items-center justify-center border-b border-[#E2E4E8] dark:border-[#2B2E36]">
                    {doc.thumbnailDataUrl ? (
                      <img
                        src={doc.thumbnailDataUrl}
                        alt={doc.name}
                        className="max-h-full max-w-full object-contain shadow-sm rounded-[2px]"
                      />
                    ) : (
                      <FileText className="w-10 h-10 text-[#9399A5]" />
                    )}
                  </div>
                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold truncate" title={doc.name}>
                        {doc.name}
                      </h3>
                      <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[11px] text-[#646973] dark:text-[#9399A5] font-mono tabular-nums">
                        <span>{doc.pageCount} {doc.pageCount === 1 ? 'page' : 'pages'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatBytes(doc.sizeBytes)}</span>
                        {doc.signed && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-sans font-semibold text-[#16A34A] dark:text-[#4ADE80]">
                              Signed
                            </span>
                          </>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#646973] dark:text-[#9399A5]">
                        Updated {formatDate(doc.updatedAt)}
                        {doc.annotations.length > 0 && ` · ${doc.annotations.length} edit${doc.annotations.length === 1 ? '' : 's'}`}
                      </div>
                    </div>

                    <div
                      className="flex items-center justify-between pt-2 border-t border-[#E2E4E8] dark:border-[#2B2E36]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onOrganizeDocument(doc.id)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#646973] dark:text-[#9399A5] hover:text-[#18191C] dark:hover:text-[#F0F2F5] cursor-pointer"
                        title="Organize pages"
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                        Pages
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onDuplicateDocument(doc.id)}
                          className="p-1.5 rounded hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] text-[#646973] dark:text-[#9399A5] cursor-pointer"
                          title="Duplicate"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteDocument(doc.id)}
                          className="p-1.5 rounded hover:bg-[#C83228]/10 text-[#646973] dark:text-[#9399A5] hover:text-[#C83228] cursor-pointer"
                          title="Delete from device"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Quiet Local Storage Footer */}
      <footer className="border-t border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21] px-5 sm:px-8 py-4">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-[#646973] dark:text-[#9399A5]">
          <div className="flex flex-wrap items-center gap-x-2 font-mono tabular-nums">
            <span className="font-sans">Local browser storage:</span>
            <span>{formatBytes(storageBytes)}</span>
            <span aria-hidden="true">·</span>
            <span>{documents.length} doc(s)</span>
            <span aria-hidden="true">·</span>
            <span>{signatureCount} saved signature(s)</span>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onOpenShortcuts}
              className="inline-flex items-center gap-1 hover:text-[#18191C] dark:hover:text-[#F0F2F5] cursor-pointer"
            >
              <Keyboard className="w-3.5 h-3.5" />
              Shortcuts
            </button>
            {documents.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="hover:text-[#C83228] cursor-pointer"
              >
                Clear Local Vault
              </button>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
};
