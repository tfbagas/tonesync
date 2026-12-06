import { ArrowUpRight, Heart, Package, X } from 'lucide-react';
import { SOCIABUZZ_DONATE_URL, SOCIABUZZ_SHOP_URL } from '../config/support.ts';
import { Button } from './ui/Button.tsx';

interface SupportModalProps {
  onClose: () => void;
}

export function SupportModal({ onClose }: SupportModalProps) {
  return (
    <div
      className="ts-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Support ToneSync"
      onClick={onClose}
    >
      <div
        className="ts-modal-panel w-full max-w-[420px] rounded-2xl border border-white/[0.09] bg-[#18191D] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.78)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-[#F3F4F6]">
              Support ToneSync
            </h2>
            <p className="mt-1 text-[13px] leading-relaxed text-[#8E929F]">
              ToneSync is free forever with zero file limits or paywalls. Support independent
              updates by @tfbagas.
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            onClick={onClose}
            aria-label="Close support modal"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </Button>
        </div>

        <div className="mt-4 space-y-1">
          <a
            href={SOCIABUZZ_DONATE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex w-full items-center justify-between gap-3 rounded-xl bg-[#25262C] px-3.5 py-3 text-left transition-colors duration-[140ms] hover:bg-[#2C2D35]"
          >
            <div className="flex min-w-0 items-center gap-3">
              <Heart aria-hidden="true" className="h-[18px] w-[18px] shrink-0 text-[#F3F4F6]" />
              <div className="min-w-0">
                <div className="text-[14px] font-medium text-[#F3F4F6]">Support on SociaBuzz</div>
                <div className="truncate text-[12.5px] text-[#8E929F]">
                  Choose your own tip amount on SociaBuzz
                </div>
              </div>
            </div>
            <ArrowUpRight
              aria-hidden="true"
              className="ts-arrow-nudge h-4 w-4 shrink-0 text-[#F3F4F6]"
            />
          </a>

          <a
            href={SOCIABUZZ_SHOP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex w-full items-center justify-between gap-3 rounded-xl bg-transparent px-3.5 py-3 text-left transition-colors duration-[140ms] hover:bg-white/[0.04]"
          >
            <div className="flex min-w-0 items-center gap-3">
              <Package aria-hidden="true" className="h-[18px] w-[18px] shrink-0 text-[#8E929F]" />
              <div className="min-w-0">
                <div className="text-[14px] font-medium text-[#F3F4F6]">
                  Explore 350+ Presets &amp; 523+ LUTs
                </div>
                <div className="truncate text-[12.5px] text-[#8E929F]">
                  Production-ready editing packs by @tfbagas
                </div>
              </div>
            </div>
            <ArrowUpRight
              aria-hidden="true"
              className="ts-arrow-nudge h-4 w-4 shrink-0 text-[#8E929F] transition-colors group-hover:text-[#F3F4F6]"
            />
          </a>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <Button variant="primary" size="md" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}
