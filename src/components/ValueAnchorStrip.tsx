import type { MouseEvent as ReactMouseEvent } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { SOCIABUZZ_DONATE_URL, SOCIABUZZ_SHOP_URL } from '../config/support.ts';
import { Button, ButtonLink } from './ui/Button.tsx';

export type CapabilityAction =
  | 'hex-debug'
  | 'inspector'
  | 'xmp-strip'
  | 'multi-zip'
  | 'extendscript';

interface ValueAnchorStripProps {
  busyAction?: CapabilityAction | null;
  onTriggerCapability: (action: CapabilityAction) => void;
}

const CAPABILITY_CHIPS: ReadonlyArray<{
  id: CapabilityAction;
  label: string;
  title: string;
}> = [
  {
    id: 'hex-debug',
    label: 'RIFX W0..W6 Hex Debug',
    title: 'Load sample .aep and expand binary RIFX header bytes',
  },
  {
    id: 'inspector',
    label: 'Project Inspector',
    title: 'Load sample .aep and open the split-pane Project Inspector modal',
  },
  {
    id: 'xmp-strip',
    label: 'XMP History Stripper',
    title: 'Load sample .aep with XMP edit history stripping enabled',
  },
  {
    id: 'multi-zip',
    label: 'Multi-Version .ZIP Pack',
    title: 'Bundle sample .aep into 2024+, 2020+, and CC 2014 compatibility folders',
  },
  {
    id: 'extendscript',
    label: 'Legacy ExtendScript Helper',
    title: 'Load sample .aep targeting CC 2014 and open the Expressions converter tab',
  },
];

function handleCardMouseMove(e: ReactMouseEvent<HTMLDivElement>) {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mouse-x', `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty('--mouse-y', `${e.clientY - rect.top}px`);
  e.currentTarget.style.setProperty('--mouse-active', '1');
}

function handleCardMouseLeave(e: ReactMouseEvent<HTMLDivElement>) {
  e.currentTarget.style.setProperty('--mouse-active', '0');
}

export function ValueAnchorStrip({
  busyAction = null,
  onTriggerCapability,
}: ValueAnchorStripProps) {
  return (
    <section
      aria-label="Interactive capabilities and creator support"
      className="ts-stagger-strip mx-auto grid w-full max-w-[820px] grid-cols-1 gap-4 md:grid-cols-2"
    >
      {/* Left Card: Deep Project Inspector & Interactive Tool Chips */}
      <div
        onMouseMove={handleCardMouseMove}
        onMouseLeave={handleCardMouseLeave}
        className="relative flex flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#090B10]/90 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.09)]"
      >
        <div aria-hidden="true" className="ts-optical-edge ts-cursor-border-glow" />
        <div aria-hidden="true" className="ts-cursor-sheen pointer-events-none absolute inset-0" />

        <div className="relative z-10 space-y-1.5">
          <div className="font-tech-compact text-[11px] font-semibold uppercase tracking-[0.08em] text-[#7DD3FC]">
            Deep Project Inspector &amp; Tools
          </div>
          <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-[#F4F7FB]">
            Inspect &amp; Patch Headers Before Opening Adobe
          </h2>
          <p className="text-xs leading-relaxed text-[#8A8F9E]">
            Audit compositions, linked footage, fonts, plugins, and ES6 expressions in RAM, or
            export multi-version client packs. Click any tool to try it live:
          </p>
        </div>

        <div className="relative z-10 flex flex-wrap gap-2">
          {CAPABILITY_CHIPS.map((chip) => {
            const isBusy = busyAction === chip.id;
            return (
              <Button
                key={chip.id}
                variant="secondary"
                size="sm"
                title={chip.title}
                disabled={busyAction !== null}
                onClick={() => onTriggerCapability(chip.id)}
              >
                <span>{isBusy ? 'Opening...' : chip.label}</span>
              </Button>
            );
          })}
        </div>
      </div>

      {/* Right Card: Creator & Support (@tfbagas) */}
      <div
        onMouseMove={handleCardMouseMove}
        onMouseLeave={handleCardMouseLeave}
        className="relative flex flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#090B10]/90 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.09)] transition-colors duration-200 hover:border-white/[0.15]"
      >
        <div aria-hidden="true" className="ts-optical-edge ts-cursor-border-glow" />
        <div aria-hidden="true" className="ts-cursor-sheen pointer-events-none absolute inset-0" />

        <div className="relative z-10 space-y-1.5">
          <div className="font-tech-compact text-[11px] font-semibold uppercase tracking-[0.08em] text-amber-300">
            Free Forever &middot; No Paywalls
          </div>
          <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-[#F4F7FB]">
            Open Utility by <span className="font-tech-compact text-[15px] font-semibold text-white">@tfbagas</span>
          </h2>
          <p className="text-xs leading-relaxed text-[#8A8F9E]">
            Zero subscriptions, zero watermarks, zero upload queues. Support ongoing updates
            across the ToneBench Studio suite:
          </p>
        </div>

        <div className="relative z-10 flex flex-col gap-2">
          <ButtonLink
            variant="primary"
            size="md"
            href={SOCIABUZZ_DONATE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full justify-between"
          >
            <span>Support on SociaBuzz</span>
            <ArrowUpRight aria-hidden="true" className="ts-arrow-nudge h-4 w-4 shrink-0" />
          </ButtonLink>

          <ButtonLink
            variant="secondary"
            size="md"
            href={SOCIABUZZ_SHOP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full justify-between"
          >
            <span>350+ Presets &amp; 523+ LUTs</span>
            <ArrowUpRight
              aria-hidden="true"
              className="ts-arrow-nudge h-4 w-4 shrink-0 text-[#8E929F] transition-colors group-hover:text-[#D1D5DB]"
            />
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
