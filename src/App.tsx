import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ConvertView } from './components/ConvertView';
import { EditorView } from './components/EditorView';
import { LibraryView } from './components/LibraryView';
import { OrganizeView } from './components/OrganizeView';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ShortcutsModal } from './components/ShortcutsModal';
import { useTheme } from './hooks/useTheme';
import { imagesToPdf } from './lib/converters';
import { generateFirstPageThumbnail, getPdfMetadata } from './lib/pdfEngine';
import { createBlankPdf, createSampleAgreementPdf } from './lib/samplePdf';
import {
  clearAllLocalData,
  deleteDocument,
  deleteSignature,
  getMeta,
  listDocuments,
  listSignatures,
  saveDocument,
  saveSignature,
  setMeta,
  sha256Hex,
} from './lib/storage';
import type {
  AppView,
  ConvertTab,
  PDFDocumentRecord,
  SavedSignature,
} from './types';

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [view, setView] = useState<AppView>('library');
  const [convertTab, setConvertTab] = useState<ConvertTab>('images-to-pdf');
  const [documents, setDocuments] = useState<PDFDocumentRecord[]>([]);
  const [savedSignatures, setSavedSignatures] = useState<SavedSignature[]>([]);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [booted, setBooted] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const refreshLibrary = useCallback(async () => {
    const [docs, sigs] = await Promise.all([listDocuments(), listSignatures()]);
    setDocuments(docs);
    setSavedSignatures(sigs);
    return { docs, sigs };
  }, []);

  const ingestPdfBuffer = useCallback(
    async (
      name: string,
      buffer: ArrayBuffer,
      openImmediately = true
    ): Promise<PDFDocumentRecord> => {
      const safeName = name.toLowerCase().endsWith('.pdf') ? name : `${name}.pdf`;
      const [meta, thumbRes, hash] = await Promise.all([
        getPdfMetadata(buffer),
        generateFirstPageThumbnail(buffer),
        sha256Hex(buffer),
      ]);
      const record: PDFDocumentRecord = {
        id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: safeName,
        data: buffer.slice(0),
        pageCount: meta.pageCount,
        sizeBytes: buffer.byteLength,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        annotations: [],
        bookmarks: meta.outline || [],
        signed: false,
        auditLog: [],
        thumbnailDataUrl: thumbRes.thumbnail,
        originalSha256: hash,
      };
      await saveDocument(record);
      await refreshLibrary();
      if (openImmediately) {
        setActiveDocId(record.id);
        setView('editor');
      }
      return record;
    },
    [refreshLibrary]
  );

  // Initial IndexedDB hydration + one-time sample agreement creation
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [{ docs }, seeded] = await Promise.all([
          refreshLibrary(),
          getMeta<boolean>('sample_seeded'),
        ]);
        if (!active) return;
        if (docs.length === 0 && !seeded) {
          const sampleBuf = await createSampleAgreementPdf();
          await setMeta('sample_seeded', true);
          await ingestPdfBuffer('Sample Service Agreement.pdf', sampleBuf, false);
        }
      } catch (err) {
        console.error('Local vault initialization failed:', err);
      } finally {
        if (active) setBooted(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleImportFiles = useCallback(
    async (files: FileList | File[]) => {
      const arr = Array.from(files);
      if (!arr.length) return;
      const pdfFiles = arr.filter(
        (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
      );
      const imageFiles = arr.filter((f) => f.type.startsWith('image/'));

      for (const pf of pdfFiles) {
        try {
          const buf = await pf.arrayBuffer();
          await ingestPdfBuffer(pf.name, buf, pdfFiles.length === 1 && imageFiles.length === 0);
          showToast(`Imported ${pf.name} to local storage.`);
        } catch (err) {
          showToast(`Could not open ${pf.name}: ${(err as Error).message}`);
        }
      }

      if (imageFiles.length > 0) {
        try {
          const dataUrls = await Promise.all(
            imageFiles.map(
              (f) =>
                new Promise<{ name: string; dataUrl: string }>((res, rej) => {
                  const r = new FileReader();
                  r.onload = () => res({ name: f.name, dataUrl: String(r.result || '') });
                  r.onerror = () => rej(r.error);
                  r.readAsDataURL(f);
                })
            )
          );
          const bytes = await imagesToPdf(dataUrls, {
            pageSize: 'letter',
            orientation: 'portrait',
            marginPt: 24,
          });
          const ab = bytes.buffer.slice(
            bytes.byteOffset,
            bytes.byteOffset + bytes.byteLength
          ) as ArrayBuffer;
          const outName =
            imageFiles.length === 1
              ? `${imageFiles[0].name.replace(/\.[^.]+$/, '')}.pdf`
              : `Scanned_Images_${new Date().toISOString().slice(0, 10)}.pdf`;
          await ingestPdfBuffer(outName, ab, true);
          showToast(`Converted ${imageFiles.length} image(s) to PDF.`);
        } catch (err) {
          showToast(`Image conversion failed: ${(err as Error).message}`);
        }
      }
    },
    [ingestPdfBuffer, showToast]
  );

  const handleCreateBlank = async () => {
    const buf = await createBlankPdf('letter', 1);
    await ingestPdfBuffer(`Untitled_${new Date().toISOString().slice(0, 10)}.pdf`, buf, true);
    showToast('Created blank PDF in local vault.');
  };

  const handleCreateSample = async () => {
    const buf = await createSampleAgreementPdf();
    await ingestPdfBuffer('Sample Service Agreement.pdf', buf, true);
    showToast('Loaded sample agreement for testing.');
  };

  const handleSaveDoc = useCallback(async (updated: PDFDocumentRecord) => {
    await saveDocument(updated);
    setDocuments((prev) =>
      prev
        .map((d) => (d.id === updated.id ? { ...updated } : d))
        .sort((a, b) => b.updatedAt - a.updatedAt)
    );
  }, []);

  const handleDuplicateDoc = async (id: string) => {
    const target = documents.find((d) => d.id === id);
    if (!target) return;
    const copy: PDFDocumentRecord = {
      ...target,
      id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${target.name.replace(/\.pdf$/i, '')} (Copy).pdf`,
      data: target.data.slice(0),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await saveDocument(copy);
    await refreshLibrary();
    showToast(`Duplicated ${target.name}`);
  };

  const handleDeleteDoc = async (id: string) => {
    await deleteDocument(id);
    if (activeDocId === id) {
      setActiveDocId(null);
      setView('library');
    }
    await refreshLibrary();
    showToast('Removed document from local storage.');
  };

  const handleClearAll = async () => {
    await clearAllLocalData();
    await setMeta('sample_seeded', true);
    setActiveDocId(null);
    setView('library');
    await refreshLibrary();
    showToast('Cleared all local documents and saved signatures.');
  };

  const handleSaveSignature = async (sig: SavedSignature) => {
    await saveSignature(sig);
    await refreshLibrary();
  };

  const handleDeleteSignature = async (id: string) => {
    await deleteSignature(id);
    await refreshLibrary();
  };

  const handleSaveOrganized = async (newData: ArrayBuffer, newPageCount: number) => {
    const current = documents.find((d) => d.id === activeDocId);
    if (!current) return;
    const thumbRes = await generateFirstPageThumbnail(newData);
    const updated: PDFDocumentRecord = {
      ...current,
      data: newData,
      pageCount: newPageCount,
      sizeBytes: newData.byteLength,
      thumbnailDataUrl: thumbRes.thumbnail,
      updatedAt: Date.now(),
    };
    await handleSaveDoc(updated);
    setView('editor');
    showToast(`Updated page order (${newPageCount} pages).`);
  };

  const activeDoc = documents.find((d) => d.id === activeDocId) || null;
  const totalBytes = documents.reduce((sum, d) => sum + (d.sizeBytes || 0), 0);

  if (!booted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F5F7] dark:bg-[#121316] text-[#18191C] dark:text-[#F0F2F5]">
        <div className="text-sm font-medium text-[#646973] dark:text-[#9399A5]">
          Loading local document vault…
        </div>
      </div>
    );
  }

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf,image/*"
        multiple
        onChange={(e) => {
          if (e.target.files?.length) void handleImportFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {view === 'library' && (
        <LibraryView
          documents={documents}
          storageBytes={totalBytes}
          signatureCount={savedSignatures.length}
          theme={theme}
          onToggleTheme={toggleTheme}
          onOpenFilePicker={() => fileInputRef.current?.click()}
          onDropFiles={(files) => void handleImportFiles(files)}
          onCreateBlank={() => void handleCreateBlank()}
          onCreateSample={() => void handleCreateSample()}
          onSelectDocument={(id) => {
            setActiveDocId(id);
            setView('editor');
          }}
          onOrganizeDocument={(id) => {
            setActiveDocId(id);
            setView('organize');
          }}
          onDuplicateDocument={(id) => void handleDuplicateDoc(id)}
          onDeleteDocument={(id) => void handleDeleteDoc(id)}
          onClearAll={() => void handleClearAll()}
          onOpenConvert={(t) => {
            if (t) setConvertTab(t);
            setView('convert');
          }}
          onOpenShortcuts={() => setShowShortcuts(true)}
        />
      )}

      {view === 'editor' && activeDoc && (
        <EditorView
          doc={activeDoc}
          savedSignatures={savedSignatures}
          theme={theme}
          onToggleTheme={toggleTheme}
          onBackToLibrary={() => setView('library')}
          onOpenConvert={(t) => {
            if (t) setConvertTab(t);
            setView('convert');
          }}
          onOpenOrganize={() => setView('organize')}
          onOpenShortcuts={() => setShowShortcuts(true)}
          onSaveDoc={handleSaveDoc}
          onSaveSignatureToVault={handleSaveSignature}
          onDeleteSignatureFromVault={handleDeleteSignature}
          onOpenFilePicker={() => fileInputRef.current?.click()}
          onToast={showToast}
        />
      )}

      {view === 'organize' && activeDoc && (
        <OrganizeView
          doc={activeDoc}
          onCancel={() => setView(activeDoc ? 'editor' : 'library')}
          onSaveOrganized={handleSaveOrganized}
          onToast={showToast}
        />
      )}

      {view === 'convert' && (
        <ConvertView
          initialTab={convertTab}
          documents={documents}
          activeDoc={activeDoc}
          onBack={() => setView(activeDoc ? 'editor' : 'library')}
          onSaveGeneratedPdf={async (name, data) => {
            await ingestPdfBuffer(name, data, true);
            showToast(`Saved ${name} and opened in editor.`);
          }}
          onToast={showToast}
        />
      )}

      <ShortcutsModal
        open={showShortcuts}
        onClose={() => setShowShortcuts(false)}
      />

      <OfflineIndicator />

      {toast && (
        <div
          role="status"
          className="fixed bottom-16 md:bottom-5 right-4 z-50 rounded-lg bg-[#18191C] dark:bg-[#F0F2F5] text-white dark:text-[#18191C] px-4 py-2.5 text-xs font-medium shadow-xl max-w-sm"
        >
          {toast}
        </div>
      )}
    </>
  );
}
