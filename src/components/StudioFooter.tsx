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
    <footer className="relative z-10 mt-6 border-t border-white/[0.08] bg-[#020305]/75 py-3.5 text-xs text-[#8A8F9E]">
      <div className="mx-auto flex max-w-[1040px] flex-col items-center justify-between gap-2 px-6 sm:flex-row">
        <div className="flex flex-wrap items-center justify-center gap-2.5 sm:justify-start">
          {offlineReady && (
            <span
              title="App shell cached for offline use"
              className="font-tech-compact inline-flex items-center gap-1.5 rounded-full border border-white/[0.10] bg-[#0B0D12]/90 px-2.5 py-0.5 text-[11px] font-medium text-[#CBD5E1]"
            >
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <span>Offline Ready</span>
            </span>
          )}
          {offlineReady && (
            <span aria-hidden="true" className="text-white/20">
              &middot;
            </span>
          )}
          <span className="text-xs text-[#CBD5E1]">
            <span className="font-display font-medium text-white">ToneSync</span>{' '}
            <span className="font-tech-compact text-[11px] text-[#8A8F9E]">v1.0</span> &middot;
            ToneBench Studio
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5 text-xs text-[#8A8F9E]">
          <span className="inline-flex items-center gap-1.5">
            <kbd className="keycap-hint">Ctrl+O</kbd>
            <span>Open</span>
          </span>
          <span aria-hidden="true" className="text-white/20">
            &middot;
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={onOpenSettings}
            className="h-7 gap-1.5 px-2 text-xs text-[#CBD5E1]"
          >
            <kbd className="keycap-hint">Ctrl+,</kbd>
            <span>Settings</span>
          </Button>
          <span aria-hidden="true" className="text-white/20">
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
