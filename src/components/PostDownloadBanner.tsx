import { ArrowUpRight, CheckCircle2, Heart, Package, X } from 'lucide-react';
import { SOCIABUZZ_DONATE_URL, SOCIABUZZ_SHOP_URL } from '../config/support.ts';
import { Button } from './ui/Button.tsx';

interface PostDownloadBannerProps {
  fileName: string;
  onClose: () => void;
  onDismissToday: () => void;
}

export function PostDownloadBanner({
  fileName,
  onClose,
  onDismissToday,
}: PostDownloadBannerProps) {
  return (
    <aside
      role="status"
      aria-live="polite"
      aria-label="Export complete notification"
      className="ts-toast-enter fixed right-4 bottom-4 left-4 z-40 sm:left-auto sm:w-[360px]"
    >
      <div className="ts-surface-elevated rounded-[16px] p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2.5">
            <CheckCircle2
              aria-hidden="true"
              className="ts-check-pop mt-0.5 h-4 w-4 shrink-0 text-[#4ADE9C]"
            />
            <div className="min-w-0">
              <h2 className="font-display text-[14px] font-semibold text-[#F4F6FA]">
                Export downloaded
              </h2>
              <p
                title={fileName}
                className="mt-0.5 break-all font-mono text-[12px] text-[#A1A8B5]"
              >
                {fileName}
              </p>
            </div>
          </div>

          <Button
            variant="ghost"
            size="sm"
            iconOnly
            onClick={onClose}
            aria-label="Dismiss notification"
            className="h-7 w-7 shrink-0"
          >
            <X aria-hidden="true" className="ts-ico-close h-3.5 w-3.5" />
          </Button>
        </div>

        <div className="mt-3 border-t border-white/[0.07] pt-3">
          <p className="text-[12px] leading-relaxed text-[#A1A8B5]">
            Processed locally on your device. If ToneSync helped your workflow, you can support
            @tfbagas or explore creator packs:
          </p>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <a
              href={SOCIABUZZ_DONATE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="studio-tactile group inline-flex items-center gap-1.5 rounded-[8px] border border-white/[0.09] bg-[#22262E] px-2.5 py-1.5 text-[12px] font-medium text-[#F4F6FA] hover:border-white/[0.16] hover:bg-[#2A2F39]"
            >
              <Heart aria-hidden="true" className="ts-ico-heart h-3.5 w-3.5 text-[#A1A8B5] group-hover:text-[#F4F6FA]" />
              <span>Support</span>
              <ArrowUpRight aria-hidden="true" className="ts-arrow-nudge h-3 w-3 text-[#A1A8B5]" />
            </a>

            <a
              href={SOCIABUZZ_SHOP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="studio-tactile group inline-flex items-center gap-1.5 rounded-[8px] border border-white/[0.07] bg-transparent px-2.5 py-1.5 text-[12px] font-medium text-[#A1A8B5] hover:border-white/[0.14] hover:bg-white/[0.04] hover:text-[#F4F6FA]"
            >
              <Package aria-hidden="true" className="ts-ico-pop h-3.5 w-3.5" />
              <span>Presets &amp; LUTs</span>
              <ArrowUpRight aria-hidden="true" className="ts-arrow-nudge h-3 w-3" />
            </a>

            <button
              type="button"
              onClick={onDismissToday}
              className="ml-auto text-[11.5px] text-[#6E7685] transition-colors hover:text-[#A1A8B5]"
            >
              Hide today
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
