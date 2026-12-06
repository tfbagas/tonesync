import { ArrowUpRight, Heart, Package } from 'lucide-react';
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
      aria-label="Conversion complete support card"
      className="ts-toast-enter fixed right-4 bottom-4 left-4 z-40 sm:left-auto sm:w-[390px]"
    >
      <div className="rounded-2xl border border-white/[0.09] bg-[#18191D] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.78)]">
        <div>
          <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-[#F3F4F6]">
            Conversion complete
          </h2>
          <p className="mt-1 text-[13px] leading-relaxed text-[#8E929F]">
            <span title={fileName} className="font-tech-compact text-xs font-medium text-[#CBD5E1] break-all">
              {fileName}
            </span>{' '}
            was patched locally in RAM with zero limits. Fuel future ToneBench tools if this saved
            your deadline.
          </p>
        </div>

        {/* Matte Option Rows */}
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
                  Pay-what-you-want voluntary tip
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

        {/* Bottom-Right Aligned Footer */}
        <div className="mt-4 flex items-center justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onDismissToday}>
            Don&apos;t show today
          </Button>
          <Button variant="primary" size="sm" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </aside>
  );
}
