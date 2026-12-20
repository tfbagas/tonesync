import { useEffect, useRef } from 'react';

export type HorizonMode = 'welcome' | 'dragging' | 'workspace' | 'inspector' | 'converting';

interface PlanetaryHorizonProps {
  mode?: HorizonMode;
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

interface PulseWave {
  x: number;
  y: number;
  born: number;
  maxRadius: number;
}

interface ModeProfile {
  luminance: number;
  motionScale: number;
  interactScale: number;
  dragLift: number;
  pauseWhenSettled: boolean;
}

const MODE_PROFILES: Record<HorizonMode, ModeProfile> = {
  welcome: {
    luminance: 1.0,
    motionScale: 1.0,
    interactScale: 1.0,
    dragLift: 0,
    pauseWhenSettled: false,
  },
  dragging: {
    luminance: 1.26,
    motionScale: 1.1,
    interactScale: 1.0,
    dragLift: 1.0,
    pauseWhenSettled: false,
  },
  workspace: {
    luminance: 0.82,
    motionScale: 0.55,
    interactScale: 0.85,
    dragLift: 0,
    pauseWhenSettled: false,
  },
  inspector: {
    luminance: 0.42,
    motionScale: 0.0,
    interactScale: 0.0,
    dragLift: 0,
    pauseWhenSettled: true,
  },
  converting: {
    luminance: 0.68,
    motionScale: 0.0,
    interactScale: 0.0,
    dragLift: 0,
    pauseWhenSettled: true,
  },
};

function createRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STAR_PALETTE = ['#CFE3FF', '#E5F0FF', '#F5F8FF', '#B7D4FF'] as const;

function generateStars(): PinpointStar[] {
  const rand = createRng(0x5453594e);
  const stars: PinpointStar[] = [];

  for (let i = 0; i < 175; i++) {
    const mag = Math.pow(rand(), 2.2);
    const r = 0.45 + mag * 1.05;
    const baseAlpha = 0.18 + mag * 0.58;
    const color = STAR_PALETTE[Math.floor(rand() * STAR_PALETTE.length)];

    stars.push({
      x: rand(),
      y: rand() * 0.88,
      r,
      baseAlpha,
      scintAmp: 0.03 + mag * 0.09,
      scintSpeed: (Math.PI * 2) / (3.8 + rand() * 4.8),
      phase: rand() * Math.PI * 2,
      color,
      depth: 0.2 + mag * 0.8,
    });
  }

  return stars;
}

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
    data[i + 3] = 4;
  }
  gCtx.putImageData(img, 0, 0);
  return tile;
}

