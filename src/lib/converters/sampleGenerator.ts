import {
  type AdobeVersionId,
  encodeAeFileVersionWord,
  encodeAeFormatWord0,
  getAeVersionById,
  getPrVersionById,
} from './versionMaps.ts';

const ENCODER = new TextEncoder();

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function makeChunk(tag: string, payload: Uint8Array): Uint8Array {
  const pad = payload.length % 2;
  const out = new Uint8Array(8 + payload.length + pad);
  const view = new DataView(out.buffer);
  for (let i = 0; i < 4; i++) out[i] = tag.charCodeAt(i) & 0xff;
  view.setUint32(4, payload.length, false);
  out.set(payload, 8);
  return out;
}

function makeList(listType: string, children: Uint8Array[]): Uint8Array {
  const typeBytes = new Uint8Array(4);
  for (let i = 0; i < 4; i++) typeBytes[i] = listType.charCodeAt(i) & 0xff;
  return makeChunk('LIST', concatBytes([typeBytes, ...children]));
}

function makeUtf8Chunk(tag: 'Utf8' | 'utf8' | 'tdmn' | 'tdsn' | 'fnam' | 'alas', text: string): Uint8Array {
  return makeChunk(tag, ENCODER.encode(text));
}

function makeIdta(itemType: number, itemId: number): Uint8Array {
  const buf = new Uint8Array(38);
  const view = new DataView(buf.buffer);
  view.setUint16(0, itemType, false);
  view.setUint32(16, itemId, false);
  return makeChunk('idta', buf);
}

function makeCdta(options: {
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  pixelAspectNum?: number;
  pixelAspectDen?: number;
}): Uint8Array {
  const timeScale = 2400;
  const frameDuration = Math.round(timeScale / options.fps);
  const durationTicks = Math.round(options.durationSec * timeScale);
  const intFps = Math.floor(options.fps);
  const fracFps = Math.round((options.fps - intFps) * 65536);

  const buf = new Uint8Array(160);
  const view = new DataView(buf.buffer);
  view.setUint16(2, frameDuration, false);
  view.setUint32(4, timeScale, false);
  view.setUint32(40, durationTicks, false);
  view.setUint16(136, intFps, false);
  view.setUint16(138, fracFps, false);
  view.setUint16(140, options.width, false);
  view.setUint16(142, options.height, false);
  view.setUint32(144, options.pixelAspectNum ?? 1, false);
  view.setUint32(148, options.pixelAspectDen ?? 1, false);
  return makeChunk('cdta', buf);
}

function makeLdta(options: {
  inSec: number;
  outSec: number;
  layerTypeCode?: number;
  flags?: number;
  sourceId?: number;
}): Uint8Array {
  const timeScale = 2400;
  const buf = new Uint8Array(140);
  const view = new DataView(buf.buffer);
  view.setUint32(12, Math.round(options.inSec * timeScale), false);
  view.setUint32(20, Math.round(options.outSec * timeScale), false);
  buf[39] = options.flags ?? 0x01;
  view.setUint32(56, options.sourceId ?? 0, false);
  buf[131] = options.layerTypeCode ?? 0;
  return makeChunk('ldta', buf);
}

function makeEffectParade(
  effects: Array<{ matchName: string; displayName: string }>,
  expression?: string
): Uint8Array {
  const children: Uint8Array[] = [makeUtf8Chunk('tdmn', 'ADBE Effect Parade')];
  for (const fx of effects) {
    children.push(makeUtf8Chunk('tdmn', fx.matchName));
    children.push(makeUtf8Chunk('tdsn', fx.displayName));
  }
  if (expression) {
    children.push(makeList('tdbs', [makeUtf8Chunk('utf8', expression)]));
  }
  return makeList('tdgp', children);
}

function makeBtdkFontChunk(fonts: string[]): Uint8Array {
  const cosBody = `/FontSet [ ${fonts.map((f) => `<< /Name (${f}) >>`).join(' ')} ]`;
  return makeChunk('btdk', ENCODER.encode(cosBody));
}

function makeSolidOpti(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(24);
  const view = new DataView(buf.buffer);
  'Soli'.split('').forEach((c, i) => {
    buf[i] = c.charCodeAt(0);
  });
  view.setUint32(6, width, false);
  view.setUint32(10, height, false);
  return makeChunk('opti', buf);
}

