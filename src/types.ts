export type ToolType =
  | 'select'
  | 'hand'
  | 'text'
  | 'whiteout'
  | 'highlight'
  | 'draw'
  | 'arrow'
  | 'rect'
  | 'circle'
  | 'line'
  | 'note'
  | 'redact'
  | 'stamp'
  | 'image'
  | 'sign'
  | 'check'
  | 'cross'
  | 'dot'
  | 'date'
  | 'formText'
  | 'formCheck';

export type AnnotationBase = {
  id: string;
  pageIndex: number; // 0-based
  x: number; // normalized 0..1 relative to page width
  y: number; // normalized 0..1 relative to page height (top-left origin)
  width: number; // normalized 0..1
  height: number; // normalized 0..1
  opacity: number; // 0..1
  rotation?: number; // degrees
  createdAt: number;
  author?: string;
};

export interface TextAnnotation extends AnnotationBase {
  type: 'text' | 'date' | 'formText';
  text: string;
  fontSize: number; // in PDF pt
  fontFamily: 'helvetica' | 'times' | 'courier';
  color: string;
  bold?: boolean;
  italic?: boolean;
  align?: 'left' | 'center' | 'right';
  backgroundColor?: string; // optional opaque background or 'transparent'
  fieldName?: string;
}

export interface RectLikeAnnotation extends AnnotationBase {
  type: 'whiteout' | 'highlight' | 'redact' | 'rect' | 'circle';
  color: string;
  strokeColor?: string;
  strokeWidth?: number; // pt
  filled?: boolean;
  label?: string; // e.g., redaction code "[REDACTED]"
}

export interface LineAnnotation extends AnnotationBase {
  type: 'line' | 'arrow';
  x2: number; // normalized 0..1
  y2: number; // normalized 0..1
  color: string;
  strokeWidth: number;
}

export interface DrawPoint {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
}

export interface DrawAnnotation extends AnnotationBase {
  type: 'draw';
  points: DrawPoint[];
  color: string;
  strokeWidth: number; // pt
}

export interface NoteAnnotation extends AnnotationBase {
  type: 'note';
  text: string;
  color: string;
  replies?: Array<{ id: string; author: string; text: string; createdAt: number }>;
}

export interface StampAnnotation extends AnnotationBase {
  type: 'stamp';
  text: string;
  subtext?: string;
  color: string;
  style: 'outline' | 'solid';
}

export interface ImageAnnotation extends AnnotationBase {
  type: 'image' | 'sign';
  dataUrl: string; // PNG/JPG data URL
  signatureMeta?: {
    signerName?: string;
    reason?: string;
    location?: string;
    signedAt: string;
    kind: 'signature' | 'initials';
  };
}

export interface MarkAnnotation extends AnnotationBase {
  type: 'check' | 'cross' | 'dot' | 'formCheck';
  color: string;
  checked?: boolean;
  fieldName?: string;
}

export type Annotation =
  | TextAnnotation
  | RectLikeAnnotation
  | LineAnnotation
  | DrawAnnotation
  | NoteAnnotation
  | StampAnnotation
  | ImageAnnotation
  | MarkAnnotation;

export interface BookmarkItem {
  id: string;
  title: string;
  pageIndex: number;
  createdAt: number;
}

export interface SigningAuditEntry {
  id: string;
  signerName: string;
  reason: string;
  location: string;
  signedAt: string;
  pageIndex: number;
  sha256Before: string;
}

export interface PDFDocumentRecord {
  id: string;
  name: string;
  data: ArrayBuffer;
  pageCount: number;
  sizeBytes: number;
  createdAt: number;
  updatedAt: number;
  annotations: Annotation[];
  bookmarks: BookmarkItem[];
  signed: boolean;
  auditLog: SigningAuditEntry[];
  thumbnailDataUrl?: string;
  originalSha256?: string;
  tags?: string[];
}

export interface SavedSignature {
  id: string;
  label: string;
  kind: 'signature' | 'initials';
  method: 'draw' | 'type' | 'upload';
  dataUrl: string;
  createdAt: number;
}

export interface ToolStyleDefaults {
  color: string;
  strokeColor: string;
  strokeWidth: number;
  fontSize: number;
  fontFamily: 'helvetica' | 'times' | 'courier';
  opacity: number;
  highlightColor: string;
  stampText: string;
  stampColor: string;
  authorName: string;
}

export interface WatermarkOptions {
  enabled: boolean;
  text: string;
  opacity: number;
  fontSize: number;
  color: string;
  angle: number;
}

export interface PageNumberOptions {
  enabled: boolean;
  format: 'page-of-total' | 'number-only' | 'bates';
  batesPrefix: string;
  position: 'bottom-center' | 'bottom-right' | 'top-right';
  fontSize: number;
}

export interface ExportOptions {
  mode: 'standard' | 'flattened' | 'compact';
  compactQuality: number; // 0.35 .. 0.9
  includeAuditPage: boolean;
  watermark: WatermarkOptions;
  pageNumbers: PageNumberOptions;
  signerName?: string;
  fileName?: string;
}

export type AppView = 'library' | 'editor' | 'organize' | 'convert';

export type ConvertTab =
  | 'images-to-pdf'
  | 'merge-pdfs'
  | 'split-pdf'
  | 'pdf-to-images'
  | 'pdf-to-text'
  | 'text-to-pdf';
