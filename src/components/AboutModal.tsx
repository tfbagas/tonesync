import { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  ExternalLink,
  Heart,
  Lock,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import {
  AE_VERSION_MAP,
  PR_VERSION_MAP,
  formatHexByte,
  formatHexWord32,
} from '../lib/converters/index.ts';
import { SOCIABUZZ_DONATE_URL, SOCIABUZZ_SHOP_URL } from '../config/support.ts';
import { useFocusTrap } from '../hooks/useFocusTrap.ts';
import { Button, ButtonLink } from './ui/Button.tsx';

type AboutTab = 'overview' | 'matrix';

interface AboutModalProps {
  initialTab?: AboutTab;
  onClose: () => void;
}

const MILESTONES: Record<string, { label: string; tone: string }> = {
  '2026': { label: 'Modern Build', tone: 'bg-white/[0.07] text-[#A1A8B5]' },
  '2025': { label: 'Modern Build', tone: 'bg-white/[0.07] text-[#A1A8B5]' },
  '2024': { label: 'Modern Build', tone: 'bg-white/[0.07] text-[#A1A8B5]' },
  '2023': { label: 'Track Matte Overhaul', tone: 'bg-[#F5BC62]/15 text-[#F5BC62]' },
  '2019': { label: 'JS Expression Engine', tone: 'bg-[#62A8FF]/15 text-[#93C5FD]' },
  '2014': { label: 'Legacy ExtendScript', tone: 'bg-[#F5BC62]/15 text-[#F5BC62]' },
};

export function AboutModal({ initialTab = 'overview', onClose }: AboutModalProps) {
  const [activeTab, setActiveTab] = useState<AboutTab>(initialTab);
  const panelRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(panelRef, onClose);

  return (
    <div
      className="ts-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="About ToneSync and Compatibility Guide"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="ts-modal-panel ts-surface-elevated flex max-h-[min(90dvh,740px)] w-full max-w-[660px] flex-col overflow-hidden rounded-[18px] outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 px-5 pt-4 pb-3">
          <div>
            <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-[#F4F6FA]">
              About ToneSync &amp; Compatibility
            </h2>
            <p className="mt-0.5 text-[13px] leading-relaxed text-[#A1A8B5]">
              Local binary &amp; XML header converter for After Effects and Premiere Pro (CC 2014 – 2026).
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            onClick={onClose}
            aria-label="Close about dialog"
          >
            <X aria-hidden="true" className="ts-ico-close h-4 w-4" />
          </Button>
        </div>

        {/* Segmented Tab Bar */}
        <div
          role="tablist"
          aria-label="About sections"
          className="flex shrink-0 items-center gap-1.5 border-b border-white/[0.07] px-5 pb-3"
        >
          {(
            [
              { id: 'overview', label: 'Overview & Creator' },
              { id: 'matrix', label: 'Version Matrix (2026 – CC 2014)' },
            ] as Array<{ id: AboutTab; label: string }>
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[36px] rounded-[8px] px-3 py-1.5 text-[12.5px] font-medium transition-colors duration-[140ms] sm:min-h-0 ${
                  active
                    ? 'bg-[#22262E] text-[#F4F6FA]'
                    : 'bg-transparent text-[#A1A8B5] hover:bg-white/[0.04] hover:text-[#F4F6FA]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Scrollable Body */}
        <div key={activeTab} className="ts-tab-enter min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {activeTab === 'overview' ? (
            <div className="space-y-3.5">
              {/* What ToneSync Does */}
              <div className="rounded-[12px] border border-white/[0.07] bg-[#101216] p-4">
                <div className="flex items-center gap-2 text-[13.5px] font-medium text-[#F4F6FA]">
                  <ShieldCheck aria-hidden="true" className="h-4 w-4 text-[#62A8FF]" />
                  <span>How ToneSync Works</span>
                </div>
                <p className="mt-2 text-[13px] leading-relaxed text-[#A1A8B5]">
                  ToneSync patches Adobe After Effects RIFX binary containers (
                  <code className="text-[#C4B5FD]">.aep</code> <code className="text-[#F4F6FA]">Egg!</code> and{' '}
                  <code className="text-[#8EEBFF]">.ffx</code> <code className="text-[#F4F6FA]">FaFX</code>{' '}
                  <code className="text-[#F4F6FA]">head</code>/<code className="text-[#F4F6FA]">svap</code> headers)
                  and Gzip-compressed Premiere Pro XML (<code className="text-[#A5B4FC]">.prproj</code>{' '}
                  <code className="text-[#F4F6FA]">&lt;Project Version=&quot;...&quot;&gt;</code>) directly inside
                  your browser&apos;s memory. Your files stay on your device — nothing is uploaded,
                  and practical file size depends only on your device&apos;s available RAM.
                </p>
              </div>

              {/* Limitations Disclaimer */}
              <div className="rounded-[12px] border border-[#F5BC62]/25 bg-[#F5BC62]/[0.07] p-4">
                <div className="flex items-center gap-2 text-[13.5px] font-medium text-[#F5BC62]">
                  <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
                  <span>Important Limitations</span>
                </div>
                <p className="mt-1.5 text-[13px] leading-relaxed text-[#FDE68A]/85">
                  Version patching lets older After Effects or Premiere Pro builds open compositions,
                  keyframes, and footage references. Features or third-party plugins introduced in
                  newer releases (such as{' '}
                  <strong className="font-medium text-[#FEF3C7]">AE 2023+ independent Track Mattes</strong> or{' '}
                  <strong className="font-medium text-[#FEF3C7]">CC 2019+ ES6 JavaScript expressions</strong>{' '}
                  opened in CC 2014) still depend on the target version&apos;s host capabilities.
                </p>
              </div>

              {/* Creator Card */}
              <div className="rounded-[12px] border border-white/[0.07] bg-[#101216] p-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-white/[0.08] bg-[#181B21] text-[#A1A8B5]">
                    <User aria-hidden="true" className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="flex items-baseline gap-2">
                      <h3 className="font-display text-[14px] font-semibold text-[#F4F6FA]">TFBAGAS</h3>
                      <span className="text-[12.5px] text-[#A1A8B5]">(Bagaskoro Wisnu)</span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-[#A1A8B5]">
                      <span>3D Motion Designer</span>
                      <span aria-hidden="true" className="text-white/25">&middot;</span>
                      <span>Video Editor</span>
                      <span aria-hidden="true" className="text-white/25">&middot;</span>
                      <span>Tool Developer</span>
                    </div>
                  </div>
                </div>

                <p className="mt-3 text-[12.5px] leading-relaxed text-[#A1A8B5]">
                  Independent motion graphics designer, After Effects/Keyflow tutorial creator
                  (@tfbagas on YouTube, 15.6K+ subscribers), and builder of the ToneBench Studio
                  creative utility suite (ToneBench, ToneCaption, and ToneSync).
                </p>

                <div className="font-mono mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="rounded-md bg-[#181B21] px-2.5 py-1 text-[#A1A8B5]">
                    300+ Client Projects
                  </span>
                  <span className="rounded-md bg-[#181B21] px-2.5 py-1 text-[#A1A8B5]">
                    15.6K+ YouTube
                  </span>
                  <span className="rounded-md bg-[#181B21] px-2.5 py-1 text-[#A1A8B5]">
                    523+ LUTs &amp; 350+ Presets
                  </span>
                </div>

                <div className="mt-3.5 flex flex-wrap gap-2 border-t border-white/[0.07] pt-3">
                  <ButtonLink
                    variant="secondary"
                    size="sm"
                    href={SOCIABUZZ_DONATE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Heart aria-hidden="true" className="ts-ico-heart h-3.5 w-3.5 text-[#A1A8B5]" />
                    <span>Support on SociaBuzz</span>
                    <ArrowUpRight aria-hidden="true" className="ts-arrow-nudge h-3.5 w-3.5" />
                  </ButtonLink>
                  <ButtonLink
                    variant="ghost"
                    size="sm"
                    href={SOCIABUZZ_SHOP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="border border-white/[0.07]"
                  >
                    <span>Presets &amp; LUTs</span>
                    <ExternalLink aria-hidden="true" className="ts-arrow-nudge h-3.5 w-3.5 text-[#6E7685]" />
                  </ButtonLink>
                  <ButtonLink
                    variant="ghost"
                    size="sm"
                    href="https://youtube.com/@tfbagas"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="border border-white/[0.07]"
                  >
                    <span>YouTube (@tfbagas)</span>
                    <ExternalLink aria-hidden="true" className="ts-arrow-nudge h-3.5 w-3.5 text-[#6E7685]" />
                  </ButtonLink>
                  <ButtonLink
                    variant="ghost"
                    size="sm"
                    href="https://tonebenchstudio.pages.dev"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="border border-white/[0.07]"
                  >
                    <span>ToneBench Studio</span>
                    <ExternalLink aria-hidden="true" className="ts-arrow-nudge h-3.5 w-3.5 text-[#6E7685]" />
                  </ButtonLink>
                </div>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-[12px] border border-white/[0.07] bg-[#101216]">
              <table className="font-mono w-full text-left text-[12px]">
                <thead>
                  <tr className="border-b border-white/[0.07] bg-[#14171D] text-[11px] uppercase tracking-wider text-[#A1A8B5]">
                    <th className="px-3.5 py-2.5 font-medium">Release</th>
                    <th className="px-3.5 py-2.5 font-medium">AE Word 0 / Word 1</th>
                    <th className="px-3.5 py-2.5 font-medium">Premiere XML</th>
                    <th className="px-3.5 py-2.5 text-right font-medium">Milestone</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {AE_VERSION_MAP.map((ae) => {
                    const pr = PR_VERSION_MAP.find((p) => p.id === ae.id);
                    const milestone = MILESTONES[ae.id];
                    return (
                      <tr key={ae.id} className="hover:bg-white/[0.02]">
                        <td className="px-3.5 py-2 font-sans font-medium text-[#F4F6FA]">
                          {ae.shortLabel.replace(/^AE\s+/, 'Adobe ')}
                        </td>
                        <td className="px-3.5 py-2 text-[11.5px] text-[#F4F6FA]">
                          0x{formatHexByte(ae.formatByte)}{' '}
                          <span className="text-[#A1A8B5]">
                            / {formatHexWord32(ae.fileVersionWord)}
                          </span>
                        </td>
                        <td className="px-3.5 py-2 text-[11.5px] text-[#A1A8B5]">
                          {pr ? `Version="${pr.xmlVersion}"` : 'N/A'}
                        </td>
                        <td className="px-3.5 py-2 text-right font-sans">
                          {milestone ? (
                            <span
                              className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-medium ${milestone.tone}`}
                            >
                              {milestone.label}
                            </span>
                          ) : (
                            <span className="font-mono text-[11px] text-[#6E7685]">
                              {ae.release}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="flex shrink-0 items-center justify-between border-t border-white/[0.08] bg-[#14171D] px-5 py-3.5 text-[12px] text-[#A1A8B5]">
          <span className="inline-flex items-center gap-1.5">
            <Lock aria-hidden="true" className="h-3.5 w-3.5 text-[#4ADE9C]" />
            Your files stay on your device
          </span>
          <Button variant="primary" size="md" onClick={onClose} className="min-h-[40px] sm:min-h-0">
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}