function wrapRifxContainer(
  versionId: AdobeVersionId,
  minorOverride: number | undefined,
  bodyChunks: Uint8Array[]
): ArrayBuffer {
  const spec = getAeVersionById(versionId);
  const minor = minorOverride ?? spec.minor;
  const pfWord = encodeAeFileVersionWord(spec.major, minor, { bugfix: 0, stage: 3, build: 3 });

  // Match genuine Adobe .aep RIFX layout: optional `svap(4)` at offset 12 + `head(20)` at offset 24
  const svapBuf = new Uint8Array(4);
  new DataView(svapBuf.buffer).setUint32(0, pfWord, false);
  const svapChunk = makeChunk('svap', svapBuf);

  const headData = new Uint8Array(20);
  const headView = new DataView(headData.buffer);
  // W0 [0..3]: (formatByte << 16) | formatRev (e.g. 0x00600009 for AE 2025.6)
  headView.setUint32(0, encodeAeFormatWord0(spec.formatByte, versionId === '2025' ? 9 : spec.formatRev), false);
  // W1 [4..7]: 32-bit PF_VERSION fileVersion word
  headView.setUint32(4, pfWord, false);
  // W2..W4 [8..19]: build/project flags preserved intact
  headView.setUint32(8, 0x80000000, false);
  headView.setUint32(12, 0x0000014e, false);
  headView.setUint32(16, 0x000025af, false);

  const headChunk = makeChunk('head', headData);
  const historyItems = Array.from({ length: 18 }, (_, idx) =>
    `<rdf:li rdf:parseType="Resource"><stEvt:action>saved</stEvt:action><stEvt:instanceID>xmp.iid:00000000-0000-0000-0000-0000000000${String(idx + 1).padStart(2, '0')}</stEvt:instanceID><stEvt:when>2025-11-${String((idx % 28) + 1).padStart(2, '0')}T10:15:00+07:00</stEvt:when><stEvt:softwareAgent>Adobe After Effects ${spec.shortLabel.replace(/^AE\s+/, '')} (Windows)</stEvt:softwareAgent></rdf:li>`
  ).join('');
  const xmpXml = [
    '<x:xmpmeta xmlns:x="adobe:ns:meta/">',
    `  <xmp:CreatorTool>Adobe After Effects ${spec.shortLabel.replace(/^AE\s+/, '')} (Windows)</xmp:CreatorTool>`,
    `  <stEvt:softwareAgent>Adobe After Effects ${spec.shortLabel.replace(/^AE\s+/, '')} (Windows)</stEvt:softwareAgent>`,
    `  <xmpMM:History><rdf:Seq>${historyItems}</rdf:Seq></xmpMM:History>`,
    '</x:xmpmeta>',
  ].join('\n');
  const xmpChunk = makeChunk('XMP ', ENCODER.encode(xmpXml));

  const payload = concatBytes([svapChunk, headChunk, ...bodyChunks, xmpChunk]);

  const totalSize = 12 + payload.length;
  const buffer = new ArrayBuffer(totalSize);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  'RIFX'.split('').forEach((c, i) => {
    bytes[i] = c.charCodeAt(0);
  });
  view.setUint32(4, totalSize - 8, false);
  'Egg!'.split('').forEach((c, i) => {
    bytes[8 + i] = c.charCodeAt(0);
  });
  bytes.set(payload, 12);

  return buffer;
}

/**
 * Builds a realistic synthetic RIFX `.aep` project containing comps, layers, solids,
 * linked media paths, built-in & third-party effects, fonts, and ES6 expressions.
 */
