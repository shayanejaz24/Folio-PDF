import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  FilePlus2,
  RotateCcw,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { applyPageOrganizePlan, extractPdfPages } from '../lib/converters';
import {
  destroyPdfProxy,
  openPdfJsDocument,
  renderPageThumbnail,
} from '../lib/pdfEngine';
import { triggerDownload } from '../lib/storage';
import type { PDFDocumentRecord } from '../types';

interface OrganizeItem {
  uid: string;
  sourceIndex: number; // -1 for blank
  rotationDelta: number;
  thumb?: string;
  selected: boolean;
}

interface OrganizeViewProps {
  doc: PDFDocumentRecord;
  onCancel: () => void;
  onSaveOrganized: (newData: ArrayBuffer, newPageCount: number) => Promise<void>;
  onToast: (msg: string) => void;
}

export const OrganizeView: React.FC<OrganizeViewProps> = ({
  doc,
  onCancel,
  onSaveOrganized,
  onToast,
}) => {
  const [items, setItems] = useState<OrganizeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      const pdf = await openPdfJsDocument(doc.data);
      const initial: OrganizeItem[] = [];
      for (let i = 0; i < pdf.numPages; i++) {
        const thumb = await renderPageThumbnail(pdf, i, 240);
        if (!active) break;
        initial.push({
          uid: `p-${i}-${Math.random().toString(36).slice(2, 6)}`,
          sourceIndex: i,
          rotationDelta: 0,
          thumb,
          selected: false,
        });
      }
      await destroyPdfProxy(pdf);
      if (active) {
        setItems(initial);
        setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [doc.data]);

  const selectedCount = items.filter((i) => i.selected).length;

  const rotateItem = (uid: string, delta: number) => {
    setItems((prev) =>
      prev.map((it) =>
        it.uid === uid
          ? { ...it, rotationDelta: (it.rotationDelta + delta) % 360 }
          : it
      )
    );
  };

  const duplicateItem = (idx: number) => {
    setItems((prev) => {
      const target = prev[idx];
      const clone: OrganizeItem = {
        ...target,
        uid: `dup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        selected: false,
      };
      return [...prev.slice(0, idx + 1), clone, ...prev.slice(idx + 1)];
    });
  };

  const deleteItem = (uid: string) => {
    if (items.length <= 1) {
      onToast('A PDF must keep at least one page.');
      return;
    }
    setItems((prev) => prev.filter((it) => it.uid !== uid));
  };

  const insertBlankAfter = (idx: number) => {
    const blank: OrganizeItem = {
      uid: `blank-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sourceIndex: -1,
      rotationDelta: 0,
      selected: false,
    };
    setItems((prev) => [...prev.slice(0, idx + 1), blank, ...prev.slice(idx + 1)]);
  };

  const moveItem = (from: number, to: number) => {
    if (from === to || to < 0 || to >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const handleExtractSelected = async () => {
    const selected = items
      .filter((i) => i.selected && i.sourceIndex >= 0)
      .map((i) => i.sourceIndex);
    if (!selected.length) return;
    const bytes = await extractPdfPages(doc.data, selected);
    const name = `${doc.name.replace(/\.pdf$/i, '')}_selected.pdf`;
    triggerDownload(bytes, name, 'application/pdf');
    onToast(`Extracted ${selected.length} page(s) to ${name}`);
  };

  const handleApply = async () => {
    setSaving(true);
    try {
      const plan = items.map((i) => ({
        sourceIndex: i.sourceIndex,
        rotationDelta: i.rotationDelta,
      }));
      const newData = await applyPageOrganizePlan(doc.data, plan);
      await onSaveOrganized(newData, items.length);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#E5E7EB] dark:bg-[#0D0E11] text-[#18191C] dark:text-[#F0F2F5]">
      <header className="sticky top-0 z-20 h-14 px-4 sm:px-6 bg-white dark:bg-[#1A1C21] border-b border-[#E2E4E8] dark:border-[#2B2E36] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Editor</span>
          </button>
          <span className="text-sm font-semibold truncate">
            Organize Pages · {doc.name}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {selectedCount > 0 && (
            <button
              type="button"
              onClick={handleExtractSelected}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Extract ({selectedCount})
            </button>
          )}
          <button
            type="button"
            onClick={() => insertBlankAfter(items.length - 1)}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer whitespace-nowrap"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            Add Blank
          </button>
          <button
            type="button"
            disabled={saving || loading}
            onClick={handleApply}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#C83228] hover:bg-[#A92820] disabled:opacity-40 text-white cursor-pointer whitespace-nowrap"
          >
            <Check className="w-3.5 h-3.5" />
            {saving ? 'Applying…' : 'Save Page Order'}
          </button>
        </div>
      </header>

      <div className="max-w-7xl w-full mx-auto p-5 sm:p-8 flex-1">
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
            {Array.from({ length: Math.min(8, doc.pageCount) }).map((_, i) => (
              <div
                key={i}
                className="aspect-[3/4] rounded-xl bg-white/60 dark:bg-[#1A1C21] animate-pulse"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
            {items.map((item, idx) => (
              <div
                key={item.uid}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIdx !== null) moveItem(dragIdx, idx);
                  setDragIdx(null);
                }}
                className={`group rounded-xl border bg-white dark:bg-[#1A1C21] p-2.5 flex flex-col gap-2 transition-all cursor-grab active:cursor-grabbing ${
                  item.selected
                    ? 'border-[#C83228] ring-2 ring-[#C83228]/25'
                    : 'border-[#D4D7DD] dark:border-[#2B2E36] hover:border-[#9399A5]'
                }`}
              >
                <div
                  onClick={() =>
                    setItems((prev) =>
                      prev.map((x) =>
                        x.uid === item.uid ? { ...x, selected: !x.selected } : x
                      )
                    )
                  }
                  className="relative aspect-[3/4] bg-[#F4F5F7] dark:bg-[#121316] rounded-lg overflow-hidden flex items-center justify-center"
                >
                  {item.thumb ? (
                    <img
                      src={item.thumb}
                      alt={`Page ${idx + 1}`}
                      className="max-h-full max-w-full object-contain transition-transform duration-150"
                      style={{ transform: `rotate(${item.rotationDelta}deg)` }}
                    />
                  ) : (
                    <span className="text-xs text-[#646973] dark:text-[#9399A5]">
                      Blank Page
                    </span>
                  )}
                  <span className="absolute top-1.5 left-1.5 font-mono tabular-nums text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#18191C]/80 text-white">
                    {idx + 1}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[#646973] dark:text-[#9399A5]">
                  <button
                    type="button"
                    onClick={() => rotateItem(item.uid, -90)}
                    className="p-1.5 rounded hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
                    title="Rotate left 90°"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => rotateItem(item.uid, 90)}
                    className="p-1.5 rounded hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
                    title="Rotate right 90°"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => duplicateItem(idx)}
                    className="p-1.5 rounded hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
                    title="Duplicate page"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertBlankAfter(idx)}
                    className="p-1.5 rounded hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
                    title="Insert blank after"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteItem(item.uid)}
                    className="p-1.5 rounded hover:text-[#C83228] hover:bg-[#C83228]/10 cursor-pointer"
                    title="Delete page"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
