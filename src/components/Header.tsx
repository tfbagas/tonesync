import { useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronDown, ExternalLink, Heart, Info, Settings } from 'lucide-react';
import { SOCIABUZZ_DONATE_URL } from '../config/support.ts';
import { Button, ButtonLink } from './ui/Button.tsx';

interface HeaderProps {
  breadcrumbTarget: string;
  onOpenGuide: () => void;
  onOpenSettings: () => void;
  onOpenAbout: () => void;
}

export function Header({
  breadcrumbTarget,
  onOpenGuide,
  onOpenSettings,
  onOpenAbout,
}: HeaderProps) {
  const [suiteOpen, setSuiteOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!suiteOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setSuiteOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSuiteOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [suiteOpen]);

  return (
    <header className="relative z-30 pt-4">
      <div className="mx-auto max-w-[1040px] px-6">
        {/* Floating Pill-Model Top Navigation */}
        <div className="flex items-center justify-between gap-2">
          {/* Left Pill Group */}
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex items-center gap-2 rounded-full border border-white/[0.09] bg-[#0B0D12]/85 px-3.5 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_10px_30px_rgba(0,0,0,0.55)] backdrop-blur-xl sm:px-4">
              <a
                href="/"
                aria-label="ToneSync home"
                className="flex shrink-0 items-center gap-2 rounded-full"
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.65)]"
                />
                <span className="font-display text-[13.5px] font-semibold tracking-[-0.02em] text-white whitespace-nowrap">
                  ToneSync
                </span>
              </a>

              <span aria-hidden="true" className="h-3.5 w-px shrink-0 bg-white/[0.12]" />

              <div ref={dropdownRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setSuiteOpen((prev) => !prev)}
                  aria-expanded={suiteOpen}
                  aria-haspopup="menu"
                  aria-label="ToneBench Studio suite"
                  className="studio-tactile inline-flex min-h-[26px] items-center gap-1 rounded-full px-1 text-xs font-medium text-[#CBD5E1] hover:text-white"
                >
                  <span className="sm:hidden">Studio</span>
                  <span className="hidden sm:inline">ToneBench Studio</span>
                  <ChevronDown
                    aria-hidden="true"
                    className={`h-3 w-3 shrink-0 text-[#94A3B8] transition-transform duration-150 ${
                      suiteOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {suiteOpen && (
                  <div
                    role="menu"
                    className="ts-popover-panel absolute left-0 z-50 mt-3 w-72 rounded-xl border border-white/[0.10] bg-[#111319] p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.85)]"
                  >
                    <div className="font-tech-compact px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#94A3B8]">
                      ToneBench Studio Suite
                    </div>

                    <a
                      href="https://tonebenchstudio.pages.dev"
                      target="_blank"
                      rel="noopener noreferrer"
                      role="menuitem"
                      onClick={() => setSuiteOpen(false)}
                      className="flex items-start justify-between gap-2 rounded-lg px-2.5 py-2 transition-colors hover:bg-[#191D28]"
                    >
                      <div>
                        <div className="font-display text-xs font-semibold text-[#F4F7FB]">ToneBench</div>
                        <div className="text-[11px] text-[#94A3B8]">
                          3D OKLab Color Grading &amp; LUT Workbench
                        </div>
                      </div>
                      <ExternalLink
                        aria-hidden="true"
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#93C5FD]"
                      />
                    </a>

                    <a
                      href="https://tonebenchstudio.pages.dev"
                      target="_blank"
                      rel="noopener noreferrer"
                      role="menuitem"
                      onClick={() => setSuiteOpen(false)}
                      className="flex items-start justify-between gap-2 rounded-lg px-2.5 py-2 transition-colors hover:bg-[#191D28]"
                    >
                      <div>
                        <div className="font-display text-xs font-semibold text-[#F4F7FB]">ToneCaption</div>
                        <div className="text-[11px] text-[#94A3B8]">
                          Browser Auto-Captioning Tool
                        </div>
                      </div>
                      <ExternalLink
                        aria-hidden="true"
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#93C5FD]"
                      />
                    </a>

                    <div
                      role="menuitem"
                      className="flex items-start justify-between gap-2 rounded-lg border border-white/[0.10] bg-[#171A24] px-2.5 py-2"
                    >
                      <div>
                        <div className="font-display text-xs font-semibold text-[#F4F7FB]">ToneSync</div>
                        <div className="text-[11px] text-[#CBD5E1]">
                          Adobe Project &amp; Preset Version Converter
                        </div>
                      </div>
                      <span className="font-tech-compact mt-0.5 rounded-full border border-sky-400/35 bg-[#08090D] px-2 py-0.5 text-[10px] font-semibold text-[#93C5FD]">
                        Active
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <span className="font-tech-compact hidden xl:inline-flex shrink-0 items-center rounded-full border border-white/[0.09] bg-[#0B0D12]/85 px-3 py-1.5 text-[11px] text-[#8A8F9E] backdrop-blur-xl">
              v1.0 &middot; RIFX / XML
            </span>
          </div>

          {/* Center Navigation Pill (Desktop md+) */}
          <nav
            aria-label="Primary workspace navigation"
            className="hidden md:inline-flex shrink-0 items-center gap-2 rounded-full border border-white/[0.09] bg-[#0B0D12]/85 px-5 py-2 font-display text-xs font-medium text-[#CBD5E1] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_10px_30px_rgba(0,0,0,0.55)] backdrop-blur-xl"
          >
            <button
              type="button"
              onClick={onOpenGuide}
              className="transition-colors hover:text-white"
            >
              Compatibility
            </button>
            <span aria-hidden="true" className="text-white/25">
              &middot;
            </span>
            <button
              type="button"
              onClick={onOpenSettings}
              title="Settings (Ctrl+,)"
              className="transition-colors hover:text-white"
            >
              Settings
            </button>
            <span aria-hidden="true" className="text-white/25">
              &middot;
            </span>
            <button
              type="button"
              onClick={onOpenAbout}
              className="transition-colors hover:text-white"
            >
              About
            </button>
          </nav>

          {/* Right Actions: Mobile Nav Triggers (< md) + Standalone Support Button */}
          <div className="flex shrink-0 items-center gap-1.5">
            <div className="flex items-center gap-0.5 rounded-xl border border-white/[0.09] bg-[#0B0D12]/85 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_10px_30px_rgba(0,0,0,0.55)] backdrop-blur-xl md:hidden">
              <Button
                variant="ghost"
                size="sm"
                iconOnly
                onClick={onOpenGuide}
                aria-label="Compatibility guide"
                className="h-7 w-7"
              >
                <BookOpen aria-hidden="true" className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                iconOnly
                onClick={onOpenSettings}
                aria-label="Settings"
                className="h-7 w-7"
              >
                <Settings aria-hidden="true" className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                iconOnly
                onClick={onOpenAbout}
                aria-label="About ToneSync"
                className="h-7 w-7"
              >
                <Info aria-hidden="true" className="h-3.5 w-3.5" />
              </Button>
            </div>

            <ButtonLink
              variant="primary"
              size="sm"
              href={SOCIABUZZ_DONATE_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Support ToneSync on SociaBuzz"
              className="px-2.5 sm:px-3.5"
            >
              <Heart aria-hidden="true" className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Support</span>
            </ButtonLink>
          </div>
        </div>

        {/* Clean Sans Breadcrumb Line */}
        <nav aria-label="Breadcrumb" className="mt-3.5 text-xs text-[#8A8F9E]">
          <span>ToneBench</span>
          <span aria-hidden="true" className="mx-1.5 text-white/25">
            /
          </span>
          <span>Project Converters</span>
          <span aria-hidden="true" className="mx-1.5 text-white/25">
            /
          </span>
          <span className="text-[#CBD5E1]">{breadcrumbTarget}</span>
        </nav>
      </div>
    </header>
  );
}
