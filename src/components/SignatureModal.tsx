import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  PenTool,
  Trash2,
  Type,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import type { SavedSignature } from '../types';

interface SignatureModalProps {
  open: boolean;
  onClose: () => void;
  savedSignatures: SavedSignature[];
  onSaveToVault: (sig: SavedSignature) => Promise<void>;
  onDeleteFromVault: (id: string) => Promise<void>;
  onApply: (payload: {
    dataUrl: string;
    kind: 'signature' | 'initials';
    signerName: string;
    reason: string;
    location: string;
    applyAllPages: boolean;
  }) => void;
  defaultSignerName?: string;
}

const INK_COLORS = [
  { label: 'Obsidian', hex: '#141619' },
  { label: 'Royal Blue', hex: '#1D4ED8' },
  { label: 'Crimson', hex: '#B91C1C' },
  { label: 'Slate', hex: '#334155' },
];

const SCRIPT_FONTS = [
  { id: 'caveat', label: 'Caveat', family: '"Caveat", cursive', weight: '700' },
  { id: 'dancing', label: 'Dancing Script', family: '"Dancing Script", cursive', weight: '700' },
  { id: 'satisfy', label: 'Satisfy', family: '"Satisfy", cursive', weight: '400' },
  { id: 'serif', label: 'Formal Serif', family: 'Georgia, serif', weight: 'italic 600' },
];

