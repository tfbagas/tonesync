import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  AE_VERSION_MAP,
  PR_VERSION_MAP,
  auditRifxStructure,
  buildMockAfterEffectsBuffer,
  buildMockFfxPresetBuffer,
  buildMockPremiereBuffer,
  buildOutputFileName,
  decodeAeFileVersionWord,
  encodeAeFileVersionWord,
  encodeAeFormatWord0,
  getCompatibilityWarnings,
  getDefaultTargetVersion,
  inspectAfterEffectsBuffer,
  inspectPremiereBuffer,
  inspectXmpHistory,
  isLargeGenerationJump,
  isLegacyExpressionTarget,
  patchAeVersion,
  patchPremiereBuffer,
  scanPluginsInText,
  stripXmpEditHistoryFromBuffer,
} from './index.ts';
import {
  convertEs6ToExtendScript,
  formatHandoffNotes,
  formatTimecode,
} from '../inspectors/index.ts';
import { buildMultiVersionPackZip } from '../download.ts';
import { parseTargetQueryParam } from '../urlTarget.ts';
import {
  DEFAULT_SETTINGS,
  loadStoredSettings,
  resolveInitialTargetVersion,
  saveStoredSettings,
} from '../../hooks/useSettings.ts';
import {
  dismissSupportForSession,
  isSupportDismissedForSession,
  shouldShowSupportBanner,
} from '../../config/support.ts';

test('Version maps cover full release range down to CC 2014 (AE W0/W1 & Premiere v27)', () => {
  assert.equal(AE_VERSION_MAP[0].id, '2026');
  assert.equal(AE_VERSION_MAP[0].formatByte, 0x61);
  assert.equal(AE_VERSION_MAP[0].fileVersionWord, encodeAeFileVersionWord(26, 0));
  assert.equal(AE_VERSION_MAP[AE_VERSION_MAP.length - 1].id, '2014');
  assert.equal(AE_VERSION_MAP[AE_VERSION_MAP.length - 1].formatByte, 0x57);
  assert.equal(AE_VERSION_MAP[AE_VERSION_MAP.length - 1].fileVersionWord, encodeAeFileVersionWord(13, 0));

  for (const entry of AE_VERSION_MAP) {
    const decoded = decodeAeFileVersionWord(entry.fileVersionWord);
    assert.ok(decoded, `Failed to decode ${entry.id}`);
    assert.equal(decoded.major, entry.major);
    assert.equal(decoded.minor, entry.minor);
  }

  assert.equal(PR_VERSION_MAP[0].id, '2026');
  assert.equal(PR_VERSION_MAP[0].xmlVersion, '45');
  assert.equal(PR_VERSION_MAP[PR_VERSION_MAP.length - 1].id, '2014');
  assert.equal(PR_VERSION_MAP[PR_VERSION_MAP.length - 1].xmlVersion, '27');

  assert.equal(getDefaultTargetVersion('aep', '2025'), '2024');
  assert.equal(getDefaultTargetVersion('prproj', '2025'), '2024');
  assert.equal(getDefaultTargetVersion('aep', '2014'), '2014');
});

test('Output filename suffixes match ToneSync spec for modern, compact, keep-original & CC 2014 targets', () => {
  assert.equal(buildOutputFileName('MMG.aep', 'aep', '2024', 'append-tag'), 'MMG_AE2024.aep');
  assert.equal(buildOutputFileName('MMG.aep', 'aep', '2024', 'compact-tag'), 'MMG_v24.aep');
  assert.equal(buildOutputFileName('MMG.aep', 'aep', '2024', 'keep-original'), 'MMG.aep');
  assert.equal(buildOutputFileName('MMG.aep', 'aep', '2014'), 'MMG_CC2014.aep');
  assert.equal(buildOutputFileName('MMG.aep', 'aep', '2014', 'compact-tag'), 'MMG_cc14.aep');
  assert.equal(buildOutputFileName('preset.ffx', 'ffx', '2015.3'), 'preset_CC2015_3.ffx');
  assert.equal(buildOutputFileName('project.prproj', 'prproj', '2014'), 'project_PR2014.prproj');
  assert.equal(buildOutputFileName('project.prproj', 'prproj', '2024'), 'project_PR2024.prproj');
  assert.equal(buildOutputFileName('project.prproj', 'prproj', '2024', 'compact-tag'), 'project_v24.prproj');
});

test('Settings persist across reloads and resolve default targets cleanly', () => {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };

  const custom = {
    ...DEFAULT_SETTINGS,
    defaultAeTarget: '2014' as const,
    defaultPrTarget: '2023' as const,
    namingPattern: 'compact-tag' as const,
    instantSingleDownload: true,
    autoZipThreshold: '2' as const,
    expandHexDebugByDefault: true,
  };

  saveStoredSettings(custom, mockStorage);
  const reloaded = loadStoredSettings(mockStorage);
  assert.deepEqual(reloaded, custom);

  assert.equal(resolveInitialTargetVersion('aep', '2025', reloaded), '2014');
  assert.equal(resolveInitialTargetVersion('prproj', '2025', reloaded), '2023');
  assert.equal(resolveInitialTargetVersion('aep', '2025', DEFAULT_SETTINGS), '2024');

  // Corrupted storage safely falls back to defaults
  mockStorage.setItem('tonesync.settings.v1', '{bad-json');
  assert.deepEqual(loadStoredSettings(mockStorage), DEFAULT_SETTINGS);
});

