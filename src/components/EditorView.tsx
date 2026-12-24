import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type * as pdfjsLib from 'pdfjs-dist';
import {
  ArrowLeft,
  ArrowRightLeft,
  ArrowUpRight,
  Bookmark,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Circle,
  Copy,
  Download,
  Eraser,
  EyeOff,
  FileText,
  Hand,
  Highlighter,
  Image as ImageIcon,
  Keyboard,
  LayoutGrid,
  Layers,
  MessageSquare,
  Minus,
  Moon,
  MousePointer2,
  PanelLeft,
  PanelRight,
  PenTool,
  Plus,
  Printer,
  Redo2,
  RotateCw,
  Save,
  Search,
  Square,
  Stamp,
  Sun,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
  Info,
  Calendar,
} from 'lucide-react';
import {
  destroyPdfProxy,
  exportAnnotatedPdf,
  openPdfJsDocument,
  renderPageThumbnail,
  searchPdfText,
  type SearchHit,
} from '../lib/pdfEngine';
import { applyPageOrganizePlan } from '../lib/converters';
import { formatBytes, triggerDownload } from '../lib/storage';
import type {
  Annotation,
  BookmarkItem,
  ConvertTab,
  DrawPoint,
  ExportOptions,
  PDFDocumentRecord,
  SavedSignature,
  ToolStyleDefaults,
  ToolType,
} from '../types';
import { AnnotationOverlay } from './AnnotationOverlay';
import { ExportModal } from './ExportModal';
import { SignatureModal } from './SignatureModal';

const STAMP_PRESETS = [
  { text: 'APPROVED', color: '#16A34A' },
  { text: 'CONFIDENTIAL', color: '#C83228' },
  { text: 'DRAFT', color: '#646973' },
  { text: 'FINAL', color: '#1D4ED8' },
  { text: 'PAID', color: '#059669' },
  { text: 'VOID', color: '#991B1B' },
  { text: 'REVIEWED', color: '#7C3AED' },
  { text: 'SIGN HERE', color: '#D97706' },
];

const QUICK_COLORS = [
  '#18191C',
  '#C83228',
  '#1D4ED8',
  '#16A34A',
  '#D97706',
  '#7C3AED',
  '#FFFFFF',
];

const HIGHLIGHT_COLORS = ['#FACC15', '#4ADE80', '#60A5FA', '#F472B6', '#FB923C'];

interface EditorViewProps {
  doc: PDFDocumentRecord;
  savedSignatures: SavedSignature[];
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onBackToLibrary: () => void;
  onOpenConvert: (tab?: ConvertTab) => void;
  onOpenOrganize: () => void;
  onOpenShortcuts: () => void;
  onSaveDoc: (updated: PDFDocumentRecord) => Promise<void>;
  onSaveSignatureToVault: (sig: SavedSignature) => Promise<void>;
  onDeleteSignatureFromVault: (id: string) => Promise<void>;
  onOpenFilePicker: () => void;
  onToast: (msg: string) => void;
}