export const SignatureModal: React.FC<SignatureModalProps> = ({
  open,
  onClose,
  savedSignatures,
  onSaveToVault,
  onDeleteFromVault,
  onApply,
  defaultSignerName = '',
}) => {
  const [tab, setTab] = useState<'draw' | 'type' | 'upload' | 'saved'>('draw');
  const [kind, setKind] = useState<'signature' | 'initials'>('signature');
  const [inkColor, setInkColor] = useState('#1D4ED8');
  const [strokeWidth, setStrokeWidth] = useState(2.8);

  // Draw state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const historyRef = useRef<ImageData[]>([]);
  const [hasInk, setHasInk] = useState(false);

  // Type state
  const [typedText, setTypedText] = useState(defaultSignerName || 'Jordan Ellis');
  const [selectedFont, setSelectedFont] = useState(SCRIPT_FONTS[0].id);

  // Upload state
  const [uploadedRaw, setUploadedRaw] = useState<string | null>(null);
  const [cleanedUpload, setCleanedUpload] = useState<string | null>(null);
  const [bgThreshold, setBgThreshold] = useState(205);

  // Audit / Certificate metadata
  const [signerName, setSignerName] = useState(defaultSignerName || '');
  const [reason, setReason] = useState('Approved and signed');
  const [location, setLocation] = useState('');
  const [saveToVault, setSaveToVault] = useState(true);
  const [applyAllPages, setApplyAllPages] = useState(false);
  const [selectedSavedId, setSelectedSavedId] = useState<string | null>(null);

  useEffect(() => {
    if (open && tab === 'draw') {
      const c = canvasRef.current;
      if (c) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = 520;
        const h = 190;
        c.width = w * dpr;
        c.height = h * dpr;
        const ctx = c.getContext('2d')!;
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, w, h);
        historyRef.current = [];
        setHasInk(false);
      }
    }
  }, [open, tab]);

  const removeBackground = useCallback((src: string, threshold: number) => {
    const img = new Image();
    img.onload = () => {
      const maxW = 600;
      const scale = Math.min(1, maxW / img.naturalWidth);
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0, w, h);
      const imgData = ctx.getImageData(0, 0, w, h);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (lum >= threshold) {
          d[i + 3] = 0;
        } else if (lum >= threshold - 35) {
          d[i + 3] = Math.round(((threshold - lum) / 35) * d[i + 3]);
        }
      }
      ctx.putImageData(imgData, 0, 0);
      setCleanedUpload(c.toDataURL('image/png'));
    };
    img.src = src;
  }, []);

  useEffect(() => {
    if (uploadedRaw) {
      removeBackground(uploadedRaw, bgThreshold);
    }
  }, [uploadedRaw, bgThreshold, removeBackground]);

  if (!open) return null;

  const getCanvasPt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * 520,
      y: ((e.clientY - rect.top) / rect.height) * 190,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current;
    if (!c) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const ctx = c.getContext('2d')!;
    historyRef.current.push(ctx.getImageData(0, 0, c.width, c.height));
    if (historyRef.current.length > 20) historyRef.current.shift();
    isDrawingRef.current = true;
    lastPtRef.current = getCanvasPt(e);
    setHasInk(true);
    ctx.beginPath();
    ctx.fillStyle = inkColor;
    ctx.arc(lastPtRef.current.x, lastPtRef.current.y, strokeWidth * 0.5, 0, Math.PI * 2);
    ctx.fill();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !canvasRef.current || !lastPtRef.current) return;
    const ctx = canvasRef.current.getContext('2d')!;
    const pt = getCanvasPt(e);
    const prev = lastPtRef.current;
    const midX = (prev.x + pt.x) / 2;
    const midY = (prev.y + pt.y) / 2;
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = strokeWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
    ctx.stroke();
    lastPtRef.current = pt;
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
    lastPtRef.current = null;
  };

  const handleUndo = () => {
    const c = canvasRef.current;
    if (!c || historyRef.current.length === 0) return;
    const ctx = c.getContext('2d')!;
    const prev = historyRef.current.pop()!;
    ctx.putImageData(prev, 0, 0);
    setHasInk(historyRef.current.length > 0);
  };

  const handleClear = () => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 520, 190);
    historyRef.current = [];
    setHasInk(false);
  };

  const trimTransparentPng = (sourceCanvas: HTMLCanvasElement): string => {
    const ctx = sourceCanvas.getContext('2d')!;
    const { width, height } = sourceCanvas;
    const pixels = ctx.getImageData(0, 0, width, height).data;
    let minX = width, minY = height, maxX = 0, maxY = 0;
    let found = false;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (pixels[(y * width + x) * 4 + 3] > 10) {
          found = true;
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (!found) return sourceCanvas.toDataURL('image/png');
    const pad = 16;
    const sx = Math.max(0, minX - pad);
    const sy = Math.max(0, minY - pad);
    const sw = Math.min(width - sx, maxX - minX + pad * 2);
    const sh = Math.min(height - sy, maxY - minY + pad * 2);
    const out = document.createElement('canvas');
    out.width = Math.max(1, sw);
    out.height = Math.max(1, sh);
    out.getContext('2d')!.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
    return out.toDataURL('image/png');
  };

  const renderTypedSignatureDataUrl = (): string => {
    const fontDef = SCRIPT_FONTS.find((f) => f.id === selectedFont) || SCRIPT_FONTS[0];
    const c = document.createElement('canvas');
    c.width = 760;
    c.height = 200;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    const isItalicPrefix = fontDef.weight.startsWith('italic');
    ctx.font = isItalicPrefix
      ? `${fontDef.weight} 72px ${fontDef.family}`
      : `${fontDef.weight} 78px ${fontDef.family}`;
    ctx.fillStyle = inkColor;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(typedText.trim() || 'Signature', c.width / 2, c.height / 2 + 4);
    return trimTransparentPng(c);
  };

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      setUploadedRaw(result);
    };
    reader.readAsDataURL(file);
  };

  const handleConfirm = async () => {
    let dataUrl = '';
    if (tab === 'draw') {
      if (!canvasRef.current || !hasInk) return;
      dataUrl = trimTransparentPng(canvasRef.current);
    } else if (tab === 'type') {
      if (!typedText.trim()) return;
      dataUrl = renderTypedSignatureDataUrl();
    } else if (tab === 'upload') {
      if (!cleanedUpload) return;
      dataUrl = cleanedUpload;
    } else if (tab === 'saved') {
      const picked =
        savedSignatures.find((s) => s.id === selectedSavedId) ||
        savedSignatures[0];
      if (!picked) return;
      dataUrl = picked.dataUrl;
    }

    if (tab !== 'saved' && saveToVault && dataUrl) {
      await onSaveToVault({
        id: `sig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label:
          signerName.trim() ||
          (tab === 'type' ? typedText.trim() : kind === 'initials' ? 'Initials' : 'Signature'),
        kind,
        method: tab,
        dataUrl,
        createdAt: Date.now(),
      });
    }

    onApply({
      dataUrl,
      kind,
      signerName: signerName.trim() || typedText.trim() || 'Local User',
      reason: reason.trim() || 'Approved and signed',
      location: location.trim() || 'Local Device',
      applyAllPages,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-xl bg-white dark:bg-[#1A1C21] border border-[#E2E4E8] dark:border-[#2B2E36] shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E2E4E8] dark:border-[#2B2E36]">
          <div>
            <h2 className="text-base font-semibold text-[#18191C] dark:text-[#F0F2F5]">
              Create &amp; Apply Signature
            </h2>
            <p className="text-xs text-[#646973] dark:text-[#9399A5] mt-0.5">
              Stored privately in your browser vault · Zero cloud uploads
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#646973] dark:text-[#9399A5] hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs + Kind Toggle */}
        <div className="px-5 pt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F4F5F7] dark:bg-[#121316]">
            {[
              { id: 'draw', label: 'Draw', icon: PenTool },
              { id: 'type', label: 'Type', icon: Type },
              { id: 'upload', label: 'Upload', icon: Upload },
              { id: 'saved', label: `Saved (${savedSignatures.length})`, icon: Check },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id as typeof tab)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    tab === item.id
                      ? 'bg-white dark:bg-[#24272E] text-[#18191C] dark:text-[#F0F2F5] shadow-sm'
                      : 'text-[#646973] dark:text-[#9399A5] hover:text-[#18191C] dark:hover:text-[#F0F2F5]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F4F5F7] dark:bg-[#121316]">
            <button
              type="button"
              onClick={() => setKind('signature')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                kind === 'signature'
                  ? 'bg-white dark:bg-[#24272E] text-[#18191C] dark:text-[#F0F2F5] shadow-sm'
                  : 'text-[#646973] dark:text-[#9399A5]'
              }`}
            >
              Signature
            </button>
            <button
              type="button"
              onClick={() => setKind('initials')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                kind === 'initials'
                  ? 'bg-white dark:bg-[#24272E] text-[#18191C] dark:text-[#F0F2F5] shadow-sm'
                  : 'text-[#646973] dark:text-[#9399A5]'
              }`}
            >
              Initials
            </button>
          </div>
        </div>

        {/* Active Creator Body */}
        <div className="p-5 space-y-4">
          {tab === 'draw' && (
            <div className="space-y-3">
              <div className="relative rounded-xl border border-dashed border-[#CBD0D8] dark:border-[#3A3E48] bg-white overflow-hidden">
                <canvas
                  ref={canvasRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className="w-full h-44 sm:h-48 cursor-crosshair touch-none block"
                />
                {!hasInk && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-[#9399A5]">
                    Sign here with mouse, finger, or stylus
                  </div>
                )}
                <div className="pointer-events-none absolute left-8 right-8 bottom-9 border-b border-[#CBD0D8]" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="text-xs text-[#646973] dark:text-[#9399A5]">Ink</span>
                  <div className="flex items-center gap-1.5">
                    {INK_COLORS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => setInkColor(c.hex)}
                        title={c.label}
                        className={`w-6 h-6 rounded-full border-2 cursor-pointer transition-transform ${
                          inkColor === c.hex
                            ? 'border-[#C83228] scale-110'
                            : 'border-[#E2E4E8] dark:border-[#3A3E48]'
                        }`}
                        style={{ backgroundColor: c.hex }}
                        aria-label={c.label}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-2 ml-2">
                    <span className="text-xs text-[#646973] dark:text-[#9399A5]">Width</span>
                    <input
                      type="range"
                      min={1.4}
                      max={6}
                      step={0.2}
                      value={strokeWidth}
                      onChange={(e) => setStrokeWidth(Number(e.target.value))}
                      className="w-20 accent-[#C83228]"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleUndo}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] text-[#18191C] dark:text-[#F0F2F5] hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5" /> Undo
                  </button>
                  <button
                    type="button"
                    onClick={handleClear}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] text-[#18191C] dark:text-[#F0F2F5] hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'type' && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-3 items-center">
                <input
                  type="text"
                  value={typedText}
                  onChange={(e) => setTypedText(e.target.value)}
                  placeholder={kind === 'initials' ? 'e.g. JE' : 'Type your full name'}
                  className="flex-1 min-w-[200px] px-3.5 py-2.5 rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#121316] text-sm text-[#18191C] dark:text-[#F0F2F5] focus:outline-none focus:ring-2 focus:ring-[#C83228]/30"
                />
                <div className="flex items-center gap-1.5">
                  {INK_COLORS.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => setInkColor(c.hex)}
                      title={c.label}
                      className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                        inkColor === c.hex
                          ? 'border-[#C83228] scale-110'
                          : 'border-[#E2E4E8] dark:border-[#3A3E48]'
                      }`}
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {SCRIPT_FONTS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSelectedFont(f.id)}
                    className={`p-4 rounded-xl border text-center bg-white transition-all cursor-pointer ${
                      selectedFont === f.id
                        ? 'border-[#C83228] ring-2 ring-[#C83228]/20'
                        : 'border-[#E2E4E8] hover:border-[#B6BCC6]'
                    }`}
                  >
                    <div
                      className="text-3xl leading-tight truncate"
                      style={{
                        fontFamily: f.family,
                        fontWeight: f.weight.includes('700') ? 700 : 600,
                        fontStyle: f.weight.includes('italic') ? 'italic' : 'normal',
                        color: inkColor,
                      }}
                    >
                      {typedText.trim() || 'Signature'}
                    </div>
                    <div className="mt-1 text-[11px] text-[#646973]">
                      {f.label}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === 'upload' && (
            <div className="space-y-3">
              <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#CBD0D8] dark:border-[#3A3E48] p-6 bg-[#F9FAFB] dark:bg-[#121316] cursor-pointer hover:border-[#C83228] transition-colors">
                <Upload className="w-6 h-6 text-[#646973] dark:text-[#9399A5] mb-2" />
                <span className="text-sm font-medium text-[#18191C] dark:text-[#F0F2F5]">
                  Choose a photo or scan of your signature
                </span>
                <span className="text-xs text-[#646973] dark:text-[#9399A5] mt-0.5">
                  PNG, JPG, or WebP · Paper background is removed automatically
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleUploadFile}
                  className="hidden"
                />
              </label>

              {cleanedUpload && (
                <div className="space-y-2.5">
                  <div className="rounded-xl border border-[#E2E4E8] dark:border-[#2B2E36] p-4 flex items-center justify-center bg-white min-h-[120px]">
                    <img
                      src={cleanedUpload}
                      alt="Cleaned signature preview"
                      className="max-h-28 object-contain"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-[#646973] dark:text-[#9399A5]">
                      Background removal threshold
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={120}
                        max={250}
                        value={bgThreshold}
                        onChange={(e) => setBgThreshold(Number(e.target.value))}
                        className="w-36 accent-[#C83228]"
                      />
                      <span className="font-mono tabular-nums text-xs text-[#646973] dark:text-[#9399A5] w-8 text-right">
                        {bgThreshold}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'saved' && (
            <div className="space-y-2">
              {savedSignatures.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#E2E4E8] dark:border-[#2B2E36] py-10 text-center text-sm text-[#646973] dark:text-[#9399A5]">
                  No saved signatures yet. Draw, type, or upload one to store it locally.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-52 overflow-y-auto pr-1">
                  {savedSignatures.map((s) => {
                    const active = (selectedSavedId || savedSignatures[0]?.id) === s.id;
                    return (
                      <div
                        key={s.id}
                        onClick={() => setSelectedSavedId(s.id)}
                        className={`relative rounded-xl border p-3 bg-white cursor-pointer transition-all ${
                          active
                            ? 'border-[#C83228] ring-2 ring-[#C83228]/20'
                            : 'border-[#E2E4E8] hover:border-[#B6BCC6]'
                        }`}
                      >
                        <img
                          src={s.dataUrl}
                          alt={s.label}
                          className="h-14 mx-auto object-contain"
                        />
                        <div className="mt-2 flex items-center justify-between text-[11px] text-[#646973]">
                          <span className="truncate font-medium">{s.label}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteFromVault(s.id);
                            }}
                            className="p-1 text-[#646973] hover:text-[#C83228] cursor-pointer"
                            title="Delete saved signature"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Signing Certificate Details */}
          <div className="pt-3 border-t border-[#E2E4E8] dark:border-[#2B2E36] grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-[#646973] dark:text-[#9399A5] mb-1">
                Signer name
              </label>
              <input
                type="text"
                value={signerName}
                onChange={(e) => setSignerName(e.target.value)}
                placeholder="Optional audit name"
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#121316] text-[#18191C] dark:text-[#F0F2F5]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#646973] dark:text-[#9399A5] mb-1">
                Reason
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Approved and signed"
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#121316] text-[#18191C] dark:text-[#F0F2F5]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#646973] dark:text-[#9399A5] mb-1">
                Location
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="City, Country"
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#121316] text-[#18191C] dark:text-[#F0F2F5]"
              />
            </div>
          </div>

          {/* Options */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-4 text-xs text-[#4B505A] dark:text-[#C4C8D0]">
              {tab !== 'saved' && (
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveToVault}
                    onChange={(e) => setSaveToVault(e.target.checked)}
                    className="rounded accent-[#C83228]"
                  />
                  Save to local vault
                </label>
              )}
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyAllPages}
                  onChange={(e) => setApplyAllPages(e.target.checked)}
                  className="rounded accent-[#C83228]"
                />
                Apply to every page
              </label>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-[#F4F5F7] dark:bg-[#121316] border-t border-[#E2E4E8] dark:border-[#2B2E36] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21] text-[#18191C] dark:text-[#F0F2F5] hover:bg-[#F9FAFB] dark:hover:bg-[#24272E] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={
              (tab === 'draw' && !hasInk) ||
              (tab === 'type' && !typedText.trim()) ||
              (tab === 'upload' && !cleanedUpload) ||
              (tab === 'saved' && savedSignatures.length === 0)
            }
            className="px-5 py-2 text-xs font-semibold rounded-lg bg-[#C83228] hover:bg-[#A92820] disabled:opacity-40 disabled:cursor-not-allowed text-white transition-colors cursor-pointer"
          >
            {applyAllPages ? 'Sign All Pages' : 'Place Signature'}
          </button>
        </div>
      </div>
    </div>
  );
};