test('Post-download support banner shows on 1st conversion, every 3rd thereafter, and respects session opt-out', () => {
  const shownCounts = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter((n) =>
    shouldShowSupportBanner(n, false)
  );
  assert.deepEqual(shownCounts, [1, 4, 7, 10]);
  assert.equal(shouldShowSupportBanner(0, false), false);
  assert.equal(shouldShowSupportBanner(1, true), false);
  assert.equal(shouldShowSupportBanner(4, true), false);

  const sessionMap = new Map<string, string>();
  const mockSession = {
    getItem: (k: string) => sessionMap.get(k) ?? null,
    setItem: (k: string, v: string) => {
      sessionMap.set(k, v);
    },
  };
  assert.equal(isSupportDismissedForSession(mockSession), false);
  dismissSupportForSession(mockSession);
  assert.equal(isSupportDismissedForSession(mockSession), true);
});

test('Strip XMP Edit History recalculates RIFX chunk & total container size accurately while preserving project data', async () => {
  const srcBuffer = buildMockAfterEffectsBuffer({ versionId: '2025', minor: 6 });
  const xmpInfo = inspectXmpHistory(srcBuffer);
  assert.equal(xmpInfo.hasHistory, true);
  assert.ok(xmpInfo.estimatedSavingsBytes > 2000);

  const patched = patchAeVersion(srcBuffer, 'MMG.aep', 'aep', '2024', {
    namingPattern: 'append-tag',
    stripXmpHistory: true,
  });
  assert.ok((patched.xmpBytesSaved ?? 0) > 2000);

  const outBuf = await patched.blob.arrayBuffer();
  const outBytes = new Uint8Array(outBuf);
  const outView = new DataView(outBuf);

  // Verify outer RIFX size equals total length - 8 and all top-level chunks walk cleanly to exact end
  assert.equal(outView.getUint32(4, false) + 8, outBytes.length);
  let off = 12;
  let sawXmpChunk = false;
  while (off + 8 <= outBytes.length) {
    const tag = String.fromCharCode(outBytes[off], outBytes[off + 1], outBytes[off + 2], outBytes[off + 3]);
    const size = outView.getUint32(off + 4, false);
    if (tag === 'XMP ') sawXmpChunk = true;
    const padded = size + (size % 2);
    assert.ok(off + 8 + padded <= outBytes.length, `Chunk ${tag} overflows RIFX container`);
    off += 8 + padded;
  }
  assert.equal(off, outBytes.length, 'RIFX chunks did not walk cleanly to EOF');
  assert.equal(sawXmpChunk, true);

  // Verify CreatorTool survived and project comps/layers/effects remain intact
  const tailText = new TextDecoder().decode(outBytes.subarray(outBytes.length - 600));
  assert.match(tailText, /<xmp:CreatorTool>Adobe After Effects 2025/);
  assert.match(tailText, /<xmpMM:History><rdf:Seq\/><\/xmpMM:History>/);

  const reInspected = inspectAfterEffectsBuffer(outBuf, 'aep');
  assert.equal(reInspected.detectedVersionId, '2024');
  assert.equal(reInspected.inspection.comps.length, 2);
  assert.equal(reInspected.inspection.totalLayers, 10);

  // Also test trailing-packet layout (appended after RIFX size + 8, matching real AE 2024/2025 .aep files)
  const baseNoXmp = new Uint8Array(srcBuffer).subarray(0, srcBuffer.byteLength - 400);
  const fakeRiffPayload = new Uint8Array(64);
  const fakeView = new DataView(fakeRiffPayload.buffer);
  fakeRiffPayload.set(new TextEncoder().encode('RIFX'), 0);
  fakeView.setUint32(4, 56, false);
  fakeRiffPayload.set(new TextEncoder().encode('Egg!'), 8);
  const trailingPacket = new TextEncoder().encode(
    '<?xpacket begin=""?><xmp:CreatorTool>Adobe After Effects 2025</xmp:CreatorTool><xmpMM:History><rdf:Seq>' +
      '<li>saved</li>'.repeat(40) +
      '</rdf:Seq></xmpMM:History><?xpacket end="w"?>'
  );
  const combined = new Uint8Array(fakeRiffPayload.length + trailingPacket.length);
  combined.set(fakeRiffPayload, 0);
  combined.set(trailingPacket, fakeRiffPayload.length);
  assert.ok(baseNoXmp.length > 0);
  const strippedTrailing = stripXmpEditHistoryFromBuffer(combined.buffer);
  assert.equal(strippedTrailing.stripped, true);
  assert.equal(new DataView(strippedTrailing.buffer).getUint32(4, false), 56);
});