export const EditorView: React.FC<EditorViewProps> = ({
  doc,
  savedSignatures,
  theme,
  onToggleTheme,
  onBackToLibrary,
  onOpenConvert,
  onOpenOrganize,
  onOpenShortcuts,
  onSaveDoc,
  onSaveSignatureToVault,
  onDeleteSignatureFromVault,
  onOpenFilePicker,
  onToast,
}) => {
  const [pdfProxy, setPdfProxy] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pageSizes, setPageSizes] = useState<Array<{ w: number; h: number }>>([]);
  const [currentPage, setCurrentPage] = useState(0);
  const [zoom, setZoom] = useState(1.1);
  const [thumbnails, setThumbnails] = useState<Record<number, string>>({});

  const [docName, setDocName] = useState(doc.name);
  const [annotations, setAnnotations] = useState<Annotation[]>(doc.annotations);
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(doc.bookmarks);
  const [auditLog, setAuditLog] = useState(doc.auditLog);
  const [signedFlag, setSignedFlag] = useState(doc.signed);

  // Undo / Redo stacks
  const [undoStack, setUndoStack] = useState<Annotation[][]>([]);
  const [redoStack, setRedoStack] = useState<Annotation[][]>([]);
  const [clipboard, setClipboard] = useState<Annotation | null>(null);

  const [tool, setTool] = useState<ToolType>('select');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [styles, setStyles] = useState<ToolStyleDefaults>({
    color: '#18191C',
    strokeColor: '#C83228',
    strokeWidth: 2.2,
    fontSize: 12,
    fontFamily: 'helvetica',
    opacity: 1,
    highlightColor: '#FACC15',
    stampText: 'APPROVED',
    stampColor: '#16A34A',
    authorName: 'Local User',
  });

  // Panels & modals
  const [leftOpen, setLeftOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [rightOpen, setRightOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : false
  );
  const [leftTab, setLeftTab] = useState<'pages' | 'search' | 'bookmarks' | 'notes'>('pages');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [newBookmarkTitle, setNewBookmarkTitle] = useState('');

  const [showSignModal, setShowSignModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showPropsModal, setShowPropsModal] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [saveLabel, setSaveLabel] = useState<'Saved' | 'Saving…' | 'Unsaved'>('Saved');
  const [pageInput, setPageInput] = useState('1');

  // Canvas refs
  const mainScrollRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);
  const panStateRef = useRef<{ sx: number; sy: number; sl: number; st: number } | null>(null);

  // Draft creation state (draw / rect / line)
  const draftOriginRef = useRef<DrawPoint | null>(null);
  const draftPointsRef = useRef<DrawPoint[]>([]);
  const [draftPreview, setDraftPreview] = useState<{
    type: 'rect' | 'line' | 'draw';
    color: string;
    x: number;
    y: number;
    w: number;
    h: number;
    x2?: number;
    y2?: number;
    points?: DrawPoint[];
    strokeWidth?: number;
  } | null>(null);

  // Load PDF document proxy
  useEffect(() => {
    let active = true;
    let loaded: pdfjsLib.PDFDocumentProxy | null = null;
    (async () => {
      const pdf = await openPdfJsDocument(doc.data);
      if (!active) {
        await destroyPdfProxy(pdf);
        return;
      }
      loaded = pdf;
      const sizes: Array<{ w: number; h: number }> = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const p = await pdf.getPage(i);
        const vp = p.getViewport({ scale: 1 });
        sizes.push({ w: vp.width, h: vp.height });
      }
      setPageSizes(sizes);
      setPdfProxy(pdf);
      setCurrentPage((prev) => Math.min(prev, Math.max(0, pdf.numPages - 1)));
      setThumbnails({});

      // Lazy-render thumbnails cleanly
      for (let i = 0; i < pdf.numPages; i++) {
        const thumb = await renderPageThumbnail(pdf, i, 150);
        if (!active) break;
        setThumbnails((prev) => ({ ...prev, [i]: thumb }));
      }
    })();
    return () => {
      active = false;
      void destroyPdfProxy(loaded);
    };
  }, [doc.id, doc.data]);

  // Sync doc state when switching docs
  useEffect(() => {
    setDocName(doc.name);
    setAnnotations(doc.annotations);
    setBookmarks(doc.bookmarks);
    setAuditLog(doc.auditLog);
    setSignedFlag(doc.signed);
    setUndoStack([]);
    setRedoStack([]);
    setSelectedId(null);
  }, [doc.id]);

  // Sync page input field
  useEffect(() => {
    setPageInput(String(currentPage + 1));
  }, [currentPage]);

  // Render active page to HiDPI canvas
  const pageSize = pageSizes[currentPage] || { w: 612, h: 792 };
  const displayWidthPx = Math.round(pageSize.w * zoom);
  const displayHeightPx = Math.round(pageSize.h * zoom);

  useEffect(() => {
    if (!pdfProxy || !canvasRef.current) return;
    let cancelled = false;
    (async () => {
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore
        }
      }
      const page = await pdfProxy.getPage(currentPage + 1);
      if (cancelled) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const vp = page.getViewport({ scale: zoom * dpr });
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = Math.max(1, Math.floor(vp.width));
      canvas.height = Math.max(1, Math.floor(vp.height));
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const task = page.render({ canvasContext: ctx, viewport: vp, canvas });
      renderTaskRef.current = task;
      try {
        await task.promise;
      } catch {
        // cancelled render
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdfProxy, currentPage, zoom]);

  // Debounced auto-save to IndexedDB
  const persistNow = useCallback(async () => {
    setSaveLabel('Saving…');
    await onSaveDoc({
      ...doc,
      name: docName.trim() || doc.name,
      annotations,
      bookmarks,
      auditLog,
      signed: signedFlag,
      thumbnailDataUrl: thumbnails[0] || doc.thumbnailDataUrl,
      updatedAt: Date.now(),
    });
    setSaveLabel('Saved');
  }, [doc, docName, annotations, bookmarks, auditLog, signedFlag, thumbnails, onSaveDoc]);

  const initialMountRef = useRef(true);
  useEffect(() => {
    if (initialMountRef.current) {
      initialMountRef.current = false;
      return;
    }
    setSaveLabel('Unsaved');
    const timer = setTimeout(() => {
      void persistNow();
    }, 850);
    return () => clearTimeout(timer);
  }, [annotations, bookmarks, auditLog, signedFlag, docName]);

  const pushUndo = useCallback((snapshot: Annotation[]) => {
    setUndoStack((prev) => [...prev.slice(-39), snapshot]);
    setRedoStack([]);
  }, []);

  const addAnnotation = useCallback(
    (ann: Annotation) => {
      pushUndo(annotations);
      setAnnotations((prev) => [...prev, ann]);
      setSelectedId(ann.id);
    },
    [annotations, pushUndo]
  );

  const updateAnnotation = useCallback(
    (id: string, patch: Partial<Annotation>, recordUndo = true) => {
      if (recordUndo) pushUndo(annotations);
      setAnnotations((prev) =>
        prev.map((a) => (a.id === id ? ({ ...a, ...patch } as Annotation) : a))
      );
    },
    [annotations, pushUndo]
  );

  const deleteAnnotation = useCallback(
    (id: string) => {
      pushUndo(annotations);
      setAnnotations((prev) => prev.filter((a) => a.id !== id));
      if (selectedId === id) setSelectedId(null);
    },
    [annotations, pushUndo, selectedId]
  );

  const handleUndo = useCallback(() => {
    if (!undoStack.length) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, annotations]);
    setAnnotations(prev);
  }, [undoStack, annotations]);

  const handleRedo = useCallback(() => {
    if (!redoStack.length) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, annotations]);
    setAnnotations(next);
  }, [redoStack, annotations]);

  const fitWidth = useCallback(() => {
    const el = mainScrollRef.current;
    if (!el || !pageSize.w) return;
    const avail = Math.max(240, el.clientWidth - 48);
    setZoom(Number(Math.max(0.35, Math.min(3.5, avail / pageSize.w)).toFixed(2)));
  }, [pageSize.w]);

  const fitPage = useCallback(() => {
    const el = mainScrollRef.current;
    if (!el || !pageSize.w || !pageSize.h) return;
    const availW = Math.max(240, el.clientWidth - 48);
    const availH = Math.max(240, el.clientHeight - 48);
    setZoom(
      Number(
        Math.max(0.3, Math.min(3.5, Math.min(availW / pageSize.w, availH / pageSize.h))).toFixed(2)
      )
    );
  }, [pageSize.w, pageSize.h]);

  // Fit width automatically on mobile/narrow viewports when doc loads
  useEffect(() => {
    if (pageSizes.length > 0 && window.innerWidth < 768) {
      fitWidth();
    }
  }, [pageSizes.length]);

  const rotateCurrentPage = useCallback(
    async (delta: number) => {
      const plan = pageSizes.map((_, idx) => ({
        sourceIndex: idx,
        rotationDelta: idx === currentPage ? delta : 0,
      }));
      const newData = await applyPageOrganizePlan(doc.data, plan);
      await onSaveDoc({
        ...doc,
        data: newData,
        sizeBytes: newData.byteLength,
        annotations,
        bookmarks,
        auditLog,
        signed: signedFlag,
        updatedAt: Date.now(),
      });
      onToast(`Rotated page ${currentPage + 1} by ${delta > 0 ? '+90°' : '-90°'}`);
    },
    [pageSizes, currentPage, doc, annotations, bookmarks, auditLog, signedFlag, onSaveDoc, onToast]
  );

  // Adobe Acrobat-compatible keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();

      if (e.key === 'Escape') {
        if (showSignModal) return setShowSignModal(false);
        if (showExportModal) return setShowExportModal(false);
        if (showPropsModal) return setShowPropsModal(false);
        setSelectedId(null);
        setTool('select');
        return;
      }

      if (mod && k === 's') {
        e.preventDefault();
        if (e.shiftKey) {
          setShowExportModal(true);
        } else {
          void persistNow();
          onToast('Saved locally to browser vault.');
        }
        return;
      }
      if (mod && k === 'o') {
        e.preventDefault();
        onOpenFilePicker();
        return;
      }
      if (mod && k === 'p') {
        e.preventDefault();
        window.print();
        return;
      }
      if (mod && k === 'f') {
        e.preventDefault();
        setLeftOpen(true);
        setLeftTab('search');
        setTimeout(() => searchInputRef.current?.focus(), 60);
        return;
      }
      if (mod && k === 'd' && !e.altKey) {
        e.preventDefault();
        setShowPropsModal(true);
        return;
      }
      if (mod && e.altKey && k === 'd') {
        e.preventDefault();
        onToggleTheme();
        return;
      }
      if (mod && k === 'z') {
        if (inInput) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mod && k === 'y' && !inInput) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && (k === '=' || k === '+')) {
        e.preventDefault();
        setZoom((z) => Number(Math.min(3.5, z + 0.15).toFixed(2)));
        return;
      }
      if (mod && k === '-') {
        e.preventDefault();
        setZoom((z) => Number(Math.max(0.3, z - 0.15).toFixed(2)));
        return;
      }
      if (mod && k === '0') {
        e.preventDefault();
        fitPage();
        return;
      }
      if (mod && k === '1') {
        e.preventDefault();
        setZoom(1);
        return;
      }
      if (mod && k === 'l') {
        e.preventDefault();
        fitWidth();
        return;
      }
      if (mod && e.shiftKey && k === 'r') {
        e.preventDefault();
        void rotateCurrentPage(90);
        return;
      }
      if (e.key === 'F4') {
        e.preventDefault();
        setLeftOpen((o) => !o);
        return;
      }

      if (inInput) return;

      if (mod && k === 'c' && selectedId) {
        const found = annotations.find((a) => a.id === selectedId);
        if (found) {
          setClipboard(found);
          onToast('Copied annotation.');
        }
        return;
      }
      if (mod && k === 'v' && clipboard) {
        e.preventDefault();
        const clone: Annotation = {
          ...clipboard,
          id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          pageIndex: currentPage,
          x: Math.min(0.85, clipboard.x + 0.03),
          y: Math.min(0.85, clipboard.y + 0.03),
          createdAt: Date.now(),
        };
        addAnnotation(clone);
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault();
        deleteAnnotation(selectedId);
        return;
      }

      if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setCurrentPage((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        setCurrentPage((p) => Math.min(Math.max(0, pageSizes.length - 1), p + 1));
      } else if (e.key === 'Home') {
        setCurrentPage(0);
      } else if (e.key === 'End') {
        setCurrentPage(Math.max(0, pageSizes.length - 1));
      } else if (e.key === '?') {
        onOpenShortcuts();
      } else if (!mod && !e.altKey) {
        const map: Record<string, ToolType> = {
          v: 'select',
          h: 'hand',
          t: 'text',
          w: 'whiteout',
          u: 'highlight',
          d: 'draw',
          s: 'stamp',
          r: 'redact',
          n: 'note',
          f: 'formText',
        };
        if (k === 'e') {
          setShowSignModal(true);
        } else if (k === 'i') {
          imageInputRef.current?.click();
        } else if (map[k]) {
          setTool(map[k]);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showSignModal,
    showExportModal,
    showPropsModal,
    selectedId,
    annotations,
    clipboard,
    currentPage,
    pageSizes.length,
    persistNow,
    onOpenFilePicker,
    onToggleTheme,
    handleUndo,
    handleRedo,
    fitPage,
    fitWidth,
    rotateCurrentPage,
    addAnnotation,
    deleteAnnotation,
    onOpenShortcuts,
    onToast,
  ]);

  // Pointer creation handlers on active page overlay
  const handleCanvasPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    pt: DrawPoint
  ) => {
    if (tool === 'hand') {
      const el = mainScrollRef.current;
      if (!el) return;
      panStateRef.current = {
        sx: e.clientX,
        sy: e.clientY,
        sl: el.scrollLeft,
        st: el.scrollTop,
      };
      e.currentTarget.setPointerCapture?.(e.pointerId);
      return;
    }

    if (tool === 'select') return;

    const uid = `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    if (tool === 'text' || tool === 'date' || tool === 'formText') {
      const isDate = tool === 'date';
      addAnnotation({
        id: uid,
        type: tool,
        pageIndex: currentPage,
        x: Math.min(0.75, pt.x),
        y: Math.min(0.92, pt.y),
        width: isDate ? 0.2 : 0.28,
        height: tool === 'formText' ? 0.042 : 0.055,
        text: isDate
          ? new Date().toLocaleDateString(undefined, {
              year: 'numeric',
              month: 'short',
              day: 'numeric',
            })
          : tool === 'formText'
            ? ''
            : 'Click to edit text',
        fontSize: styles.fontSize,
        fontFamily: styles.fontFamily,
        color: styles.color,
        backgroundColor: 'transparent',
        opacity: styles.opacity,
        createdAt: Date.now(),
        fieldName: tool === 'formText' ? `field_${Date.now()}` : undefined,
      });
      setTool('select');
      setRightOpen(true);
      return;
    }

    if (tool === 'stamp') {
      addAnnotation({
        id: uid,
        type: 'stamp',
        pageIndex: currentPage,
        x: Math.max(0.02, Math.min(0.7, pt.x - 0.12)),
        y: Math.max(0.02, Math.min(0.88, pt.y - 0.04)),
        width: 0.26,
        height: 0.085,
        text: styles.stampText,
        subtext: new Date().toLocaleDateString(),
        color: styles.stampColor,
        style: 'outline',
        rotation: -7,
        opacity: 0.92,
        createdAt: Date.now(),
      });
      setTool('select');
      return;
    }

    if (tool === 'note') {
      addAnnotation({
        id: uid,
        type: 'note',
        pageIndex: currentPage,
        x: Math.min(0.94, pt.x),
        y: Math.min(0.94, pt.y),
        width: 0.045,
        height: 0.04,
        text: 'New review comment…',
        color: '#D97706',
        opacity: 1,
        author: styles.authorName,
        createdAt: Date.now(),
      });
      setTool('select');
      setLeftOpen(true);
      setLeftTab('notes');
      setRightOpen(true);
      return;
    }

    if (tool === 'check' || tool === 'cross' || tool === 'dot' || tool === 'formCheck') {
      addAnnotation({
        id: uid,
        type: tool,
        pageIndex: currentPage,
        x: Math.max(0, pt.x - 0.018),
        y: Math.max(0, pt.y - 0.016),
        width: 0.036,
        height: 0.032,
        color: tool === 'check' || tool === 'formCheck' ? '#16A34A' : styles.color,
        opacity: 1,
        checked: true,
        createdAt: Date.now(),
      });
      return;
    }

    if (tool === 'sign') {
      setShowSignModal(true);
      return;
    }
    if (tool === 'image') {
      imageInputRef.current?.click();
      return;
    }

    // Drag-to-draw tools
    e.currentTarget.setPointerCapture?.(e.pointerId);
    draftOriginRef.current = pt;
    if (tool === 'draw') {
      draftPointsRef.current = [pt];
      setDraftPreview({
        type: 'draw',
        color: styles.strokeColor,
        x: pt.x,
        y: pt.y,
        w: 0,
        h: 0,
        points: [pt],
        strokeWidth: styles.strokeWidth,
      });
    } else if (tool === 'line' || tool === 'arrow') {
      setDraftPreview({
        type: 'line',
        color: styles.strokeColor,
        x: pt.x,
        y: pt.y,
        w: 0,
        h: 0,
        x2: pt.x,
        y2: pt.y,
      });
    } else {
      setDraftPreview({
        type: 'rect',
        color:
          tool === 'highlight'
            ? styles.highlightColor
            : tool === 'redact'
              ? '#000000'
              : tool === 'whiteout'
                ? '#94A3B8'
                : styles.strokeColor,
        x: pt.x,
        y: pt.y,
        w: 0,
        h: 0,
      });
    }
  };

  const handleCanvasPointerMove = (
    e: React.PointerEvent<HTMLDivElement>,
    pt: DrawPoint
  ) => {
    if (tool === 'hand' && panStateRef.current && mainScrollRef.current) {
      mainScrollRef.current.scrollLeft =
        panStateRef.current.sl - (e.clientX - panStateRef.current.sx);
      mainScrollRef.current.scrollTop =
        panStateRef.current.st - (e.clientY - panStateRef.current.sy);
      return;
    }
    if (!draftOriginRef.current) return;
    const o = draftOriginRef.current;

    if (tool === 'draw') {
      draftPointsRef.current.push(pt);
      setDraftPreview({
        type: 'draw',
        color: styles.strokeColor,
        x: o.x,
        y: o.y,
        w: 0,
        h: 0,
        points: [...draftPointsRef.current],
        strokeWidth: styles.strokeWidth,
      });
    } else if (tool === 'line' || tool === 'arrow') {
      setDraftPreview({
        type: 'line',
        color: styles.strokeColor,
        x: o.x,
        y: o.y,
        w: 0,
        h: 0,
        x2: pt.x,
        y2: pt.y,
      });
    } else {
      setDraftPreview({
        type: 'rect',
        color:
          tool === 'highlight'
            ? styles.highlightColor
            : tool === 'redact'
              ? '#000000'
              : tool === 'whiteout'
                ? '#94A3B8'
                : styles.strokeColor,
        x: Math.min(o.x, pt.x),
        y: Math.min(o.y, pt.y),
        w: Math.abs(pt.x - o.x),
        h: Math.abs(pt.y - o.y),
      });
    }
  };

  const handleCanvasPointerUp = () => {
    if (tool === 'hand') {
      panStateRef.current = null;
      return;
    }
    const preview = draftPreview;
    draftOriginRef.current = null;
    setDraftPreview(null);
    if (!preview) return;

    const uid = `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    if (tool === 'draw' && preview.points && preview.points.length > 1) {
      const xs = preview.points.map((p) => p.x);
      const ys = preview.points.map((p) => p.y);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      addAnnotation({
        id: uid,
        type: 'draw',
        pageIndex: currentPage,
        x: minX,
        y: minY,
        width: Math.max(0.02, Math.max(...xs) - minX),
        height: Math.max(0.02, Math.max(...ys) - minY),
        points: preview.points,
        color: styles.strokeColor,
        strokeWidth: styles.strokeWidth,
        opacity: styles.opacity,
        createdAt: Date.now(),
      });
      draftPointsRef.current = [];
      return;
    }

    if ((tool === 'line' || tool === 'arrow') && preview.x2 !== undefined && preview.y2 !== undefined) {
      if (Math.hypot(preview.x2 - preview.x, preview.y2 - preview.y) < 0.015) return;
      addAnnotation({
        id: uid,
        type: tool,
        pageIndex: currentPage,
        x: preview.x,
        y: preview.y,
        x2: preview.x2,
        y2: preview.y2,
        width: Math.abs(preview.x2 - preview.x),
        height: Math.abs(preview.y2 - preview.y),
        color: styles.strokeColor,
        strokeWidth: styles.strokeWidth,
        opacity: styles.opacity,
        createdAt: Date.now(),
      });
      return;
    }

    if (preview.w < 0.012 || preview.h < 0.01) return;

    if (tool === 'highlight' || tool === 'whiteout' || tool === 'redact' || tool === 'rect' || tool === 'circle') {
      addAnnotation({
        id: uid,
        type: tool,
        pageIndex: currentPage,
        x: preview.x,
        y: preview.y,
        width: preview.w,
        height: preview.h,
        color:
          tool === 'whiteout'
            ? '#FFFFFF'
            : tool === 'highlight'
              ? styles.highlightColor
              : tool === 'redact'
                ? '#000000'
                : styles.strokeColor,
        strokeColor: styles.strokeColor,
        strokeWidth: styles.strokeWidth,
        filled: false,
        opacity: tool === 'highlight' ? 0.38 : 1,
        label: tool === 'redact' ? 'REDACTED' : undefined,
        createdAt: Date.now(),
      });
      if (tool === 'redact') {
        onToast('Redaction marked — it will be permanently burned in on Export.');
      }
    }
  };

  const handleInsertImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const aspect = img.naturalHeight / Math.max(1, img.naturalWidth);
        const w = 0.28;
        const h = Math.min(0.5, w * aspect * (pageSize.w / pageSize.h));
        addAnnotation({
          id: `img-${Date.now()}`,
          type: 'image',
          pageIndex: currentPage,
          x: 0.35,
          y: 0.35,
          width: w,
          height: h,
          dataUrl,
          opacity: 1,
          createdAt: Date.now(),
        });
        setTool('select');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleApplySignature = (payload: {
    dataUrl: string;
    kind: 'signature' | 'initials';
    signerName: string;
    reason: string;
    location: string;
    applyAllPages: boolean;
  }) => {
    const targetPages = payload.applyAllPages
      ? pageSizes.map((_, i) => i)
      : [currentPage];
    const nowIso = new Date().toISOString();
    pushUndo(annotations);
    const created: Annotation[] = targetPages.map((pIdx) => ({
      id: `sig-${Date.now()}-${pIdx}-${Math.random().toString(36).slice(2, 5)}`,
      type: 'sign',
      pageIndex: pIdx,
      x: payload.kind === 'initials' ? 0.74 : 0.14,
      y: payload.kind === 'initials' ? 0.85 : 0.72,
      width: payload.kind === 'initials' ? 0.14 : 0.28,
      height: payload.kind === 'initials' ? 0.065 : 0.085,
      dataUrl: payload.dataUrl,
      opacity: 1,
      createdAt: Date.now(),
      signatureMeta: {
        signerName: payload.signerName,
        reason: payload.reason,
        location: payload.location,
        signedAt: nowIso,
        kind: payload.kind,
      },
    }));
    setAnnotations((prev) => [...prev, ...created]);
    setSelectedId(created[0]?.id || null);
    setSignedFlag(true);
    setAuditLog((prev) => [
      ...prev,
      {
        id: `audit-${Date.now()}`,
        signerName: payload.signerName,
        reason: payload.reason,
        location: payload.location,
        signedAt: nowIso,
        pageIndex: currentPage,
        sha256Before: doc.originalSha256 || 'computed-on-export',
      },
    ]);
    setTool('select');
    onToast(
      payload.applyAllPages
        ? `Placed ${payload.kind} on all ${targetPages.length} pages.`
        : `Placed ${payload.kind} on page ${currentPage + 1}. Drag to position.`
    );
  };

  const handleRunSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!searchQuery.trim()) {
      setSearchHits([]);
      return;
    }
    setSearching(true);
    try {
      const hits = await searchPdfText(doc.data, searchQuery);
      setSearchHits(hits);
      if (hits.length > 0) setCurrentPage(hits[0].pageIndex);
    } finally {
      setSearching(false);
    }
  };

  const handleExport = async (options: ExportOptions) => {
    setExporting(true);
    try {
      const bytes = await exportAnnotatedPdf(
        doc.data,
        annotations,
        options,
        auditLog,
        docName
      );
      const outName = options.fileName || `${docName.replace(/\.pdf$/i, '')}_edited.pdf`;
      triggerDownload(bytes, outName, 'application/pdf');
      setShowExportModal(false);
      onToast(`Exported ${outName} (${formatBytes(bytes.byteLength)})`);
    } catch (err) {
      onToast(`Export failed: ${(err as Error).message}`);
    } finally {
      setExporting(false);
    }
  };

  const selectedAnn = useMemo(
    () => annotations.find((a) => a.id === selectedId) || null,
    [annotations, selectedId]
  );

  const hasRedactions = annotations.some((a) => a.type === 'redact');
  const hasSignatures = annotations.some((a) => a.type === 'sign');

  const toolGroups: Array<{
    id: ToolType;
    label: string;
    shortcut?: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'select', label: 'Select', shortcut: 'V', icon: MousePointer2 },
    { id: 'hand', label: 'Hand / Pan', shortcut: 'H', icon: Hand },
    { id: 'text', label: 'Edit / Add Text', shortcut: 'T', icon: Type },
    { id: 'whiteout', label: 'Whiteout', shortcut: 'W', icon: Eraser },
    { id: 'highlight', label: 'Highlight', shortcut: 'U', icon: Highlighter },
    { id: 'draw', label: 'Draw Ink', shortcut: 'D', icon: PenTool },
    { id: 'arrow', label: 'Arrow', icon: ArrowUpRight },
    { id: 'rect', label: 'Rectangle', icon: Square },
    { id: 'circle', label: 'Ellipse', icon: Circle },
    { id: 'line', label: 'Line', icon: Minus },
    { id: 'sign', label: 'Sign', shortcut: 'E', icon: PenTool },
    { id: 'stamp', label: 'Stamp', shortcut: 'S', icon: Stamp },
    { id: 'redact', label: 'Redact', shortcut: 'R', icon: EyeOff },
    { id: 'note', label: 'Note', shortcut: 'N', icon: MessageSquare },
    { id: 'image', label: 'Image', shortcut: 'I', icon: ImageIcon },
    { id: 'check', label: 'Checkmark', icon: Check },
    { id: 'date', label: 'Date', icon: Calendar },
    { id: 'formText', label: 'Form Field', shortcut: 'F', icon: CheckSquare },
  ];

  const cursorClass =
    tool === 'hand'
      ? 'cursor-grab active:cursor-grabbing'
      : tool === 'select'
        ? 'cursor-default'
        : 'cursor-crosshair';

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-[#E5E7EB] dark:bg-[#0D0E11] text-[#18191C] dark:text-[#F0F2F5]">
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        onChange={handleInsertImageFile}
        className="hidden"
      />

      {/* TOP COMPACT ACROBAT HEADER (<= 52px on mobile) */}
      <header className="h-13 shrink-0 px-2.5 sm:px-4 bg-white dark:bg-[#1A1C21] border-b border-[#E2E4E8] dark:border-[#2B2E36] flex items-center justify-between gap-2 z-30">
        {/* Left: Back + Title */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={async () => {
              await persistNow();
              onBackToLibrary();
            }}
            className="p-2 rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer shrink-0"
            title="Back to Library"
            aria-label="Back to Library"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setLeftOpen((o) => !o)}
            className={`hidden md:inline-flex p-2 rounded-lg cursor-pointer shrink-0 ${
              leftOpen
                ? 'bg-[#F4F5F7] dark:bg-[#24272E] text-[#C83228] dark:text-[#E0463B]'
                : 'hover:bg-[#F4F5F7] dark:hover:bg-[#24272E]'
            }`}
            title="Toggle sidebar (F4)"
          >
            <PanelLeft className="w-4 h-4" />
          </button>
          <input
            type="text"
            value={docName}
            onChange={(e) => setDocName(e.target.value)}
            aria-label="Document title"
            className="text-xs sm:text-sm font-semibold bg-transparent border border-transparent hover:border-[#E2E4E8] dark:hover:border-[#2B2E36] focus:border-[#C83228] focus:outline-none rounded px-1.5 py-1 min-w-[90px] max-w-[190px] sm:max-w-[260px] truncate"
          />
          <span className="hidden xl:inline text-[11px] text-[#646973] dark:text-[#9399A5] font-mono whitespace-nowrap">
            {saveLabel}
          </span>
        </div>

        {/* Center: Undo/Redo + Page Stepper + Zoom (desktop) */}
        <div className="hidden md:flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleUndo}
            disabled={!undoStack.length}
            className="p-1.5 rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] disabled:opacity-30 cursor-pointer"
            title="Undo (Ctrl/Cmd+Z)"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!redoStack.length}
            className="p-1.5 rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] disabled:opacity-30 cursor-pointer"
            title="Redo (Ctrl/Cmd+Shift+Z)"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <div className="h-5 w-px bg-[#E2E4E8] dark:bg-[#2B2E36] mx-1" />

          <button
            type="button"
            onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
            disabled={currentPage <= 0}
            className="p-1.5 rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] disabled:opacity-30 cursor-pointer"
            title="Previous page (←)"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-1 text-xs font-mono tabular-nums">
            <input
              type="text"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={() => {
                const n = parseInt(pageInput, 10);
                if (!isNaN(n) && n >= 1 && n <= pageSizes.length) {
                  setCurrentPage(n - 1);
                } else {
                  setPageInput(String(currentPage + 1));
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
              className="w-10 text-center py-1 rounded border border-[#E2E4E8] dark:border-[#2B2E36] bg-[#F4F5F7] dark:bg-[#121316]"
            />
            <span className="text-[#646973] dark:text-[#9399A5]">
              / {pageSizes.length || doc.pageCount}
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              setCurrentPage((p) => Math.min(Math.max(0, pageSizes.length - 1), p + 1))
            }
            disabled={currentPage >= pageSizes.length - 1}
            className="p-1.5 rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] disabled:opacity-30 cursor-pointer"
            title="Next page (→)"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <div className="h-5 w-px bg-[#E2E4E8] dark:bg-[#2B2E36] mx-1" />

          <button
            type="button"
            onClick={() => setZoom((z) => Number(Math.max(0.3, z - 0.15).toFixed(2)))}
            className="p-1.5 rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
            title="Zoom out (Ctrl/Cmd+-)"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="px-2 py-1 text-xs font-mono tabular-nums rounded hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer min-w-[50px]"
            title="Actual size 100% (Ctrl/Cmd+1)"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Number(Math.min(3.5, z + 0.15).toFixed(2)))}
            className="p-1.5 rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
            title="Zoom in (Ctrl/Cmd++)"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={fitWidth}
            className="hidden lg:inline-flex px-2 py-1 text-[11px] font-medium rounded border border-[#E2E4E8] dark:border-[#2B2E36] hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer whitespace-nowrap"
            title="Fit width (Ctrl/Cmd+L)"
          >
            Fit
          </button>
        </div>

        {/* Right: Quick Studio Actions */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowSignModal(true)}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer whitespace-nowrap"
            title="Sign document (E)"
          >
            <PenTool className="w-3.5 h-3.5 text-[#C83228] dark:text-[#E0463B]" />
            <span>Sign</span>
          </button>
          <button
            type="button"
            onClick={onOpenOrganize}
            className="hidden lg:inline-flex p-2 rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
            title="Organize pages"
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onOpenConvert('pdf-to-text')}
            className="hidden lg:inline-flex p-2 rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
            title="Convert PDF"
          >
            <ArrowRightLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="hidden xl:inline-flex p-2 rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
            title="Print (Ctrl/Cmd+P)"
          >
            <Printer className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            className="p-2 rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
            title="Toggle Dark Mode"
            aria-label="Toggle Dark Mode"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onOpenShortcuts}
            className="hidden sm:inline-flex p-2 rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
            title="Keyboard shortcuts (?)"
          >
            <Keyboard className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setRightOpen((o) => !o)}
            className={`hidden md:inline-flex p-2 rounded-lg cursor-pointer ${
              rightOpen
                ? 'bg-[#F4F5F7] dark:bg-[#24272E] text-[#C83228] dark:text-[#E0463B]'
                : 'hover:bg-[#F4F5F7] dark:hover:bg-[#24272E]'
            }`}
            title="Toggle Inspector"
          >
            <PanelRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              void persistNow();
              onToast('Saved to local browser vault.');
            }}
            className="hidden sm:inline-flex p-2 rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
            title="Save locally (Ctrl/Cmd+S)"
          >
            <Save className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#C83228] hover:bg-[#A92820] text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export</span>
          </button>
        </div>
      </header>

      {/* BODY WORKSPACE */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Desktop Acrobat Left Tool Rail */}
        <aside className="hidden md:flex flex-col w-13 shrink-0 bg-white dark:bg-[#1A1C21] border-r border-[#E2E4E8] dark:border-[#2B2E36] py-2 items-center gap-1 overflow-y-auto">
          {toolGroups.map((t) => {
            const Icon = t.icon;
            const active = tool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  if (t.id === 'sign') {
                    setShowSignModal(true);
                  } else if (t.id === 'image') {
                    imageInputRef.current?.click();
                  } else {
                    setTool(t.id);
                    if (t.id !== 'select' && t.id !== 'hand') {
                      setRightOpen(true);
                    }
                  }
                }}
                title={`${t.label}${t.shortcut ? ` (${t.shortcut})` : ''}`}
                aria-label={t.label}
                className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                  active
                    ? 'bg-[#C83228] text-white shadow-sm'
                    : 'text-[#4B505A] dark:text-[#C4C8D0] hover:bg-[#F4F5F7] dark:hover:bg-[#24272E]'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}
        </aside>

        {/* Left Collapsible Sidebar: Pages / Search / Bookmarks / Notes */}
        {leftOpen && (
          <aside className="w-60 shrink-0 bg-white dark:bg-[#1A1C21] border-r border-[#E2E4E8] dark:border-[#2B2E36] flex flex-col z-20 absolute md:relative inset-y-0 left-0 shadow-xl md:shadow-none">
            <div className="flex items-center justify-between px-2 py-2 border-b border-[#E2E4E8] dark:border-[#2B2E36]">
              <div className="flex items-center gap-0.5 flex-1">
                {[
                  { id: 'pages', label: 'Pages', icon: Layers },
                  { id: 'search', label: 'Find', icon: Search },
                  { id: 'bookmarks', label: 'Marks', icon: Bookmark },
                  { id: 'notes', label: 'Notes', icon: MessageSquare },
                ].map((tb) => {
                  const Icon = tb.icon;
                  return (
                    <button
                      key={tb.id}
                      type="button"
                      onClick={() => setLeftTab(tb.id as typeof leftTab)}
                      className={`flex-1 py-1.5 rounded-md flex flex-col items-center gap-0.5 text-[10px] font-medium cursor-pointer ${
                        leftTab === tb.id
                          ? 'bg-[#F4F5F7] dark:bg-[#24272E] text-[#C83228] dark:text-[#E0463B]'
                          : 'text-[#646973] dark:text-[#9399A5] hover:text-[#18191C] dark:hover:text-[#F0F2F5]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {tb.label}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setLeftOpen(false)}
                className="md:hidden p-1.5 rounded hover:bg-[#F4F5F7] dark:hover:bg-[#24272E]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {leftTab === 'pages' && (
                <>
                  <div className="flex items-center justify-between text-[11px] text-[#646973] dark:text-[#9399A5]">
                    <span>{pageSizes.length || doc.pageCount} page(s)</span>
                    <button
                      type="button"
                      onClick={() => void rotateCurrentPage(90)}
                      className="inline-flex items-center gap-1 hover:text-[#18191C] dark:hover:text-white cursor-pointer"
                      title="Rotate current page clockwise"
                    >
                      <RotateCw className="w-3 h-3" /> Rotate
                    </button>
                  </div>
                  {Array.from({ length: pageSizes.length || doc.pageCount }).map((_, idx) => {
                    const count = annotations.filter((a) => a.pageIndex === idx).length;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setCurrentPage(idx)}
                        className={`w-full p-2 rounded-lg border flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                          currentPage === idx
                            ? 'border-[#C83228] bg-[#C83228]/5'
                            : 'border-[#E2E4E8] dark:border-[#2B2E36] hover:border-[#9399A5]'
                        }`}
                      >
                        <div className="w-full aspect-[3/4] bg-[#F4F5F7] dark:bg-[#121316] rounded overflow-hidden flex items-center justify-center">
                          {thumbnails[idx] ? (
                            <img
                              src={thumbnails[idx]}
                              alt={`Page ${idx + 1}`}
                              className="max-w-full max-h-full object-contain shadow-sm"
                            />
                          ) : (
                            <FileText className="w-6 h-6 text-[#9399A5]" />
                          )}
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-[#4B505A] dark:text-[#C4C8D0]">
                          {idx + 1}
                          {count > 0 ? ` · ${count} edit${count === 1 ? '' : 's'}` : ''}
                        </span>
                      </button>
                    );
                  })}
                </>
              )}

              {leftTab === 'search' && (
                <div className="space-y-3">
                  <form onSubmit={handleRunSearch} className="flex gap-1.5">
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Find in PDF…"
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-[#F4F5F7] dark:bg-[#121316]"
                    />
                    <button
                      type="submit"
                      className="px-2.5 py-1.5 text-xs font-medium rounded-lg bg-[#C83228] text-white cursor-pointer"
                    >
                      Go
                    </button>
                  </form>
                  {searching && (
                    <p className="text-xs text-[#646973] dark:text-[#9399A5]">Searching…</p>
                  )}
                  {!searching && searchQuery && searchHits.length === 0 && (
                    <p className="text-xs text-[#646973] dark:text-[#9399A5]">No matches found.</p>
                  )}
                  <div className="space-y-1.5">
                    {searchHits.map((hit, i) => (
                      <button
                        key={`${hit.pageIndex}-${hit.matchIndex}-${i}`}
                        type="button"
                        onClick={() => setCurrentPage(hit.pageIndex)}
                        className="w-full text-left p-2 rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] hover:border-[#C83228] cursor-pointer"
                      >
                        <div className="text-[10px] font-mono font-semibold text-[#C83228] dark:text-[#E0463B]">
                          Page {hit.pageIndex + 1}
                        </div>
                        <div className="text-xs text-[#4B505A] dark:text-[#C4C8D0] line-clamp-2 mt-0.5">
                          {hit.snippet}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {leftTab === 'bookmarks' && (
                <div className="space-y-3">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const title = newBookmarkTitle.trim() || `Page ${currentPage + 1}`;
                      setBookmarks((prev) => [
                        ...prev,
                        {
                          id: `bm-${Date.now()}`,
                          title,
                          pageIndex: currentPage,
                          createdAt: Date.now(),
                        },
                      ]);
                      setNewBookmarkTitle('');
                    }}
                    className="flex gap-1.5"
                  >
                    <input
                      type="text"
                      value={newBookmarkTitle}
                      onChange={(e) => setNewBookmarkTitle(e.target.value)}
                      placeholder={`Bookmark p.${currentPage + 1}…`}
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-[#F4F5F7] dark:bg-[#121316]"
                    />
                    <button
                      type="submit"
                      className="p-1.5 rounded-lg bg-[#C83228] text-white cursor-pointer"
                      title="Add bookmark"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </form>
                  {bookmarks.length === 0 ? (
                    <p className="text-xs text-[#646973] dark:text-[#9399A5]">
                      No bookmarks yet. Add one above to jump quickly between sections.
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {bookmarks.map((bm) => (
                        <div
                          key={bm.id}
                          className="flex items-center justify-between gap-2 p-2 rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => setCurrentPage(bm.pageIndex)}
                            className="flex-1 text-left truncate cursor-pointer"
                          >
                            <span className="font-mono text-[#C83228] dark:text-[#E0463B] mr-1.5">
                              p.{bm.pageIndex + 1}
                            </span>
                            {bm.title}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setBookmarks((prev) => prev.filter((x) => x.id !== bm.id))
                            }
                            className="p-1 text-[#646973] hover:text-[#C83228] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {leftTab === 'notes' && (
                <div className="space-y-2">
                  {annotations.length === 0 ? (
                    <p className="text-xs text-[#646973] dark:text-[#9399A5]">
                      No comments, signatures, or edits on this document yet.
                    </p>
                  ) : (
                    annotations.map((a) => (
                      <div
                        key={a.id}
                        onClick={() => {
                          setCurrentPage(a.pageIndex);
                          setSelectedId(a.id);
                          setRightOpen(true);
                        }}
                        className={`p-2.5 rounded-lg border cursor-pointer text-xs space-y-1 ${
                          selectedId === a.id
                            ? 'border-[#C83228] bg-[#C83228]/5'
                            : 'border-[#E2E4E8] dark:border-[#2B2E36] hover:border-[#9399A5]'
                        }`}
                      >
                        <div className="flex items-center justify-between font-mono text-[10px] text-[#646973] dark:text-[#9399A5]">
                          <span className="capitalize font-sans font-semibold text-[#18191C] dark:text-[#F0F2F5]">
                            {a.type}
                          </span>
                          <span>Page {a.pageIndex + 1}</span>
                        </div>
                        {'text' in a && a.text && (
                          <div className="text-[#4B505A] dark:text-[#C4C8D0] line-clamp-2">
                            {a.text}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* MAIN PDF VIEWPORT WELL */}
        <main
          ref={mainScrollRef}
          className="flex-1 overflow-auto p-4 sm:p-8 flex justify-center items-start pb-24 md:pb-10"
        >
          <div
            className="relative bg-white shadow-xl shrink-0"
            style={{
              width: `${displayWidthPx}px`,
              height: `${displayHeightPx}px`,
            }}
          >
            <canvas
              ref={canvasRef}
              className="block w-full h-full pointer-events-none"
            />
            <AnnotationOverlay
              pageIndex={currentPage}
              widthPx={displayWidthPx}
              heightPx={displayHeightPx}
              annotations={annotations}
              selectedId={selectedId}
              interactiveSelect={tool === 'select'}
              onSelect={(id) => {
                setSelectedId(id);
                if (id) setRightOpen(true);
              }}
              onUpdate={updateAnnotation}
              onDelete={deleteAnnotation}
              draftPreview={draftPreview}
              onCanvasPointerDown={handleCanvasPointerDown}
              onCanvasPointerMove={handleCanvasPointerMove}
              onCanvasPointerUp={handleCanvasPointerUp}
              cursorClass={cursorClass}
            />
          </div>
        </main>

        {/* Right Contextual Inspector Panel */}
        {rightOpen && (
          <aside className="w-64 shrink-0 bg-white dark:bg-[#1A1C21] border-l border-[#E2E4E8] dark:border-[#2B2E36] flex flex-col z-20 absolute md:relative inset-y-0 right-0 shadow-xl md:shadow-none overflow-y-auto">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#E2E4E8] dark:border-[#2B2E36]">
              <span className="text-xs font-semibold">
                {selectedAnn ? `Selected: ${selectedAnn.type}` : `Tool: ${tool}`}
              </span>
              <button
                type="button"
                onClick={() => setRightOpen(false)}
                className="p-1 rounded hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4 text-xs">
              {selectedAnn ? (
                <>
                  {'text' in selectedAnn && (
                    <div>
                      <label className="block text-[11px] font-medium text-[#646973] dark:text-[#9399A5] mb-1">
                        Text content
                      </label>
                      <textarea
                        rows={3}
                        value={selectedAnn.text}
                        onChange={(e) =>
                          updateAnnotation(selectedAnn.id, { text: e.target.value }, false)
                        }
                        className="w-full p-2 rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-[#F4F5F7] dark:bg-[#121316]"
                      />
                    </div>
                  )}

                  {(selectedAnn.type === 'text' ||
                    selectedAnn.type === 'date' ||
                    selectedAnn.type === 'formText') && (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-[#646973] dark:text-[#9399A5] mb-1">
                            Font
                          </label>
                          <select
                            value={selectedAnn.fontFamily}
                            onChange={(e) =>
                              updateAnnotation(selectedAnn.id, {
                                fontFamily: e.target.value as 'helvetica' | 'times' | 'courier',
                              })
                            }
                            className="w-full px-2 py-1.5 rounded border border-[#E2E4E8] dark:border-[#2B2E36] bg-[#F4F5F7] dark:bg-[#121316]"
                          >
                            <option value="helvetica">Sans</option>
                            <option value="times">Serif</option>
                            <option value="courier">Mono</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#646973] dark:text-[#9399A5] mb-1">
                            Size (pt)
                          </label>
                          <input
                            type="number"
                            min={6}
                            max={72}
                            value={selectedAnn.fontSize}
                            onChange={(e) =>
                              updateAnnotation(selectedAnn.id, {
                                fontSize: Math.max(6, Number(e.target.value) || 12),
                              })
                            }
                            className="w-full px-2 py-1.5 font-mono tabular-nums rounded border border-[#E2E4E8] dark:border-[#2B2E36] bg-[#F4F5F7] dark:bg-[#121316]"
                          />
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            updateAnnotation(selectedAnn.id, { bold: !selectedAnn.bold })
                          }
                          className={`flex-1 py-1.5 rounded border font-bold cursor-pointer ${
                            selectedAnn.bold
                              ? 'border-[#C83228] bg-[#C83228]/10 text-[#C83228]'
                              : 'border-[#E2E4E8] dark:border-[#2B2E36]'
                          }`}
                        >
                          B
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateAnnotation(selectedAnn.id, { italic: !selectedAnn.italic })
                          }
                          className={`flex-1 py-1.5 rounded border italic cursor-pointer ${
                            selectedAnn.italic
                              ? 'border-[#C83228] bg-[#C83228]/10 text-[#C83228]'
                              : 'border-[#E2E4E8] dark:border-[#2B2E36]'
                          }`}
                        >
                          I
                        </button>
                      </div>
                    </>
                  )}

                  {selectedAnn.type === 'stamp' && (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          updateAnnotation(selectedAnn.id, { style: 'outline' })
                        }
                        className={`flex-1 py-1.5 rounded border cursor-pointer ${
                          selectedAnn.style === 'outline'
                            ? 'border-[#C83228] bg-[#C83228]/10'
                            : 'border-[#E2E4E8] dark:border-[#2B2E36]'
                        }`}
                      >
                        Outline
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateAnnotation(selectedAnn.id, { style: 'solid' })
                        }
                        className={`flex-1 py-1.5 rounded border cursor-pointer ${
                          selectedAnn.style === 'solid'
                            ? 'border-[#C83228] bg-[#C83228]/10'
                            : 'border-[#E2E4E8] dark:border-[#2B2E36]'
                        }`}
                      >
                        Solid
                      </button>
                    </div>
                  )}

                  {'color' in selectedAnn && (
                    <div>
                      <span className="block text-[11px] text-[#646973] dark:text-[#9399A5] mb-1.5">
                        Color
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {(selectedAnn.type === 'highlight' ? HIGHLIGHT_COLORS : QUICK_COLORS).map(
                          (c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() =>
                                updateAnnotation(selectedAnn.id, {
                                  color: c,
                                  strokeColor: c,
                                } as Partial<Annotation>)
                              }
                              className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                                selectedAnn.color === c
                                  ? 'border-[#C83228] scale-110'
                                  : 'border-[#CBD0D8] dark:border-[#3A3E48]'
                              }`}
                              style={{ backgroundColor: c }}
                            />
                          )
                        )}
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="flex justify-between text-[11px] text-[#646973] dark:text-[#9399A5] mb-1">
                      <span>Opacity</span>
                      <span className="font-mono tabular-nums">
                        {Math.round((selectedAnn.opacity ?? 1) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={selectedAnn.opacity ?? 1}
                      onChange={(e) =>
                        updateAnnotation(selectedAnn.id, {
                          opacity: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[#C83228]"
                    />
                  </div>

                  <div className="pt-2 border-t border-[#E2E4E8] dark:border-[#2B2E36] flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const clone: Annotation = {
                          ...selectedAnn,
                          id: `ann-${Date.now()}`,
                          x: Math.min(0.85, selectedAnn.x + 0.03),
                          y: Math.min(0.85, selectedAnn.y + 0.03),
                          createdAt: Date.now(),
                        };
                        addAnnotation(clone);
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" /> Duplicate
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteAnnotation(selectedAnn.id)}
                      className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-lg border border-[#C83228]/40 text-[#C83228] dark:text-[#E0463B] hover:bg-[#C83228]/10 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  </div>
                </>
              ) : (
                <>
                  {/* Active tool presets */}
                  {tool === 'stamp' && (
                    <div className="space-y-2">
                      <span className="text-[11px] font-medium text-[#646973] dark:text-[#9399A5]">
                        Stamp preset
                      </span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {STAMP_PRESETS.map((p) => (
                          <button
                            key={p.text}
                            type="button"
                            onClick={() =>
                              setStyles((s) => ({
                                ...s,
                                stampText: p.text,
                                stampColor: p.color,
                              }))
                            }
                            className={`px-2 py-1.5 text-[10px] font-bold rounded border cursor-pointer ${
                              styles.stampText === p.text
                                ? 'border-[#C83228] bg-[#C83228]/10'
                                : 'border-[#E2E4E8] dark:border-[#2B2E36]'
                            }`}
                            style={{ color: p.color }}
                          >
                            {p.text}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        value={styles.stampText}
                        onChange={(e) =>
                          setStyles((s) => ({ ...s, stampText: e.target.value }))
                        }
                        placeholder="Custom stamp text"
                        className="w-full px-2.5 py-1.5 rounded border border-[#E2E4E8] dark:border-[#2B2E36] bg-[#F4F5F7] dark:bg-[#121316]"
                      />
                    </div>
                  )}

                  {tool === 'highlight' && (
                    <div>
                      <span className="block text-[11px] text-[#646973] dark:text-[#9399A5] mb-1.5">
                        Highlight color
                      </span>
                      <div className="flex gap-2">
                        {HIGHLIGHT_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setStyles((s) => ({ ...s, highlightColor: c }))}
                            className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                              styles.highlightColor === c
                                ? 'border-[#C83228] scale-110'
                                : 'border-transparent'
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <span className="block text-[11px] text-[#646973] dark:text-[#9399A5] mb-1.5">
                      Ink / Accent color
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() =>
                            setStyles((s) => ({ ...s, color: c, strokeColor: c }))
                          }
                          className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                            styles.strokeColor === c
                              ? 'border-[#C83228] scale-110'
                              : 'border-[#CBD0D8] dark:border-[#3A3E48]'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] text-[#646973] dark:text-[#9399A5] mb-1">
                      <span>Stroke width</span>
                      <span className="font-mono tabular-nums">{styles.strokeWidth} pt</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={10}
                      step={0.5}
                      value={styles.strokeWidth}
                      onChange={(e) =>
                        setStyles((s) => ({
                          ...s,
                          strokeWidth: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-[#C83228]"
                    />
                  </div>

                  <div className="pt-3 border-t border-[#E2E4E8] dark:border-[#2B2E36] space-y-2">
                    <div className="text-[11px] font-semibold text-[#18191C] dark:text-[#F0F2F5]">
                      Page Info
                    </div>
                    <div className="text-[11px] text-[#646973] dark:text-[#9399A5] font-mono tabular-nums space-y-1">
                      <div>
                        Size: {Math.round(pageSize.w)} × {Math.round(pageSize.h)} pt
                      </div>
                      <div>File: {formatBytes(doc.sizeBytes)}</div>
                      <div>Edits: {annotations.length}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPropsModal(true)}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
                    >
                      <Info className="w-3.5 h-3.5" /> Properties &amp; Audit
                    </button>
                  </div>
                </>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* MOBILE BOTTOM THUMB BAR (compact <= 56px to respect 15% mobile sticky cap) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-[#1A1C21]/95 backdrop-blur-md border-t border-[#E2E4E8] dark:border-[#2B2E36] px-1.5 py-1 pb-safe flex items-center gap-1 overflow-x-auto">
        <button
          type="button"
          onClick={() => setLeftOpen((o) => !o)}
          className="min-w-[44px] min-h-[44px] rounded-lg flex flex-col items-center justify-center text-[10px] text-[#646973] dark:text-[#9399A5] shrink-0"
        >
          <Layers className="w-4 h-4" />
          <span>Pages</span>
        </button>
        {toolGroups.slice(0, 12).map((t) => {
          const Icon = t.icon;
          const active = tool === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                if (t.id === 'sign') setShowSignModal(true);
                else if (t.id === 'image') imageInputRef.current?.click();
                else setTool(t.id);
              }}
              className={`min-w-[44px] min-h-[44px] rounded-lg flex flex-col items-center justify-center text-[10px] shrink-0 ${
                active
                  ? 'bg-[#C83228] text-white'
                  : 'text-[#646973] dark:text-[#9399A5]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-[44px]">{t.label.split(' ')[0]}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setRightOpen((o) => !o)}
          className="min-w-[44px] min-h-[44px] rounded-lg flex flex-col items-center justify-center text-[10px] text-[#646973] dark:text-[#9399A5] shrink-0"
        >
          <PanelRight className="w-4 h-4" />
          <span>Style</span>
        </button>
      </nav>

      {/* Modals */}
      <SignatureModal
        open={showSignModal}
        onClose={() => setShowSignModal(false)}
        savedSignatures={savedSignatures}
        onSaveToVault={onSaveSignatureToVault}
        onDeleteFromVault={onDeleteSignatureFromVault}
        onApply={handleApplySignature}
        defaultSignerName={styles.authorName}
      />

      <ExportModal
        open={showExportModal}
        onClose={() => setShowExportModal(false)}
        defaultFileName={docName}
        hasRedactions={hasRedactions}
        hasSignatures={hasSignatures}
        exporting={exporting}
        onExport={handleExport}
      />

      {showPropsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-xl bg-white dark:bg-[#1A1C21] border border-[#E2E4E8] dark:border-[#2B2E36] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E2E4E8] dark:border-[#2B2E36]">
              <h2 className="text-base font-semibold">Document Properties</h2>
              <button
                type="button"
                onClick={() => setShowPropsModal(false)}
                className="p-1.5 rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-[130px_1fr] gap-y-2">
                <span className="text-[#646973] dark:text-[#9399A5]">File name</span>
                <span className="font-medium break-all">{docName}</span>
                <span className="text-[#646973] dark:text-[#9399A5]">Pages</span>
                <span className="font-mono tabular-nums">{pageSizes.length || doc.pageCount}</span>
                <span className="text-[#646973] dark:text-[#9399A5]">File size</span>
                <span className="font-mono tabular-nums">{formatBytes(doc.sizeBytes)}</span>
                <span className="text-[#646973] dark:text-[#9399A5]">Dimensions</span>
                <span className="font-mono tabular-nums">
                  {Math.round(pageSize.w)} × {Math.round(pageSize.h)} pt
                </span>
                <span className="text-[#646973] dark:text-[#9399A5]">Storage</span>
                <span>Local browser IndexedDB (private)</span>
                <span className="text-[#646973] dark:text-[#9399A5]">SHA-256 Digest</span>
                <span className="font-mono break-all text-[10px]">
                  {doc.originalSha256 || 'Computed locally on import'}
                </span>
              </div>

              {auditLog.length > 0 && (
                <div className="pt-3 border-t border-[#E2E4E8] dark:border-[#2B2E36] space-y-2">
                  <h3 className="font-semibold">Signing Audit Trail</h3>
                  {auditLog.map((e) => (
                    <div
                      key={e.id}
                      className="p-2.5 rounded-lg bg-[#F4F5F7] dark:bg-[#121316] space-y-0.5"
                    >
                      <div className="font-semibold">
                        {e.signerName} · Page {e.pageIndex + 1}
                      </div>
                      <div className="text-[#646973] dark:text-[#9399A5]">
                        {e.reason} · {e.location}
                      </div>
                      <div className="font-mono text-[10px] text-[#646973] dark:text-[#9399A5]">
                        {e.signedAt}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="px-5 py-3 bg-[#F4F5F7] dark:bg-[#121316] border-t border-[#E2E4E8] dark:border-[#2B2E36] flex justify-end">
              <button
                type="button"
                onClick={() => setShowPropsModal(false)}
                className="px-4 py-1.5 text-xs font-medium rounded-lg bg-[#18191C] dark:bg-[#F0F2F5] text-white dark:text-[#18191C] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
