import { ArrowUpRight, Binary, Code2, FolderArchive, Layers, ShieldCheck, User } from 'lucide-react';
import { SOCIABUZZ_DONATE_URL, SOCIABUZZ_SHOP_URL } from '../config/support.ts';
import { Button, ButtonLink } from './ui/Button.tsx';

interface ValueAnchorStripProps {
  onSelectFiles: () => void;
  onOpenGuide: () => void;
}

const TOOLKIT_ITEMS = [
  {
    icon: ShieldCheck,
    animClass: 'ts-ico-shield',
    label: 'Project Inspector',
    detail: 'Comps, layers, plugins, fonts & linked media',
  },
  {
    icon: Code2,
    animClass: 'ts-ico-code',
    label: 'ExtendScript Helper',
    detail: 'Manual ES6 to ES3 conversion for CC 2014–2018',
  },
  {
    icon: FolderArchive,
    animClass: 'ts-ico-folder',
    label: 'Multi-Version ZIP',
    detail: 'Export 2024+, 2020+, and CC 2014 folders at once',
  },
  {
    icon: Binary,
    animClass: 'ts-ico-binary',
    label: 'XMP Stripper & Hex Debug',
    detail: 'Trim edit history bloat and audit RIFX / XML headers',
  },
] as const;

export function ValueAnchorStrip({ onSelectFiles, onOpenGuide }: ValueAnchorStripProps) {
  return (
    <section
      aria-label="Pre-handoff capabilities and creator ecosystem"
      className="ts-stagger-strip mx-auto grid w-full max-w-[820px] grid-cols-1 gap-3.5 md:grid-cols-[1.45fr_1fr]"
    >
      {/* Left: Editor Pre-Handoff Capabilities (No Sample Clutter) */}
      <div className="flex flex-col justify-between gap-3.5 rounded-[15px] border border-white/[0.09] bg-[#0E1015]/82 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] backdrop-blur-md sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-medium uppercase tracking-[0.07em] text-[#62A8FF]">
            <Layers aria-hidden="true" className="h-3 w-3" />
            <span>Pre-Handoff Toolkit</span>
          </div>
          <Button variant="ghost" size="sm" onClick={onOpenGuide} className="h-7 px-2 text-[11.5px]">
            Version Matrix
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {TOOLKIT_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={onSelectFiles}
                className="group flex items-start gap-2.5 rounded-[10px] border border-white/[0.06] bg-[#14171F]/70 p-2.5 text-left transition-colors duration-[140ms] hover:border-white/[0.14] hover:bg-[#1A1E28]"
              >
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] border border-white/[0.08] bg-[#101216] text-[#62A8FF] transition-colors duration-150 group-hover:border-[#62A8FF]/35 group-hover:bg-[#62A8FF]/10">
                  <Icon aria-hidden="true" className={`${item.animClass} h-3.5 w-3.5`} />
                </span>
                <span className="min-w-0">
                  <span className="block font-display text-[12.5px] font-semibold text-[#F4F6FA]">
                    {item.label}
                  </span>
                  <span className="mt-0.5 block text-[11.5px] leading-snug text-[#A1A8B5]">
                    {item.detail}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Creator & Editing Ecosystem */}
      <div className="flex flex-col justify-between gap-3.5 rounded-[15px] border border-white/[0.09] bg-[#0E1015]/82 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] backdrop-blur-md sm:p-5">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-medium uppercase tracking-[0.07em] text-[#A1A8B5]">
            <User aria-hidden="true" className="h-3 w-3" />
            <span>ToneBench Studio</span>
          </div>
          <h2 className="font-display text-[15.5px] font-semibold tracking-[-0.02em] text-[#F4F6FA]">
            Built by @tfbagas for editors
          </h2>
          <p className="text-[12.5px] leading-relaxed text-[#A1A8B5]">
            Free for freelance handoffs, agency pipelines, and template packs. Support ongoing
            updates or browse production LUTs and presets.
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <ButtonLink
            variant="secondary"
            size="sm"
            href={SOCIABUZZ_DONATE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="h-8.5 w-full justify-between"
          >
            <span>Support on SociaBuzz</span>
            <ArrowUpRight aria-hidden="true" className="ts-arrow-nudge h-3.5 w-3.5 text-[#A1A8B5]" />
          </ButtonLink>

          <ButtonLink
            variant="ghost"
            size="sm"
            href={SOCIABUZZ_SHOP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="h-8.5 w-full justify-between border border-white/[0.07] hover:border-white/[0.14]"
          >
            <span>350+ Presets &amp; 523+ LUTs</span>
            <ArrowUpRight
              aria-hidden="true"
              className="ts-arrow-nudge h-3.5 w-3.5 text-[#6E7685] group-hover:text-[#F4F6FA]"
            />
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