test('Multi-Version Pack (.ZIP) bundles 3 version folders and README_Compatibility.txt', async () => {
  const aepBuf = buildMockAfterEffectsBuffer({ versionId: '2025', minor: 6 });
  const ffxBuf = buildMockFfxPresetBuffer({ versionId: '2025' });

  const zipBlob = await buildMultiVersionPackZip([
    { fileName: 'MMG.aep', kind: 'aep', buffer: aepBuf, detectedPlugins: ['Deep Glow', 'Sapphire'] },
    { fileName: 'CRT.ffx', kind: 'ffx', buffer: ffxBuf, detectedPlugins: ['BCC'] },
  ]);

  const zip = await JSZip.loadAsync(await zipBlob.arrayBuffer());
  const fileNames = Object.keys(zip.files);

  assert.ok(fileNames.includes('01_AE_2024_2026/MMG_AE2024.aep'));
  assert.ok(fileNames.includes('02_AE_2020_2023/MMG_AE2020.aep'));
  assert.ok(fileNames.includes('03_AE_CC2014_Legacy/MMG_CC2014.aep'));
  assert.ok(fileNames.includes('01_AE_2024_2026/CRT_AE2024.ffx'));
  assert.ok(fileNames.includes('02_AE_2020_2023/CRT_AE2020.ffx'));
  assert.ok(fileNames.includes('03_AE_CC2014_Legacy/CRT_CC2014.ffx'));
  assert.ok(fileNames.includes('README_Compatibility.txt'));

  const readme = await zip.file('README_Compatibility.txt')!.async('text');
  assert.match(readme, /ToneSync \(ToneBench Studio\)/);
  assert.match(readme, /Deep Glow/);
  assert.match(readme, /BCC/);

  const tier2024 = inspectAfterEffectsBuffer(
    await zip.file('01_AE_2024_2026/MMG_AE2024.aep')!.async('arraybuffer'),
    'aep'
  );
  const tier2020 = inspectAfterEffectsBuffer(
    await zip.file('02_AE_2020_2023/MMG_AE2020.aep')!.async('arraybuffer'),
    'aep'
  );
  const tier2014 = inspectAfterEffectsBuffer(
    await zip.file('03_AE_CC2014_Legacy/MMG_CC2014.aep')!.async('arraybuffer'),
    'aep'
  );
  assert.equal(tier2024.detectedVersionId, '2024');
  assert.equal(tier2020.detectedVersionId, '2020');
  assert.equal(tier2014.detectedVersionId, '2014');
});