export function buildMockAfterEffectsBuffer(options: {
  versionId?: AdobeVersionId;
  minor?: number;
  richProject?: boolean;
  plugins?: string[];
} = {}): ArrayBuffer {
  const versionId = options.versionId ?? '2025';
  const minor = options.minor ?? (versionId === '2025' ? 1 : undefined);

  if (options.richProject === false) {
    const pluginList = options.plugins ?? ['Sapphire', 'Deep Glow'];
    const tdgp = makeEffectParade(
      pluginList.map((p) => ({ matchName: p, displayName: p }))
    );
    return wrapRifxContainer(versionId, minor, [tdgp]);
  }

  // Linked footage & audio items
  const videoItem1 = makeList('Item', [
    makeIdta(7, 101),
    makeUtf8Chunk('Utf8', 'Hero_Studio_Shot_A01.mov'),
    makeList('Pin ', [
      makeList('Als2', [
        makeUtf8Chunk('alas', '{"fullpath":"D:\\\\Projects\\\\MMG\\\\Footage\\\\Hero_Studio_Shot_A01.mov"}'),
      ]),
    ]),
  ]);

  const videoItem2 = makeList('Item', [
    makeIdta(7, 102),
    makeUtf8Chunk('Utf8', 'B_Roll_Neon_City.mp4'),
    makeList('Pin ', [
      makeList('Als2', [
        makeUtf8Chunk('alas', '{"fullpath":"D:\\\\Projects\\\\MMG\\\\Footage\\\\B_Roll_Neon_City.mp4"}'),
      ]),
    ]),
  ]);

  const audioItem = makeList('Item', [
    makeIdta(7, 103),
    makeUtf8Chunk('Utf8', 'MMG_Master_Mix_48k.wav'),
    makeList('Pin ', [
      makeList('Als2', [
        makeUtf8Chunk('alas', '{"fullpath":"D:\\\\Projects\\\\MMG\\\\Audio\\\\MMG_Master_Mix_48k.wav"}'),
      ]),
    ]),
  ]);

  // Solids
  const solidBg = makeList('Item', [
    makeIdta(7, 201),
    makeUtf8Chunk('Utf8', 'Dark Matte Solid 1'),
    makeList('Pin ', [makeSolidOpti(1920, 1080)]),
  ]);

  const solidFlare = makeList('Item', [
    makeIdta(7, 202),
    makeUtf8Chunk('Utf8', 'Optical Flares Solid'),
    makeList('Pin ', [makeSolidOpti(1920, 1080)]),
  ]);

  // Main Comp: MMG (1920x1080, 24.00 fps, 0:00:52:02 = 52.0833s)
  const mmgDuration = 52 + 2 / 24;
  const mmgComp = makeList('Item', [
    makeIdta(4, 301),
    makeUtf8Chunk('Utf8', 'MMG'),
    makeCdta({ width: 1920, height: 1080, fps: 24, durationSec: mmgDuration }),
    makeList('Layr', [
      makeUtf8Chunk('Utf8', 'MMG Main Title'),
      makeLdta({ inSec: 1.5, outSec: 18.0, layerTypeCode: 3 }),
      makeBtdkFontChunk(['Inter-Bold', 'SpaceGrotesk-Medium']),
      makeEffectParade(
        [
          { matchName: 'PB Deep Glow', displayName: 'Deep Glow' },
          { matchName: 'ADBE Drop Shadow', displayName: 'Drop Shadow' },
        ],
        'const speed = 2.4;\nconst easeOut = (t) => 1 - Math.pow(1 - t, 3);\nvalue + [0, easeOut(time / speed) * 20];'
      ),
    ]),
    makeList('Layr', [
      makeUtf8Chunk('Utf8', 'Timecode Subhead'),
      makeLdta({ inSec: 4.0, outSec: 26.0, layerTypeCode: 3 }),
      makeBtdkFontChunk(['JetBrainsMono-Regular']),
      makeEffectParade([{ matchName: 'ADBE Glo2', displayName: 'Glow' }], 'wiggle(2, 15);'),
    ]),
    makeList('Layr', [
      makeUtf8Chunk('Utf8', 'Master Grade Adjustment'),
      makeLdta({ inSec: 0, outSec: mmgDuration, flags: 0x09 }),
      makeEffectParade([
        { matchName: 'ADBE Lumetri', displayName: 'Lumetri Color' },
        { matchName: 'S_Glow', displayName: 'S_Glow' },
        { matchName: 'ADBE Gaussian Blur 2', displayName: 'Gaussian Blur' },
      ]),
    ]),
    makeList('Layr', [
      makeUtf8Chunk('Utf8', 'Optical Flares Solid'),
      makeLdta({ inSec: 8.0, outSec: 40.0, sourceId: 202 }),
      makeEffectParade([
        { matchName: 'VIDEOCOPILOT OpticalFlares', displayName: 'Optical Flares' },
      ]),
    ]),
    makeList('Layr', [
      makeUtf8Chunk('Utf8', 'Hero_Studio_Shot_A01.mov'),
      makeLdta({ inSec: 0, outSec: 34.5, sourceId: 101 }),
      makeEffectParade([{ matchName: 'ADBE CurvesCustom', displayName: 'Curves' }]),
    ]),
    makeList('Layr', [
      makeUtf8Chunk('Utf8', 'B_Roll_Neon_City.mp4'),
      makeLdta({ inSec: 22.0, outSec: mmgDuration, sourceId: 102 }),
    ]),
    makeList('Layr', [
      makeUtf8Chunk('Utf8', 'Dark Matte Solid 1'),
      makeLdta({ inSec: 0, outSec: mmgDuration, sourceId: 201 }),
    ]),
    makeList('Layr', [
      makeUtf8Chunk('Utf8', 'MMG_Master_Mix_48k.wav'),
      makeLdta({ inSec: 0, outSec: mmgDuration, flags: 0x02, sourceId: 103 }),
    ]),
  ]);

  // Secondary Comp: Intro_Precomp
  const precomp = makeList('Item', [
    makeIdta(4, 302),
    makeUtf8Chunk('Utf8', 'Intro_Precomp'),
    makeCdta({ width: 1920, height: 1080, fps: 24, durationSec: 12 }),
    makeList('Layr', [
      makeUtf8Chunk('Utf8', 'Logo Reveal Text'),
      makeLdta({ inSec: 0.5, outSec: 11.5, layerTypeCode: 3 }),
      makeBtdkFontChunk(['Inter-Bold']),
      makeEffectParade([{ matchName: 'PB Deep Glow', displayName: 'Deep Glow' }]),
    ]),
    makeList('Layr', [
      makeUtf8Chunk('Utf8', 'Dark Matte Solid 1'),
      makeLdta({ inSec: 0, outSec: 12.0, sourceId: 201 }),
    ]),
  ]);

  const rootFolder = makeList('Fold', [
    videoItem1,
    videoItem2,
    audioItem,
    solidBg,
    solidFlare,
    mmgComp,
    precomp,
  ]);

  return wrapRifxContainer(versionId, minor, [rootFolder]);
}

