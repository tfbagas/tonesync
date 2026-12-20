import { useRef } from 'react';
import { ArrowUpRight, Heart, Package, X } from 'lucide-react';
import { SOCIABUZZ_DONATE_URL, SOCIABUZZ_SHOP_URL } from '../config/support.ts';
import { useFocusTrap } from '../hooks/useFocusTrap.ts';
import { Button } from './ui/Button.tsx';

interface SupportModalProps {
  onClose: () => void;
}

export function SupportModal({ onClose }: SupportModalProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(panelRef, onClose);

  return (
    <div
      className="ts-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Support ToneSync"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="ts-modal-panel ts-surface-elevated w-full max-w-[420px] rounded-[18px] p-5 outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-[#F4F6FA]">
              Support ToneSync
            </h2>
            <p className="mt-1 text-[13px] leading-relaxed text-[#A1A8B5]">
              ToneSync is free with no subscriptions or upload queues. Support independent updates
              by @tfbagas.
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            onClick={onClose}
            aria-label="Close support dialog"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </Button>
        </div>

        <div className="mt-4 space-y-1.5">
          <a
            href={SOCIABUZZ_DONATE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex min-h-[52px] w-full items-center justify-between gap-3 rounded-[11px] bg-[#22262E] px-3.5 py-3 text-left transition-colors duration-[130ms] hover:bg-[#2A2F39]"
          >
            <div className="flex min-w-0 items-center gap-3">
              <Heart aria-hidden="true" className="h-[18px] w-[18px] shrink-0 text-[#F4F6FA]" />
              <div className="min-w-0">
                <div className="text-[14px] font-medium text-[#F4F6FA]">Support on SociaBuzz</div>
                <div className="truncate text-[12px] text-[#A1A8B5]">
                  Voluntary tip to support ToneBench Studio
                </div>
              </div>
            </div>
            <ArrowUpRight
              aria-hidden="true"
              className="ts-arrow-nudge h-4 w-4 shrink-0 text-[#F4F6FA]"
            />
          </a>

          <a
            href={SOCIABUZZ_SHOP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex min-h-[52px] w-full items-center justify-between gap-3 rounded-[11px] border border-white/[0.07] bg-transparent px-3.5 py-3 text-left transition-colors duration-[130ms] hover:bg-white/[0.04]"
          >
            <div className="flex min-w-0 items-center gap-3">
              <Package aria-hidden="true" className="h-[18px] w-[18px] shrink-0 text-[#A1A8B5]" />
              <div className="min-w-0">
                <div className="text-[14px] font-medium text-[#F4F6FA]">
                  350+ Presets &amp; 523+ LUTs
                </div>
                <div className="truncate text-[12px] text-[#A1A8B5]">
                  Production-ready editing packs by @tfbagas
                </div>
              </div>
            </div>
            <ArrowUpRight
              aria-hidden="true"
              className="ts-arrow-nudge h-4 w-4 shrink-0 text-[#A1A8B5] transition-colors group-hover:text-[#F4F6FA]"
            />
          </a>
        </div>

        <div className="mt-5 flex items-center justify-end">
          <Button variant="secondary" size="md" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}
