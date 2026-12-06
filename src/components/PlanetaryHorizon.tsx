import { useEffect, useRef } from 'react';

interface PlanetaryHorizonProps {
  dimmed?: boolean;
}

interface PinpointStar {
  x: number;
  y: number;
  r: number;
  baseAlpha: number;
  scintAmp: number;
  scintSpeed: number;
  phase: number;
  color: string;
  depth: number;
}

interface CityLight {
  // Normalized angle offset from Earth top center (-0.28..0.28 rad) and depth below limb (px)
  angleOffset: number;
  depthRatio: number;
  r: number;
  alpha: number;
  color: string;
}

function createRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Natural blackbody stellar temperatures: cool O/B blue-white to warm K/M amber
const STAR_TEMPS = ['#DCE8FF', '#E8F0FF', '#F4F7FF', '#FFF6EA', '#FFE9CE'] as const;

function generatePinpointStars(): PinpointStar[] {
  const rand = createRng(0x4c454f31);
  const stars: PinpointStar[] = [];

  for (let i = 0; i < 220; i++) {
    // Power-law magnitude distribution: ~185-195 visible pinpoint stars above the horizon
    const mag = Math.pow(rand(), 2.15);
    const r = 0.35 + mag * 0.4; // 0.70px - 1.50px diameter astronomical dots
    const baseAlpha = 0.22 + mag * 0.54;
    const tempRoll = rand();
    const color =
      tempRoll < 0.28
        ? STAR_TEMPS[0]
        : tempRoll < 0.58
          ? STAR_TEMPS[1]
          : tempRoll < 0.8
            ? STAR_TEMPS[2]
            : tempRoll < 0.93
              ? STAR_TEMPS[3]
              : STAR_TEMPS[4];

    stars.push({
      x: rand(),
      y: rand() * 0.9,
      r,
      baseAlpha,
      scintAmp: 0.025 + mag * 0.075,
      scintSpeed: (Math.PI * 2) / (3.4 + rand() * 4.6),
      phase: rand() * Math.PI * 2,
      color,
      depth: 0.25 + mag * 0.75,
    });
  }

  return stars;
}

// Organic clusters of microscopic orbital night-side city lights along faint continental contours
function generateCityLights(): CityLight[] {
  const rand = createRng(0x49535339);
  const lights: CityLight[] = [];

  const clusters = [
    { a: -0.17, d: 0.34, count: 16, spreadA: 0.032, spreadD: 0.18 },
    { a: -0.09, d: 0.52, count: 22, spreadA: 0.028, spreadD: 0.2 },
    { a: -0.02, d: 0.28, count: 14, spreadA: 0.024, spreadD: 0.14 },
    { a: 0.06, d: 0.48, count: 24, spreadA: 0.035, spreadD: 0.22 },
    { a: 0.14, d: 0.36, count: 18, spreadA: 0.03, spreadD: 0.17 },
    { a: 0.21, d: 0.6, count: 12, spreadA: 0.025, spreadD: 0.16 },
  ];

  for (const c of clusters) {
    for (let i = 0; i < c.count; i++) {
      // Box-Muller-like central density for realistic metro core + coastal sprawl
      const gx = (rand() + rand() + rand()) / 3 - 0.5;
      const gy = (rand() + rand()) / 2 - 0.5;
      lights.push({
        angleOffset: c.a + gx * c.spreadA * 2.2,
        depthRatio: Math.max(0.08, Math.min(0.92, c.d + gy * c.spreadD * 2)),
        r: 0.32 + rand() * 0.18, // 0.64px - 1.0px microscopic specks
        alpha: 0.04 + Math.pow(rand(), 1.6) * 0.052, // 0.04 - 0.092
        color: rand() > 0.35 ? '#FFD494' : '#FDBA74',
      });
    }
  }

  return lights;
}

// Precomputed 160x160 monochrome photographic sensor grain tile (eliminates 8-bit banding)
function createGrainTile(): HTMLCanvasElement {
  const size = 160;
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const gCtx = tile.getContext('2d');
  if (!gCtx) return tile;

  const img = gCtx.createImageData(size, size);
  const rand = createRng(0x67726169);
  const data = img.data;
  for (let i = 0; i < data.length; i += 4) {
    const v = Math.floor(rand() * 255);
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 5; // ~2.0% monochrome photographic micro-grain across full frame
  }
  gCtx.putImageData(img, 0, 0);
  return tile;
}