/**
 * Builds a realistic synthetic `.ffx` preset containing effect match names + ES6 expression.
 */
export function buildMockFfxPresetBuffer(options: {
  versionId?: AdobeVersionId;
} = {}): ArrayBuffer {
  const versionId = options.versionId ?? '2025';
  const spec = getAeVersionById(versionId);
  const presetStack = makeEffectParade(
    [
      { matchName: 'BCC Fast Film Glow', displayName: 'BCC Fast Film Glow' },
      { matchName: 'RE:Vision RSMB', displayName: 'RSMB' },
      { matchName: 'ADBE Gaussian Blur 2', displayName: 'Gaussian Blur' },
    ],
    'let decay = 0.85;\nconst wobble = (x) => Math.sin(x) * decay;'
  );

  // Genuine `FaFX` 16-byte `head` chunk layout: [W0=3, W1=formatByte, W2=formatRev, W3=flags]
  const headData = new Uint8Array(16);
  const headView = new DataView(headData.buffer);
  headView.setUint32(0, 0x00000003, false);
  headView.setUint32(4, spec.formatByte, false);
  headView.setUint32(8, spec.formatRev, false);
  headView.setUint32(12, 0x01020000, false);

  const headChunk = makeChunk('head', headData);
  const xmpChunk = makeChunk(
    'xmp ',
    ENCODER.encode(
      `<xmp:CreatorTool>Adobe After Effects ${spec.shortLabel.replace(/^AE\s+/, '')} (Windows)</xmp:CreatorTool>`
    )
  );
  const payload = concatBytes([headChunk, presetStack, xmpChunk]);

  const totalSize = 12 + payload.length;
  const buffer = new ArrayBuffer(totalSize);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  'RIFX'.split('').forEach((c, i) => {
    bytes[i] = c.charCodeAt(0);
  });
  view.setUint32(4, totalSize - 8, false);
  'FaFX'.split('').forEach((c, i) => {
    bytes[8 + i] = c.charCodeAt(0);
  });
  bytes.set(payload, 12);

  return buffer;
}

/**
 * Builds a realistic synthetic Gzip-compressed (or plain XML) Premiere Pro `.prproj` file.
 */
