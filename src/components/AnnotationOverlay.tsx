import React, { useRef, useState } from 'react';
import { MessageSquare, Trash2 } from 'lucide-react';
import type { Annotation, DrawPoint } from '../types';

interface AnnotationOverlayProps {
  pageIndex: number;
  widthPx: number;
  heightPx: number;
  annotations: Annotation[];
  selectedId: string | null;
  interactiveSelect: boolean;
  onSelect: (id: string | null) => void;
  onUpdate: (id: string, patch: Partial<Annotation>, recordUndo?: boolean) => void;
  onDelete: (id: string) => void;
  onStartDraw?: (pt: DrawPoint) => void;
  onMoveDraw?: (pt: DrawPoint) => void;
  onEndDraw?: () => void;
  draftPreview?: {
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
  } | null;
  onCanvasPointerDown?: (e: React.PointerEvent<HTMLDivElement>, normPt: DrawPoint) => void;
  onCanvasPointerMove?: (e: React.PointerEvent<HTMLDivElement>, normPt: DrawPoint) => void;
  onCanvasPointerUp?: (e: React.PointerEvent<HTMLDivElement>) => void;
  cursorClass?: string;
}

export const AnnotationOverlay: React.FC<AnnotationOverlayProps> = ({
  pageIndex,
  widthPx,
  heightPx,
  annotations,
  selectedId,
  interactiveSelect,
  onSelect,
  onUpdate,
  onDelete,
  draftPreview,
  onCanvasPointerDown,
  onCanvasPointerMove,
  onCanvasPointerUp,
  cursorClass = 'cursor-default',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const dragStateRef = useRef<{
    mode: 'move' | 'resize';
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    origX2?: number;
    origY2?: number;
    origPoints?: DrawPoint[];
    moved: boolean;
  } | null>(null);

  const pageAnns = annotations.filter((a) => a.pageIndex === pageIndex);

  const getNormPt = (clientX: number, clientY: number): DrawPoint => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
    };
  };

  const handleRootPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.target !== containerRef.current) return;
    setEditingTextId(null);
    if (interactiveSelect) {
      onSelect(null);
    }
    onCanvasPointerDown?.(e, getNormPt(e.clientX, e.clientY));
  };

  const handleRootPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (drag) {
      e.preventDefault();
      const dx = (e.clientX - drag.startX) / Math.max(1, widthPx);
      const dy = (e.clientY - drag.startY) / Math.max(1, heightPx);
      if (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) drag.moved = true;

      if (drag.mode === 'move') {
        if (drag.origPoints) {
          onUpdate(
            drag.id,
            {
              x: drag.origX + dx,
              y: drag.origY + dy,
              points: drag.origPoints.map((p) => ({ x: p.x + dx, y: p.y + dy })),
            } as Partial<Annotation>,
            false
          );
        } else if (drag.origX2 !== undefined && drag.origY2 !== undefined) {
          onUpdate(
            drag.id,
            {
              x: drag.origX + dx,
              y: drag.origY + dy,
              x2: drag.origX2 + dx,
              y2: drag.origY2 + dy,
            } as Partial<Annotation>,
            false
          );
        } else {
          onUpdate(
            drag.id,
            {
              x: Math.max(0, Math.min(1 - drag.origW, drag.origX + dx)),
              y: Math.max(0, Math.min(1 - drag.origH, drag.origY + dy)),
            },
            false
          );
        }
      } else {
        onUpdate(
          drag.id,
          {
            width: Math.max(0.02, Math.min(1 - drag.origX, drag.origW + dx)),
            height: Math.max(0.018, Math.min(1 - drag.origY, drag.origH + dy)),
          },
          false
        );
      }
      return;
    }
    onCanvasPointerMove?.(e, getNormPt(e.clientX, e.clientY));
  };

  const handleRootPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStateRef.current) {
      dragStateRef.current = null;
      return;
    }
    onCanvasPointerUp?.(e);
  };

  const startMove = (e: React.PointerEvent, ann: Annotation) => {
    if (!interactiveSelect) return;
    if (editingTextId === ann.id) return;
    e.stopPropagation();
    onSelect(ann.id);
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    containerRef.current?.setPointerCapture?.(e.pointerId);
    dragStateRef.current = {
      mode: 'move',
      id: ann.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: ann.x,
      origY: ann.y,
      origW: ann.width,
      origH: ann.height,
      origX2: ann.type === 'line' || ann.type === 'arrow' ? ann.x2 : undefined,
      origY2: ann.type === 'line' || ann.type === 'arrow' ? ann.y2 : undefined,
      origPoints: ann.type === 'draw' ? ann.points.map((p) => ({ ...p })) : undefined,
      moved: false,
    };
  };

  const startResize = (e: React.PointerEvent, ann: Annotation) => {
    e.stopPropagation();
    containerRef.current?.setPointerCapture?.(e.pointerId);
    dragStateRef.current = {
      mode: 'resize',
      id: ann.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: ann.x,
      origY: ann.y,
      origW: ann.width,
      origH: ann.height,
      moved: false,
    };
  };

  const scalePtToPx = widthPx / 612; // approximate pt->px factor for visual parity

  return (
    <div
      ref={containerRef}
      onPointerDown={handleRootPointerDown}
      onPointerMove={handleRootPointerMove}
      onPointerUp={handleRootPointerUp}
      className={`absolute inset-0 select-none ${cursorClass} ${
        !interactiveSelect ? 'touch-none' : ''
      }`}
    >
      {/* SVG Layer for freehand ink, lines, arrows, and live drawing previews */}
      <svg
        className="absolute inset-0 w-full h-full pointer-events-none"
        viewBox={`0 0 ${widthPx} ${heightPx}`}
      >
        <defs>
          {pageAnns
            .filter((a) => a.type === 'arrow')
            .map((a) => (
              <marker
                key={`mk-${a.id}`}
                id={`arrow-${a.id}`}
                markerWidth="8"
                markerHeight="8"
                refX="6"
                refY="3"
                orient="auto"
              >
                <path
                  d="M0,0 L0,6 L7,3 z"
                  fill={a.type === 'arrow' ? a.color : '#C83228'}
                />
              </marker>
            ))}
        </defs>

        {pageAnns.map((ann) => {
          if (ann.type === 'draw') {
            const pts = ann.points
              .map((p) => `${(p.x * widthPx).toFixed(1)},${(p.y * heightPx).toFixed(1)}`)
              .join(' ');
            return (
              <polyline
                key={ann.id}
                points={pts}
                fill="none"
                stroke={ann.color}
                strokeWidth={Math.max(1.5, ann.strokeWidth * scalePtToPx)}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={ann.opacity}
              />
            );
          }
          if (ann.type === 'line' || ann.type === 'arrow') {
            return (
              <line
                key={ann.id}
                x1={ann.x * widthPx}
                y1={ann.y * heightPx}
                x2={ann.x2 * widthPx}
                y2={ann.y2 * heightPx}
                stroke={ann.color}
                strokeWidth={Math.max(1.5, ann.strokeWidth * scalePtToPx)}
                strokeLinecap="round"
                opacity={ann.opacity}
                markerEnd={ann.type === 'arrow' ? `url(#arrow-${ann.id})` : undefined}
              />
            );
          }
          return null;
        })}

        {/* Draft stroke/line preview while dragging */}
        {draftPreview?.type === 'draw' && draftPreview.points && (
          <polyline
            points={draftPreview.points
              .map((p) => `${(p.x * widthPx).toFixed(1)},${(p.y * heightPx).toFixed(1)}`)
              .join(' ')}
            fill="none"
            stroke={draftPreview.color}
            strokeWidth={Math.max(1.5, (draftPreview.strokeWidth || 2.5) * scalePtToPx)}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {draftPreview?.type === 'line' &&
          draftPreview.x2 !== undefined &&
          draftPreview.y2 !== undefined && (
            <line
              x1={draftPreview.x * widthPx}
              y1={draftPreview.y * heightPx}
              x2={draftPreview.x2 * widthPx}
              y2={draftPreview.y2 * heightPx}
              stroke={draftPreview.color}
              strokeWidth={2}
              strokeDasharray="4 3"
            />
          )}
      </svg>

      {/* Live rect creation preview */}
      {draftPreview?.type === 'rect' && (
        <div
          className="pointer-events-none absolute border-2 border-dashed"
          style={{
            left: `${draftPreview.x * 100}%`,
            top: `${draftPreview.y * 100}%`,
            width: `${draftPreview.w * 100}%`,
            height: `${draftPreview.h * 100}%`,
            borderColor: draftPreview.color,
            backgroundColor: `${draftPreview.color}22`,
          }}
        />
      )}

      {/* Interactive HTML Annotation Layer */}
      {pageAnns.map((ann) => {
        const isSelected = selectedId === ann.id;
        const left = `${ann.x * 100}%`;
        const top = `${ann.y * 100}%`;
        const width = `${ann.width * 100}%`;
        const height = `${ann.height * 100}%`;

        // Provide transparent hit-box for SVG ink/line items when in Select mode
        if (ann.type === 'draw' || ann.type === 'line' || ann.type === 'arrow') {
          if (!interactiveSelect) return null;
          return (
            <div
              key={ann.id}
              onPointerDown={(e) => startMove(e, ann)}
              style={{ left, top, width: `${Math.max(4, ann.width * 100)}%`, height: `${Math.max(4, ann.height * 100)}%` }}
              className={`absolute touch-none ${
                isSelected ? 'ring-1.5 ring-[#C83228] ring-dashed bg-[#C83228]/5' : 'hover:ring-1 hover:ring-[#C83228]/50'
              }`}
            >
              {isSelected && (
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => onDelete(ann.id)}
                  className="absolute -top-7 right-0 p-1 rounded bg-[#18191C] text-white shadow cursor-pointer"
                  title="Delete"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        }

        const selectionRing = isSelected
          ? 'ring-2 ring-[#C83228] ring-offset-0'
          : interactiveSelect
            ? 'hover:ring-1 hover:ring-[#C83228]/50'
            : '';

        return (
          <div
            key={ann.id}
            onPointerDown={(e) => startMove(e, ann)}
            onDoubleClick={(e) => {
              if (
                ann.type === 'text' ||
                ann.type === 'date' ||
                ann.type === 'formText'
              ) {
                e.stopPropagation();
                setEditingTextId(ann.id);
              }
            }}
            style={{
              left,
              top,
              width: ann.type === 'note' ? '26px' : width,
              height: ann.type === 'note' ? '26px' : height,
              opacity: ann.type === 'highlight' ? Math.min(ann.opacity, 0.42) : ann.opacity,
              transform: ann.rotation ? `rotate(${ann.rotation}deg)` : undefined,
            }}
            className={`absolute ${interactiveSelect ? 'cursor-move touch-none' : 'pointer-events-none'} ${selectionRing}`}
          >
            {ann.type === 'whiteout' && (
              <div className="w-full h-full" style={{ backgroundColor: ann.color || '#FFFFFF' }} />
            )}

            {ann.type === 'highlight' && (
              <div className="w-full h-full" style={{ backgroundColor: ann.color || '#FACC15' }} />
            )}

            {ann.type === 'redact' && (
              <div className="w-full h-full bg-black flex items-center justify-center overflow-hidden">
                <span className="font-mono text-[9px] text-white/80 tracking-wider select-none truncate px-1">
                  {ann.label || 'REDACTED'}
                </span>
              </div>
            )}

            {ann.type === 'rect' && (
              <div
                className="w-full h-full"
                style={{
                  border: `${Math.max(1.5, (ann.strokeWidth || 1.8) * scalePtToPx)}px solid ${ann.strokeColor || ann.color}`,
                  backgroundColor: ann.filled ? `${ann.color}33` : 'transparent',
                }}
              />
            )}

            {ann.type === 'circle' && (
              <div
                className="w-full h-full rounded-full"
                style={{
                  border: `${Math.max(1.5, (ann.strokeWidth || 1.8) * scalePtToPx)}px solid ${ann.strokeColor || ann.color}`,
                  backgroundColor: ann.filled ? `${ann.color}33` : 'transparent',
                }}
              />
            )}

            {(ann.type === 'text' || ann.type === 'date' || ann.type === 'formText') && (
              <div
                className={`w-full h-full overflow-hidden ${
                  ann.type === 'formText'
                    ? 'border border-[#64748B]/70 bg-[#EEF4FF]/80 px-1 flex items-center'
                    : ''
                }`}
                style={{
                  backgroundColor:
                    ann.type === 'formText'
                      ? undefined
                      : ann.backgroundColor && ann.backgroundColor !== 'transparent'
                        ? ann.backgroundColor
                        : 'transparent',
                }}
              >
                {editingTextId === ann.id ? (
                  <textarea
                    autoFocus
                    value={ann.text}
                    onChange={(e) => onUpdate(ann.id, { text: e.target.value }, false)}
                    onBlur={() => setEditingTextId(null)}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="w-full h-full resize-none bg-white/95 text-[#18191C] outline-none p-0.5 leading-snug"
                    style={{
                      fontSize: `${Math.max(9, ann.fontSize * scalePtToPx)}px`,
                      fontFamily:
                        ann.fontFamily === 'times'
                          ? 'Georgia, serif'
                          : ann.fontFamily === 'courier'
                            ? '"JetBrains Mono", monospace'
                            : 'Helvetica, Arial, sans-serif',
                      fontWeight: ann.bold ? 700 : 400,
                      fontStyle: ann.italic ? 'italic' : 'normal',
                      color: ann.color,
                    }}
                  />
                ) : (
                  <div
                    className="w-full h-full whitespace-pre-wrap break-words leading-snug px-0.5"
                    style={{
                      fontSize: `${Math.max(9, ann.fontSize * scalePtToPx)}px`,
                      fontFamily:
                        ann.fontFamily === 'times'
                          ? 'Georgia, serif'
                          : ann.fontFamily === 'courier'
                            ? '"JetBrains Mono", monospace'
                            : 'Helvetica, Arial, sans-serif',
                      fontWeight: ann.bold ? 700 : 400,
                      fontStyle: ann.italic ? 'italic' : 'normal',
                      color: ann.color,
                    }}
                  >
                    {ann.text || (ann.type === 'formText' ? 'Form text…' : 'Double-click to edit')}
                  </div>
                )}
              </div>
            )}

            {ann.type === 'stamp' && (
              <div
                className="w-full h-full flex flex-col items-center justify-center rounded px-2 overflow-hidden"
                style={{
                  border: ann.style === 'outline' ? `2.5px solid ${ann.color}` : 'none',
                  backgroundColor: ann.style === 'solid' ? ann.color : 'transparent',
                  color: ann.style === 'solid' ? '#FFFFFF' : ann.color,
                }}
              >
                <span
                  className="font-bold tracking-wider uppercase leading-none whitespace-nowrap"
                  style={{ fontSize: `${Math.max(8, Math.min(24, heightPx * ann.height * 0.42))}px` }}
                >
                  {ann.text}
                </span>
                {ann.subtext && (
                  <span
                    className="font-mono leading-none mt-0.5 whitespace-nowrap opacity-90"
                    style={{ fontSize: `${Math.max(6, Math.min(11, heightPx * ann.height * 0.2))}px` }}
                  >
                    {ann.subtext}
                  </span>
                )}
              </div>
            )}

            {(ann.type === 'image' || ann.type === 'sign') && (
              <img
                src={ann.dataUrl}
                alt={ann.type === 'sign' ? 'Signature' : 'Inserted image'}
                draggable={false}
                className="w-full h-full object-contain pointer-events-none"
              />
            )}

            {(ann.type === 'check' || ann.type === 'formCheck') && (
              <div
                className={`w-full h-full flex items-center justify-center ${
                  ann.type === 'formCheck' ? 'border border-[#334155]/70 bg-white/80' : ''
                }`}
              >
                <svg viewBox="0 0 24 24" className="w-full h-full p-0.5" fill="none">
                  <path
                    d="M4 12.5L9.5 18L20 6"
                    stroke={ann.color}
                    strokeWidth={3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            )}

            {ann.type === 'cross' && (
              <svg viewBox="0 0 24 24" className="w-full h-full p-0.5" fill="none">
                <path
                  d="M5 5L19 19M19 5L5 19"
                  stroke={ann.color}
                  strokeWidth={3}
                  strokeLinecap="round"
                />
              </svg>
            )}

            {ann.type === 'dot' && (
              <svg viewBox="0 0 24 24" className="w-full h-full">
                <circle cx="12" cy="12" r="7" fill={ann.color} />
              </svg>
            )}

            {ann.type === 'note' && (
              <div
                className="w-[26px] h-[26px] rounded-md shadow flex items-center justify-center text-white"
                style={{ backgroundColor: ann.color || '#D97706' }}
                title={ann.text || 'Sticky note'}
              >
                <MessageSquare className="w-3.5 h-3.5" />
              </div>
            )}

            {/* Selected annotation floating controls & resize handle */}
            {isSelected && interactiveSelect && (
              <>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(ann.id);
                  }}
                  className="absolute -top-7 right-0 p-1 rounded bg-[#18191C] text-white shadow hover:bg-[#C83228] transition-colors cursor-pointer"
                  title="Delete (Del)"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
                {ann.type !== 'note' && (
                  <div
                    onPointerDown={(e) => startResize(e, ann)}
                    className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-sm bg-white border-2 border-[#C83228] cursor-nwse-resize shadow"
                  />
                )}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
};
