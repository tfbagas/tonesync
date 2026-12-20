import { useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronDown, ExternalLink, Heart, Info, Settings } from 'lucide-react';
import { SOCIABUZZ_DONATE_URL } from '../config/support.ts';
import { Button, ButtonLink } from './ui/Button.tsx';

interface HeaderProps {
  onOpenGuide: () => void;
  onOpenSettings: () => void;
  onOpenAbout: () => void;
}

export function Header({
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
      if (e.key === 'Escape') {
        e.stopPropagation();
        setSuiteOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [suiteOpen]);

  return (
    <header className="ts-nav-enter relative z-30 border-b border-white/[0.06] bg-[#050608]/75 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1040px] items-center justify-between gap-2 px-3 sm:h-16 sm:px-6">
        {/* Left: ToneSync Brand + ToneBench Studio Suite Switcher */}
        <div className="flex min-w-0 shrink items-center gap-1.5 sm:gap-2.5">
          <a
            href="/"
            aria-label="ToneSync home"
            className="flex shrink-0 items-center rounded-md py-1"
          >
            <span className="font-display text-[15px] font-semibold tracking-[-0.02em] text-[#F4F6FA] whitespace-nowrap sm:text-[16px]">
              ToneSync
            </span>
          </a>

          <span aria-hidden="true" className="h-3.5 w-px shrink-0 bg-white/[0.10] sm:h-4" />

          <div ref={dropdownRef} className="relative min-w-0">
            <button
              type="button"
              onClick={() => setSuiteOpen((prev) => !prev)}
              aria-expanded={suiteOpen}
              aria-haspopup="menu"
              aria-label="ToneBench Studio suite"
              className="studio-tactile inline-flex min-h-[34px] items-center gap-1 rounded-[8px] px-1.5 text-[11.5px] font-medium text-[#A1A8B5] hover:bg-white/[0.05] hover:text-[#F4F6FA] sm:min-h-[36px] sm:px-2 sm:text-[12.5px]"
            >
              <span className="whitespace-nowrap sm:hidden">Studio</span>
              <span className="hidden whitespace-nowrap sm:inline">ToneBench Studio</span>
              <ChevronDown
                aria-hidden="true"
                className={`h-3 w-3 shrink-0 text-[#6E7685] transition-transform duration-150 sm:h-3.5 sm:w-3.5 ${
                  suiteOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {suiteOpen && (
              <div
                role="menu"
                className="ts-popover-panel fixed inset-x-3 top-[58px] z-50 rounded-xl border border-white/[0.10] bg-[#181B21] p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.82)] sm:absolute sm:inset-x-auto sm:top-auto sm:left-0 sm:mt-2 sm:w-72"
              >
                <div className="font-mono px-2.5 py-1.5 text-[10px] font-medium uppercase tracking-[0.08em] text-[#6E7685]">
                  ToneBench Studio
                </div>

                <a
                  href="https://tonebenchstudio.pages.dev"
                  target="_blank"
                  rel="noopener noreferrer"
                  role="menuitem"
                  onClick={() => setSuiteOpen(false)}
                  className="group flex items-start justify-between gap-2 rounded-lg px-2.5 py-2 transition-colors hover:bg-[#22262E]"
                >
                  <div>
                    <div className="font-display text-[13px] font-medium text-[#F4F6FA]">ToneBench</div>
                    <div className="text-[11.5px] text-[#A1A8B5]">
                      3D OKLab Color Grading &amp; LUT Workbench
                    </div>
                  </div>
                  <ExternalLink
                    aria-hidden="true"
                    className="ts-arrow-nudge mt-0.5 h-3.5 w-3.5 shrink-0 text-[#62A8FF]"
                  />
                </a>

                <a
                  href="https://tonebenchstudio.pages.dev"
                  target="_blank"
                  rel="noopener noreferrer"
                  role="menuitem"
                  onClick={() => setSuiteOpen(false)}
                  className="group flex items-start justify-between gap-2 rounded-lg px-2.5 py-2 transition-colors hover:bg-[#22262E]"
                >
                  <div>
                    <div className="font-display text-[13px] font-medium text-[#F4F6FA]">ToneCaption</div>
                    <div className="text-[11.5px] text-[#A1A8B5]">
                      Browser Auto-Captioning Tool
                    </div>
                  </div>
                  <ExternalLink
                    aria-hidden="true"
                    className="ts-arrow-nudge mt-0.5 h-3.5 w-3.5 shrink-0 text-[#62A8FF]"
                  />
                </a>

                <div
                  role="menuitem"
                  aria-current="page"
                  className="flex items-start justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#101216] px-2.5 py-2"
                >
                  <div>
                    <div className="font-display text-[13px] font-medium text-[#F4F6FA]">ToneSync</div>
                    <div className="text-[11.5px] text-[#A1A8B5]">
                      Adobe Project &amp; Preset Version Converter
                    </div>
                  </div>
                  <span className="font-mono mt-0.5 rounded-md border border-[#62A8FF]/30 bg-[#62A8FF]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#62A8FF]">
                    Active
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Center: Clean Desktop Navigation */}
        <nav
          aria-label="Primary workspace navigation"
          className="hidden items-center gap-1 md:flex"
        >
          <Button variant="ghost" size="sm" onClick={onOpenGuide}>
            Compatibility
          </Button>
          <Button variant="ghost" size="sm" onClick={onOpenSettings} title="Settings (Ctrl+,)">
            Settings
          </Button>
          <Button variant="ghost" size="sm" onClick={onOpenAbout}>
            About
          </Button>
        </nav>

        {/* Right: Mobile Icon Actions + Subtle Ghost Support Action */}
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          <div className="flex items-center gap-0.5 md:hidden">
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              onClick={onOpenGuide}
              aria-label="Compatibility guide"
              className="h-9 w-8 sm:w-9"
            >
              <BookOpen aria-hidden="true" className="ts-ico-tilt h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              onClick={onOpenSettings}
              aria-label="Settings"
              className="h-9 w-8 sm:w-9"
            >
              <Settings aria-hidden="true" className="ts-ico-gear h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              onClick={onOpenAbout}
              aria-label="About ToneSync"
              className="h-9 w-8 sm:w-9"
            >
              <Info aria-hidden="true" className="ts-ico-pop h-4 w-4" />
            </Button>
          </div>

          <ButtonLink
            variant="ghost"
            size="sm"
            href={SOCIABUZZ_DONATE_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Support ToneSync on SociaBuzz"
            className="h-9 w-8 border border-white/[0.08] bg-[#101216]/70 p-0 text-[#A1A8B5] hover:border-white/[0.15] hover:bg-[#181B21] hover:text-[#F4F6FA] sm:h-8 sm:w-auto sm:px-3"
          >
            <Heart aria-hidden="true" className="ts-ico-heart h-3.5 w-3.5 text-[#A1A8B5] transition-colors group-hover:text-[#F4F6FA]" />
            <span className="hidden sm:inline">Support</span>
          </ButtonLink>
        </div>
      </div>
    </header>
  );
}
