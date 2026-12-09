import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Binary,
  Check,
  Clapperboard,
  ClipboardCheck,
  Code2,
  Copy,
  File,
  Film,
  Image as ImageIcon,
  Layers,
  Music,
  Puzzle,
  ShieldCheck,
  Sparkles,
  Type,
  Wand2,
  X,
} from 'lucide-react';
import {
  type AdobeVersionId,
  type HeadHexDebug,
  type ParsedProjectInfo,
  formatHexByte,
  formatHexWord32,
  getCompatibilityWarnings,
  isLegacyExpressionTarget,
} from '../lib/converters/index.ts';
import {
  type InspectedComp,
  type InspectedEffect,
  type InspectedExpression,
  type InspectedFont,
  type InspectedLinkedFile,
  type InspectedPlugin,
  type LayerKind,
  convertEs6ToExtendScript,
  formatHandoffNotes,
  formatTimecode,
} from '../lib/inspectors/index.ts';
import { Button } from './ui/Button.tsx';

export type InspectorTab =
  | 'all'
  | 'comps'
  | 'linked'
  | 'effects'
  | 'fonts'
  | 'plugins'
  | 'expressions'
  | 'hex';

interface ProjectInspectorModalProps {
  fileName: string;
  info: ParsedProjectInfo;
  targetVersionId: AdobeVersionId;
  targetVersionLabel?: string;
  stripXmpHistory?: boolean;
  patchedDebug?: HeadHexDebug;
  patchedPrSnippet?: string;
  initialTab?: InspectorTab;
  onToggleStripXmp?: () => void;
  onConvertNow?: () => void;
  onClose: () => void;
}

type RiskTone = 'compatible' | 'warning' | 'es6';

type AuditEntry =
  | {
      id: string;
      category: 'comps';
      title: string;
      subtitle: string;
      metaRight: string;
      risk: RiskTone;
      comp: InspectedComp;
    }
  | {
      id: string;
      category: 'expressions';
      title: string;
      subtitle: string;
      metaRight: string;
      risk: RiskTone;
      expr: InspectedExpression;
    }
  | {
      id: string;
      category: 'plugins';
      title: string;
      subtitle: string;
      metaRight: string;
      risk: RiskTone;
      plugin: InspectedPlugin;
    }
  | {
      id: string;
      category: 'linked';
      title: string;
      subtitle: string;
      metaRight: string;
      risk: RiskTone;
      file: InspectedLinkedFile;
    }
  | {
      id: string;
      category: 'effects';
      title: string;
      subtitle: string;
      metaRight: string;
      risk: RiskTone;
      effect: InspectedEffect;
    }
  | {
      id: string;
      category: 'fonts';
      title: string;
      subtitle: string;
      metaRight: string;
      risk: RiskTone;
      font: InspectedFont;
    }
  | {
      id: string;
      category: 'hex';
      title: string;
      subtitle: string;
      metaRight: string;
      risk: RiskTone;
    };

const LAYER_DOT_STYLES: Record<LayerKind, string> = {
  text: 'bg-rose-400',
  solid: 'bg-rose-400',
  video: 'bg-cyan-400',
  audio: 'bg-emerald-400',
  shape: 'bg-orange-400',
  adjustment: 'bg-sky-400',
  null: 'bg-amber-400',
  comp: 'bg-indigo-400',
  other: 'bg-zinc-400',
};

const LAYER_BAR_STYLES: Record<LayerKind, string> = {
  text: 'bg-rose-500/70',
  solid: 'bg-rose-500/65',
  video: 'bg-cyan-500/75',
  audio: 'bg-emerald-500/70',
  shape: 'bg-orange-500/70',
  adjustment: 'bg-sky-500/70',
  null: 'bg-amber-500/70',
  comp: 'bg-indigo-500/75',
  other: 'bg-zinc-500/70',
};

