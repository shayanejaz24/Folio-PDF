import React from 'react';
import { Keyboard, X } from 'lucide-react';
import { getShortcutList, isMacOS } from '../lib/shortcuts';

export const ShortcutsModal: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  if (!open) return null;

  const list = getShortcutList();
  const groups = Array.from(new Set(list.map((s) => s.group)));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-xl bg-white dark:bg-[#1A1C21] border border-[#E2E4E8] dark:border-[#2B2E36] shadow-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E2E4E8] dark:border-[#2B2E36]">
          <div className="flex items-center gap-2.5">
            <Keyboard className="w-4 h-4 text-[#C83228] dark:text-[#E0463B]" />
            <div>
              <h2 className="text-base font-semibold text-[#18191C] dark:text-[#F0F2F5]">
                Keyboard Shortcuts
              </h2>
              <p className="text-xs text-[#646973] dark:text-[#9399A5]">
                Adobe Acrobat-compatible bindings · Showing {isMacOS() ? 'macOS' : 'Windows / Linux'} keys
              </p>
            </div>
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

        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-6 max-h-[70vh] overflow-y-auto">
          {groups.map((group) => (
            <div key={group}>
              <h3 className="text-xs font-semibold text-[#C83228] dark:text-[#E0463B] mb-2.5">
                {group}
              </h3>
              <div className="divide-y divide-[#E2E4E8] dark:divide-[#2B2E36]">
                {list
                  .filter((s) => s.group === group)
                  .map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center justify-between py-2 gap-4 text-xs"
                    >
                      <span className="text-[#18191C] dark:text-[#F0F2F5]">
                        {item.label}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {item.keys.map((k, idx) => (
                          <kbd
                            key={`${k}-${idx}`}
                            className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[#F4F5F7] dark:bg-[#121316] border border-[#E2E4E8] dark:border-[#2B2E36] text-[#4B505A] dark:text-[#C4C8D0]"
                          >
                            {k}
                          </kbd>
                        ))}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </div>

        <div className="px-5 py-3 bg-[#F4F5F7] dark:bg-[#121316] border-t border-[#E2E4E8] dark:border-[#2B2E36] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium rounded-lg bg-[#18191C] dark:bg-[#F0F2F5] text-white dark:text-[#18191C] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
