import { useEffect, useState } from 'react';
import { Button } from './ui/Button.tsx';

interface StudioFooterProps {
  onOpenSettings: () => void;
}

export function StudioFooter({ onOpenSettings }: StudioFooterProps) {
  const [offlineReady, setOfflineReady] = useState(
    () =>
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      Boolean(navigator.serviceWorker.controller)
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    const markReady = () => setOfflineReady(true);
    window.addEventListener('tonesync:offline-ready', markReady);

    navigator.serviceWorker.ready
      .then(() => setOfflineReady(true))
      .catch(() => {});

    return () => {
      window.removeEventListener('tonesync:offline-ready', markReady);
    };
  }, []);

  return (
    <footer className="relative z-10 mt-auto border-t border-white/[0.06] bg-[#050608]/80 py-3.5 text-[12px] text-[#6E7685]">
      <div className="mx-auto flex max-w-[1040px] flex-col items-center justify-between gap-2 px-4 sm:flex-row sm:px-6">
        <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
          {offlineReady && (
            <>
              <span
                title="App shell cached for offline use"
                className="font-mono inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#101216] px-2.5 py-0.5 text-[11px] font-medium text-[#A1A8B5]"
              >
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#4ADE9C]" />
                <span>Offline Ready</span>
              </span>
              <span aria-hidden="true" className="text-white/15">
                &middot;
              </span>
            </>
          )}
          <span className="text-[#A1A8B5]">
            <span className="font-display font-medium text-[#F4F6FA]">ToneSync</span>{' '}
            <span className="font-mono text-[11px] text-[#6E7685]">v1.0</span>
            <span className="mx-1.5 text-white/20">&middot;</span>
            ToneBench Studio
          </span>
        </div>

        <div className="ts-kbd-hint flex-wrap items-center justify-center gap-2 text-[12px] text-[#6E7685]">
          <span className="inline-flex items-center gap-1.5">
            <kbd className="keycap-hint">Ctrl+O</kbd>
            <span>Select files</span>
          </span>
          <span aria-hidden="true" className="text-white/15">
            &middot;
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={onOpenSettings}
            className="h-7 gap-1.5 px-2 text-[12px] text-[#A1A8B5]"
          >
            <kbd className="keycap-hint">Ctrl+,</kbd>
            <span>Settings</span>
          </Button>
          <span aria-hidden="true" className="text-white/15">
            &middot;
          </span>
          <span className="inline-flex items-center gap-1.5">
            <kbd className="keycap-hint">Esc</kbd>
            <span>Close</span>
          </span>
        </div>
      </div>
    </footer>
  );
}
