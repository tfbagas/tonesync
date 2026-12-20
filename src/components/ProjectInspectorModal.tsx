import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Binary,
  Check,
  CheckCircle2,
  ChevronRight,
  Clapperboard,
  ClipboardCheck,
  Code2,
  Copy,
  File,
  Film,
  Image as ImageIcon,
  Info,
  Layers,
  LayoutGrid,
  Loader2,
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
  isLargeGenerationJump,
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
  formatRulerTime,
  formatTimecode,
} from '../lib/inspectors/index.ts';
import { formatFileSize } from '../lib/download.ts';
import { useFocusTrap } from '../hooks/useFocusTrap.ts';
import { Button } from './ui/Button.tsx';

export type InspectorTab =
  | 'overview'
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
  isConverting?: boolean;
  patchedDebug?: HeadHexDebug;
  patchedPrSnippet?: string;
  initialTab?: InspectorTab;
  onToggleStripXmp?: () => void;
  onConvertNow?: () => void;
  onClose: () => void;
}

type RiskTone = 'compatible' | 'supported-es6' | 'review' | 'legacy-risk';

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

interface SeverityIssue {
  id: string;
  severity: 'high' | 'medium' | 'info';
  title: string;
  detail: string;
  targetTab: InspectorTab;
  entryId?: string;
}

const LAYER_DOT_STYLES: Record<LayerKind, string> = {
  text: 'bg-rose-400',
  solid: 'bg-rose-400',
  video: 'bg-[#67DFF5]',
  audio: 'bg-[#4ADE9C]',
  shape: 'bg-orange-400',
  adjustment: 'bg-[#62A8FF]',
  null: 'bg-[#F5BC62]',
  comp: 'bg-[#818CF8]',
  other: 'bg-zinc-400',
};

