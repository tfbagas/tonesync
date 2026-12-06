import { useState } from 'react';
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
import { Button, ButtonLink } from './ui/Button.tsx';

type AboutTab = 'overview' | 'matrix';

interface AboutModalProps {
  initialTab?: AboutTab;
  onClose: () => void;
}

const MILESTONES: Record<string, { label: string; tone: string }> = {
  '2026': { label: 'Modern Build', tone: 'bg-white/[0.07] text-[#CBD5E1]' },
  '2025': { label: 'Modern Build', tone: 'bg-white/[0.07] text-[#CBD5E1]' },
  '2024': { label: 'Modern Build', tone: 'bg-white/[0.07] text-[#CBD5E1]' },
  '2023': { label: 'Track Matte Overhaul', tone: 'bg-amber-500/15 text-amber-300' },
  '2019': { label: 'JS Expression Engine', tone: 'bg-white/[0.07] text-[#CBD5E1]' },
  '2014': { label: 'Legacy ExtendScript', tone: 'bg-amber-500/15 text-amber-300' },
};

export function AboutModal({ initialTab = 'overview', onClose }: AboutModalProps) {
  const [activeTab, setActiveTab] = useState<AboutTab>(initialTab);

  return (
    <div
      className="ts-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="About ToneSync & Version Compatibility"
      onClick={onClose}
    >
      <div
        className="ts-modal-panel flex max-h-[88vh] w-full max-w-[640px] flex-col overflow-hidden rounded-2xl border border-white/[0.09] bg-[#18191D] shadow-[0_24px_64px_rgba(0,0,0,0.78)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 px-5 pt-5 pb-3">
          <div>
            <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-[#F3F4F6]">
              About ToneSync &amp; Compatibility
            </h2>
            <p className="mt-1 text-[13px] leading-relaxed text-[#8E929F]">
              Client-side binary header patcher for After Effects and Premiere Pro (CC 2014 to 2026).
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            onClick={onClose}
            aria-label="Close about modal"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </Button>
        </div>

        {/* Segmented Tab Bar */}
        <div
          role="tablist"
          className="flex shrink-0 items-center gap-1.5 border-b border-white/[0.07] px-5 pb-3"
        >
          {(
            [
              { id: 'overview', label: 'Overview & Creator' },
              { id: 'matrix', label: 'Version Matrix (2026 to CC 2014)' },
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
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors duration-[140ms] ${
                  active
                    ? 'bg-[#25262C] text-[#F3F4F6]'
                    : 'bg-transparent text-[#8E929F] hover:bg-white/[0.04] hover:text-[#F3F4F6]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {activeTab === 'overview' ? (
            <div className="space-y-3.5">
              {/* What ToneSync Does */}
              <div className="rounded-xl border border-white/[0.07] bg-[#121317] p-4">
                <div className="flex items-center gap-2 text-[13px] font-medium text-[#F3F4F6]">
                  <ShieldCheck aria-hidden="true" className="h-4 w-4 text-[#58A6FF]" />
                  <span>What ToneSync Does</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[#8E929F]">
                  ToneSync patches Adobe After Effects RIFX binary containers (
                  <code className="text-[#CBD5E1]">.aep</code> <code className="text-[#F3F4F6]">Egg!</code> and{' '}
                  <code className="text-[#CBD5E1]">.ffx</code> <code className="text-[#F3F4F6]">FaFX</code>{' '}
                  <code className="text-[#F3F4F6]">head</code>/<code className="text-[#F3F4F6]">svap</code> headers)
                  and Gzip-compressed Premiere Pro XML (<code className="text-[#CBD5E1]">.prproj</code>{' '}
                  <code className="text-[#F3F4F6]">&lt;Project Version=&quot;...&quot;&gt;</code>) directly in your
                  browser&apos;s RAM. Nothing is uploaded to any server: there are{' '}
                  <strong className="text-[#F3F4F6]">no file size limits</strong>, conversion is instant, and
                  client projects stay private.
                </p>
              </div>

              {/* Limitations Disclaimer */}
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.08] p-4">
                <div className="flex items-center gap-2 text-[13px] font-medium text-amber-300">
                  <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
                  <span>Important Limitations</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-amber-100/85">
                  Bypassing Adobe&apos;s version gate lets older After Effects or Premiere Pro builds open
                  compositions, keyframes, and footage links. Features or third-party plugins introduced
                  exclusively in newer releases (such as{' '}
                  <strong className="text-amber-200">AE 2023+ independent Track Mattes</strong> or{' '}
                  <strong className="text-amber-200">CC 2019+ ES6 JavaScript expressions</strong> opened in CC
                  2014) still follow the host version&apos;s capabilities.
                </p>
              </div>

              {/* Creator Card */}
              <div className="rounded-xl border border-white/[0.07] bg-[#121317] p-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#1C1D24] text-[#CBD5E1]">
                    <User aria-hidden="true" className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="flex items-baseline gap-2">
                      <h3 className="text-[13.5px] font-semibold text-[#F3F4F6]">TFBAGAS</h3>
                      <span className="text-xs text-[#8E929F]">(Bagaskoro Wisnu)</span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-[#8E929F]">
                      <span>3D Motion Designer</span>
                      <span aria-hidden="true" className="text-white/25">&middot;</span>
                      <span>Video Editor</span>
                      <span aria-hidden="true" className="text-white/25">&middot;</span>
                      <span>Tool Developer</span>
                    </div>
                  </div>
                </div>

                <p className="mt-3 text-xs leading-relaxed text-[#8E929F]">
                  Independent motion graphics designer, After Effects/Keyflow tutorial creator
                  (@tfbagas on YouTube, 15.6K+ subscribers), and builder of the ToneBench Studio
                  creative utility suite (ToneBench, ToneCaption, and ToneSync). Built to remove
                  daily version-lock bottlenecks in post-production handoffs.
                </p>

                <div className="font-tech-compact mt-3 flex flex-wrap items-center gap-1.5 text-[11.5px]">
                  <span className="rounded-md bg-[#1C1D24] px-2.5 py-1 text-[#CBD5E1]">
                    300+ Client Projects
                  </span>
                  <span className="rounded-md bg-[#1C1D24] px-2.5 py-1 text-[#CBD5E1]">
                    15.6K+ YouTube
                  </span>
                  <span className="rounded-md bg-[#1C1D24] px-2.5 py-1 text-[#CBD5E1]">
                    523+ LUTs &amp; 350+ Presets
                  </span>
                </div>

                <div className="mt-3.5 flex flex-wrap gap-2 border-t border-white/[0.07] pt-3">
                  <ButtonLink
                    variant="primary"
                    size="sm"
                    href={SOCIABUZZ_DONATE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Heart aria-hidden="true" className="h-3.5 w-3.5" />
                    <span>Support on SociaBuzz</span>
                    <ArrowUpRight aria-hidden="true" className="ts-arrow-nudge h-3.5 w-3.5" />
                  </ButtonLink>
                  <ButtonLink
                    variant="secondary"
                    size="sm"
                    href="https://youtube.com/@tfbagas"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span>YouTube (@tfbagas)</span>
                    <ExternalLink aria-hidden="true" className="h-3.5 w-3.5 text-[#8E929F]" />
                  </ButtonLink>
                  <ButtonLink
                    variant="secondary"
                    size="sm"
                    href="https://tonebenchstudio.pages.dev"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span>ToneBench Studio</span>
                    <ExternalLink aria-hidden="true" className="h-3.5 w-3.5 text-[#8E929F]" />
                  </ButtonLink>
                  <ButtonLink
                    variant="secondary"
                    size="sm"
                    href={SOCIABUZZ_SHOP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span>Presets &amp; LUTs</span>
                    <ExternalLink aria-hidden="true" className="h-3.5 w-3.5 text-[#8E929F]" />
                  </ButtonLink>
                </div>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-white/[0.07] bg-[#121317]">
              <table className="font-tech-compact w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.07] bg-[#16171C] text-[11px] uppercase tracking-wider text-[#8E929F]">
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
                        <td className="px-3.5 py-2 font-sans font-medium text-[#F3F4F6]">
                          {ae.shortLabel.replace(/^AE\s+/, 'Adobe ')}
                        </td>
                        <td className="px-3.5 py-2 text-[11px] text-[#CBD5E1]">
                          0x{formatHexByte(ae.formatByte)}{' '}
                          <span className="text-[#8E929F]">
                            / {formatHexWord32(ae.fileVersionWord)}
                          </span>
                        </td>
                        <td className="px-3.5 py-2 text-[11px] text-[#CBD5E1]">
                          {pr ? `Version="${pr.xmlVersion}"` : 'N/A'}
                        </td>
                        <td className="px-3.5 py-2 text-right font-sans">
                          {milestone ? (
                            <span
                              className={`inline-flex rounded-md px-2 py-0.5 text-[10.5px] font-medium ${milestone.tone}`}
                            >
                              {milestone.label}
                            </span>
                          ) : (
                            <span className="font-tech-compact text-[10.5px] text-[#8E929F]">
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

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between border-t border-white/[0.07] px-5 py-3.5 text-xs text-[#8E929F]">
          <span className="inline-flex items-center gap-1.5">
            <Lock aria-hidden="true" className="h-3.5 w-3.5 text-[#8E929F]" />
            100% client-side execution
          </span>
          <Button variant="primary" size="md" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}