const ES6_LINE_REGEX = /\b(const|let|class|import|export)\b|=>|`/;

function bytesToWordHex(bytes: number[]): string {
  if (bytes.length < 4) {
    return `0x${bytes.map(formatHexByte).join('')}`;
  }
  const word = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
  return formatHexWord32(word);
}

function getHeadWordAnnotation(w: number, isFafx: boolean, decodedVersion: string): string {
  if (isFafx) {
    if (w === 0) return 'FaFX Header Version';
    if (w === 1) return 'Format Byte (AE Generation)';
    if (w === 2) return 'Format Revision';
    if (w === 3) return 'Preset Flags';
    return `Head Word ${w}`;
  }
  if (w === 0) return 'Format Tag (Byte + Rev)';
  if (w === 1) return `File Version (${decodedVersion})`;
  if (w === 2) return 'Build / Platform Flags';
  if (w === 3) return 'Project Flags';
  if (w === 4) return 'Save / Item Counter';
  return `Head Word ${w}`;
}

function RiskBadge({ risk }: { risk: RiskTone }) {
  if (risk === 'es6') {
    return (
      <span className="inline-flex items-center rounded-md bg-[#361D1E] px-2 py-0.5 text-[11px] font-medium text-[#F27474]">
        ES6 Risk
      </span>
    );
  }
  if (risk === 'warning') {
    return (
      <span className="inline-flex items-center rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
        Legacy Warning
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
      Compatible
    </span>
  );
}

function EntryIcon({ entry }: { entry: AuditEntry }) {
  if (entry.category === 'comps') {
    return <Clapperboard aria-hidden="true" className="h-3.5 w-3.5 text-sky-400" />;
  }
  if (entry.category === 'expressions') {
    return (
      <Code2
        aria-hidden="true"
        className={`h-3.5 w-3.5 ${entry.risk === 'es6' ? 'text-[#F27474]' : 'text-amber-300'}`}
      />
    );
  }
  if (entry.category === 'plugins') {
    return <Puzzle aria-hidden="true" className="h-3.5 w-3.5 text-amber-400" />;
  }
  if (entry.category === 'effects') {
    return (
      <Sparkles
        aria-hidden="true"
        className={`h-3.5 w-3.5 ${entry.effect.isThirdParty ? 'text-amber-300' : 'text-sky-300'}`}
      />
    );
  }
  if (entry.category === 'fonts') {
    return <Type aria-hidden="true" className="h-3.5 w-3.5 text-[#CBD5E1]" />;
  }
  if (entry.category === 'linked') {
    if (entry.file.mediaType === 'video') {
      return <Film aria-hidden="true" className="h-3.5 w-3.5 text-cyan-400" />;
    }
    if (entry.file.mediaType === 'audio') {
      return <Music aria-hidden="true" className="h-3.5 w-3.5 text-emerald-400" />;
    }
    if (entry.file.mediaType === 'image') {
      return <ImageIcon aria-hidden="true" className="h-3.5 w-3.5 text-violet-300" />;
    }
    return <File aria-hidden="true" className="h-3.5 w-3.5 text-[#8E929F]" />;
  }
  return <Binary aria-hidden="true" className="h-3.5 w-3.5 text-emerald-400" />;
}

export function ProjectInspectorModal({
  fileName,
  info,
  targetVersionId,
  targetVersionLabel,
  stripXmpHistory = false,
  patchedDebug,
  patchedPrSnippet,
  initialTab = 'all',
  onToggleStripXmp,
  onConvertNow,
  onClose,
}: ProjectInspectorModalProps) {
  const { inspection } = info;
  const activeAeDebug = patchedDebug ?? info.aeDebug;
  const legacyTarget = info.kind !== 'prproj' && isLegacyExpressionTarget(targetVersionId);
  const targetLabel = targetVersionLabel ?? info.detectedShortLabel;
  const routeWarnings = useMemo(
    () => getCompatibilityWarnings(info.kind, info.detectedVersionId, targetVersionId),
    [info.detectedVersionId, info.kind, targetVersionId]
  );

  const [activeTab, setActiveTab] = useState<InspectorTab>(initialTab);
  const [handoffCopied, setHandoffCopied] = useState(false);
  const [convertedExprIds, setConvertedExprIds] = useState<Record<string, boolean>>({});
  const [copiedExprId, setCopiedExprId] = useState<string | null>(null);

  const allEntries = useMemo<AuditEntry[]>(() => {
    const list: AuditEntry[] = [];

    inspection.expressions.forEach((expr) => {
      const risk: RiskTone =
        expr.isEs6 && legacyTarget ? 'es6' : expr.isEs6 ? 'warning' : 'compatible';
      list.push({
        id: `expr-${expr.id}`,
        category: 'expressions',
        title: expr.layerName ?? 'Preset expression',
        subtitle: expr.propertyName ? `Expression · ${expr.propertyName}` : 'Expression',
        metaRight: expr.isEs6 ? 'ES6' : 'ES3',
        risk,
        expr,
      });
    });

    inspection.comps.forEach((comp) => {
      list.push({
        id: `comp-${comp.id}`,
        category: 'comps',
        title: comp.name,
        subtitle: info.kind === 'prproj' ? 'Sequence' : 'Composition',
        metaRight: formatTimecode(comp.duration, comp.fps),
        risk: 'compatible',
        comp,
      });
    });

    inspection.plugins.forEach((plugin, idx) => {
      list.push({
        id: `plugin-${plugin.name}-${idx}`,
        category: 'plugins',
        title: plugin.name,
        subtitle: 'Third-party plugin',
        metaRight: `×${plugin.count}`,
        risk: 'warning',
        plugin,
      });
    });

    inspection.linkedFiles.forEach((file, idx) => {
      list.push({
        id: `linked-${file.path}-${idx}`,
        category: 'linked',
        title: file.name,
        subtitle: `Linked ${file.mediaType}`,
        metaRight: (file.extension || file.mediaType).toUpperCase(),
        risk: 'compatible',
        file,
      });
    });

    inspection.effects.forEach((effect, idx) => {
      list.push({
        id: `effect-${effect.name}-${idx}`,
        category: 'effects',
        title: effect.name,
        subtitle: effect.isThirdParty ? '3rd-party effect' : 'Built-in effect',
        metaRight: `×${effect.count}`,
        risk: effect.isThirdParty ? 'warning' : 'compatible',
        effect,
      });
    });

    inspection.fonts.forEach((font, idx) => {
      list.push({
        id: `font-${font.name}-${idx}`,
        category: 'fonts',
        title: font.family ?? font.name,
        subtitle: font.style ? `Font · ${font.style}` : 'Text font',
        metaRight: 'FONT',
        risk: 'compatible',
        font,
      });
    });

    list.push({
      id: 'hex-header',
      category: 'hex',
      title:
        info.kind === 'prproj'
          ? 'Premiere XML Header'
          : `RIFX ${activeAeDebug?.containerForm ?? 'Egg!'} head chunk`,
      subtitle: info.kind === 'prproj' ? 'Gzip-XML version tag' : 'Binary header W0..W4',
      metaRight: activeAeDebug ? `${activeAeDebug.headChunkSize} B` : 'XML',
      risk: routeWarnings.some((w) => w.severity === 'warning') ? 'warning' : 'compatible',
    });

    return list;
  }, [activeAeDebug, info.kind, inspection, legacyTarget, routeWarnings]);

  const filteredEntries = useMemo(
    () => (activeTab === 'all' ? allEntries : allEntries.filter((e) => e.category === activeTab)),
    [activeTab, allEntries]
  );

  const [selectedId, setSelectedId] = useState<string>(() => {
    const initial =
      initialTab === 'all'
        ? allEntries[0]
        : allEntries.find((e) => e.category === initialTab) ?? allEntries[0];
    return initial?.id ?? 'hex-header';
  });

  useEffect(() => {
    if (filteredEntries.length === 0) return;
    if (!filteredEntries.some((e) => e.id === selectedId)) {
      setSelectedId(filteredEntries[0].id);
    }
  }, [filteredEntries, selectedId]);

  const selectedEntry = useMemo(
    () => filteredEntries.find((e) => e.id === selectedId) ?? filteredEntries[0] ?? null,
    [filteredEntries, selectedId]
  );

  const compatibleCount = useMemo(
    () => allEntries.filter((e) => e.risk === 'compatible').length,
    [allEntries]
  );
  const compatPct =
    allEntries.length > 0 ? Math.round((compatibleCount / allEntries.length) * 100) : 100;

  const handleCopyHandoff = useCallback(async () => {
    const text = formatHandoffNotes({
      fileName,
      targetVersionLabel: targetLabel,
      report: inspection,
    });
    try {
      await navigator.clipboard.writeText(text);
      setHandoffCopied(true);
      window.setTimeout(() => setHandoffCopied(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  }, [fileName, inspection, targetLabel]);

  const handleCopyCode = useCallback(async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedExprId(id);
      window.setTimeout(() => setCopiedExprId((cur) => (cur === id ? null : cur)), 1800);
    } catch {
      // Clipboard API unavailable
    }
  }, []);

  const handleSelectNext = useCallback(() => {
    if (filteredEntries.length <= 1) return;
    const idx = filteredEntries.findIndex((e) => e.id === selectedEntry?.id);
    const nextIdx = idx < 0 ? 0 : (idx + 1) % filteredEntries.length;
    setSelectedId(filteredEntries[nextIdx].id);
  }, [filteredEntries, selectedEntry?.id]);

  // Modal keyboard shortcuts: Escape, Enter (Patch & Export), C (Copy Handoff), X (Strip XMP), N (Next)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const key = e.key.toLowerCase();
      if (e.key === 'Enter' && onConvertNow) {
        e.preventDefault();
        onConvertNow();
      } else if (key === 'c') {
        e.preventDefault();
        void handleCopyHandoff();
      } else if (key === 'x' && info.kind === 'aep' && onToggleStripXmp) {
        e.preventDefault();
        onToggleStripXmp();
      } else if (key === 'n') {
        e.preventDefault();
        handleSelectNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCopyHandoff, handleSelectNext, info.kind, onClose, onConvertNow, onToggleStripXmp]);

  const tabs: Array<{ id: InspectorTab; label: string; count: number }> = [
    { id: 'all', label: 'All', count: allEntries.length },
    { id: 'comps', label: info.kind === 'prproj' ? 'Sequences' : 'Comps', count: inspection.comps.length },
    { id: 'linked', label: 'Linked files', count: inspection.linkedFiles.length },
    { id: 'effects', label: 'Effects', count: inspection.effects.length },
    { id: 'fonts', label: 'Fonts', count: inspection.fonts.length },
    { id: 'plugins', label: 'Plugins', count: inspection.plugins.length },
    { id: 'expressions', label: 'Expressions', count: inspection.expressions.length },
    { id: 'hex', label: 'Hex Debug', count: 1 },
  ];

  return (
    <div
      className="ts-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Project inspector for ${fileName}`}
      onClick={onClose}
    >
      <div
        className="ts-modal-panel flex max-h-[90vh] w-full max-w-[960px] flex-col overflow-hidden rounded-2xl border border-white/[0.09] bg-[#141519] shadow-[0_24px_64px_rgba(0,0,0,0.84)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 1. Top Inspector Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#121317] px-4 py-3 sm:px-5">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck aria-hidden="true" className="h-4 w-4 shrink-0 text-[#58A6FF]" />
              <h2 className="text-sm font-semibold tracking-[-0.01em] text-[#F3F4F6]">
                Project inspector
              </h2>
            </div>

            <div className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-white/[0.08] sm:block">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#58A6FF] to-emerald-400 transition-all duration-300"
                style={{ width: `${compatPct}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-[#8E929F]">
              <span className="font-medium text-[#F3F4F6]">{inspection.totalLayers}</span>
              <span>layers</span>
              <span aria-hidden="true" className="text-white/20">&middot;</span>
              <span className="font-medium text-[#F3F4F6]">{inspection.effects.length}</span>
              <span>effects</span>
              <span aria-hidden="true" className="text-white/20">&middot;</span>
              <span className="font-medium text-[#F3F4F6]">{inspection.comps.length}</span>
              <span>{info.kind === 'prproj' ? 'sequences' : 'comps'}</span>
              <span aria-hidden="true" className="hidden text-white/20 sm:inline">&middot;</span>
              <span className="font-tech-compact hidden text-[11.5px] text-[#CBD5E1] sm:inline">
                {fileName} ({info.detectedShortLabel} &rarr; {targetLabel})
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {info.kind === 'aep' && onToggleStripXmp && (
              <Button
                variant="secondary"
                size="sm"
                onClick={onToggleStripXmp}
                aria-pressed={stripXmpHistory}
                className={
                  stripXmpHistory
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/20'
                    : ''
                }
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                <span>Strip XMP</span>
              </Button>
            )}

            <Button
              variant="ghost"
              size="sm"
              iconOnly
              onClick={onClose}
              aria-label="Close project inspector"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* 2. Filter Tabs Row */}
        <div
          role="tablist"
          aria-label="Project audit categories"
          className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-white/[0.08] bg-[#141519] px-4 py-2 sm:px-5"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors duration-[140ms] ${
                  active
                    ? 'border-white/[0.12] bg-[#22232A] text-[#F3F4F6]'
                    : 'border-transparent bg-transparent text-[#8E929F] hover:bg-white/[0.04] hover:text-[#F3F4F6]'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-tech-compact text-[11px] text-[#7E828F]">{tab.count}</span>
              </button>
            );
          })}
        </div>

        {/* 3. 2-Column Split-Pane Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden md:grid-cols-[270px_1fr]">
          {/* Left Sidebar List */}
          <aside
            aria-label="Audit items list"
            className="max-h-[200px] overflow-y-auto border-b border-white/[0.08] bg-[#121317] p-2.5 md:max-h-[460px] md:border-r md:border-b-0"
          >
            {filteredEntries.length > 0 ? (
              <div className="space-y-1">
                {filteredEntries.map((entry) => {
                  const selected = selectedEntry?.id === entry.id;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setSelectedId(entry.id)}
                      className={`flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors duration-[140ms] ${
                        selected
                          ? 'border-white/[0.08] bg-[#202127]'
                          : 'border-transparent bg-transparent hover:bg-white/[0.03]'
                      }`}
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-[#18191F]">
                        <EntryIcon entry={entry} />
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[12.5px] font-medium text-[#F3F4F6]">
                            {entry.title}
                          </span>
                          <span
                            className={`font-tech-compact shrink-0 text-[11px] ${
                              entry.risk === 'es6'
                                ? 'text-[#F27474]'
                                : entry.risk === 'warning'
                                  ? 'text-amber-300'
                                  : 'text-[#7E828F]'
                            }`}
                          >
                            {entry.metaRight}
                          </span>
                        </div>
                        <div className="truncate text-[11.5px] text-[#7E828F]">{entry.subtitle}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex h-full min-h-[120px] flex-col items-center justify-center p-4 text-center text-xs text-[#7E828F]">
                No items detected in this category.
              </div>
            )}
          </aside>

          {/* Right Detail & Code/Hex Audit Pane */}
          <div className="flex min-h-0 flex-col bg-[#141519]">
            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
              {selectedEntry ? (
                <DetailAuditPane
                  entry={selectedEntry}
                  fileName={fileName}
                  info={info}
                  targetLabel={targetLabel}
                  legacyTarget={legacyTarget}
                  aeDebug={activeAeDebug}
                  patchedPrSnippet={patchedPrSnippet}
                  routeWarnings={routeWarnings}
                  convertedExprIds={convertedExprIds}
                  copiedExprId={copiedExprId}
                  onToggleConvertExpr={(id) =>
                    setConvertedExprIds((prev) => ({ ...prev, [id]: !prev[id] }))
                  }
                  onCopyCode={handleCopyCode}
                />
              ) : (
                <div className="flex h-full min-h-[260px] flex-col items-center justify-center rounded-lg border border-dashed border-white/[0.08] bg-[#0F1013] p-6 text-center">
                  <Layers aria-hidden="true" className="mb-2 h-5 w-5 text-[#7E828F]" />
                  <p className="text-xs font-medium text-[#F3F4F6]">
                    Nothing detected in this tab.
                  </p>
                  <p className="mt-1 text-xs text-[#8E929F]">
                    Switch to All or Hex Debug to inspect the container binary header.
                  </p>
                </div>
              )}
            </div>

            {/* Bottom Keycap Action Bar */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-[#121317] px-4 py-3 sm:px-5">
              <div className="flex flex-wrap items-center gap-2">
                {onConvertNow && (
                  <Button variant="primary" size="md" onClick={onConvertNow}>
                    <Check aria-hidden="true" className="h-3.5 w-3.5 stroke-[2.25]" />
                    <span>Patch &amp; Export</span>
                    <kbd className="font-tech-compact rounded bg-black/15 px-1.5 py-0.5 text-[10px] text-[#111215]">
                      Enter
                    </kbd>
                  </Button>
                )}

                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => void handleCopyHandoff()}
                  className={
                    handoffCopied
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/20'
                      : ''
                  }
                >
                  {handoffCopied ? (
                    <Check aria-hidden="true" className="h-3.5 w-3.5" />
                  ) : (
                    <ClipboardCheck aria-hidden="true" className="h-3.5 w-3.5 text-[#8E929F]" />
                  )}
                  <span>{handoffCopied ? 'Copied Handoff' : 'Copy Handoff'}</span>
                  <kbd className="keycap-hint">C</kbd>
                </Button>

                {info.kind === 'aep' && onToggleStripXmp && (
                  <Button variant="secondary" size="md" onClick={onToggleStripXmp}>
                    <span>{stripXmpHistory ? 'XMP Strip: On' : 'Strip XMP'}</span>
                    <kbd className="keycap-hint">X</kbd>
                  </Button>
                )}

                <Button
                  variant="secondary"
                  size="md"
                  disabled={filteredEntries.length <= 1}
                  onClick={handleSelectNext}
                >
                  <span>Next</span>
                  <kbd className="keycap-hint">N</kbd>
                </Button>
              </div>

              <span className="font-tech-compact hidden text-[11px] text-[#7E828F] lg:inline">
                100% local RAM audit
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function DetailAuditPane({
  entry,
  fileName,
  info,
  targetLabel,
  legacyTarget,
  aeDebug,
  patchedPrSnippet,
  routeWarnings,
  convertedExprIds,
  copiedExprId,
  onToggleConvertExpr,
  onCopyCode,
}: {
  entry: AuditEntry;
  fileName: string;
  info: ParsedProjectInfo;
  targetLabel: string;
  legacyTarget: boolean;
  aeDebug?: HeadHexDebug;
  patchedPrSnippet?: string;
  routeWarnings: ReturnType<typeof getCompatibilityWarnings>;
  convertedExprIds: Record<string, boolean>;
  copiedExprId: string | null;
  onToggleConvertExpr: (id: string) => void;
  onCopyCode: (id: string, code: string) => Promise<void>;
}) {
  if (entry.category === 'expressions') {
    const { expr } = entry;
    const isConverted = Boolean(convertedExprIds[expr.id]);
    const displayedCode = isConverted ? convertEs6ToExtendScript(expr.code) : expr.code;
    const lines = displayedCode.split('\n');
    const es6LinesCount = expr.code.split('\n').filter((l) => ES6_LINE_REGEX.test(l)).length;
    const isCopied = copiedExprId === expr.id;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#1C1D24]">
            <Code2 aria-hidden="true" className="h-4 w-4 text-amber-300" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[#F3F4F6]">
                {expr.compName ?? 'Project Expression'}
              </span>
              <RiskBadge risk={entry.risk} />
            </div>
            <div className="font-tech-compact text-[11.5px] text-[#7E828F]">
              {expr.propertyName ?? 'Expression script'} &middot; Target {targetLabel}
            </div>
          </div>
        </div>

        <div>
          <h3 className="text-base font-semibold tracking-[-0.015em] text-[#F3F4F6]">
            {entry.title}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#8E929F]">
            <strong className="font-medium text-[#CBD5E1]">Why</strong>{' '}
            {expr.isEs6
              ? `Modern ES6 JavaScript syntax (const/let/arrow functions) was introduced in CC 2019. Legacy ExtendScript engines (${targetLabel}) fail to evaluate ES6 expressions unless transpiled.`
              : 'Uses classic ExtendScript syntax compatible across CC 2014 through 2026 without modification.'}
          </p>
        </div>

        {/* Code Viewer Block */}
        <div className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#0F1013] font-mono text-xs">
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] bg-[#16171C] px-3 py-2 text-[11px]">
            <span className="truncate text-[#CBD5E1]">
              {expr.compName ? `${expr.compName}/` : ''}
              {expr.layerName ?? 'layer'}.{expr.propertyName ?? 'expr'}.js
            </span>
            <div className="flex shrink-0 items-center gap-2 font-mono text-[11px]">
              <span className="text-emerald-400">+{lines.length}</span>
              {expr.isEs6 && !isConverted && (
                <span className="text-[#F27474]">-{es6LinesCount}</span>
              )}
            </div>
          </div>

          <div className="overflow-x-auto py-2">
            {lines.map((line, i) => {
              const highlightWarning = !isConverted && expr.isEs6 && ES6_LINE_REGEX.test(line);
              return (
                <div
                  key={i}
                  className={`flex items-start gap-3 px-3 py-0.5 leading-relaxed ${
                    highlightWarning ? 'bg-amber-500/[0.14]' : ''
                  }`}
                >
                  <span className="w-6 shrink-0 select-none text-right text-[11px] text-[#5B5F6C]">
                    {i + 1}
                  </span>
                  <span
                    className={`whitespace-pre ${
                      highlightWarning ? 'text-amber-200' : 'text-[#E5E7EB]'
                    }`}
                  >
                    {line || ' '}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Elevated Compatibility Callout Card */}
        <div className="rounded-lg border border-white/[0.12] bg-[#1B1C21] p-3.5 shadow-2xl">
          <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-amber-300">
            <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Compatibility Note</span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[#CBD5E1]">
            {expr.isEs6
              ? isConverted
                ? 'Converted to Legacy ExtendScript (ES3 var/function). Copy this expression back into After Effects if opening in CC 2014 to CC 2018.'
                : legacyTarget
                  ? 'Target release uses the Legacy ExtendScript engine. Convert ES6 tokens (const, let, arrow functions) to ES3 before opening.'
                  : 'Expression uses ES6 syntax (CC 2019+). Safe for modern builds, or convert now for CC 2014 compatibility.'
              : 'No ES6-only constructs detected. Safe to open across all supported After Effects versions.'}
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="font-tech-compact rounded bg-[#111216] px-2 py-0.5 text-[11px] text-[#8E929F]">
              {expr.isEs6 ? `es6.tokens · ${es6LinesCount} lines` : 'extendscript.es3 · safe'}
            </span>
            <div className="flex items-center gap-1.5">
              {expr.isEs6 && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onToggleConvertExpr(expr.id)}
                >
                  <Wand2 aria-hidden="true" className="h-3.5 w-3.5 text-amber-300" />
                  <span>{isConverted ? 'Show Original ES6' : 'Convert to Legacy ExtendScript'}</span>
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void onCopyCode(expr.id, displayedCode)}
              >
                {isCopied ? (
                  <Check aria-hidden="true" className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy aria-hidden="true" className="h-3.5 w-3.5 text-[#8E929F]" />
                )}
                <span>{isCopied ? 'Copied' : 'Copy'}</span>
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (entry.category === 'comps') {
    const { comp } = entry;
    const dur = comp.duration > 0 ? comp.duration : 1;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#1C1D24]">
            <Clapperboard aria-hidden="true" className="h-4 w-4 text-sky-400" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[#F3F4F6]">
                {info.kind === 'prproj' ? 'Premiere Sequence' : 'After Effects Composition'}
              </span>
              <RiskBadge risk="compatible" />
            </div>
            <div className="font-tech-compact text-[11.5px] text-[#7E828F]">
              {comp.width} &times; {comp.height} ({comp.pixelAspect.toFixed(2)}) &middot;{' '}
              {comp.fps.toFixed(2)} fps &middot; {formatTimecode(comp.duration, comp.fps)}
            </div>
          </div>
        </div>

        <div>
          <h3 className="text-base font-semibold tracking-[-0.015em] text-[#F3F4F6]">
            {comp.name}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#8E929F]">
            <strong className="font-medium text-[#CBD5E1]">Why</strong> Layer order, in/out
            durations, and keyframes are preserved intact during header patching from{' '}
            {info.detectedShortLabel} to {targetLabel}.
          </p>
        </div>

        {/* Layer Timeline Viewer */}
        <div className="font-tech overflow-hidden rounded-lg border border-white/[0.08] bg-[#0F1013] text-xs">
          <div className="flex items-center justify-between border-b border-white/[0.07] bg-[#16171C] px-3 py-2 text-[11px]">
            <span className="truncate text-[#CBD5E1]">
              {fileName}/{comp.name}
            </span>
            <span className="text-emerald-400">+{comp.layers.length} layers</span>
          </div>

          {comp.layers.length > 0 ? (
            <div className="divide-y divide-white/[0.05]">
              {comp.layers.map((layer) => {
                const leftPct = Math.max(0, Math.min(100, (layer.inPoint / dur) * 100));
                const widthPct = Math.max(
                  3,
                  Math.min(100 - leftPct, ((layer.outPoint - layer.inPoint) / dur) * 100)
                );
                return (
                  <div
                    key={`${comp.id}-${layer.index}`}
                    className="grid grid-cols-[2rem_minmax(130px,12rem)_1fr] items-center gap-2 px-3 py-1.5 text-[11.5px] hover:bg-white/[0.02]"
                  >
                    <span className="text-[#5B5F6C]">{layer.index}</span>
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${LAYER_DOT_STYLES[layer.kind]}`}
                      />
                      <span
                        title={layer.name}
                        className={`truncate font-sans ${
                          layer.enabled ? 'text-[#F3F4F6]' : 'text-[#7E828F] line-through'
                        }`}
                      >
                        {layer.name}
                      </span>
                    </div>
                    <div className="relative h-4 rounded bg-[#16171C]">
                      <div
                        title={`${formatTimecode(layer.inPoint, comp.fps)} to ${formatTimecode(layer.outPoint, comp.fps)}`}
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        className={`absolute top-0.5 bottom-0.5 rounded-[3px] ${LAYER_BAR_STYLES[layer.kind]}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-4 text-center font-sans text-xs text-[#7E828F]">
              No timeline layers parsed in this composition.
            </div>
          )}
        </div>
      </div>
    );
  }

  if (entry.category === 'hex') {
    const isFafx = aeDebug?.containerForm === 'FaFX';
    const wordCount = aeDebug ? Math.ceil(aeDebug.rawBytes.length / 4) : 0;
    const changedSet = new Set(aeDebug?.changedIndices ?? []);

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#1C1D24]">
            <Binary aria-hidden="true" className="h-4 w-4 text-emerald-400" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[#F3F4F6]">
                {info.kind === 'prproj' ? 'Premiere XML Container' : 'Adobe RIFX Binary Container'}
              </span>
              <RiskBadge risk={entry.risk} />
            </div>
            <div className="font-tech-compact text-[11.5px] text-[#7E828F]">
              {aeDebug
                ? `form ${aeDebug.containerForm} · head @ 0x${aeDebug.headTagOffset.toString(16).toUpperCase()} (${aeDebug.headChunkSize} B)${
                    aeDebug.svapTagOffset !== undefined
                      ? ` · svap @ 0x${aeDebug.svapTagOffset.toString(16).toUpperCase()} (${aeDebug.svapChunkSize ?? 4} B)`
                      : ''
                  }${aeDebug.rifxDeclaredSize ? ` · RIFX ${aeDebug.rifxDeclaredSize} B` : ''}`
                : info.prMeta
                  ? `${info.prMeta.wasGzipped ? 'Gzip (1F 8B)' : 'Plain UTF-8 XML'} · offset ${info.prMeta.xmlVersionOffset}`
                  : fileName}
            </div>
          </div>
        </div>

        <div>
          <h3 className="text-base font-semibold tracking-[-0.015em] text-[#F3F4F6]">
            {entry.title}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#8E929F]">
            <strong className="font-medium text-[#CBD5E1]">Why</strong> ToneSync patches only the
            version header bytes in RAM ({info.detectedShortLabel} &rarr; {targetLabel}) without
            re-encoding media or touching layer keyframes.
          </p>
        </div>

        {aeDebug ? (
          <div className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#0F1013] font-mono text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-[#16171C] px-3 py-2 text-[11px]">
              <span className="truncate text-[#CBD5E1]">
                {fileName} · {aeDebug.containerForm}/head @ 0x
                {aeDebug.headTagOffset.toString(16).toUpperCase()} ({aeDebug.headChunkSize} B)
                {aeDebug.svapTagOffset !== undefined
                  ? ` · svap @ 0x${aeDebug.svapTagOffset.toString(16).toUpperCase()} (${aeDebug.svapChunkSize ?? 4} B)`
                  : ''}
              </span>
              <span
                className={
                  aeDebug.rifxIntegrityOk === false ? 'text-amber-300' : 'text-emerald-400'
                }
              >
                {aeDebug.rifxIntegrityOk === false ? 'chunk bounds warn' : aeDebug.detectionSource}
              </span>
            </div>

            <div className="divide-y divide-white/[0.05]">
              {Array.from({ length: wordCount }, (_, w) => {
                const start = w * 4;
                const end = Math.min(start + 4, aeDebug.rawBytes.length) - 1;
                const origSlice = aeDebug.rawBytes.slice(start, start + 4);
                const patchedSlice = aeDebug.patchedBytes?.slice(start, start + 4);
                const isTargetWord = isFafx ? w === 1 || w === 2 : w === 0 || w === 1;
                const wordChanged =
                  patchedSlice !== undefined &&
                  origSlice.some((_, idx) => changedSet.has(start + idx));
                const annotation = getHeadWordAnnotation(w, isFafx, aeDebug.decodedVersionString);

                return (
                  <div
                    key={w}
                    className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11.5px] ${
                      isTargetWord ? 'bg-amber-500/[0.08]' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="w-16 shrink-0 text-[#5B5F6C]">
                        W{w} [{start}..{end}]
                      </span>
                      <span className="text-[#CBD5E1]">
                        {origSlice.map(formatHexByte).join(' ')}
                      </span>
                      <span className="text-[#8E929F]">{bytesToWordHex(origSlice)}</span>
                      {wordChanged && patchedSlice && (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
                          &rarr; {bytesToWordHex(patchedSlice)}
                        </span>
                      )}
                    </div>
                    <span className={isTargetWord ? 'text-amber-200' : 'text-[#7E828F]'}>
                      {annotation}
                    </span>
                  </div>
                );
              })}

              {aeDebug.svapDataOffset !== undefined && aeDebug.rawSvapWord !== undefined && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11.5px]">
                  <div className="flex items-center gap-2">
                    <span className="w-28 shrink-0 text-[#5B5F6C]">
                      svap @0x{(aeDebug.svapTagOffset ?? aeDebug.svapDataOffset - 8).toString(16).toUpperCase()} ({aeDebug.svapChunkSize ?? 4} B)
                    </span>
                    <span className="text-[#CBD5E1]">{formatHexWord32(aeDebug.rawSvapWord)}</span>
                    {aeDebug.patchedSvapWord !== undefined &&
                      aeDebug.patchedSvapWord !== aeDebug.rawSvapWord && (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
                          &rarr; {formatHexWord32(aeDebug.patchedSvapWord)}
                        </span>
                      )}
                  </div>
                  <span className="text-[#7E828F]">Saved-By App PF_VERSION</span>
                </div>
              )}

              {((aeDebug.normalizedLegacyChunksCount ?? 0) > 0 ||
                (aeDebug.strippedPost2018ChunksCount ?? 0) > 0) && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-500/[0.06] px-3 py-2 text-[11.5px] text-emerald-300">
                  <span>
                    Legacy sanitizer:{' '}
                    {aeDebug.normalizedLegacyChunksCount
                      ? `clamped ${aeDebug.normalizedLegacyChunksCount} oversized struct${aeDebug.normalizedLegacyChunksCount === 1 ? '' : 's'}`
                      : ''}
                    {aeDebug.normalizedLegacyChunksCount && aeDebug.strippedPost2018ChunksCount
                      ? ' · '
                      : ''}
                    {aeDebug.strippedPost2018ChunksCount
                      ? `stripped ${aeDebug.strippedPost2018ChunksCount} post-2018 chunk${aeDebug.strippedPost2018ChunksCount === 1 ? '' : 's'}`
                      : ''}{' '}
                    with recalculated LIST/RIFX uint32 sizes.
                  </span>
                </div>
              )}

              {aeDebug.legacyOversizedChunks && aeDebug.legacyOversizedChunks.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-500/[0.08] px-3 py-2 text-[11.5px] text-amber-200">
                  <span>
                    CC 2018 (33 :: 5) chunk risks:{' '}
                    {aeDebug.legacyOversizedChunks
                      .slice(0, 4)
                      .map((c) =>
                        c.legacyMax > 0
                          ? `${c.tag}@0x${c.offset.toString(16).toUpperCase()} (${c.size}B > ${c.legacyMax}B)`
                          : `${c.tag}@0x${c.offset.toString(16).toUpperCase()} (${c.size}B post-2018)`
                      )
                      .join(', ')}
                    {aeDebug.legacyOversizedChunks.length > 4
                      ? ` +${aeDebug.legacyOversizedChunks.length - 4} more`
                      : ''}
                  </span>
                </div>
              )}
            </div>

            {aeDebug.rifxChunkTree && aeDebug.rifxChunkTree.length > 0 && (
              <div className="border-t border-white/[0.07]">
                <div className="flex items-center justify-between bg-[#16171C] px-3 py-1.5 text-[10.5px] text-[#8E929F]">
                  <span>
                    RIFX Chunk Hierarchy ({aeDebug.rifxChunkTree.length}
                    {aeDebug.totalChunkCount && aeDebug.totalChunkCount > aeDebug.rifxChunkTree.length
                      ? ` of ${aeDebug.totalChunkCount}`
                      : ''}{' '}
                    chunks)
                  </span>
                  <span>offset · uint32 size · status</span>
                </div>
                <div className="max-h-[190px] divide-y divide-white/[0.04] overflow-y-auto">
                  {aeDebug.rifxChunkTree.map((chunk, idx) => (
                    <div
                      key={`${chunk.tag}-${chunk.offset}-${idx}`}
                      className={`flex items-center justify-between gap-2 px-3 py-1 text-[11px] ${
                        chunk.status === 'flagged'
                          ? 'bg-amber-500/[0.08]'
                          : chunk.status === 'clamped' || chunk.status === 'stripped'
                            ? 'bg-emerald-500/[0.06]'
                            : ''
                      }`}
                    >
                      <div
                        className="flex min-w-0 items-center gap-2"
                        style={{ paddingLeft: `${Math.min(chunk.depth, 6) * 12}px` }}
                      >
                        <span className="shrink-0 font-semibold text-[#E5E7EB]">
                          {chunk.listType ? `LIST:${chunk.listType}` : chunk.tag}
                        </span>
                        <span className="shrink-0 text-[#5B5F6C]">
                          @0x{chunk.offset.toString(16).toUpperCase().padStart(4, '0')}
                        </span>
                        <span className="shrink-0 text-[#8E929F]">
                          {chunk.size} B{chunk.padded ? ' (+1p)' : ''}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {chunk.note && (
                          <span className="hidden truncate text-[10.5px] text-[#8E929F] sm:inline">
                            {chunk.note}
                          </span>
                        )}
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                            chunk.status === 'flagged'
                              ? 'bg-amber-500/20 text-amber-300'
                              : chunk.status === 'clamped' || chunk.status === 'stripped'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : chunk.status === 'patched'
                                  ? 'bg-sky-500/20 text-sky-300'
                                  : 'bg-white/[0.06] text-[#8E929F]'
                          }`}
                        >
                          {chunk.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : info.prMeta ? (
          <div className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#0F1013] font-mono text-xs">
            <div className="flex items-center justify-between border-b border-white/[0.07] bg-[#16171C] px-3 py-2 text-[11px]">
              <span className="truncate text-[#CBD5E1]">{fileName} · Project XML</span>
              <span className="text-emerald-400">
                {info.prMeta.wasGzipped ? 'gzip' : 'plain xml'}
              </span>
            </div>
            <div className="space-y-1.5 p-3 text-[11.5px]">
              <div className="overflow-x-auto text-[#CBD5E1]">
                <span className="mr-2 text-[#5B5F6C]">src</span>
                {info.prMeta.xmlSnippet}
              </div>
              {patchedPrSnippet && (
                <div className="overflow-x-auto rounded bg-emerald-500/10 px-2 py-1 text-emerald-300">
                  <span className="mr-2 text-emerald-400">out</span>
                  {patchedPrSnippet}
                </div>
              )}
            </div>
          </div>
        ) : null}

        {routeWarnings.length > 0 && (
          <div className="rounded-lg border border-white/[0.12] bg-[#1B1C21] p-3.5 shadow-2xl">
            <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-amber-300">
              <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Compatibility Note</span>
            </div>
            <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-[#CBD5E1]">
              {routeWarnings.map((w, idx) => (
                <li key={idx}>{w.message}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  if (entry.category === 'plugins') {
    const { plugin } = entry;
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#1C1D24]">
            <Puzzle aria-hidden="true" className="h-4 w-4 text-amber-400" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[#F3F4F6]">Third-Party Dependency</span>
              <RiskBadge risk="warning" />
            </div>
            <div className="font-tech-compact text-[11.5px] text-[#7E828F]">
              Detected &times;{plugin.count} instances
            </div>
          </div>
        </div>

        <div>
          <h3 className="text-base font-semibold tracking-[-0.015em] text-[#F3F4F6]">
            {plugin.name}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#8E929F]">
            <strong className="font-medium text-[#CBD5E1]">Why</strong> Third-party plugins are
            stored as effect match names inside the project file and require the matching plugin
            installed on the receiving machine.
          </p>
        </div>

        <div className="rounded-lg border border-white/[0.12] bg-[#1B1C21] p-3.5 shadow-2xl">
          <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-amber-300">
            <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Compatibility Note</span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[#CBD5E1]">{plugin.note}</p>
          <div className="mt-2.5">
            <span className="font-tech-compact rounded bg-[#111216] px-2 py-0.5 text-[11px] text-[#8E929F]">
              plugin.required &middot; &times;{plugin.count}
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (entry.category === 'linked') {
    const { file } = entry;
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#1C1D24]">
            <EntryIcon entry={entry} />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-[#F3F4F6]">Linked Media Reference</span>
              <RiskBadge risk="compatible" />
            </div>
            <div className="font-tech-compact text-[11.5px] text-[#7E828F]">
              {file.mediaType} &middot; {file.status === 'linked' ? 'Recorded path' : 'Relative'}
            </div>
          </div>
        </div>

        <div>
          <h3 className="text-base font-semibold tracking-[-0.015em] text-[#F3F4F6]">
            {file.name}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#8E929F]">
            <strong className="font-medium text-[#CBD5E1]">Why</strong> Footage links remain
            untouched during binary header patching. Collect external footage alongside the patched
            file when handing off to another editor.
          </p>
        </div>

        <div className="font-tech overflow-hidden rounded-lg border border-white/[0.08] bg-[#0F1013] text-xs">
          <div className="border-b border-white/[0.07] bg-[#16171C] px-3 py-2 text-[11px] text-[#CBD5E1]">
            footage/manifest.path
          </div>
          <div className="space-y-1 p-3 text-[11.5px]">
            <div className="flex gap-3">
              <span className="w-5 text-right text-[#5B5F6C]">1</span>
              <span className="break-all text-[#E5E7EB]">path = &quot;{file.path}&quot;</span>
            </div>
            <div className="flex gap-3">
              <span className="w-5 text-right text-[#5B5F6C]">2</span>
              <span className="text-[#8E929F]">
                type = &quot;{file.extension || file.mediaType}&quot;
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (entry.category === 'effects') {
    const { effect } = entry;
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#1C1D24]">
            <Sparkles
              aria-hidden="true"
              className={`h-4 w-4 ${effect.isThirdParty ? 'text-amber-300' : 'text-sky-400'}`}
            />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-[#F3F4F6]">
                {effect.isThirdParty ? '3rd-Party Effect' : 'Built-In Adobe Effect'}
              </span>
              <RiskBadge risk={entry.risk} />
            </div>
            <div className="font-tech-compact text-[11.5px] text-[#7E828F]">
              Applied &times;{effect.count} across project
            </div>
          </div>
        </div>

        <div>
          <h3 className="text-base font-semibold tracking-[-0.015em] text-[#F3F4F6]">
            {effect.name}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#8E929F]">
            <strong className="font-medium text-[#CBD5E1]">Why</strong> Effect match names and
            parameter keyframes are kept verbatim in the patched container.
          </p>
        </div>

        <div className="font-tech overflow-hidden rounded-lg border border-white/[0.08] bg-[#0F1013] text-xs">
          <div className="border-b border-white/[0.07] bg-[#16171C] px-3 py-2 text-[11px] text-[#CBD5E1]">
            effect/matchName
          </div>
          <div className="space-y-1 p-3 text-[11.5px]">
            <div className="flex gap-3">
              <span className="w-5 text-right text-[#5B5F6C]">1</span>
              <span className="text-[#E5E7EB]">
                matchName = &quot;{effect.matchName ?? effect.name}&quot;
              </span>
            </div>
            <div className="flex gap-3">
              <span className="w-5 text-right text-[#5B5F6C]">2</span>
              <span className="text-[#8E929F]">instances = {effect.count}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Fonts
  const { font } = entry;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#1C1D24]">
          <Type aria-hidden="true" className="h-4 w-4 text-[#CBD5E1]" />
        </span>
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-[#F3F4F6]">Text Layer Typeface</span>
            <RiskBadge risk="compatible" />
          </div>
          <div className="font-tech-compact text-[11.5px] text-[#7E828F]">
            {font.style ? `${font.family ?? font.name} · ${font.style}` : font.name}
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-base font-semibold tracking-[-0.015em] text-[#F3F4F6]">
          {font.family ?? font.name}
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-[#8E929F]">
          <strong className="font-medium text-[#CBD5E1]">Why</strong> Ensure this font is synced on
          the target workstation to prevent fallback typeface substitution when opening in{' '}
          {targetLabel}.
        </p>
      </div>

      <div className="font-tech overflow-hidden rounded-lg border border-white/[0.08] bg-[#0F1013] text-xs">
        <div className="border-b border-white/[0.07] bg-[#16171C] px-3 py-2 text-[11px] text-[#CBD5E1]">
          typography/font.postscript
        </div>
        <div className="space-y-1 p-3 text-[11.5px]">
          <div className="flex gap-3">
            <span className="w-5 text-right text-[#5B5F6C]">1</span>
            <span className="text-[#E5E7EB]">postScriptName = &quot;{font.name}&quot;</span>
          </div>
          {font.style && (
            <div className="flex gap-3">
              <span className="w-5 text-right text-[#5B5F6C]">2</span>
              <span className="text-[#8E929F]">style = &quot;{font.style}&quot;</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