export function PlanetaryHorizon({ dimmed = false }: PlanetaryHorizonProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dimmedRef = useRef(dimmed);
  dimmedRef.current = dimmed;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const stars = generatePinpointStars();
    const cityLights = generateCityLights();
    const grainTile = createGrainTile();
    const grainPattern = ctx.createPattern(grainTile, 'repeat');

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = reducedMotionQuery.matches;

    let targetCursorX = 0.5;
    let smoothCursorX = 0.5;
    let dimMultiplier = dimmedRef.current ? 0.65 : 1;
    let elapsed = 3.2;
    let lastTimestamp = performance.now();
    let rafId = 0;

    const onPointerMove = (e: PointerEvent) => {
      if (width <= 0) return;
      targetCursorX = Math.max(0, Math.min(1, e.clientX / width));
    };

    const drawFrame = (t: number, dt: number, animate: boolean) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 1. Deep space vacuum base
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#020305';
      ctx.fillRect(0, 0, width, height);

      // Smooth queue-readability dimming (~35% reduction when files are queued) & cursor parallax
      const targetDim = dimmedRef.current ? 0.65 : 1;
      if (animate) {
        dimMultiplier += (targetDim - dimMultiplier) * Math.min(1, dt * 4.5);
        smoothCursorX += (targetCursorX - smoothCursorX) * Math.min(1, dt * 3.0);
      } else {
        dimMultiplier = targetDim;
      }

      // Gentle cursor parallax (+/- 8px max)
      const parallaxX = animate ? (smoothCursorX - 0.5) * 16 : 0;

      // Wide Low Earth Orbit (~400km ISS) planetary geometry: gentle sweep across lower viewport
      const halfW = width * 0.5;
      const sagitta = Math.min(86, Math.max(44, width * 0.062));
      const earthR = (halfW * halfW + sagitta * sagitta) / (2 * sagitta);
      const apexY = height - Math.min(182, Math.max(96, height * 0.2));
      const earthX = halfW + parallaxX;
      const earthY = apexY + earthR;

      // Exact radial altitude h above planetary limb for any screen point (px, py)
      const altitudeAt = (px: number, py: number) => Math.hypot(px - earthX, py - earthY) - earthR;

      // 2. Realistic Astronomical Pinpoint Starfield (sub-pixel dots, zero cross sparkles)
      const starDriftStep = animate ? (0.015 * (dt * 60)) / Math.max(width, 1) : 0;
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        if (animate) {
          s.x += starDriftStep * (0.65 + s.depth * 0.55);
          if (s.x > 1.01) s.x -= 1.02;
        }

        const sx = s.x * width + parallaxX * (0.18 + s.depth * 0.22);
        const sy = s.y * height;

        // Atmospheric extinction: stars fade naturally through the dense lower limb
        const alt = altitudeAt(sx, sy);
        if (alt <= 8) continue;
        const extinction = Math.min(1, (alt - 8) / 72);

        const scint = animate
          ? Math.sin(t * s.scintSpeed + s.phase) * s.scintAmp
          : Math.sin(s.phase) * (s.scintAmp * 0.35);
        const alpha = Math.max(0.06, Math.min(0.82, s.baseAlpha + scint)) * extinction;

        ctx.globalAlpha = alpha;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 3. Physically-Based Rayleigh + Mie Atmospheric Horizon
      // Slow 16s solar-azimuth drift & subtle optical breathing
      const azimuthPhase = (t / 16) * Math.PI * 2;
      const solarOffsetRatio = Math.sin(azimuthPhase) * 0.055;
      const solarX = earthX + width * solarOffsetRatio;
      const solarDx = solarX - earthX;
      const solarRimY = earthY - Math.sqrt(Math.max(1, earthR * earthR - solarDx * solarDx));
      const solarPulse = 1 + Math.sin(azimuthPhase * 0.5 + 0.8) * 0.06;
      const lum = dimMultiplier * solarPulse;

      // Arc angular bounds covering slightly beyond left/right screen edges
      const spanAngle = Math.asin(Math.min(0.95, (halfW + 120) / earthR));
      const startAngle = -Math.PI / 2 - spanAngle;
      const endAngle = -Math.PI / 2 + spanAngle;

      // 3A. Exponential Rayleigh Scattering Profile I(h) = I_0 * exp(-h / H) (h = 0..135px)
      const atmoTop = 138;
      const rayleighGrad = ctx.createRadialGradient(
        earthX,
        earthY,
        earthR - 1,
        earthX,
        earthY,
        earthR + atmoTop
      );

      // Sample 14 stops along the exact exponential scale-height curve (zero stepped bands)
      const stops = [0, 0.008, 0.018, 0.035, 0.06, 0.095, 0.14, 0.21, 0.3, 0.42, 0.56, 0.72, 0.88, 1];
      for (const u of stops) {
        const h = u * atmoTop;
        // Two-scale-height physical model: tight lower stratosphere (H1 = 9px) + upper Rayleigh tail (H2 = 44px)
        const lower = 0.24 * Math.exp(-h / 9.2);
        const upper = 0.078 * Math.exp(-h / 44);
        const alpha = (lower + upper) * lum * (1 - u * u * 0.18);

        // Chromatic shift with altitude: silver-cyan tropopause -> sapphire stratosphere -> deep cobalt upper sky
        const mix = Math.min(1, h / 34);
        const rCol = Math.round(135 * (1 - mix) + 18 * mix);
        const gCol = Math.round(205 * (1 - mix) + 58 * mix);
        const bCol = Math.round(252 * (1 - mix) + 148 * mix);
        rayleighGrad.addColorStop(u, `rgba(${rCol}, ${gCol}, ${bCol}, ${Math.max(0, alpha).toFixed(4)})`);
      }

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.beginPath();
      ctx.arc(earthX, earthY, earthR + atmoTop, startAngle, endAngle);
      ctx.arc(earthX, earthY, earthR - 1, endAngle, startAngle, true);
      ctx.closePath();
      ctx.fillStyle = rayleighGrad;
      ctx.fill();

      // Azimuthal solar-peak atmospheric forward scatter (clipped strictly above horizon limb)
      ctx.save();
      ctx.beginPath();
      ctx.arc(earthX, earthY, earthR + atmoTop, startAngle, endAngle);
      ctx.arc(earthX, earthY, earthR, endAngle, startAngle, true);
      ctx.closePath();
      ctx.clip();

      const solarScatterRx = width * 0.44;
      const solarScatterRy = 104;
      ctx.save();
      ctx.translate(solarX, solarRimY - 2);
      ctx.scale(1, solarScatterRy / Math.max(solarScatterRx, 1));
      const solarRayleigh = ctx.createRadialGradient(0, 0, 0, 0, 0, solarScatterRx);
      solarRayleigh.addColorStop(0, `rgba(170, 222, 255, ${(0.22 * lum).toFixed(4)})`);
      solarRayleigh.addColorStop(0.28, `rgba(56, 138, 232, ${(0.14 * lum).toFixed(4)})`);
      solarRayleigh.addColorStop(0.64, `rgba(25, 70, 175, ${(0.05 * lum).toFixed(4)})`);
      solarRayleigh.addColorStop(1, 'rgba(14, 34, 78, 0)');
      ctx.fillStyle = solarRayleigh;
      ctx.beginPath();
      ctx.arc(0, 0, solarScatterRx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.restore();

      // 3B. Localized Solar-Peak Mie Scattering (subtle sunrise gold strictly in +/- 20% width, h = 0..5px)
      const mieRadius = width * 0.21;
      const mieGrad = ctx.createRadialGradient(
        solarX,
        solarRimY + 1,
        0,
        solarX,
        solarRimY + 1,
        mieRadius
      );
      mieGrad.addColorStop(0, `rgba(255, 182, 102, ${(0.32 * lum).toFixed(4)})`);
      mieGrad.addColorStop(0.42, `rgba(218, 126, 48, ${(0.14 * lum).toFixed(4)})`);
      mieGrad.addColorStop(0.75, `rgba(180, 88, 16, ${(0.05 * lum).toFixed(4)})`);
      mieGrad.addColorStop(1, 'rgba(180, 88, 16, 0)');

      ctx.strokeStyle = mieGrad;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.arc(earthX, earthY, earthR + 1.8, startAngle, endAngle);
      ctx.stroke();

      // 3C. Razor-Thin Tropopause Optical Edge (1.2px silver-cyan tapering to cool sapphire on flanks)
      const edgeGrad = ctx.createLinearGradient(0, 0, width, 0);
      const centerStop = Math.max(0.25, Math.min(0.75, solarX / Math.max(width, 1)));
      edgeGrad.addColorStop(0, `rgba(56, 130, 220, ${(0.14 * lum).toFixed(4)})`);
      edgeGrad.addColorStop(Math.max(0.05, centerStop - 0.34), `rgba(56, 130, 220, ${(0.24 * lum).toFixed(4)})`);
      edgeGrad.addColorStop(Math.max(0.08, centerStop - 0.14), `rgba(145, 206, 250, ${(0.52 * lum).toFixed(4)})`);
      edgeGrad.addColorStop(centerStop, `rgba(215, 238, 255, ${(0.72 * lum).toFixed(4)})`);
      edgeGrad.addColorStop(Math.min(0.92, centerStop + 0.14), `rgba(145, 206, 250, ${(0.52 * lum).toFixed(4)})`);
      edgeGrad.addColorStop(Math.min(0.95, centerStop + 0.34), `rgba(56, 130, 220, ${(0.24 * lum).toFixed(4)})`);
      edgeGrad.addColorStop(1, `rgba(56, 130, 220, ${(0.14 * lum).toFixed(4)})`);

      ctx.strokeStyle = edgeGrad;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(earthX, earthY, earthR + 0.4, startAngle, endAngle);
      ctx.stroke();
      ctx.restore();

      // 4. Dark Orbital Night-Side Earth Below the Limb (h < 0)
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.beginPath();
      ctx.arc(earthX, earthY, earthR, 0, Math.PI * 2);
      ctx.closePath();

      // Rapid 2px soft limb shadow attenuation into deep #020305 planetary night shadow
      const limbShadow = ctx.createRadialGradient(
        earthX,
        earthY,
        Math.max(1, earthR - 6),
        earthX,
        earthY,
        earthR
      );
      limbShadow.addColorStop(0, '#020305');
      limbShadow.addColorStop(0.68, '#020408');
      limbShadow.addColorStop(1, 'rgba(9, 18, 34, 0.96)');
      ctx.fillStyle = limbShadow;
      ctx.fill();

      // Clip inside planet night-side disc for microscopic distant orbital city light clusters
      ctx.clip();
      const rotDrift = (t * 0.015 * 60) / Math.max(earthR, 1);
      const visibleDepth = Math.max(70, height - apexY);

      for (let i = 0; i < cityLights.length; i++) {
        const cl = cityLights[i];
        // Wrap angle gently across the visible hemisphere arc
        let ang = cl.angleOffset + rotDrift;
        const wrapSpan = 0.56;
        ang = ((((ang + wrapSpan * 0.5) % wrapSpan) + wrapSpan) % wrapSpan) - wrapSpan * 0.5;

        const rLocal = earthR - 7 - cl.depthRatio * (visibleDepth * 0.92);
        const theta = -Math.PI / 2 + ang;
        const lx = earthX + Math.cos(theta) * rLocal;
        const ly = earthY + Math.sin(theta) * rLocal;

        if (lx < -4 || lx > width + 4 || ly < apexY + 4 || ly > height + 4) continue;

        // Perspective limb foreshortening fade near edges
        const edgeFade = Math.max(0, 1 - Math.abs(ang) / (spanAngle * 0.95));
        ctx.globalAlpha = cl.alpha * edgeFade * dimMultiplier;
        ctx.fillStyle = cl.color;
        ctx.beginPath();
        ctx.arc(lx, ly, cl.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.restore();

      // 5. Fine Monochrome Photographic Sensor Grain across full frame (zero seams, eliminates 8-bit banding)
      if (grainPattern) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = grainPattern;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    };

    const tick = (now: number) => {
      if (document.hidden || reducedMotion) {
        rafId = 0;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTimestamp) / 1000));
      lastTimestamp = now;
      elapsed += dt;
      drawFrame(elapsed, dt, true);
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (rafId) return;
      if (reducedMotion) {
        drawFrame(elapsed, 0, false);
        return;
      }
      if (document.hidden) return;
      lastTimestamp = performance.now();
      rafId = window.requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      if (!rafId) return;
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    };

    const onVisibilityChange = () => {
      if (document.hidden) stopLoop();
      else startLoop();
    };

    const onReducedMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      if (reducedMotion) {
        stopLoop();
        drawFrame(elapsed, 0, false);
      } else {
        startLoop();
      }
    };

    const onResize = () => {
      resize();
      if (reducedMotion) {
        drawFrame(elapsed, 0, false);
      }
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    reducedMotionQuery.addEventListener('change', onReducedMotionChange);

    drawFrame(elapsed, 0, false);
    startLoop();

    return () => {
      stopLoop();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      reducedMotionQuery.removeEventListener('change', onReducedMotionChange);
    };
  }, []);

  // Re-render static frame immediately if dimmed changes while reduced-motion is enabled
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      window.dispatchEvent(new Event('resize'));
    }
  }, [dimmed]);

  return (
    <div
      aria-hidden="true"
      data-horizon-dimmed={dimmed ? 'true' : 'false'}
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none bg-[#020305]"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