const LAYER_BAR_STYLES: Record<LayerKind, string> = {
  text: 'bg-rose-500/75',
  solid: 'bg-rose-500/65',
  video: 'bg-[#67DFF5]/70',
  audio: 'bg-[#4ADE9C]/70',
  shape: 'bg-orange-500/70',
  adjustment: 'bg-[#62A8FF]/75',
  null: 'bg-[#F5BC62]/70',
  comp: 'bg-[#818CF8]/75',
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

function RiskBadge({ risk, targetLabel }: { risk: RiskTone; targetLabel: string }) {
  if (risk === 'legacy-risk') {
    return (
      <span className="inline-flex items-center rounded-md border border-[#F87171]/30 bg-[#F87171]/12 px-2 py-0.5 text-[11px] font-medium text-[#FCA5A5]">
        Legacy compatibility risk
      </span>
    );
  }
  if (risk === 'review') {
    return (
      <span className="inline-flex items-center rounded-md border border-[#F5BC62]/30 bg-[#F5BC62]/12 px-2 py-0.5 text-[11px] font-medium text-[#F5BC62]">
        Needs review
      </span>
    );
  }
  if (risk === 'supported-es6') {
    return (
      <span className="inline-flex items-center rounded-md border border-[#62A8FF]/30 bg-[#62A8FF]/12 px-2 py-0.5 text-[11px] font-medium text-[#93C5FD]">
        ES6 &middot; Supported in {targetLabel}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md border border-[#4ADE9C]/25 bg-[#4ADE9C]/10 px-2 py-0.5 text-[11px] font-medium text-[#4ADE9C]">
      No issues detected
    </span>
  );
}

function EntryIcon({ entry }: { entry: AuditEntry }) {
  if (entry.category === 'comps') {
    return <Clapperboard aria-hidden="true" className="h-3.5 w-3.5 text-[#62A8FF]" />;
  }
  if (entry.category === 'expressions') {
    return (
      <Code2
        aria-hidden="true"
        className={`h-3.5 w-3.5 ${
          entry.risk === 'legacy-risk'
            ? 'text-[#F87171]'
            : entry.risk === 'supported-es6'
              ? 'text-[#62A8FF]'
              : 'text-[#4ADE9C]'
        }`}
      />
    );
  }
  if (entry.category === 'plugins') {
    return <Puzzle aria-hidden="true" className="h-3.5 w-3.5 text-[#F5BC62]" />;
  }
  if (entry.category === 'effects') {
    return (
      <Sparkles
        aria-hidden="true"
        className={`h-3.5 w-3.5 ${entry.effect.isThirdParty ? 'text-[#F5BC62]' : 'text-[#62A8FF]'}`}
      />
    );
  }
  if (entry.category === 'fonts') {
    return <Type aria-hidden="true" className="h-3.5 w-3.5 text-[#A1A8B5]" />;
  }
  if (entry.category === 'linked') {
    if (entry.file.mediaType === 'video') {
      return <Film aria-hidden="true" className="h-3.5 w-3.5 text-[#67DFF5]" />;
    }
    if (entry.file.mediaType === 'audio') {
      return <Music aria-hidden="true" className="h-3.5 w-3.5 text-[#4ADE9C]" />;
    }
    if (entry.file.mediaType === 'image') {
      return <ImageIcon aria-hidden="true" className="h-3.5 w-3.5 text-[#A78BFA]" />;
    }
    return <File aria-hidden="true" className="h-3.5 w-3.5 text-[#A1A8B5]" />;
  }
  return <Binary aria-hidden="true" className="h-3.5 w-3.5 text-[#4ADE9C]" />;
}

export function ProjectInspectorModal({
  fileName,
  info,
  targetVersionId,
  targetVersionLabel,
  stripXmpHistory = false,
  isConverting = false,
  patchedDebug,
  patchedPrSnippet,
  initialTab = 'overview',
  onToggleStripXmp,
  onConvertNow,
  onClose,
}: ProjectInspectorModalProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(panelRef, onClose);

  const { inspection } = info;
  const activeAeDebug = patchedDebug ?? info.aeDebug;
  const legacyTarget = info.kind !== 'prproj' && isLegacyExpressionTarget(targetVersionId);
  const largeJump = isLargeGenerationJump(info.kind, info.detectedVersionId, targetVersionId);
  const targetLabel = targetVersionLabel ?? info.detectedShortLabel;
  const routeWarnings = useMemo(
    () => getCompatibilityWarnings(info.kind, info.detectedVersionId, targetVersionId),
    [info.detectedVersionId, info.kind, targetVersionId]
  );

  const normalizedInitialTab: InspectorTab = initialTab === 'all' ? 'overview' : initialTab;
  const [activeTab, setActiveTab] = useState<InspectorTab>(normalizedInitialTab);
  const [mobilePane, setMobilePane] = useState<'list' | 'detail'>(() =>
    normalizedInitialTab === 'overview' || normalizedInitialTab === 'hex' ? 'detail' : 'list'
  );
  const [handoffCopied, setHandoffCopied] = useState(false);
  const [convertedExprIds, setConvertedExprIds] = useState<Record<string, boolean>>({});
  const [copiedExprId, setCopiedExprId] = useState<string | null>(null);

  // Build project audit entries with target-aligned risk classification
  const projectEntries = useMemo<AuditEntry[]>(() => {
    const list: AuditEntry[] = [];

    inspection.expressions.forEach((expr) => {
      // Strictly align risk to target version: ES6 is ONLY a legacy risk on <= CC 2018
      const risk: RiskTone =
        expr.isEs6 && legacyTarget
          ? 'legacy-risk'
          : expr.isEs6
            ? 'supported-es6'
            : 'compatible';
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
        risk: 'review',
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
        risk: effect.isThirdParty ? 'review' : 'compatible',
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

    return list;
  }, [info.kind, inspection, legacyTarget]);

  const hexEntry = useMemo<AuditEntry>(
    () => ({
      id: 'hex-header',
      category: 'hex',
      title:
        info.kind === 'prproj'
          ? 'Premiere XML Header'
          : `RIFX ${activeAeDebug?.containerForm ?? 'Egg!'} head chunk`,
      subtitle: info.kind === 'prproj' ? 'Gzip-XML version tag' : 'Binary header & chunk tree',
      metaRight: activeAeDebug ? `${activeAeDebug.headChunkSize} B` : 'XML',
      risk: largeJump || (activeAeDebug?.legacyOversizedChunks?.length ?? 0) > 0 && legacyTarget
        ? 'legacy-risk'
        : routeWarnings.some((w) => w.severity === 'warning')
          ? 'review'
          : 'compatible',
    }),
    [activeAeDebug, info.kind, largeJump, legacyTarget, routeWarnings]
  );

  // Severity-grouped issues for Overview & status summary (no misleading percentages!)
  const severityIssues = useMemo<SeverityIssue[]>(() => {
    const issues: SeverityIssue[] = [];

    if (largeJump) {
      issues.push({
        id: 'issue-large-jump',
        severity: 'high',
        title: `Cross-generation jump (${info.detectedShortLabel} → ${targetLabel})`,
        detail:
          'Pre-CC 2019 builds use smaller RIFX struct limits and may fail with error (33 :: 5) on newer features. Export an intermediate AE 2024 or AE 2020 copy alongside this target.',
        targetTab: 'hex',
        entryId: 'hex-header',
      });
    }

    if (legacyTarget) {
      const es6Entries = projectEntries.filter(
        (e): e is Extract<AuditEntry, { category: 'expressions' }> =>
          e.category === 'expressions' && e.expr.isEs6
      );
      if (es6Entries.length > 0) {
        issues.push({
          id: 'issue-es6-legacy',
          severity: 'high',
          title: `${es6Entries.length} ES6 expression${es6Entries.length === 1 ? '' : 's'} incompatible with ${targetLabel}`,
          detail:
            'Legacy ExtendScript (CC 2014–CC 2018) cannot parse const/let/arrow syntax. Use the manual Legacy ExtendScript Helper in Expressions to convert and paste each expression in After Effects.',
          targetTab: 'expressions',
          entryId: es6Entries[0].id,
        });
      }
    }

    routeWarnings
      .filter((w) => w.severity === 'warning' && !w.message.startsWith('Large generation jump'))
      .forEach((w, idx) => {
        issues.push({
          id: `issue-route-warn-${idx}`,
          severity: 'medium',
          title: 'Version downgrade behavior',
          detail: w.message,
          targetTab: 'hex',
          entryId: 'hex-header',
        });
      });

    if (inspection.plugins.length > 0) {
      const firstPlugin = projectEntries.find((e) => e.category === 'plugins');
      issues.push({
        id: 'issue-plugins',
        severity: 'medium',
        title: `${inspection.plugins.length} third-party plugin${inspection.plugins.length === 1 ? '' : 's'} referenced`,
        detail: `Receiving workstation needs: ${inspection.plugins.map((p) => p.name).join(', ')}.`,
        targetTab: 'plugins',
        entryId: firstPlugin?.id,
      });
    }

    routeWarnings
      .filter((w) => w.severity === 'info')
      .forEach((w, idx) => {
        issues.push({
          id: `issue-route-info-${idx}`,
          severity: 'info',
          title: 'Compatibility note',
          detail: w.message,
          targetTab: 'hex',
          entryId: 'hex-header',
        });
      });

    return issues;
  }, [info.detectedShortLabel, inspection.plugins, largeJump, legacyTarget, projectEntries, routeWarnings, targetLabel]);

  const highRiskCount = severityIssues.filter((i) => i.severity === 'high').length;
  const reviewCount = severityIssues.filter((i) => i.severity === 'medium').length;

  const summaryStatus = useMemo(() => {
    if (highRiskCount > 0) {
      return {
        tone: 'error' as const,
        label: 'Legacy compatibility risk',
        detail: `${highRiskCount} high-impact item${highRiskCount === 1 ? '' : 's'} detected for ${targetLabel}.`,
      };
    }
    if (reviewCount > 0) {
      return {
        tone: 'warning' as const,
        label: reviewCount === 1 ? '1 item needs review' : `${reviewCount} items need review`,
        detail: `Verify dependencies and version notes before handoff to ${targetLabel}.`,
      };
    }
    return {
      tone: 'success' as const,
      label: 'No known issues detected',
      detail: `Header and inspected items match ${targetLabel} requirements.`,
    };
  }, [highRiskCount, reviewCount, targetLabel]);

  const filteredEntries = useMemo(() => {
    if (activeTab === 'hex') return [hexEntry];
    if (activeTab === 'overview' || activeTab === 'all') return projectEntries;
    return projectEntries.filter((e) => e.category === activeTab);
  }, [activeTab, hexEntry, projectEntries]);

  const [selectedId, setSelectedId] = useState<string>(() => {
    if (normalizedInitialTab === 'hex') return 'hex-header';
    const initial =
      normalizedInitialTab === 'overview'
        ? projectEntries[0]
        : projectEntries.find((e) => e.category === normalizedInitialTab) ?? projectEntries[0];
    return initial?.id ?? 'hex-header';
  });

  useEffect(() => {
    if (activeTab === 'hex') {
      setSelectedId('hex-header');
      return;
    }
    if (filteredEntries.length === 0) return;
    if (!filteredEntries.some((e) => e.id === selectedId)) {
      setSelectedId(filteredEntries[0].id);
    }
  }, [activeTab, filteredEntries, selectedId]);

  const selectedEntry = useMemo(
    () =>
      activeTab === 'hex'
        ? hexEntry
        : filteredEntries.find((e) => e.id === selectedId) ?? filteredEntries[0] ?? null,
    [activeTab, filteredEntries, hexEntry, selectedId]
  );

  const handleTabChange = (tab: InspectorTab) => {
    setActiveTab(tab);
    if (tab === 'overview' || tab === 'hex') {
      setMobilePane('detail');
    } else {
      setMobilePane('list');
    }
  };

  const handleSelectEntry = (entryId: string, switchTab?: InspectorTab) => {
    if (switchTab) setActiveTab(switchTab);
    setSelectedId(entryId);
    setMobilePane('detail');
  };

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
    if (activeTab === 'overview' || activeTab === 'hex' || filteredEntries.length <= 1) return;
    const idx = filteredEntries.findIndex((e) => e.id === selectedEntry?.id);
    const nextIdx = idx < 0 ? 0 : (idx + 1) % filteredEntries.length;
    setSelectedId(filteredEntries[nextIdx].id);
  }, [activeTab, filteredEntries, selectedEntry?.id]);

  // Safe keyboard shortcuts: Cmd/Ctrl+Enter to export (never hijacks bare Enter on focused buttons!),
  // C (Copy Handoff), X (Strip XMP), N (Next item) when not typing in form controls.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && onConvertNow && !isConverting) {
        e.preventDefault();
        onConvertNow();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'c') {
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
  }, [handleCopyHandoff, handleSelectNext, info.kind, isConverting, onConvertNow, onToggleStripXmp]);

  const primaryTabs: Array<{ id: InspectorTab; label: string; count?: number }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'comps', label: info.kind === 'prproj' ? 'Sequences' : 'Comps', count: inspection.comps.length },
    { id: 'linked', label: 'Linked Media', count: inspection.linkedFiles.length },
    { id: 'effects', label: 'Effects', count: inspection.effects.length },
    { id: 'plugins', label: 'Plugins', count: inspection.plugins.length },
    { id: 'fonts', label: 'Fonts', count: inspection.fonts.length },
    { id: 'expressions', label: 'Expressions', count: inspection.expressions.length },
  ];

  const isSinglePaneTab = activeTab === 'overview' || activeTab === 'hex';

  return (
    <div
      className="ts-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-0 backdrop-blur-sm md:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Project Inspector for ${fileName}`}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="ts-modal-panel flex h-[100dvh] w-full flex-col overflow-hidden bg-[#101216] outline-none md:h-[min(88dvh,780px)] md:max-w-[1040px] md:rounded-[18px] md:border md:border-white/[0.10] md:shadow-[0_28px_80px_rgba(0,0,0,0.88)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 1. Top Inspector Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] bg-[#14171D] px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] border border-[#62A8FF]/30 bg-[#62A8FF]/12 text-[#62A8FF]">
              <ShieldCheck aria-hidden="true" className="h-4 w-4" />
            </span>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate font-display text-[15px] font-semibold tracking-[-0.015em] text-[#F4F6FA]">
                  {fileName}
                </h2>
                <span className="font-mono shrink-0 rounded-md border border-white/[0.08] bg-[#101216] px-2 py-0.5 text-[11px] text-[#A1A8B5]">
                  {info.detectedShortLabel} &rarr; {targetLabel}
                </span>
              </div>

              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px]">
                <span
                  className={
                    summaryStatus.tone === 'error'
                      ? 'font-medium text-[#FCA5A5]'
                      : summaryStatus.tone === 'warning'
                        ? 'font-medium text-[#F5BC62]'
                        : 'font-medium text-[#4ADE9C]'
                  }
                >
                  {summaryStatus.label}
                </span>
                <span aria-hidden="true" className="hidden text-white/20 sm:inline">
                  &middot;
                </span>
                <span className="hidden text-[#A1A8B5] sm:inline">
                  {inspection.comps.length} {info.kind === 'prproj' ? 'sequences' : 'comps'} &middot;{' '}
                  {inspection.totalLayers} layers &middot; {inspection.effects.length} effects
                </span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {info.kind === 'aep' && onToggleStripXmp && (
              <Button
                variant="secondary"
                size="sm"
                onClick={onToggleStripXmp}
                aria-pressed={stripXmpHistory}
                className={`hidden sm:inline-flex ${
                  stripXmpHistory
                    ? 'border-[#4ADE9C]/40 bg-[#4ADE9C]/12 text-[#4ADE9C] hover:bg-[#4ADE9C]/18'
                    : ''
                }`}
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
              className="h-9 w-9 sm:h-8 sm:w-8"
            >
              <X aria-hidden="true" className="ts-ico-close h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* 2. Category Tabs + Separated Advanced Section */}
        <div
          role="tablist"
          aria-label="Project audit categories"
          className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-white/[0.08] bg-[#101216] px-3 py-2 sm:px-5"
        >
          {primaryTabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleTabChange(tab.id)}
                className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-[8px] border px-2.5 py-1 text-[12.5px] font-medium transition-colors duration-[140ms] ${
                  active
                    ? 'border-white/[0.12] bg-[#22262E] text-[#F4F6FA]'
                    : 'border-transparent bg-transparent text-[#A1A8B5] hover:bg-white/[0.04] hover:text-[#F4F6FA]'
                }`}
              >
                {tab.id === 'overview' && <LayoutGrid aria-hidden="true" className="h-3.5 w-3.5 text-[#62A8FF]" />}
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span className="font-mono text-[11px] text-[#6E7685]">{tab.count}</span>
                )}
              </button>
            );
          })}

          <span aria-hidden="true" className="mx-1.5 h-4 w-px shrink-0 bg-white/[0.10]" />

          {/* Advanced Technical Category (Hex Debug / RIFX / XML) */}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'hex'}
            onClick={() => handleTabChange('hex')}
            className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-[8px] border px-2.5 py-1 text-[12.5px] font-medium transition-colors duration-[140ms] ${
              activeTab === 'hex'
                ? 'border-[#62A8FF]/35 bg-[#62A8FF]/12 text-[#EBF4FF]'
                : 'border-transparent bg-transparent text-[#A1A8B5] hover:bg-white/[0.04] hover:text-[#F4F6FA]'
            }`}
          >
            <Binary aria-hidden="true" className="h-3.5 w-3.5 text-[#4ADE9C]" />
            <span>Advanced: Hex Debug</span>
          </button>
        </div>

        {/* 3. Responsive Body: Single-pane for Overview/Hex, Split-pane (Desktop) & Master-Detail (Mobile) for Categories */}
        {isSinglePaneTab ? (
          <div
            key={activeTab}
            className="ts-tab-enter min-h-0 flex-1 overflow-y-auto bg-[#101216] p-4 sm:p-6"
          >
            {activeTab === 'overview' ? (
              <OverviewPane
                info={info}
                targetLabel={targetLabel}
                summaryStatus={summaryStatus}
                severityIssues={severityIssues}
                stripXmpHistory={stripXmpHistory}
                onToggleStripXmp={onToggleStripXmp}
                onJumpTo={(tab, entryId) => {
                  if (entryId) handleSelectEntry(entryId, tab);
                  else handleTabChange(tab);
                }}
              />
            ) : (
              <DetailAuditPane
                entry={hexEntry}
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
            )}
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden md:grid-cols-[276px_1fr]">
            {/* Left Sidebar List (Hidden on mobile when reading Detail) */}
            <aside
              aria-label="Audit items list"
              className={`min-h-0 overflow-y-auto border-white/[0.08] bg-[#14171D]/75 p-2.5 md:block md:border-r ${
                mobilePane === 'detail' ? 'hidden' : 'block'
              }`}
            >
              {filteredEntries.length > 0 ? (
                <div className="space-y-1">
                  {filteredEntries.map((entry) => {
                    const selected = selectedEntry?.id === entry.id;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => handleSelectEntry(entry.id)}
                        className={`flex min-h-[48px] w-full items-center gap-2.5 rounded-[10px] border px-2.5 py-2 text-left transition-colors duration-[130ms] ${
                          selected
                            ? 'border-[#62A8FF]/30 bg-[#22262E]'
                            : 'border-transparent bg-transparent hover:bg-white/[0.04]'
                        }`}
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-white/[0.08] bg-[#181B21]">
                          <EntryIcon entry={entry} />
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-[13px] font-medium text-[#F4F6FA]">
                              {entry.title}
                            </span>
                            <span
                              className={`font-mono shrink-0 text-[11px] ${
                                entry.risk === 'legacy-risk'
                                  ? 'text-[#FCA5A5]'
                                  : entry.risk === 'review'
                                    ? 'text-[#F5BC62]'
                                    : entry.risk === 'supported-es6'
                                      ? 'text-[#93C5FD]'
                                      : 'text-[#6E7685]'
                              }`}
                            >
                              {entry.metaRight}
                            </span>
                          </div>
                          <div className="truncate text-[11.5px] text-[#A1A8B5]">{entry.subtitle}</div>
                        </div>

                        <ChevronRight
                          aria-hidden="true"
                          className="h-4 w-4 shrink-0 text-[#6E7685] md:hidden"
                        />
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="flex h-full min-h-[180px] flex-col items-center justify-center p-6 text-center">
                  <Layers aria-hidden="true" className="mb-2 h-5 w-5 text-[#6E7685]" />
                  <p className="text-[13px] font-medium text-[#F4F6FA]">
                    No items detected in this category
                  </p>
                  <p className="mt-1 text-[12px] text-[#A1A8B5]">
                    Switch to Overview or Advanced: Hex Debug to inspect the project container.
                  </p>
                </div>
              )}
            </aside>

            {/* Right Detail Pane (Full mobile height with Back bar when active on mobile!) */}
            <div
              className={`min-h-0 flex-col bg-[#101216] md:flex ${
                mobilePane === 'list' ? 'hidden' : 'flex'
              }`}
            >
              {/* Mobile Back Navigation Bar */}
              <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#14171D] px-3 py-2 md:hidden">
                <button
                  type="button"
                  onClick={() => setMobilePane('list')}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[8px] px-2 text-[13px] font-medium text-[#62A8FF] hover:bg-white/[0.04]"
                >
                  <ArrowLeft aria-hidden="true" className="h-4 w-4" />
                  <span>Back to list ({filteredEntries.length})</span>
                </button>
              </div>

              <div
                key={selectedEntry?.id ?? 'empty'}
                className="ts-tab-enter min-h-0 flex-1 overflow-y-auto p-4 sm:p-6"
              >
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
                  <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-[12px] border border-dashed border-white/[0.09] bg-[#14171D]/50 p-6 text-center">
                    <Layers aria-hidden="true" className="mb-2 h-5 w-5 text-[#6E7685]" />
                    <p className="text-[13px] font-medium text-[#F4F6FA]">
                      No items in this category
                    </p>
                    <p className="mt-1 text-[12px] text-[#A1A8B5]">
                      Select another tab or open Advanced: Hex Debug.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 4. Sticky Bottom Action Bar */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-[#14171D] px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            {onConvertNow && (
              <Button
                variant="primary"
                size="md"
                disabled={isConverting}
                onClick={onConvertNow}
                className="min-h-[40px] sm:min-h-0"
              >
                {isConverting ? (
                  <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check aria-hidden="true" className="h-3.5 w-3.5 stroke-[2.25]" />
                )}
                <span>{isConverting ? 'Converting...' : 'Patch & Export'}</span>
                <kbd className="ts-kbd-hint rounded bg-black/15 px-1.5 py-0.5 font-mono text-[10px] text-[#050608]/80">
                  Ctrl+↵
                </kbd>
              </Button>
            )}

            <Button
              variant="secondary"
              size="md"
              onClick={() => void handleCopyHandoff()}
              className={`min-h-[40px] sm:min-h-0 ${
                handoffCopied
                  ? 'border-[#4ADE9C]/40 bg-[#4ADE9C]/12 text-[#4ADE9C] hover:bg-[#4ADE9C]/18'
                  : ''
              }`}
            >
              {handoffCopied ? (
                <Check aria-hidden="true" className="h-3.5 w-3.5" />
              ) : (
                <ClipboardCheck aria-hidden="true" className="ts-ico-pop h-3.5 w-3.5 text-[#A1A8B5]" />
              )}
              <span>{handoffCopied ? 'Copied Handoff' : 'Copy Handoff'}</span>
              <kbd className="ts-kbd-hint keycap-hint">C</kbd>
            </Button>

            {info.kind === 'aep' && onToggleStripXmp && (
              <Button
                variant="secondary"
                size="md"
                onClick={onToggleStripXmp}
                aria-pressed={stripXmpHistory}
                className={`min-h-[40px] sm:min-h-0 ${
                  stripXmpHistory
                    ? 'border-[#4ADE9C]/35 bg-[#4ADE9C]/12 text-[#4ADE9C]'
                    : ''
                }`}
              >
                <span>{stripXmpHistory ? 'XMP Strip: On' : 'Strip XMP'}</span>
                <kbd className="ts-kbd-hint keycap-hint">X</kbd>
              </Button>
            )}

            {!isSinglePaneTab && filteredEntries.length > 1 && (
              <Button
                variant="ghost"
                size="md"
                onClick={handleSelectNext}
                className="hidden sm:inline-flex"
              >
                <span>Next</span>
                <kbd className="ts-kbd-hint keycap-hint">N</kbd>
              </Button>
            )}
          </div>

          <span className="font-mono hidden text-[11px] text-[#6E7685] lg:inline">
            Analyzed locally on your device
          </span>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   Overview Summary & Actionable Recommendations Pane
   ============================================================================ */
function OverviewPane({
  info,
  targetLabel,
  summaryStatus,
  severityIssues,
  stripXmpHistory,
  onToggleStripXmp,
  onJumpTo,
}: {
  info: ParsedProjectInfo;
  targetLabel: string;
  summaryStatus: { tone: 'error' | 'warning' | 'success'; label: string; detail: string };
  severityIssues: SeverityIssue[];
  stripXmpHistory: boolean;
  onToggleStripXmp?: () => void;
  onJumpTo: (tab: InspectorTab, entryId?: string) => void;
}) {
  const { inspection } = info;

  const statCards: Array<{ label: string; value: number; tab: InspectorTab }> = [
    { label: info.kind === 'prproj' ? 'Sequences' : 'Compositions', value: inspection.comps.length, tab: 'comps' },
    { label: 'Total Layers', value: inspection.totalLayers, tab: 'comps' },
    { label: 'Effects', value: inspection.effects.length, tab: 'effects' },
    { label: '3rd-Party Plugins', value: inspection.plugins.length, tab: 'plugins' },
    { label: 'Fonts', value: inspection.fonts.length, tab: 'fonts' },
    { label: 'Linked Media', value: inspection.linkedFiles.length, tab: 'linked' },
    { label: 'Expressions', value: inspection.expressions.length, tab: 'expressions' },
  ];

  return (
    <div className="mx-auto max-w-[860px] space-y-5">
      {/* Honest Compatibility Status Banner */}
      <div
        className={`flex flex-col gap-3 rounded-[14px] border p-4 sm:flex-row sm:items-center sm:justify-between ${
          summaryStatus.tone === 'error'
            ? 'border-[#F87171]/30 bg-[#F87171]/[0.08]'
            : summaryStatus.tone === 'warning'
              ? 'border-[#F5BC62]/30 bg-[#F5BC62]/[0.07]'
              : 'border-[#4ADE9C]/25 bg-[#4ADE9C]/[0.07]'
        }`}
      >
        <div className="flex items-start gap-3">
          {summaryStatus.tone === 'error' ? (
            <AlertCircle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-[#F87171]" />
          ) : summaryStatus.tone === 'warning' ? (
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-[#F5BC62]" />
          ) : (
            <CheckCircle2 aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-[#4ADE9C]" />
          )}
          <div>
            <h3 className="font-display text-[16px] font-semibold text-[#F4F6FA]">
              {summaryStatus.label}
            </h3>
            <p className="mt-0.5 text-[13px] text-[#A1A8B5]">{summaryStatus.detail}</p>
          </div>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={() => onJumpTo('hex', 'hex-header')}
          className="shrink-0 self-start sm:self-center"
        >
          <Binary aria-hidden="true" className="ts-ico-binary h-3.5 w-3.5 text-[#4ADE9C]" />
          <span>Advanced Hex Debug</span>
        </Button>
      </div>

      {/* Project Inventory Grid */}
      <div>
        <h4 className="font-display text-[13px] font-semibold text-[#F4F6FA]">Project inventory</h4>
        <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
          {statCards.map((stat) => (
            <button
              key={stat.label}
              type="button"
              onClick={() => onJumpTo(stat.tab)}
              className="rounded-[12px] border border-white/[0.08] bg-[#14171D] p-3 text-left transition-colors hover:border-white/[0.16] hover:bg-[#181B21]"
            >
              <div className="font-mono text-[20px] font-semibold leading-none text-[#F4F6FA]">
                {stat.value}
              </div>
              <div className="mt-1.5 text-[11.5px] text-[#A1A8B5]">{stat.label}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Issues Highlighted by Severity */}
      <div>
        <h4 className="font-display text-[13px] font-semibold text-[#F4F6FA]">
          Compatibility findings ({severityIssues.length})
        </h4>

        {severityIssues.length > 0 ? (
          <div className="mt-2.5 space-y-2">
            {severityIssues.map((issue) => (
              <div
                key={issue.id}
                className={`flex flex-col gap-2.5 rounded-[12px] border p-3.5 sm:flex-row sm:items-start sm:justify-between ${
                  issue.severity === 'high'
                    ? 'border-[#F87171]/25 bg-[#F87171]/[0.06]'
                    : issue.severity === 'medium'
                      ? 'border-[#F5BC62]/25 bg-[#F5BC62]/[0.06]'
                      : 'border-white/[0.08] bg-[#14171D]'
                }`}
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  {issue.severity === 'high' ? (
                    <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]" />
                  ) : issue.severity === 'medium' ? (
                    <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#F5BC62]" />
                  ) : (
                    <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#62A8FF]" />
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13.5px] font-medium text-[#F4F6FA]">{issue.title}</span>
                      <span
                        className={`font-mono rounded px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                          issue.severity === 'high'
                            ? 'bg-[#F87171]/15 text-[#FCA5A5]'
                            : issue.severity === 'medium'
                              ? 'bg-[#F5BC62]/15 text-[#F5BC62]'
                              : 'bg-[#62A8FF]/15 text-[#93C5FD]'
                        }`}
                      >
                        {issue.severity === 'high'
                          ? 'Legacy risk'
                          : issue.severity === 'medium'
                            ? 'Review'
                            : 'Info'}
                      </span>
                    </div>
                    <p className="mt-1 text-[12.5px] leading-relaxed text-[#A1A8B5]">{issue.detail}</p>
                  </div>
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onJumpTo(issue.targetTab, issue.entryId)}
                  className="shrink-0 self-start"
                >
                  <span>Inspect</span>
                  <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-2.5 rounded-[12px] border border-white/[0.08] bg-[#14171D] p-4 text-[13px] text-[#A1A8B5]">
            No version warnings, missing plugin flags, or expression incompatibilities were detected
            for <strong className="font-medium text-[#F4F6FA]">{targetLabel}</strong>.
          </div>
        )}
      </div>

      {/* Actionable Recommendations */}
      <div className="rounded-[12px] border border-white/[0.08] bg-[#14171D] p-4">
        <h4 className="font-display text-[13px] font-semibold text-[#F4F6FA]">
          Recommended pre-handoff checklist
        </h4>
        <ul className="mt-2.5 space-y-2 text-[12.5px] leading-relaxed text-[#A1A8B5]">
          <li className="flex items-start gap-2">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#62A8FF]" />
            <span>
              Keep external footage collected alongside the patched file ({inspection.linkedFiles.length}{' '}
              linked reference{inspection.linkedFiles.length === 1 ? '' : 's'}).
            </span>
          </li>
          {inspection.fonts.length > 0 && (
            <li className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#62A8FF]" />
              <span>
                Sync {inspection.fonts.length} project font{inspection.fonts.length === 1 ? '' : 's'} on the
                receiving workstation to avoid fallback substitution.
              </span>
            </li>
          )}
          {info.kind === 'aep' && info.xmpHistorySavingsBytes > 0 && onToggleStripXmp && (
            <li className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#4ADE9C]" />
                <span>
                  XMP edit history can be trimmed to save approximately{' '}
                  <strong className="font-mono text-[#F4F6FA]">
                    {formatFileSize(info.xmpHistorySavingsBytes)}
                  </strong>
                  .
                </span>
              </span>
              <Button variant="secondary" size="sm" onClick={onToggleStripXmp}>
                {stripXmpHistory ? 'XMP Stripping Enabled' : 'Enable Strip XMP'}
              </Button>
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}

/* ============================================================================
   Item Detail & Advanced Hex Debug Pane
   ============================================================================ */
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
          <span className="flex h-9 w-9 items-center justify-center rounded-[9px] border border-white/[0.08] bg-[#181B21]">
            <Code2
              aria-hidden="true"
              className={`h-4 w-4 ${
                entry.risk === 'legacy-risk'
                  ? 'text-[#F87171]'
                  : entry.risk === 'supported-es6'
                    ? 'text-[#62A8FF]'
                    : 'text-[#4ADE9C]'
              }`}
            />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-medium text-[#F4F6FA]">
                {expr.compName ?? 'Project Expression'}
              </span>
              <RiskBadge risk={entry.risk} targetLabel={targetLabel} />
            </div>
            <div className="font-mono text-[11.5px] text-[#A1A8B5]">
              {expr.propertyName ?? 'Expression script'} &middot; Target {targetLabel}
            </div>
          </div>
        </div>

        <div>
          <h3 className="font-display text-[17px] font-semibold tracking-[-0.015em] text-[#F4F6FA]">
            {entry.title}
          </h3>
          <p className="mt-1 text-[13px] leading-relaxed text-[#A1A8B5]">
            {expr.isEs6 && legacyTarget
              ? `Modern ES6 JavaScript syntax (const, let, arrow functions) was introduced in CC 2019. ${targetLabel} uses the Legacy ExtendScript (ES3) engine and will fail to evaluate this expression unless updated.`
              : expr.isEs6
                ? `Uses modern ES6 JavaScript syntax (CC 2019+). Fully supported in ${targetLabel} — no conversion required unless you later downgrade to CC 2018 or older.`
                : 'Uses classic ExtendScript (ES3) syntax compatible across CC 2014 through 2026.'}
          </p>
        </div>

        {/* Code Viewer Block */}
        <div className="overflow-hidden rounded-[12px] border border-white/[0.08] bg-[#090B0E] font-mono text-[12px]">
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] bg-[#14171D] px-3.5 py-2 text-[11.5px]">
            <span className="truncate text-[#F4F6FA]">
              {expr.compName ? `${expr.compName}/` : ''}
              {expr.layerName ?? 'layer'}.{expr.propertyName ?? 'expr'}.js
            </span>
            <div className="flex shrink-0 items-center gap-2 text-[11px]">
              <span className="text-[#A1A8B5]">{lines.length} lines</span>
              {expr.isEs6 && !isConverted && legacyTarget && (
                <span className="text-[#FCA5A5]">{es6LinesCount} ES6 lines</span>
              )}
            </div>
          </div>

          <div className="overflow-x-auto py-2.5">
            {lines.map((line, i) => {
              const highlightWarning =
                !isConverted && expr.isEs6 && legacyTarget && ES6_LINE_REGEX.test(line);
              return (
                <div
                  key={i}
                  className={`flex items-start gap-3 px-3.5 py-0.5 leading-relaxed ${
                    highlightWarning ? 'bg-[#F87171]/[0.12]' : ''
                  }`}
                >
                  <span className="w-6 shrink-0 select-none text-right text-[11px] text-[#6E7685]">
                    {i + 1}
                  </span>
                  <span
                    className={`whitespace-pre ${
                      highlightWarning ? 'text-[#FECACA]' : 'text-[#F4F6FA]'
                    }`}
                  >
                    {line || ' '}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Legacy Expression Helper Card (Explicitly documents manual copy!) */}
        <div
          className={`rounded-[12px] border p-4 ${
            expr.isEs6 && legacyTarget
              ? 'border-[#F87171]/30 bg-[#F87171]/[0.06]'
              : 'border-white/[0.09] bg-[#181B21]'
          }`}
        >
          <div
            className={`flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] ${
              expr.isEs6 && legacyTarget ? 'text-[#FCA5A5]' : 'text-[#62A8FF]'
            }`}
          >
            <Wand2 aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Legacy Expression Helper (Manual Copy)</span>
          </div>

          <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#A1A8B5]">
            {expr.isEs6
              ? isConverted
                ? 'Showing transpiled Legacy ExtendScript (ES3 var/function). ToneSync patches project headers only — copy this code and paste it manually into the layer expression field inside After Effects.'
                : legacyTarget
                  ? 'ToneSync does not rewrite expression strings inside the .aep binary. Click Convert below to generate ES3 ExtendScript, then copy and paste it into After Effects after opening.'
                  : `Supported natively in ${targetLabel}. You can still preview and manually copy an ES3 ExtendScript version below if targeting CC 2018 or older.`
              : 'No ES6-only constructs detected. Safe across all supported After Effects versions.'}
          </p>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono rounded-md bg-[#101216] px-2 py-1 text-[11px] text-[#A1A8B5]">
              {expr.isEs6
                ? isConverted
                  ? 'preview: extendscript (es3) · manual paste'
                  : `detected: es6 · ${es6LinesCount} line${es6LinesCount === 1 ? '' : 's'}`
                : 'detected: extendscript (es3)'}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {expr.isEs6 && (
                <Button
                  variant={legacyTarget && !isConverted ? 'accent' : 'secondary'}
                  size="sm"
                  onClick={() => onToggleConvertExpr(expr.id)}
                >
                  <Wand2 aria-hidden="true" className="ts-ico-wand h-3.5 w-3.5" />
                  <span>{isConverted ? 'Show Original ES6' : 'Convert to ExtendScript'}</span>
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void onCopyCode(expr.id, displayedCode)}
              >
                {isCopied ? (
                  <Check aria-hidden="true" className="h-3.5 w-3.5 text-[#4ADE9C]" />
                ) : (
                  <Copy aria-hidden="true" className="ts-ico-pop h-3.5 w-3.5 text-[#A1A8B5]" />
                )}
                <span>{isCopied ? 'Copied' : 'Copy Code'}</span>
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
          <span className="flex h-9 w-9 items-center justify-center rounded-[9px] border border-white/[0.08] bg-[#181B21]">
            <Clapperboard aria-hidden="true" className="h-4 w-4 text-[#62A8FF]" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-medium text-[#F4F6FA]">
                {info.kind === 'prproj' ? 'Premiere Sequence' : 'After Effects Composition'}
              </span>
              <RiskBadge risk="compatible" targetLabel={targetLabel} />
            </div>
            <div className="font-mono text-[11.5px] text-[#A1A8B5]">
              {comp.width} &times; {comp.height} ({comp.pixelAspect.toFixed(2)}) &middot;{' '}
              {comp.fps.toFixed(2)} fps &middot; {formatTimecode(comp.duration, comp.fps)}
            </div>
          </div>
        </div>

        <div>
          <h3 className="font-display text-[17px] font-semibold tracking-[-0.015em] text-[#F4F6FA]">
            {comp.name}
          </h3>
          <p className="mt-1 text-[13px] leading-relaxed text-[#A1A8B5]">
            Layer ordering, in/out points, and keyframe timing remain intact when patching from{' '}
            {info.detectedShortLabel} to {targetLabel}.
          </p>
        </div>

        {/* Timeline Visualization with Time Ruler */}
        <div className="overflow-hidden rounded-[12px] border border-white/[0.08] bg-[#090B0E] text-[12px]">
          <div className="flex items-center justify-between border-b border-white/[0.07] bg-[#14171D] px-3.5 py-2 text-[11.5px]">
            <span className="truncate font-mono text-[#F4F6FA]">
              {fileName}/{comp.name}
            </span>
            <span className="font-mono shrink-0 text-[#4ADE9C]">{comp.layers.length} layers</span>
          </div>

          {/* Ruler Header */}
          <div className="hidden grid-cols-[2rem_minmax(130px,13rem)_1fr] items-center gap-2 border-b border-white/[0.06] bg-[#101216] px-3.5 py-1.5 font-mono text-[10.5px] text-[#6E7685] sm:grid">
            <span>#</span>
            <span>Layer</span>
            <div className="flex items-center justify-between">
              <span>{formatRulerTime(0)}</span>
              <span>{formatRulerTime(dur * 0.25)}</span>
              <span>{formatRulerTime(dur * 0.5)}</span>
              <span>{formatRulerTime(dur * 0.75)}</span>
              <span>{formatRulerTime(dur)}</span>
            </div>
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
                    className="grid grid-cols-1 items-center gap-1.5 px-3.5 py-2 hover:bg-white/[0.02] sm:grid-cols-[2rem_minmax(130px,13rem)_1fr] sm:gap-2"
                  >
                    <span className="hidden font-mono text-[11px] text-[#6E7685] sm:inline">
                      {layer.index}
                    </span>
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="font-mono text-[11px] text-[#6E7685] sm:hidden">
                        {layer.index}
                      </span>
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${LAYER_DOT_STYLES[layer.kind]}`}
                      />
                      <span
                        title={layer.name}
                        className={`truncate text-[12.5px] ${
                          layer.enabled ? 'text-[#F4F6FA]' : 'text-[#6E7685] line-through'
                        }`}
                      >
                        {layer.name}
                      </span>
                    </div>
                    <div className="relative h-4 rounded bg-[#14171D]">
                      <div
                        title={`${formatTimecode(layer.inPoint, comp.fps)} to ${formatTimecode(layer.outPoint, comp.fps)}`}
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        className={`ts-timeline-bar absolute top-0.5 bottom-0.5 rounded-[3px] ${LAYER_BAR_STYLES[layer.kind]}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-5 text-center text-[12.5px] text-[#6E7685]">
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
      <div className="mx-auto max-w-[880px] space-y-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-[9px] border border-white/[0.08] bg-[#181B21]">
            <Binary aria-hidden="true" className="h-4 w-4 text-[#4ADE9C]" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#62A8FF]">
                Advanced Technical Diagnostics
              </span>
              <RiskBadge risk={entry.risk} targetLabel={targetLabel} />
            </div>
            <div className="font-mono text-[11.5px] text-[#A1A8B5]">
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
          <h3 className="font-display text-[17px] font-semibold tracking-[-0.015em] text-[#F4F6FA]">
            {entry.title}
          </h3>
          <p className="mt-1 text-[13px] leading-relaxed text-[#A1A8B5]">
            ToneSync updates container version headers in local memory ({info.detectedShortLabel}{' '}
            &rarr; {targetLabel}) without re-encoding media or modifying layer keyframes.
          </p>
        </div>

        {aeDebug ? (
          <div className="overflow-hidden rounded-[12px] border border-white/[0.08] bg-[#090B0E] font-mono text-[12px]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-[#14171D] px-3.5 py-2 text-[11px]">
              <span className="truncate text-[#F4F6FA]">
                {fileName} · {aeDebug.containerForm}/head @ 0x
                {aeDebug.headTagOffset.toString(16).toUpperCase()} ({aeDebug.headChunkSize} B)
                {aeDebug.svapTagOffset !== undefined
                  ? ` · svap @ 0x${aeDebug.svapTagOffset.toString(16).toUpperCase()} (${aeDebug.svapChunkSize ?? 4} B)`
                  : ''}
              </span>
              <span
                className={
                  aeDebug.rifxIntegrityOk === false ? 'text-[#F5BC62]' : 'text-[#4ADE9C]'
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
                    className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-[11.5px] ${
                      isTargetWord ? 'bg-[#F5BC62]/[0.07]' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="w-16 shrink-0 text-[#6E7685]">
                        W{w} [{start}..{end}]
                      </span>
                      <span className="text-[#F4F6FA]">
                        {origSlice.map(formatHexByte).join(' ')}
                      </span>
                      <span className="text-[#A1A8B5]">{bytesToWordHex(origSlice)}</span>
                      {wordChanged && patchedSlice && (
                        <span className="rounded bg-[#4ADE9C]/15 px-1.5 py-0.5 text-[#4ADE9C]">
                          &rarr; {bytesToWordHex(patchedSlice)}
                        </span>
                      )}
                    </div>
                    <span className={isTargetWord ? 'text-[#FDE68A]' : 'text-[#A1A8B5]'}>
                      {annotation}
                    </span>
                  </div>
                );
              })}

              {aeDebug.svapDataOffset !== undefined && aeDebug.rawSvapWord !== undefined && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-[11.5px]">
                  <div className="flex items-center gap-2">
                    <span className="w-28 shrink-0 text-[#6E7685]">
                      svap @0x
                      {(aeDebug.svapTagOffset ?? aeDebug.svapDataOffset - 8)
                        .toString(16)
                        .toUpperCase()}{' '}
                      ({aeDebug.svapChunkSize ?? 4} B)
                    </span>
                    <span className="text-[#F4F6FA]">{formatHexWord32(aeDebug.rawSvapWord)}</span>
                    {aeDebug.patchedSvapWord !== undefined &&
                      aeDebug.patchedSvapWord !== aeDebug.rawSvapWord && (
                        <span className="rounded bg-[#4ADE9C]/15 px-1.5 py-0.5 text-[#4ADE9C]">
                          &rarr; {formatHexWord32(aeDebug.patchedSvapWord)}
                        </span>
                      )}
                  </div>
                  <span className="text-[#A1A8B5]">Saved-By App PF_VERSION</span>
                </div>
              )}

              {((aeDebug.normalizedLegacyChunksCount ?? 0) > 0 ||
                (aeDebug.strippedPost2018ChunksCount ?? 0) > 0) && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-[#4ADE9C]/[0.07] px-3.5 py-2 text-[11.5px] text-[#4ADE9C]">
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
                <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F5BC62]/[0.08] px-3.5 py-2 text-[11.5px] text-[#FDE68A]">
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
                <div className="flex items-center justify-between bg-[#14171D] px-3.5 py-1.5 text-[10.5px] text-[#A1A8B5]">
                  <span>
                    RIFX Chunk Hierarchy ({aeDebug.rifxChunkTree.length}
                    {aeDebug.totalChunkCount && aeDebug.totalChunkCount > aeDebug.rifxChunkTree.length
                      ? ` of ${aeDebug.totalChunkCount}`
                      : ''}{' '}
                    chunks)
                  </span>
                  <span>offset · uint32 size · status</span>
                </div>
                <div className="max-h-[220px] divide-y divide-white/[0.04] overflow-y-auto">
                  {aeDebug.rifxChunkTree.map((chunk, idx) => (
                    <div
                      key={`${chunk.tag}-${chunk.offset}-${idx}`}
                      className={`flex items-center justify-between gap-2 px-3.5 py-1 text-[11px] ${
                        chunk.status === 'flagged'
                          ? 'bg-[#F5BC62]/[0.08]'
                          : chunk.status === 'clamped' || chunk.status === 'stripped'
                            ? 'bg-[#4ADE9C]/[0.06]'
                            : ''
                      }`}
                    >
                      <div
                        className="flex min-w-0 items-center gap-2"
                        style={{ paddingLeft: `${Math.min(chunk.depth, 6) * 12}px` }}
                      >
                        <span className="shrink-0 font-semibold text-[#F4F6FA]">
                          {chunk.listType ? `LIST:${chunk.listType}` : chunk.tag}
                        </span>
                        <span className="shrink-0 text-[#6E7685]">
                          @0x{chunk.offset.toString(16).toUpperCase().padStart(4, '0')}
                        </span>
                        <span className="shrink-0 text-[#A1A8B5]">
                          {chunk.size} B{chunk.padded ? ' (+1p)' : ''}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {chunk.note && (
                          <span className="hidden truncate text-[10.5px] text-[#A1A8B5] sm:inline">
                            {chunk.note}
                          </span>
                        )}
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                            chunk.status === 'flagged'
                              ? 'bg-[#F5BC62]/20 text-[#F5BC62]'
                              : chunk.status === 'clamped' || chunk.status === 'stripped'
                                ? 'bg-[#4ADE9C]/20 text-[#4ADE9C]'
                                : chunk.status === 'patched'
                                  ? 'bg-[#62A8FF]/20 text-[#93C5FD]'
                                  : 'bg-white/[0.06] text-[#A1A8B5]'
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
          <div className="overflow-hidden rounded-[12px] border border-white/[0.08] bg-[#090B0E] font-mono text-[12px]">
            <div className="flex items-center justify-between border-b border-white/[0.07] bg-[#14171D] px-3.5 py-2 text-[11px]">
              <span className="truncate text-[#F4F6FA]">{fileName} · Project XML</span>
              <span className="text-[#4ADE9C]">
                {info.prMeta.wasGzipped ? 'gzip' : 'plain xml'}
              </span>
            </div>
            <div className="space-y-1.5 p-3.5 text-[11.5px]">
              <div className="overflow-x-auto text-[#F4F6FA]">
                <span className="mr-2 text-[#6E7685]">src</span>
                {info.prMeta.xmlSnippet}
              </div>
              {patchedPrSnippet && (
                <div className="overflow-x-auto rounded bg-[#4ADE9C]/10 px-2 py-1 text-[#4ADE9C]">
                  <span className="mr-2 text-[#4ADE9C]">out</span>
                  {patchedPrSnippet}
                </div>
              )}
            </div>
          </div>
        ) : null}

        {routeWarnings.length > 0 && (
          <div className="rounded-[12px] border border-[#F5BC62]/25 bg-[#F5BC62]/[0.07] p-4">
            <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#F5BC62]">
              <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Version Route Notes</span>
            </div>
            <ul className="mt-2 space-y-1.5 text-[12.5px] leading-relaxed text-[#FDE68A]/90">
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
          <span className="flex h-9 w-9 items-center justify-center rounded-[9px] border border-white/[0.08] bg-[#181B21]">
            <Puzzle aria-hidden="true" className="h-4 w-4 text-[#F5BC62]" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-medium text-[#F4F6FA]">Third-Party Plugin</span>
              <RiskBadge risk="review" targetLabel={targetLabel} />
            </div>
            <div className="font-mono text-[11.5px] text-[#A1A8B5]">
              Detected &times;{plugin.count} instance{plugin.count === 1 ? '' : 's'}
            </div>
          </div>
        </div>

        <div>
          <h3 className="font-display text-[17px] font-semibold tracking-[-0.015em] text-[#F4F6FA]">
            {plugin.name}
          </h3>
          <p className="mt-1 text-[13px] leading-relaxed text-[#A1A8B5]">
            Third-party plugins are stored as effect match names inside the project and must be
            installed on the receiving workstation for full render fidelity.
          </p>
        </div>

        <div className="rounded-[12px] border border-[#F5BC62]/25 bg-[#F5BC62]/[0.07] p-4">
          <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#F5BC62]">
            <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Actionable Recommendation</span>
          </div>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#FDE68A]/90">{plugin.note}</p>
        </div>
      </div>
    );
  }

  if (entry.category === 'linked') {
    const { file } = entry;
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-[9px] border border-white/[0.08] bg-[#181B21]">
            <EntryIcon entry={entry} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-medium text-[#F4F6FA]">Linked Media Reference</span>
              <RiskBadge risk="compatible" targetLabel={targetLabel} />
            </div>
            <div className="font-mono text-[11.5px] text-[#A1A8B5]">
              {file.mediaType} &middot; {file.status === 'linked' ? 'Recorded path' : 'Relative'}
            </div>
          </div>
        </div>

        <div>
          <h3 className="font-display text-[17px] font-semibold tracking-[-0.015em] text-[#F4F6FA]">
            {file.name}
          </h3>
          <p className="mt-1 text-[13px] leading-relaxed text-[#A1A8B5]">
            Footage paths remain untouched during version patching. Collect external media alongside
            the exported project when transferring to another workstation.
          </p>
        </div>

        <div className="overflow-hidden rounded-[12px] border border-white/[0.08] bg-[#090B0E] font-mono text-[12px]">
          <div className="border-b border-white/[0.07] bg-[#14171D] px-3.5 py-2 text-[11px] text-[#A1A8B5]">
            footage/manifest.path
          </div>
          <div className="space-y-1 p-3.5 text-[11.5px]">
            <div className="flex gap-3">
              <span className="w-5 text-right text-[#6E7685]">1</span>
              <span className="break-all text-[#F4F6FA]">path = &quot;{file.path}&quot;</span>
            </div>
            <div className="flex gap-3">
              <span className="w-5 text-right text-[#6E7685]">2</span>
              <span className="text-[#A1A8B5]">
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
          <span className="flex h-9 w-9 items-center justify-center rounded-[9px] border border-white/[0.08] bg-[#181B21]">
            <Sparkles
              aria-hidden="true"
              className={`h-4 w-4 ${effect.isThirdParty ? 'text-[#F5BC62]' : 'text-[#62A8FF]'}`}
            />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-medium text-[#F4F6FA]">
                {effect.isThirdParty ? '3rd-Party Effect' : 'Built-In Adobe Effect'}
              </span>
              <RiskBadge risk={entry.risk} targetLabel={targetLabel} />
            </div>
            <div className="font-mono text-[11.5px] text-[#A1A8B5]">
              Applied &times;{effect.count} across project
            </div>
          </div>
        </div>

        <div>
          <h3 className="font-display text-[17px] font-semibold tracking-[-0.015em] text-[#F4F6FA]">
            {effect.name}
          </h3>
          <p className="mt-1 text-[13px] leading-relaxed text-[#A1A8B5]">
            Effect match names and parameter keyframes are preserved verbatim in the patched file.
          </p>
        </div>

        <div className="overflow-hidden rounded-[12px] border border-white/[0.08] bg-[#090B0E] font-mono text-[12px]">
          <div className="border-b border-white/[0.07] bg-[#14171D] px-3.5 py-2 text-[11px] text-[#A1A8B5]">
            effect/matchName
          </div>
          <div className="space-y-1 p-3.5 text-[11.5px]">
            <div className="flex gap-3">
              <span className="w-5 text-right text-[#6E7685]">1</span>
              <span className="text-[#F4F6FA]">
                matchName = &quot;{effect.matchName ?? effect.name}&quot;
              </span>
            </div>
            <div className="flex gap-3">
              <span className="w-5 text-right text-[#6E7685]">2</span>
              <span className="text-[#A1A8B5]">instances = {effect.count}</span>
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
        <span className="flex h-9 w-9 items-center justify-center rounded-[9px] border border-white/[0.08] bg-[#181B21]">
          <Type aria-hidden="true" className="h-4 w-4 text-[#A1A8B5]" />
        </span>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-medium text-[#F4F6FA]">Text Layer Typeface</span>
            <RiskBadge risk="compatible" targetLabel={targetLabel} />
          </div>
          <div className="font-mono text-[11.5px] text-[#A1A8B5]">
            {font.style ? `${font.family ?? font.name} · ${font.style}` : font.name}
          </div>
        </div>
      </div>

      <div>
        <h3 className="font-display text-[17px] font-semibold tracking-[-0.015em] text-[#F4F6FA]">
          {font.family ?? font.name}
        </h3>
        <p className="mt-1 text-[13px] leading-relaxed text-[#A1A8B5]">
          Ensure this typeface is activated on the receiving workstation to prevent fallback font
          substitution when opening in {targetLabel}.
        </p>
      </div>

      <div className="overflow-hidden rounded-[12px] border border-white/[0.08] bg-[#090B0E] font-mono text-[12px]">
        <div className="border-b border-white/[0.07] bg-[#14171D] px-3.5 py-2 text-[11px] text-[#A1A8B5]">
          typography/font.postscript
        </div>
        <div className="space-y-1 p-3.5 text-[11.5px]">
          <div className="flex gap-3">
            <span className="w-5 text-right text-[#6E7685]">1</span>
            <span className="text-[#F4F6FA]">postScriptName = &quot;{font.name}&quot;</span>
          </div>
          {font.style && (
            <div className="flex gap-3">
              <span className="w-5 text-right text-[#6E7685]">2</span>
              <span className="text-[#A1A8B5]">style = &quot;{font.style}&quot;</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
