import React, { useState } from 'react';
import { Download, Share, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({
  compact = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        title="Install Folio PDF for offline use"
        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21] text-[#18191C] dark:text-[#F0F2F5] hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 text-[#C83228] dark:text-[#E0463B]" />
        {!compact && <span>Install App</span>}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          title="Install on iPhone or iPad"
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E2E4E8] dark:border-[#2B2E36] bg-white dark:bg-[#1A1C21] text-[#18191C] dark:text-[#F0F2F5] hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Share className="w-3.5 h-3.5 text-[#C83228] dark:text-[#E0463B]" />
          {!compact && <span>Install</span>}
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-xl bg-white dark:bg-[#1A1C21] border border-[#E2E4E8] dark:border-[#2B2E36] p-6 shadow-xl">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-[#18191C] dark:text-[#F0F2F5]">
                  Install on iPhone or iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1.5 rounded-lg text-[#646973] dark:text-[#9399A5] hover:bg-[#F4F5F7] dark:hover:bg-[#24272E] cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-sm text-[#4B505A] dark:text-[#C4C8D0] list-decimal list-inside">
                <li>
                  Tap the <strong className="text-[#18191C] dark:text-[#F0F2F5]">Share</strong> button in Safari&apos;s toolbar.
                </li>
                <li>
                  Scroll down and tap{' '}
                  <strong className="text-[#18191C] dark:text-[#F0F2F5]">Add to Home Screen</strong>.
                </li>
                <li>
                  Launch <strong className="text-[#18191C] dark:text-[#F0F2F5]">Folio PDF</strong> offline anytime with local storage.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full py-2.5 rounded-lg bg-[#C83228] hover:bg-[#A92820] text-white text-sm font-medium transition-colors cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-16 md:bottom-4 left-4 z-50 inline-flex items-center gap-2 rounded-lg bg-[#18191C] dark:bg-[#F0F2F5] text-white dark:text-[#18191C] px-3 py-2 text-xs font-medium shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#E0463B]" />
      <span>Offline Mode — All editing &amp; local storage remain active</span>
    </div>
  );
};