export function PlanetaryHorizon({ mode, dimmed = false }: PlanetaryHorizonProps) {
  const effectiveMode: HorizonMode = mode ?? (dimmed ? 'workspace' : 'welcome');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modeRef = useRef<HorizonMode>(effectiveMode);
  const wakeRef = useRef<(() => void) | null>(null);
  modeRef.current = effectiveMode;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const stars = generateStars();
    const grainTile = createGrainTile();
    const grainPattern = ctx.createPattern(grainTile, 'repeat');
    const pulses: PulseWave[] = [];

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

    const initProfile = MODE_PROFILES[modeRef.current];
    let pointerActive = false;
    let pointerPxX = width * 0.5;
    let pointerPxY = height * 0.45;
    let smoothPxX = width * 0.5;
    let smoothPxY = height * 0.45;
    let pointerStrength = 0;
    let lumMultiplier = initProfile.luminance;
    let dragLiftVal = initProfile.dragLift;
    let elapsed = 2.4;
    let lastTimestamp = performance.now();
    let rafId = 0;

    const onPointerMove = (e: PointerEvent) => {
      if (width <= 0 || height <= 0) return;
      pointerActive = true;
      pointerPxX = Math.max(0, Math.min(width, e.clientX));
      pointerPxY = Math.max(0, Math.min(height, e.clientY));
    };

    const onPointerLeave = () => {
      pointerActive = false;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (reducedMotion || MODE_PROFILES[modeRef.current].interactScale <= 0) return;
      // Trigger a subtle orbital light ripple on pointer interaction
      pulses.push({
        x: e.clientX,
        y: e.clientY,
        born: elapsed,
        maxRadius: Math.min(460, Math.max(240, width * 0.28)),
      });
      if (pulses.length > 5) pulses.shift();
    };

    const drawFrame = (t: number, dt: number, animate: boolean) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 1. Deep Obsidian Space Backdrop
      ctx.globalCompositeOperation = 'source-over';
      const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
      skyGrad.addColorStop(0, '#040508');
      skyGrad.addColorStop(0.55, '#05070C');
      skyGrad.addColorStop(1, '#060912');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, height);

      const profile = MODE_PROFILES[modeRef.current];
      const lerpFactor = Math.min(1, dt * 6.5);
      if (animate) {
        lumMultiplier += (profile.luminance - lumMultiplier) * lerpFactor;
        dragLiftVal += (profile.dragLift - dragLiftVal) * lerpFactor;

        const targetX = pointerActive && profile.interactScale > 0 ? pointerPxX : width * 0.52;
        const targetY = pointerActive && profile.interactScale > 0 ? pointerPxY : height * 0.45;
        const followRate = Math.min(1, dt * 4.2);
        smoothPxX += (targetX - smoothPxX) * followRate;
        smoothPxY += (targetY - smoothPxY) * followRate;

        const targetStrength = pointerActive && profile.interactScale > 0 ? profile.interactScale : 0;
        pointerStrength += (targetStrength - pointerStrength) * Math.min(1, dt * 5.0);
      } else {
        lumMultiplier = profile.luminance;
        dragLiftVal = profile.dragLift;
        pointerStrength = 0;
      }

      const normX = width > 0 ? smoothPxX / width : 0.5;
      const normY = height > 0 ? smoothPxY / height : 0.5;
      const motionScale = animate ? profile.motionScale : 0;
      const interact = animate ? profile.interactScale : 0;

      // Smooth 2D Orbital Parallax (X + subtle Y horizon tilt)
      const parallaxX = interact > 0 ? (normX - 0.5) * 28 * interact : 0;
      const parallaxY = interact > 0 ? (normY - 0.5) * 14 * interact : 0;

      // Sculptural Stylized Planetary Silhouette Geometry
      const halfW = width * 0.5;
      const sagitta = Math.min(118, Math.max(56, width * 0.084));
      const earthR = (halfW * halfW + sagitta * sagitta) / (2 * sagitta);
      const apexY = height - Math.min(228, Math.max(112, height * 0.245)) + parallaxY * 0.65;
      const earthX = halfW + parallaxX * 0.6;
      const earthY = apexY + earthR;

      const altitudeAt = (px: number, py: number) => Math.hypot(px - earthX, py - earthY) - earthR;

      // Live Solar Crest: blends autonomous orbital drift with cursor X tracking along the curved limb!
      const driftAngle = (t / 20) * Math.PI * 2;
      const autoCrestRatio = 0.52 + Math.sin(driftAngle) * 0.1;
      const cursorCrestRatio = 0.18 + normX * 0.64;
      const crestRatio =
        autoCrestRatio * (1 - pointerStrength * 0.78) + cursorCrestRatio * (pointerStrength * 0.78);
      const crestX = width * crestRatio;
      const crestDx = crestX - earthX;
      const crestY = earthY - Math.sqrt(Math.max(1, earthR * earthR - crestDx * crestDx));
      const breath = 1 + Math.sin(driftAngle * 0.5 + 0.6) * 0.055 * Math.max(0.25, motionScale);
      const lum = lumMultiplier * breath;

      // 2. Live Atmospheric Depth Wash (follows solar crest & cursor subtly)
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const washR = Math.max(width, height) * 0.6;
      const upperWash = ctx.createRadialGradient(
        crestX,
        crestY - 36,
        0,
        crestX,
        crestY - 36,
        washR
      );
      upperWash.addColorStop(0, `rgba(70, 142, 255, ${(0.14 * lum).toFixed(4)})`);
      upperWash.addColorStop(0.32, `rgba(42, 86, 206, ${(0.068 * lum).toFixed(4)})`);
      upperWash.addColorStop(0.68, `rgba(24, 42, 118, ${(0.024 * lum).toFixed(4)})`);
      upperWash.addColorStop(1, 'rgba(5, 6, 8, 0)');
      ctx.fillStyle = upperWash;
      ctx.fillRect(0, 0, width, height);

      // Subtle Cursor Space Spotlight (interactive light feel across the starfield)
      if (pointerStrength > 0.01) {
        const cursorHaloR = 230;
        const cursorGrad = ctx.createRadialGradient(
          smoothPxX,
          smoothPxY,
          0,
          smoothPxX,
          smoothPxY,
          cursorHaloR
        );
        cursorGrad.addColorStop(0, `rgba(98, 168, 255, ${(0.085 * pointerStrength * lum).toFixed(4)})`);
        cursorGrad.addColorStop(0.45, `rgba(98, 168, 255, ${(0.025 * pointerStrength * lum).toFixed(4)})`);
        cursorGrad.addColorStop(1, 'rgba(98, 168, 255, 0)');
        ctx.fillStyle = cursorGrad;
        ctx.beginPath();
        ctx.arc(smoothPxX, smoothPxY, cursorHaloR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 3. Interactive Live Starfield + Magnetic Proximity Brightening & Constellation Links
      const starDriftStep =
        motionScale > 0 ? (0.014 * motionScale * (dt * 60)) / Math.max(width, 1) : 0;
      const starVis = Math.max(0.48, Math.min(1, lumMultiplier));
      const nearStars: Array<{ x: number; y: number; dist: number }> = [];
      const interactRadius = 175;

      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        if (starDriftStep > 0) {
          s.x += starDriftStep * (0.55 + s.depth * 0.65);
          if (s.x > 1.01) s.x -= 1.02;
        }

        let sx = s.x * width + parallaxX * (0.2 + s.depth * 0.55);
        let sy = s.y * height + parallaxY * (0.15 + s.depth * 0.35);

        const alt = altitudeAt(sx, sy);
        if (alt <= 12) continue;
        const extinction = Math.min(1, (alt - 12) / 84);

        let proxBoost = 0;
        if (pointerStrength > 0.01) {
          const dx = smoothPxX - sx;
          const dy = smoothPxY - sy;
          const dist = Math.hypot(dx, dy);
          if (dist < interactRadius && dist > 1) {
            const falloff = 1 - dist / interactRadius;
            const eased = falloff * falloff;
            // Subtle magnetic pull toward cursor
            sx += (dx / dist) * eased * 9 * s.depth * pointerStrength;
            sy += (dy / dist) * eased * 9 * s.depth * pointerStrength;
            proxBoost = eased * 0.55 * pointerStrength;
            if (dist < 145) {
              nearStars.push({ x: sx, y: sy, dist });
            }
          }
        }

        const scint =
          motionScale > 0
            ? Math.sin(t * s.scintSpeed + s.phase) * s.scintAmp * motionScale
            : Math.sin(s.phase) * (s.scintAmp * 0.25);
        const alpha =
          Math.max(0.05, Math.min(0.95, s.baseAlpha + scint + proxBoost)) * extinction * starVis;
        const radius = s.r * (1 + proxBoost * 0.55);

        ctx.globalAlpha = alpha;
        ctx.fillStyle = proxBoost > 0.15 ? '#D8EBFF' : s.color;
        ctx.beginPath();
        ctx.arc(sx, sy, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Whisper-thin constellation filaments connecting closest stars near cursor
      if (pointerStrength > 0.02 && nearStars.length > 0) {
        nearStars.sort((a, b) => a.dist - b.dist);
        const count = Math.min(5, nearStars.length);
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.lineWidth = 0.75;
        for (let i = 0; i < count; i++) {
          const ns = nearStars[i];
          const lineAlpha = (1 - ns.dist / 145) * 0.22 * pointerStrength * lumMultiplier;
          ctx.strokeStyle = `rgba(130, 192, 255, ${lineAlpha.toFixed(4)})`;
          ctx.beginPath();
          ctx.moveTo(smoothPxX, smoothPxY);
          ctx.lineTo(ns.x, ns.y);
          ctx.stroke();

          if (i + 1 < count) {
            const next = nearStars[i + 1];
            const pairDist = Math.hypot(ns.x - next.x, ns.y - next.y);
            if (pairDist < 120) {
              ctx.strokeStyle = `rgba(130, 192, 255, ${(lineAlpha * 0.55).toFixed(4)})`;
              ctx.beginPath();
              ctx.moveTo(ns.x, ns.y);
              ctx.lineTo(next.x, next.y);
              ctx.stroke();
            }
          }
        }
        ctx.restore();
      }

      // 4. Interactive Click Pulse Ripples
      if (pulses.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        for (let i = pulses.length - 1; i >= 0; i--) {
          const p = pulses[i];
          const age = t - p.born;
          const duration = 1.15;
          if (age < 0 || age >= duration) {
            pulses.splice(i, 1);
            continue;
          }
          const progress = age / duration;
          const eased = 1 - Math.pow(1 - progress, 3);
          const radius = 14 + eased * p.maxRadius;
          const alpha = (1 - progress) * (1 - progress) * 0.28 * lumMultiplier;
          ctx.strokeStyle = `rgba(128, 194, 255, ${alpha.toFixed(4)})`;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      const spanAngle = Math.asin(Math.min(0.96, (halfW + 150) / earthR));
      const startAngle = -Math.PI / 2 - spanAngle;
      const endAngle = -Math.PI / 2 + spanAngle;

      // 5. Stylized Planetary Eclipse Atmosphere (Clean Graphic Bands)
      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      // 5A. Wide Cobalt-to-Indigo Atmospheric Halo
      const haloHeight = 200 + dragLiftVal * 36 + pointerStrength * 14;
      const haloGrad = ctx.createRadialGradient(
        earthX,
        earthY,
        earthR - 2,
        earthX,
        earthY,
        earthR + haloHeight
      );
      haloGrad.addColorStop(0, `rgba(182, 226, 255, ${(0.44 * lum).toFixed(4)})`);
      haloGrad.addColorStop(0.055, `rgba(98, 168, 255, ${(0.36 * lum).toFixed(4)})`);
      haloGrad.addColorStop(0.16, `rgba(52, 118, 240, ${(0.19 * lum).toFixed(4)})`);
      haloGrad.addColorStop(0.36, `rgba(38, 72, 185, ${(0.088 * lum).toFixed(4)})`);
      haloGrad.addColorStop(0.66, `rgba(34, 42, 128, ${(0.032 * lum).toFixed(4)})`);
      haloGrad.addColorStop(1, 'rgba(10, 14, 34, 0)');

      ctx.beginPath();
      ctx.arc(earthX, earthY, earthR + haloHeight, startAngle, endAngle);
      ctx.arc(earthX, earthY, earthR - 2, endAngle, startAngle, true);
      ctx.closePath();
      ctx.fillStyle = haloGrad;
      ctx.fill();

      // 5B. Live Cursor-Tracked Eclipse Light Bloom (Clipped cleanly above the planet curve)
      ctx.save();
      ctx.beginPath();
      ctx.arc(earthX, earthY, earthR + haloHeight * 1.25, startAngle, endAngle);
      ctx.arc(earthX, earthY, earthR - 0.5, endAngle, startAngle, true);
      ctx.closePath();
      ctx.clip();

      const bloomRx = width * 0.4;
      const bloomRy = 140 + dragLiftVal * 28 + pointerStrength * 16;
      ctx.save();
      ctx.translate(crestX, crestY - 2);
      ctx.scale(1, bloomRy / Math.max(bloomRx, 1));
      const bloomGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, bloomRx);
      bloomGrad.addColorStop(0, `rgba(226, 244, 255, ${(0.46 * lum).toFixed(4)})`);
      bloomGrad.addColorStop(0.22, `rgba(98, 168, 255, ${(0.3 * lum).toFixed(4)})`);
      bloomGrad.addColorStop(0.52, `rgba(79, 108, 245, ${(0.11 * lum).toFixed(4)})`);
      bloomGrad.addColorStop(1, 'rgba(20, 30, 75, 0)');
      ctx.fillStyle = bloomGrad;
      ctx.beginPath();
      ctx.arc(0, 0, bloomRx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.restore();

      // 5C. Concentric Orbital Ring + Live Gliding Orbital Node
      const orbitRadius = earthR + 30;
      const clampedRatio = Math.max(0.14, Math.min(0.86, crestRatio));
      const orbitGrad = ctx.createLinearGradient(0, 0, width, 0);
      orbitGrad.addColorStop(0, 'rgba(98, 168, 255, 0)');
      orbitGrad.addColorStop(
        Math.max(0.03, clampedRatio - 0.34),
        `rgba(98, 168, 255, ${(0.045 * lum).toFixed(4)})`
      );
      orbitGrad.addColorStop(clampedRatio, `rgba(182, 228, 255, ${(0.16 * lum).toFixed(4)})`);
      orbitGrad.addColorStop(
        Math.min(0.97, clampedRatio + 0.34),
        `rgba(98, 168, 255, ${(0.045 * lum).toFixed(4)})`
      );
      orbitGrad.addColorStop(1, 'rgba(98, 168, 255, 0)');

      ctx.strokeStyle = orbitGrad;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(earthX, earthY, orbitRadius, startAngle, endAngle);
      ctx.stroke();

      // Subtle orbiting beacon dot gliding smoothly across the orbital arc
      const beaconPhase = ((t * 0.045) % 1) * 2 - 1; // -1..1
      const beaconAngle = -Math.PI / 2 + beaconPhase * spanAngle * 0.88;
      const bx = earthX + Math.cos(beaconAngle) * orbitRadius;
      const by = earthY + Math.sin(beaconAngle) * orbitRadius;
      const beaconEdgeFade = Math.max(0, 1 - Math.abs(beaconPhase));
      if (beaconEdgeFade > 0.02) {
        const bGlow = ctx.createRadialGradient(bx, by, 0, bx, by, 14);
        bGlow.addColorStop(0, `rgba(220, 242, 255, ${(0.72 * beaconEdgeFade * lum).toFixed(4)})`);
        bGlow.addColorStop(0.35, `rgba(98, 168, 255, ${(0.28 * beaconEdgeFade * lum).toFixed(4)})`);
        bGlow.addColorStop(1, 'rgba(98, 168, 255, 0)');
        ctx.fillStyle = bGlow;
        ctx.beginPath();
        ctx.arc(bx, by, 14, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(244, 248, 255, ${(0.92 * beaconEdgeFade * lum).toFixed(4)})`;
        ctx.beginPath();
        ctx.arc(bx, by, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // 5D. Crisp Luminous Crescent Rim Edge
      const rimGrad = ctx.createLinearGradient(0, 0, width, 0);
      rimGrad.addColorStop(0, `rgba(72, 128, 235, ${(0.12 * lum).toFixed(4)})`);
      rimGrad.addColorStop(
        Math.max(0.04, clampedRatio - 0.3),
        `rgba(98, 168, 255, ${(0.38 * lum).toFixed(4)})`
      );
      rimGrad.addColorStop(
        Math.max(0.07, clampedRatio - 0.13),
        `rgba(172, 218, 255, ${(0.78 * lum).toFixed(4)})`
      );
      rimGrad.addColorStop(clampedRatio, `rgba(242, 250, 255, ${(0.98 * lum).toFixed(4)})`);
      rimGrad.addColorStop(
        Math.min(0.93, clampedRatio + 0.13),
        `rgba(172, 218, 255, ${(0.78 * lum).toFixed(4)})`
      );
      rimGrad.addColorStop(
        Math.min(0.96, clampedRatio + 0.3),
        `rgba(98, 168, 255, ${(0.38 * lum).toFixed(4)})`
      );
      rimGrad.addColorStop(1, `rgba(72, 128, 235, ${(0.12 * lum).toFixed(4)})`);

      ctx.strokeStyle = rimGrad;
      ctx.lineWidth = 4.8 + dragLiftVal * 1.4;
      ctx.globalAlpha = 0.36;
      ctx.beginPath();
      ctx.arc(earthX, earthY, earthR + 1.2, startAngle, endAngle);
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.lineWidth = 1.7 + dragLiftVal * 0.35;
      ctx.beginPath();
      ctx.arc(earthX, earthY, earthR + 0.4, startAngle, endAngle);
      ctx.stroke();
      ctx.restore();

      // 6. Sculptural Dark Planet Silhouette (Clean Obsidian Disc + Subtle Inner Light Spill)
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.beginPath();
      ctx.arc(earthX, earthY, earthR, 0, Math.PI * 2);
      ctx.closePath();

      const bodyGrad = ctx.createRadialGradient(
        earthX,
        earthY,
        Math.max(1, earthR - 48),
        earthX,
        earthY,
        earthR
      );
      bodyGrad.addColorStop(0, '#040507');
      bodyGrad.addColorStop(0.72, '#05070B');
      bodyGrad.addColorStop(0.94, '#091122');
      bodyGrad.addColorStop(1, `rgba(48, 102, 192, ${(0.45 * lum).toFixed(4)})`);
      ctx.fillStyle = bodyGrad;
      ctx.fill();

      ctx.clip();
      const innerRim = ctx.createRadialGradient(
        crestX,
        crestY + 8,
        0,
        crestX,
        crestY + 8,
        width * 0.34
      );
      innerRim.addColorStop(0, `rgba(98, 168, 255, ${(0.14 * lum).toFixed(4)})`);
      innerRim.addColorStop(0.45, `rgba(40, 82, 168, ${(0.05 * lum).toFixed(4)})`);
      innerRim.addColorStop(1, 'rgba(4, 5, 7, 0)');
      ctx.fillStyle = innerRim;
      ctx.fillRect(0, apexY - 14, width, height - apexY + 28);
      ctx.restore();

      // 7. Micro-Grain Anti-Banding Pass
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

      const profile = MODE_PROFILES[modeRef.current];

      if (modeRef.current === 'converting') {
        lumMultiplier = profile.luminance;
        dragLiftVal = 0;
        drawFrame(elapsed, 0, false);
        rafId = 0;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTimestamp) / 1000));
      lastTimestamp = now;
      elapsed += dt * Math.max(0.25, profile.motionScale);
      drawFrame(elapsed, dt, true);

      if (
        profile.pauseWhenSettled &&
        Math.abs(lumMultiplier - profile.luminance) < 0.008 &&
        Math.abs(dragLiftVal - profile.dragLift) < 0.008
      ) {
        lumMultiplier = profile.luminance;
        dragLiftVal = profile.dragLift;
        drawFrame(elapsed, 0, false);
        rafId = 0;
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (reducedMotion) {
        drawFrame(elapsed, 0, false);
        return;
      }
      if (document.hidden) return;
      if (modeRef.current === 'converting') {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        drawFrame(elapsed, 0, false);
        return;
      }
      if (rafId) return;
      lastTimestamp = performance.now();
      rafId = window.requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      if (!rafId) return;
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    };

    wakeRef.current = () => {
      startLoop();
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
      if (reducedMotion || rafId === 0) {
        drawFrame(elapsed, 0, false);
      }
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    document.addEventListener('mouseleave', onPointerLeave);
    document.addEventListener('visibilitychange', onVisibilityChange);
    reducedMotionQuery.addEventListener('change', onReducedMotionChange);

    drawFrame(elapsed, 0, false);
    startLoop();

    return () => {
      wakeRef.current = null;
      stopLoop();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('mouseleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      reducedMotionQuery.removeEventListener('change', onReducedMotionChange);
    };
  }, []);

  useEffect(() => {
    wakeRef.current?.();
  }, [effectiveMode]);

  return (
    <div
      aria-hidden="true"
      data-horizon-mode={effectiveMode}
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none bg-[#050608]"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