export async function buildMockPremiereBuffer(options: {
  versionId?: AdobeVersionId;
  gzipped?: boolean;
  plugins?: string[];
} = {}): Promise<ArrayBuffer> {
  const versionId = options.versionId ?? '2025';
  const gzipped = options.gzipped ?? true;
  const spec = getPrVersionById(versionId);
  const extraPlugins = options.plugins ?? ['Magic Bullet', 'Twixtor'];

  const xml = [
    '<?xml version="1.0" encoding="UTF-8" ?>',
    '<PremiereData Version="3">',
    '  <Project ObjectRef="1"/>',
    `  <Project ObjectID="1" ClassID="62ad66dd-0dcd-42da-a660-6d8fbde94876" Version="${spec.xmlVersion}">`,
    '    <Node Version="1">',
    '      <Properties Version="1">',
    `        <EffectList>${extraPlugins.join(' | ')}</EffectList>`,
    '      </Properties>',
    '    </Node>',
    '  </Project>',
    '  <Sequence ObjectID="10" Version="1">',
    '    <Name>Commercial_Master_Cut</Name>',
    '    <FrameRect>0,0,1920,1080</FrameRect>',
    '    <Timebase>10584000000</Timebase>',
    '    <Duration>11430720000000</Duration>',
    '    <VideoClipTrackItem ObjectID="20">',
    '      <Name>A001_C014_Studio_Hero.mov</Name>',
    '      <Start>0</Start>',
    '      <End>6350400000000</End>',
    '    </VideoClipTrackItem>',
    '    <VideoClipTrackItem ObjectID="21">',
    '      <Name>B002_C008_Product_Macro.mp4</Name>',
    '      <Start>5080320000000</Start>',
    '      <End>11430720000000</End>',
    '    </VideoClipTrackItem>',
    '    <AudioClipTrackItem ObjectID="22">',
    '      <Name>Commercial_VO_Master.wav</Name>',
    '      <Start>0</Start>',
    '      <End>11430720000000</End>',
    '    </AudioClipTrackItem>',
    '  </Sequence>',
    '  <Media ObjectID="30">',
    '    <ActualMediaFilePath>D:\\Projects\\Commercial\\Footage\\A001_C014_Studio_Hero.mov</ActualMediaFilePath>',
    '  </Media>',
    '  <Media ObjectID="31">',
    '    <ActualMediaFilePath>D:\\Projects\\Commercial\\Footage\\B002_C008_Product_Macro.mp4</ActualMediaFilePath>',
    '  </Media>',
    '  <Media ObjectID="32">',
    '    <ActualMediaFilePath>D:\\Projects\\Commercial\\Audio\\Commercial_VO_Master.wav</ActualMediaFilePath>',
    '  </Media>',
    '  <VideoFilterComponent ObjectID="40">',
    '    <DisplayName>Lumetri Color</DisplayName>',
    '    <MatchName>AE.ADBE Lumetri</MatchName>',
    '  </VideoFilterComponent>',
    '  <VideoFilterComponent ObjectID="41">',
    '    <DisplayName>Magic Bullet Looks</DisplayName>',
    '    <MatchName>RG Magic Bullet Looks</MatchName>',
    '  </VideoFilterComponent>',
    '  <VideoFilterComponent ObjectID="42">',
    '    <DisplayName>Twixtor Pro</DisplayName>',
    '    <MatchName>RE:Vision Twixtor</MatchName>',
    '  </VideoFilterComponent>',
    '  <GraphicMetadata>',
    '    <FontName>Inter-Bold</FontName>',
    '    <FontName>Roboto-Medium</FontName>',
    '    <Name>Black Color Matte</Name>',
    '  </GraphicMetadata>',
    '</PremiereData>',
  ].join('\n');

  if (!gzipped) {
    return ENCODER.encode(xml).buffer;
  }

  const stream = new Blob([xml], { type: 'application/xml' })
    .stream()
    .pipeThrough(new CompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

export async function createSampleTestFiles(): Promise<File[]> {
  const aepBuffer = buildMockAfterEffectsBuffer({ versionId: '2025', minor: 6 });
  const ffxBuffer = buildMockFfxPresetBuffer({ versionId: '2025' });
  const prBuffer = await buildMockPremiereBuffer({ versionId: '2025', gzipped: true });

  return [
    new File([aepBuffer], 'MMG.aep', { type: 'application/octet-stream' }),
    new File([ffxBuffer], 'CRT_Halation_Preset_2025.ffx', { type: 'application/octet-stream' }),
    new File([prBuffer], 'Commercial_Master_2025.prproj', { type: 'application/octet-stream' }),
  ];
}
