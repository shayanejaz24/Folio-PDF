import React, { useState } from 'react';
import { Download, ShieldCheck, X } from 'lucide-react';
import type { ExportOptions } from '../types';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  defaultFileName: string;
  hasRedactions: boolean;
  hasSignatures: boolean;
  exporting: boolean;
  onExport: (options: ExportOptions) => Promise<void>;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  defaultFileName,
  hasRedactions,
  hasSignatures,
  exporting,
  onExport,
}) => {
  const [fileName, setFileName] = useState(
    defaultFileName.replace(/\.pdf$/i, '') + '_edited.pdf'
  );
  const [mode, setMode] = useState<ExportOptions['mode']>(
    hasRedactions ? 'flattened' : 'standard'
  );
  const [compactQuality, setCompactQuality] = useState(0.72);
  const [includeAuditPage, setIncludeAuditPage] = useState(hasSignatures);
  const [wmEnabled, setWmEnabled] = useState(false);
  const [wmText, setWmText] = useState('CONFIDENTIAL');
  const [wmOpacity, setWmOpacity] = useState(0.16);
  const [pnEnabled, setPnEnabled] = useState(false);
  const [pnFormat, setPnFormat] = useState<'page-of-total' | 'number-only' | 'bates'>(
    'page-of-total'
  );
  const [batesPrefix, setBatesPrefix] = useState('FOLIO');
  const [pnPosition, setPnPosition] = useState<'bottom-center' | 'bottom-right' | 'top-right'>(
    'bottom-center'
  );

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const safeName = fileName.trim().toLowerCase().endsWith('.pdf')
      ? fileName.trim()
      : `${fileName.trim() || 'document'}.pdf`;

    await onExport({
      mode,
      compactQuality,
      includeAuditPage,
      fileName: safeName,
      watermark: {
        enabled: wmEnabled,
        text: wmText,
        opacity: wmOpacity,
        fontSize: 52,
        color: '#646973',
        angle: -38,
      },
      pageNumbers: {
        enabled: pnEnabled,
        format: pnFormat,
        batesPrefix,
        position: pnPosition,
        fontSize: 9,
      },
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4 overflow-y-auto">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xl rounded-xl bg-white dark:bg-[#1A1C21] border border-[#E2E4E8] dark:border-[#2B2E36] shadow-2xl overflow-hidden my-auto"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E2E4E8] dark:border-[#2B2E36]">
          <div>
            <h2 className="text-base font-semibold text-[#18191C] dark:text-[#F0F2F5]">
              Export PDF
            </h2>
            <p className="text-xs text-[#646973] dark:text-[#9399A5]">
              Compiled entirely offline inside your browser
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#646973] dark:text-[#9399A5] hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
          <div>
            <label className="block text-xs font-medium text-[#4B505A] dark:text-[#C4C8D0] mb-1">
              Output file name
            </label>
            <input
              type="text"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#121316] text-[#18191C] dark:text-[#F0F2F5]"
            />
          </div>

          {hasRedactions && (
            <div className="rounded-lg border border-[#C83228]/30 bg-[#C83228]/5 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[#18191C] dark:text-[#F0F2F5]">
              <ShieldCheck className="w-4 h-4 text-[#C83228] dark:text-[#E0463B] shrink-0 mt-0.5" />
              <span>
                Redactions detected. Pages will be securely flattened so redacted text cannot be recovered underneath.
              </span>
            </div>
          )}

          <div>
            <span className="block text-xs font-medium text-[#4B505A] dark:text-[#C4C8D0] mb-2">
              Export mode
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                {
                  id: 'standard',
                  title: 'Standard',
                  desc: 'Sharp vectors & editable form fields',
                },
                {
                  id: 'flattened',
                  title: 'Flattened',
                  desc: 'Permanent burn-in for ink & redactions',
                },
                {
                  id: 'compact',
                  title: 'Compact',
                  desc: 'Smaller JPEG-compressed file size',
                },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id as ExportOptions['mode'])}
                  className={`p-3 text-left rounded-lg border transition-colors cursor-pointer ${
                    mode === m.id
                      ? 'border-[#C83228] bg-[#C83228]/5 dark:bg-[#E0463B]/10'
                      : 'border-[#E2E4E8] dark:border-[#2B2E36] hover:bg-[#F4F5F7] dark:hover:bg-[#24272E]'
                  }`}
                >
                  <div className="text-xs font-semibold text-[#18191C] dark:text-[#F0F2F5]">
                    {m.title}
                  </div>
                  <div className="text-[11px] text-[#646973] dark:text-[#9399A5] mt-0.5">
                    {m.desc}
                  </div>
                </button>
              ))}
            </div>
            {mode === 'compact' && (
              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="text-xs text-[#646973] dark:text-[#9399A5]">
                  Compression quality
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0.35}
                    max={0.9}
                    step={0.05}
                    value={compactQuality}
                    onChange={(e) => setCompactQuality(Number(e.target.value))}
                    className="w-36 accent-[#C83228]"
                  />
                  <span className="font-mono tabular-nums text-xs text-[#18191C] dark:text-[#F0F2F5] w-10 text-right">
                    {Math.round(compactQuality * 100)}%
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-[#E2E4E8] dark:border-[#2B2E36] space-y-3">
            <label className="flex items-start gap-2.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={includeAuditPage}
                onChange={(e) => setIncludeAuditPage(e.target.checked)}
                className="mt-0.5 rounded accent-[#C83228]"
              />
              <div>
                <div className="font-medium text-[#18191C] dark:text-[#F0F2F5]">
                  Append SHA-256 signing certificate &amp; audit trail page
                </div>
                <div className="text-[#646973] dark:text-[#9399A5]">
                  Adds signer metadata, timestamps, and cryptographic document fingerprint
                </div>
              </div>
            </label>

            <div>
              <label className="flex items-center gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={wmEnabled}
                  onChange={(e) => setWmEnabled(e.target.checked)}
                  className="rounded accent-[#C83228]"
                />
                <span className="font-medium text-[#18191C] dark:text-[#F0F2F5]">
                  Add diagonal watermark
                </span>
              </label>
              {wmEnabled && (
                <div className="mt-2 ml-6 flex flex-wrap items-center gap-3">
                  <input
                    type="text"
                    value={wmText}
                    onChange={(e) => setWmText(e.target.value)}
                    placeholder="CONFIDENTIAL"
                    className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#121316] text-[#18191C] dark:text-[#F0F2F5]"
                  />
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-[#646973] dark:text-[#9399A5]">
                      Opacity
                    </span>
                    <input
                      type="range"
                      min={0.08}
                      max={0.45}
                      step={0.02}
                      value={wmOpacity}
                      onChange={(e) => setWmOpacity(Number(e.target.value))}
                      className="w-24 accent-[#C83228]"
                    />
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className="flex items-center gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={pnEnabled}
                  onChange={(e) => setPnEnabled(e.target.checked)}
                  className="rounded accent-[#C83228]"
                />
                <span className="font-medium text-[#18191C] dark:text-[#F0F2F5]">
                  Add page / Bates numbers
                </span>
              </label>
              {pnEnabled && (
                <div className="mt-2 ml-6 grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <select
                    value={pnFormat}
                    onChange={(e) =>
                      setPnFormat(e.target.value as typeof pnFormat)
                    }
                    className="px-2 py-1.5 text-xs rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#121316] text-[#18191C] dark:text-[#F0F2F5]"
                  >
                    <option value="page-of-total">Page 1 of N</option>
                    <option value="number-only">1, 2, 3…</option>
                    <option value="bates">Bates Number</option>
                  </select>
                  <select
                    value={pnPosition}
                    onChange={(e) =>
                      setPnPosition(e.target.value as typeof pnPosition)
                    }
                    className="px-2 py-1.5 text-xs rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#121316] text-[#18191C] dark:text-[#F0F2F5]"
                  >
                    <option value="bottom-center">Bottom Center</option>
                    <option value="bottom-right">Bottom Right</option>
                    <option value="top-right">Top Right</option>
                  </select>
                  {pnFormat === 'bates' && (
                    <input
                      type="text"
                      value={batesPrefix}
                      onChange={(e) => setBatesPrefix(e.target.value)}
                      placeholder="PREFIX"
                      className="px-2 py-1.5 text-xs rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#121316] text-[#18191C] dark:text-[#F0F2F5]"
                    />
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-[#F4F5F7] dark:bg-[#121316] border-t border-[#E2E4E8] dark:border-[#2B2E36] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21] text-[#18191C] dark:text-[#F0F2F5] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={exporting}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-lg bg-[#C83228] hover:bg-[#A92820] disabled:opacity-50 text-white transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? 'Exporting…' : 'Download PDF'}
          </button>
        </div>
      </form>
    </div>
  );
};