test('Expressions tab extracts ES6 & Legacy expressions, transpiles ExtendScript, and formats Handoff Notes', () => {
  const srcBuffer = buildMockAfterEffectsBuffer({ versionId: '2025', minor: 6 });
  const inspected = inspectAfterEffectsBuffer(srcBuffer, 'aep');

  assert.ok(inspected.inspection.expressions.length >= 2);
  const es6Expr = inspected.inspection.expressions.find((e) => e.isEs6);
  const legacyExpr = inspected.inspection.expressions.find((e) => !e.isEs6);
  assert.ok(es6Expr);
  assert.ok(legacyExpr);
  assert.equal(es6Expr.compName, 'MMG');
  assert.equal(es6Expr.layerName, 'MMG Main Title');

  const transpiled = convertEs6ToExtendScript(es6Expr.code);
  assert.doesNotMatch(transpiled, /\bconst\b|\blet\b|=>/);
  assert.match(transpiled, /\bvar speed = 2\.4/);
  assert.match(transpiled, /function\(t\)\s*\{\s*return/);

  const notes = formatHandoffNotes({
    fileName: 'MMG.aep',
    targetVersionLabel: 'AE 2024',
    report: inspected.inspection,
  });
  assert.match(notes, /Project: MMG\.aep \(Target: AE 2024\)/);
  assert.match(notes, /1920×1080, 24 fps, 0:00:52:02/);
  assert.match(notes, /Deep Glow/);
  assert.match(notes, /Inter-Bold/);
});

test('URL deep-link ?target= parses AE and Premiere targets cleanly', () => {
  assert.equal(parseTargetQueryParam('?target=cc2014')?.versionId, '2014');
  assert.equal(parseTargetQueryParam('?target=cc2014')?.displayLabel, 'AE CC 2014');
  assert.equal(parseTargetQueryParam('?target=pr2014')?.displayLabel, 'Premiere CC 2014');
  assert.equal(parseTargetQueryParam('?target=ae2024')?.versionId, '2024');
  assert.equal(parseTargetQueryParam('?target=2020')?.versionId, '2020');
  assert.equal(parseTargetQueryParam('?target=cc2019')?.versionId, '2019');
  assert.equal(parseTargetQueryParam('?target=invalid_xyz'), null);
});

test('Real-layout MMG.aep reads svap + head(20) W0/W1, extracts assets, and patches cleanly to every AE version', async () => {
  const srcBuffer = buildMockAfterEffectsBuffer({ versionId: '2025', minor: 6 });
  const srcSnapshot = new Uint8Array(srcBuffer).slice();

  // `svap` at offset 12 (data at 20..23), `head` at offset 24 (data at 32..51)
  const srcView = new DataView(srcBuffer);
  assert.equal(srcView.getUint32(32, false), 0x00600009); // W0: formatByte=0x60, rev=9
  assert.equal(srcView.getUint32(36, false), encodeAeFileVersionWord(25, 6, { stage: 3, build: 3 }));

  const inspected = inspectAfterEffectsBuffer(srcBuffer, 'aep');
  assert.equal(inspected.detectedVersionId, '2025');
  assert.equal(inspected.detectedShortLabel, 'AE 2025');
  assert.equal(inspected.aeDebug?.containerForm, 'Egg!');
  assert.equal(inspected.aeDebug?.headTagOffset, 24);
  assert.equal(inspected.aeDebug?.svapDataOffset, 20);
  assert.equal(inspected.aeDebug?.rawBytes.length, 20);
  assert.equal(inspected.aeDebug?.detectionSource, 'head-word1+xmp');

  const { inspection } = inspected;
  assert.equal(inspection.comps.length, 2);
  assert.equal(inspection.comps[0].name, 'MMG');
  assert.equal(inspection.comps[0].width, 1920);
  assert.equal(inspection.comps[0].height, 1080);
  assert.equal(inspection.comps[0].fps, 24);
  assert.equal(formatTimecode(inspection.comps[0].duration, inspection.comps[0].fps), '0:00:52:02');
  assert.equal(inspection.comps[0].layers.length, 8);
  assert.equal(inspection.totalLayers, 10);
  assert.equal(inspection.solids.length, 2);
  assert.equal(inspection.linkedFiles.length, 3);
  assert.ok(inspection.fonts.some((f) => f.name === 'Inter-Bold'));
  assert.ok(inspection.plugins.some((p) => p.name === 'Deep Glow'));
  assert.ok(inspection.plugins.some((p) => p.name === 'Sapphire'));
  assert.ok(inspection.plugins.some((p) => p.name === 'Optical Flares'));
  assert.equal(inspection.hasModernJsExpressions, true);

  // Patch to every single AE version from CC 2014 to 2026 and verify round-trip detection + bit-for-bit body integrity
  for (const target of AE_VERSION_MAP) {
    const res = patchAeVersion(srcBuffer, 'MMG.aep', 'aep', target.id);
    const outBuffer = await res.blob.arrayBuffer();
    const outBytes = new Uint8Array(outBuffer);
    const outView = new DataView(outBuffer);

    assert.equal(
      outView.getUint32(32, false),
      encodeAeFormatWord0(target.formatByte, target.formatRev),
      `W0 mismatch for ${target.id}`
    );
    assert.equal(outView.getUint32(36, false), target.fileVersionWord, `W1 mismatch for ${target.id}`);
    assert.equal(outView.getUint32(20, false), target.fileVersionWord, `svap mismatch for ${target.id}`);

    for (let i = 0; i < outBytes.length; i++) {
      if ((i >= 20 && i <= 23) || (i >= 32 && i <= 39)) continue;
      assert.equal(outBytes[i], srcSnapshot[i], `Unexpected mutation at offset ${i} for ${target.id}`);
    }

    const reInspected = inspectAfterEffectsBuffer(outBuffer, 'aep');
    assert.equal(reInspected.detectedVersionId, target.id, `Re-detect failed for ${target.id}`);
    assert.equal(reInspected.inspection.comps.length, 2);
  }

  assert.equal(isLegacyExpressionTarget('2014'), true);
  assert.equal(isLegacyExpressionTarget('2018'), true);
  assert.equal(isLegacyExpressionTarget('2024'), false);
  const warnings = getCompatibilityWarnings('aep', '2025', '2014');
  assert.ok(warnings.some((w) => w.severity === 'warning' && w.message.includes('CC 2014')));
  assert.ok(warnings.some((w) => w.message.includes('Track Matte')));
});

test('Real FaFX .ffx preset reads head(16) W1/W2 and patches cleanly to every AE version', async () => {
  const srcBuffer = buildMockFfxPresetBuffer({ versionId: '2025' });
  const srcSnapshot = new Uint8Array(srcBuffer).slice();

  const inspected = inspectAfterEffectsBuffer(srcBuffer, 'ffx');
  assert.equal(inspected.detectedVersionId, '2025');
  assert.equal(inspected.aeDebug?.containerForm, 'FaFX');
  assert.equal(inspected.aeDebug?.headTagOffset, 12);
  assert.equal(inspected.aeDebug?.rawBytes.length, 16);
  assert.ok(inspected.detectedPlugins.includes('BCC'));
  assert.ok(inspected.detectedPlugins.includes('RSMB'));
  assert.equal(inspected.inspection.hasModernJsExpressions, true);

  for (const target of AE_VERSION_MAP) {
    const res = patchAeVersion(srcBuffer, 'Glow.ffx', 'ffx', target.id);
    const outBuffer = await res.blob.arrayBuffer();
    const outBytes = new Uint8Array(outBuffer);
    const outView = new DataView(outBuffer);

    assert.equal(outView.getUint32(20, false), 0x00000003); // FaFX W0 preserved
    assert.equal(outView.getUint32(24, false), target.formatByte); // W1 = formatByte
    assert.equal(outView.getUint32(28, false), target.formatRev); // W2 = formatRev
    assert.equal(outView.getUint32(32, false), 0x01020000); // W3 flags preserved

    for (let i = 0; i < outBytes.length; i++) {
      if (i >= 24 && i <= 31) continue;
      assert.equal(outBytes[i], srcSnapshot[i], `Unexpected FFX mutation at offset ${i}`);
    }
  }
});

test('After Effects rejects invalid magic header', () => {
  const bad = new TextEncoder().encode('NOT_A_VALID_RIFX_CONTAINER_DATA_1234567890').buffer;
  assert.throws(() => inspectAfterEffectsBuffer(bad, 'aep'), /missing "RIFX"/);
});

test('Premiere Pro Gzip .prproj inspects sequences/media/effects/fonts and patches across all versions down to CC 2014', async () => {
  const srcBuffer = await buildMockPremiereBuffer({ versionId: '2025', gzipped: true });
  const srcBytes = new Uint8Array(srcBuffer);
  assert.equal(srcBytes[0], 0x1f);
  assert.equal(srcBytes[1], 0x8b);

  const inspected = await inspectPremiereBuffer(srcBuffer);
  assert.equal(inspected.detectedVersionId, '2025');
  assert.equal(inspected.rawVersionToken, 'v43');
  assert.equal(inspected.prMeta?.wasGzipped, true);
  assert.equal(inspected.inspection.comps.length, 1);
  assert.equal(inspected.inspection.comps[0].name, 'Commercial_Master_Cut');
  assert.equal(inspected.inspection.comps[0].layers.length, 3);
  assert.equal(inspected.inspection.linkedFiles.length, 3);
  assert.equal(inspected.inspection.effects.length, 3);
  assert.equal(inspected.inspection.fonts.length, 2);
  assert.equal(inspected.inspection.solids.length, 1);
  assert.ok(inspected.detectedPlugins.includes('Magic Bullet'));
  assert.ok(inspected.detectedPlugins.includes('Twixtor'));

  for (const target of PR_VERSION_MAP) {
    const result = await patchPremiereBuffer(srcBuffer, 'Edit_2025.prproj', target.id);
    const outBuffer = await result.blob.arrayBuffer();
    const reInspected = await inspectPremiereBuffer(outBuffer);
    assert.equal(reInspected.detectedVersionId, target.id);
    assert.equal(reInspected.rawVersionToken, `v${target.xmlVersion}`);
  }
});

test('Premiere Pro plain UTF-8 XML .prproj stays uncompressed XML after patching', async () => {
  const srcBuffer = await buildMockPremiereBuffer({
    versionId: '2026',
    gzipped: false,
    plugins: ['Universe', 'Particular'],
  });

  const inspected = await inspectPremiereBuffer(srcBuffer);
  assert.equal(inspected.detectedVersionId, '2026');
  assert.equal(inspected.prMeta?.wasGzipped, false);

  const result = await patchPremiereBuffer(srcBuffer, 'Plain.prproj', '2019');
  const outText = new TextDecoder().decode(await result.blob.arrayBuffer());
  assert.ok(outText.startsWith('<?xml'));
  assert.match(outText, /Version="35"/);
});

test('Plugin scanner avoids XML <Element> tag false positives while matching real plugins', () => {
  const xmlOnly = '<PremiereData><Element id="1">normal</Element></PremiereData>';
  assert.deepEqual(scanPluginsInText(xmlOnly), []);

  const withPlugins = 'Effect: Element 3D | Twitch | uni.Ecto | Trapcode Particular';
  assert.deepEqual(scanPluginsInText(withPlugins), ['Particular', 'Element', 'Twitch', 'Universe']);
});

test('Cross-generation AE 2025 -> CC 2018 normalizes oversized post-2018 RIFX structs and preserves chunk lengths', async () => {
  const enc = new TextEncoder();
  const makeChunk = (tag: string, payload: Uint8Array) => {
    const pad = payload.length % 2;
    const out = new Uint8Array(8 + payload.length + pad);
    out.set(enc.encode(tag), 0);
    new DataView(out.buffer).setUint32(4, payload.length, false);
    out.set(payload, 8);
    return out;
  };
  const makeList = (listType: string, children: Uint8Array[]) => {
    const typeBytes = enc.encode(listType);
    const total = typeBytes.length + children.reduce((s, c) => s + c.length, 0);
    const body = new Uint8Array(total);
    body.set(typeBytes, 0);
    let off = typeBytes.length;
    for (const c of children) {
      body.set(c, off);
      off += c.length;
    }
    return makeChunk('LIST', body);
  };

  // Real AE 2025 oversized post-2018 structs:
  // head (24B > 20B), nnhd (52B > 40B), cdta (226B > 204B), ldta (184B > 164B), tdb4 (168B > 152B),
  // plus post-2018 OCIO chunk, odd-length Utf8 name (word-padding test), and opaque non-chunk LIST.
  const pf25 = encodeAeFileVersionWord(25, 0);
  const svapPayload = new Uint8Array(4);
  new DataView(svapPayload.buffer).setUint32(0, pf25, false);

  const headPayload = new Uint8Array(24);
  const headView = new DataView(headPayload.buffer);
  headView.setUint32(0, encodeAeFormatWord0(0x60, 0x0009), false);
  headView.setUint32(4, pf25, false);

  const nnhdPayload = new Uint8Array(52);
  const ocioChunk = makeChunk('OCIO', enc.encode('ACEScg_Config_v2'));
  const pcmsChunk = makeChunk('pcms', new Uint8Array([1]));
  const pcmsJsonChunk = makeChunk(
    'Utf8',
    enc.encode('{"lutInterpolationMethod":1,"ocioConfigurationFile":"ACES 1.2"}')
  );
  const exEnList = makeList('ExEn', [makeChunk('Utf8', enc.encode('javascript-1.0'))]);
  const rhedPayload = new Uint8Array(20);
  new DataView(rhedPayload.buffer).setUint32(16, 1, false);
  const roptH264 = new Uint8Array(64);
  roptH264.set(enc.encode('H264'), 0);
  const lrdrList = makeList('LRdr', [
    makeChunk('Rhed', rhedPayload),
    makeChunk('Rout', new Uint8Array(24)),
    makeList('list', [makeChunk('lhd3', new Uint8Array(52))]),
    makeList('LItm', [makeList('LOm ', [makeChunk('Ropt', roptH264)])]),
  ]);
  const lsifList = makeList('LSIf', [makeChunk('AFsi', new Uint8Array(1872))]);

  const idtaPayload = new Uint8Array(38);
  new DataView(idtaPayload.buffer).setUint16(0, 4, false);

  const cdtaPayload = new Uint8Array(226);
  const cdtaView = new DataView(cdtaPayload.buffer);
  cdtaView.setUint16(2, 100, false);
  cdtaView.setUint32(4, 2400, false);
  cdtaView.setUint32(40, 24000, false);
  cdtaView.setUint16(136, 24, false);
  cdtaView.setUint16(140, 1920, false);
  cdtaView.setUint16(142, 1080, false);
  cdtaView.setUint32(144, 1, false);
  cdtaView.setUint32(148, 1, false);

  const ldtaPayload = new Uint8Array(164);
  const ldtaView = new DataView(ldtaPayload.buffer);
  ldtaView.setUint32(12, 0, false);
  ldtaView.setUint32(20, 24000, false);
  ldtaPayload[39] = 0x01;
  ldtaPayload[144] = 0x01;

  const tdb4Payload = new Uint8Array(168);
  // Opaque binary LIST (non-printable payload bytes after listType) must survive verbatim
  const opaqueListPayload = new Uint8Array(14);
  opaqueListPayload.set(enc.encode('OpqB'), 0);
  opaqueListPayload.set([0x00, 0xff, 0x01, 0xfe, 0x02, 0xfd, 0x03, 0xfc, 0x04, 0xfb], 4);
  const opaqueListChunk = makeChunk('LIST', opaqueListPayload);

  const comp = makeList('Item', [
    makeChunk('idta', idtaPayload),
    makeChunk('Utf8', enc.encode('Main_Comp')), // 9 bytes -> odd padded
    makeChunk('cdta', cdtaPayload),
    makeList('Layr', [
      makeChunk('Utf8', enc.encode('Hero_Layer')),
      makeChunk('ldta', ldtaPayload),
      makeList('tdgp', [makeChunk('tdb4', tdb4Payload)]),
      opaqueListChunk,
    ]),
  ]);
  const fold = makeList('Fold', [comp]);
  const chunks = [
    makeChunk('svap', svapPayload),
    makeChunk('head', headPayload),
    makeChunk('nnhd', nnhdPayload),
    ocioChunk,
    pcmsChunk,
    pcmsJsonChunk,
    exEnList,
    fold,
    lsifList,
    lrdrList,
  ];
  const bodyLen = chunks.reduce((s, c) => s + c.length, 0);
  const full = new Uint8Array(12 + bodyLen);
  full.set(enc.encode('RIFX'), 0);
  new DataView(full.buffer).setUint32(4, 4 + bodyLen, false);
  full.set(enc.encode('Egg!'), 8);
  let pos = 12;
  for (const c of chunks) {
    full.set(c, pos);
    pos += c.length;
  }

  // Audit source detects 5 oversized post-2018 structs + 4 post-2018 tags/lists (OCIO, pcms, ExEn, LItm H264)
  const preAudit = auditRifxStructure(full.buffer);
  assert.equal(preAudit.integrityOk, true);
  assert.equal(preAudit.legacyOversizedChunks.length, 9);
  assert.ok(preAudit.chunkTree.length >= 12);

  // Patching to AE 2024 (>= v16) preserves modern struct sizes and post-2018 chunks untouched
  const modern = patchAeVersion(full.buffer, 'Post2018.aep', 'aep', '2024');
  assert.equal(modern.updatedDebug?.normalizedLegacyChunksCount, 0);
  assert.equal(modern.updatedDebug?.strippedPost2018ChunksCount, 0);
  assert.equal(modern.updatedDebug?.headChunkSize, 24);

  // Patching to AE CC 2018 (< v16) clamps all 5 structs (ldta 164 -> 148), strips OCIO/pcms+Utf8/ExEn/H264 LItm+list,
  // while preserving required LIST:LRdr (with Rhed item count zeroed) and LIST:LSIf containers.
  const legacy = patchAeVersion(full.buffer, 'Post2018.aep', 'aep', '2018');
  assert.equal(legacy.updatedDebug?.normalizedLegacyChunksCount, 5);
  assert.equal(legacy.updatedDebug?.strippedPost2018ChunksCount, 6);
  assert.equal(legacy.updatedDebug?.rifxIntegrityOk, true);
  assert.equal(legacy.updatedDebug?.headTagOffset, 24);
  assert.equal(legacy.updatedDebug?.headChunkSize, 20);
  assert.equal(legacy.updatedDebug?.svapTagOffset, 12);
  assert.equal(legacy.updatedDebug?.svapChunkSize, 4);
  assert.ok(legacy.updatedDebug?.rifxChunkTree?.some((c) => c.tag === 'nnhd' && c.status === 'clamped'));
  assert.ok(legacy.updatedDebug?.rifxChunkTree?.some((c) => c.tag === 'OCIO' && c.status === 'stripped'));
  assert.ok(legacy.updatedDebug?.rifxChunkTree?.some((c) => c.listType === 'LRdr' && c.status === 'ok'));
  assert.ok(legacy.updatedDebug?.rifxChunkTree?.some((c) => c.listType === 'LSIf' && c.status === 'ok'));
  assert.ok(legacy.updatedDebug?.rifxChunkTree?.some((c) => c.listType === 'LItm' && c.status === 'stripped'));

  const legacyBuf = await legacy.blob.arrayBuffer();
  const postAudit = auditRifxStructure(legacyBuf);
  assert.equal(postAudit.integrityOk, true);
  assert.equal(postAudit.legacyOversizedChunks.length, 0);
  assert.equal(new DataView(legacyBuf).getUint32(4, false) + 8, legacyBuf.byteLength);
  // Confirm ldta was clamped to 148B for CC 2018 and 144B for CC 2014
  assert.ok(postAudit.chunkTree.some((c) => c.tag === 'ldta' && c.size === 148));
  const cc2014 = patchAeVersion(full.buffer, 'Post2018.aep', 'aep', '2014');
  const cc2014Audit = auditRifxStructure(await cc2014.blob.arrayBuffer());
  assert.equal(cc2014Audit.integrityOk, true);
  assert.ok(cc2014Audit.chunkTree.some((c) => c.tag === 'ldta' && c.size === 144));

  const reInspected = inspectAfterEffectsBuffer(legacyBuf, 'aep');
  assert.equal(reInspected.detectedVersionId, '2018');
  assert.equal(reInspected.inspection.comps.length, 1);
  assert.equal(reInspected.inspection.comps[0].name, 'Main_Comp');
  assert.equal(reInspected.inspection.totalLayers, 1);

  // Also verify AETP template container form works cleanly
  const aetpCopy = full.slice();
  aetpCopy.set(enc.encode('AETP'), 8);
  const aetpPatched = patchAeVersion(aetpCopy.buffer, 'Template.aep', 'aep', '2018');
  assert.equal(aetpPatched.updatedDebug?.containerForm, 'AETP');
  assert.equal(aetpPatched.updatedDebug?.rifxIntegrityOk, true);

  // Large generation jump warnings fire for AE 2025 -> CC 2018 and suggest AE 2024 / AE 2020
  assert.equal(isLargeGenerationJump('aep', '2025', '2018'), true);
  assert.equal(isLargeGenerationJump('aep', '2025', '2024'), false);
  const jumpWarnings = getCompatibilityWarnings('aep', '2025', '2018');
  assert.ok(jumpWarnings.some((w) => w.severity === 'warning' && w.message.includes('(33 :: 5)')));
  assert.ok(jumpWarnings.some((w) => w.message.includes('AE 2024') && w.message.includes('AE 2020')));
});

test('AE 2022+ LIST:btdk CoolType/Variable Font text layers sanitize cleanly for CC 2018 and AE 2020 while preserving UTF-16BE text & font', async () => {
  const enc = new TextEncoder();
  const makeUtf16Cos = (str: string) => {
    const out = [0x28, 0xfe, 0xff]; // "(" + UTF-16BE BOM
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      const hi = (code >>> 8) & 0xff;
      const lo = code & 0xff;
      for (const b of [hi, lo]) {
        if (b === 0x28 || b === 0x29 || b === 0x5c) out.push(0x5c);
        out.push(b);
      }
    }
    out.push(0x29); // ")"
    return new Uint8Array(out);
  };
  const concat = (parts: Array<string | Uint8Array>) => {
    const bufs = parts.map((p) => (typeof p === 'string' ? enc.encode(p) : p));
    const total = bufs.reduce((s, b) => s + b.length, 0);
    const res = new Uint8Array(total);
    let o = 0;
    for (const b of bufs) {
      res.set(b, o);
      o += b.length;
    }
    return res;
  };
  const makeChunk = (tag: string, payload: Uint8Array) => {
    const pad = payload.length % 2;
    const out = new Uint8Array(8 + payload.length + pad);
    out.set(enc.encode(tag), 0);
    new DataView(out.buffer).setUint32(4, payload.length, false);
    out.set(payload, 8);
    return out;
  };
  const makeList = (listType: string, children: Uint8Array[]) => {
    const body = concat([listType, ...children]);
    return makeChunk('LIST', body);
  };

  // Authentic AE 2025 CoolType COS v13 btdk payload with Variable Font axes (/4 [...]),
  // font version (/5 (...)), DVA 7.9.0, Universal Text Engine /1 /5 [...], style keys /92..96, para keys /37..41,
  // and UTF-16BE text containing escaped parens "(TFBAGAS)"!
  const btdkCos = concat([
    ' /98 << /0 13 >> /0 << /1 << /0 [ << /0 << /99 /CoolTypeFont /0 << /0 ',
    makeUtf16Cos('BricolageGrotesque-Bold'),
    ' /2 1 /4 [ 917504 45875200 6553600 ] /5 ',
    makeUtf16Cos('Version 1.001;gftools'),
    ' >> >> >> ] >> /5 << /0 [ << /0 << /0 ',
    makeUtf16Cos('Normal RGB'),
    ' /6 << /0 0 /1 78.0 /53 << /99 /SimplePaint /0 << /0 1 /1 [ 1.0 1.0 1.0 1.0 ] >> >> /86 << /99 /SimpleCustomFeature >> /87 100.0 /88 true /92 0.0 /93 0.0 /94 0.0 /95 << /0 0.0 /1 0 >> /96 true >> >> >> ] >> /6 << /0 [ << /0 << /0 ',
    makeUtf16Cos('Normal RGB'),
    ' /5 << /0 0 /17 [ .8 1.0 1.33 ] /30 << >> /32 << >> /36 /nil /37 0 /38 false /39 0 /40 2 /41 0 >> >> >> ] >> >> /1 << /4 << /0 7 /1 9 /2 0 /3 ',
    makeUtf16Cos('DVA'),
    ' >> /0 << /1 0 /16 false /17 0 >> /5 [ << /0 0 /1 << /0 7 /1 9 /2 0 /3 ',
    makeUtf16Cos('DVA'),
    ' >> /2 (00001000) /3 (00110) >> ] /1 [ << /0 << /0 ',
    makeUtf16Cos('(TFBAGAS)\r'),
    ' /6 << /0 [ << /0 << /0 << /6 << /0 0 /1 78.0 /53 << /99 /SimplePaint /0 << /0 1 /1 [ 1.0 1.0 1.0 1.0 ] >> >> /86 << /99 /SimpleCustomFeature >> /88 true /92 0.0 /96 true >> >> >> /1 10 >> ] >> >> /1 << /4 << /0 7 /1 9 /2 0 /3 ',
    makeUtf16Cos('DVA'),
    ' >> /2 [ << /99 /G /1 [ 0.0 -64.0 357.0 26.0 ] /24 0 /25 -64.0 /26 26.0 /23 true >> ] >> >> ] >>',
  ]);
  const btdkList = makeChunk('LIST', concat(['btdk', btdkCos]));

  const pf25 = encodeAeFileVersionWord(25, 0);
  const headPayload = new Uint8Array(20);
  const hv = new DataView(headPayload.buffer);
  hv.setUint32(0, encodeAeFormatWord0(0x60, 0x0009), false);
  hv.setUint32(4, pf25, false);

  const layer = makeList('Layr', [makeList('tdgp', [makeList('btds', [btdkList])])]);
  const fold = makeList('Fold', [makeList('Item', [layer])]);
  const body = concat([makeChunk('head', headPayload), fold]);
  const full = new Uint8Array(12 + body.length);
  full.set(enc.encode('RIFX'), 0);
  new DataView(full.buffer).setUint32(4, 4 + body.length, false);
  full.set(enc.encode('Egg!'), 8);
  full.set(body, 12);

  // Audit flags AE 2022+ btdk
  const preAudit = auditRifxStructure(full.buffer);
  assert.equal(preAudit.integrityOk, true);
  assert.ok(preAudit.legacyOversizedChunks.some((c) => c.tag === 'LIST:btdk'));

  // AE 2024 keeps btdk untouched
  const modern = patchAeVersion(full.buffer, 'Text2025.aep', 'aep', '2024');
  assert.equal(modern.updatedDebug?.normalizedLegacyChunksCount, 0);
  assert.equal((await modern.blob.arrayBuffer()).byteLength, full.byteLength);

  // AE CC 2018 sanitizes btdk to ATE v9, strips variable font axes /4 & /5, /1 /5, /92..96, /37..41, /24..26
  const legacy = patchAeVersion(full.buffer, 'Text2025.aep', 'aep', '2018');
  assert.equal(legacy.updatedDebug?.normalizedLegacyChunksCount, 1);
  assert.equal(legacy.updatedDebug?.rifxIntegrityOk, true);
  assert.ok(
    legacy.updatedDebug?.rifxChunkTree?.some(
      (c) => c.listType === 'btdk' && c.status === 'clamped' && c.note?.includes('sanitized text btdk')
    )
  );

  const legacyBuf = await legacy.blob.arrayBuffer();
  const postAudit = auditRifxStructure(legacyBuf);
  assert.equal(postAudit.integrityOk, true);
  assert.equal(postAudit.legacyOversizedChunks.length, 0);
  assert.equal(new DataView(legacyBuf).getUint32(4, false) + 8, legacyBuf.byteLength);

  const latin1 = new TextDecoder('latin1').decode(new Uint8Array(legacyBuf));
  assert.ok(latin1.includes('/98 << /0 9 >>'), 'Schema should be downgraded to ATE v9');
  assert.ok(!latin1.includes('/98 << /0 13 >>'));
  assert.ok(!latin1.includes('917504'), 'Variable font axes /4 must be stripped');
  assert.ok(!latin1.includes('gftools'), 'Font version /5 must be stripped');
  assert.ok(!latin1.includes('00001000'), 'Universal Text Engine /1 /5 shaping table must be stripped');
  assert.ok(!latin1.includes('/92 0.0'), 'Post-2018 style key /92 must be stripped');
  assert.ok(!latin1.includes('/37 0'), 'Post-2018 para key /37 must be stripped');
  assert.ok(!latin1.includes('/24 0'), 'Post-2018 glyph cache key /24 must be stripped');
  assert.ok(latin1.includes('/0 4 /1 0 /2 0'), 'DVA engine version should be downgraded to 4.0.0');
  // Preserve UTF-16BE text (including escaped parens), font name, size, and fill color byte-for-byte
  assert.ok(latin1.includes('B\x00r\x00i\x00c\x00o\x00l\x00a\x00g\x00e'));
  assert.ok(latin1.includes('\\(\x00T\x00F\x00B\x00A\x00G\x00A\x00S\x00\\)'));
  assert.ok(latin1.includes('/1 78.0'));
  assert.ok(latin1.includes('[ 1.0 1.0 1.0 1.0 ]'));

  // AE 2020 (< AE 2022) also strips Variable Font axes & downgrades schema to ATE v11
  const ae2020 = patchAeVersion(full.buffer, 'Text2025.aep', 'aep', '2020');
  assert.equal(ae2020.updatedDebug?.normalizedLegacyChunksCount, 1);
  const ae2020Text = new TextDecoder('latin1').decode(new Uint8Array(await ae2020.blob.arrayBuffer()));
  assert.ok(ae2020Text.includes('/98 << /0 11 >>'));
  assert.ok(!ae2020Text.includes('917504'));
});
