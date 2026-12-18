import React, { useEffect, useRef } from 'react';
import {
  computeCandleShadowState,
  computeLowHealthSeverity,
  computeRadialDarkness,
} from '../game/engine/screenEffects';
import type { FloorId } from '../game/core/types';

interface ScreenEffectsOverlayProps {
  floor: FloorId;
  powerRestored: boolean;
  hasLitFlashlight: boolean;
  isHiding: boolean;
  keeperAlertness: number;
  attemptsRemaining: number;
  maxAttempts: number;
  damageFlash: number;
  jumpscareIntensity: number;
}

function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates gritty, organic, dried-to-fresh crimson blood splatters, arterial mist spray,
 * smears, and irregular gravity drips strictly around the outer screen perimeter (center clear).
 */
function paintRealisticBloodLayer(canvas: HTMLCanvasElement): void {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, w, h);

  const rand = createRng(19870413);

  const drawOrganicBlotch = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    spokes: number,
    darkAlpha: number,
    freshHighlight: boolean
  ) => {
    // 1. Dried coagulated outer stain
    ctx.save();
    ctx.beginPath();
    const steps = 36;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const lobe =
        1 +
        Math.sin(a * 3 + rand() * 0.4) * 0.24 +
        Math.sin(a * 7 + cy * 0.05) * 0.16 +
        (rand() - 0.5) * 0.34;
      const px = cx + Math.cos(a) * rx * lobe;
      const py = cy + Math.sin(a) * ry * lobe;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    const grad = ctx.createRadialGradient(cx, cy, Math.min(rx, ry) * 0.1, cx, cy, Math.max(rx, ry) * 1.45);
    grad.addColorStop(0, `rgba(116, 10, 14, ${Math.min(1, darkAlpha * 0.96).toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(72, 5, 8, ${(darkAlpha * 0.88).toFixed(3)})`);
    grad.addColorStop(0.88, `rgba(38, 2, 4, ${(darkAlpha * 0.72).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(26, 2, 3, 0)');
    ctx.fillStyle = grad;
    ctx.fill();

    // 2. Jagged radial arterial streaks flying inward/outward
    for (let s = 0; s < spokes; s++) {
      const ang = rand() * Math.PI * 2;
      const len = (rx + ry) * 0.5 * (0.55 + rand() * 1.45);
      const startW = 2 + rand() * 9;
      ctx.beginPath();
      const perp = ang + Math.PI * 0.5;
      ctx.moveTo(cx + Math.cos(perp) * startW, cy + Math.sin(perp) * startW);
      ctx.quadraticCurveTo(
        cx + Math.cos(ang) * len * 0.55 + (rand() - 0.5) * 12,
        cy + Math.sin(ang) * len * 0.55 + (rand() - 0.5) * 12,
        cx + Math.cos(ang) * len,
        cy + Math.sin(ang) * len
      );
      ctx.quadraticCurveTo(
        cx + Math.cos(ang) * len * 0.52 - (rand() - 0.5) * 10,
        cy + Math.sin(ang) * len * 0.52 - (rand() - 0.5) * 10,
        cx - Math.cos(perp) * startW,
        cy - Math.sin(perp) * startW
      );
      ctx.closePath();
      ctx.fillStyle = `rgba(${Math.floor(58 + rand() * 52)}, ${Math.floor(4 + rand() * 5)}, ${Math.floor(
        6 + rand() * 6
      )}, ${(darkAlpha * (0.45 + rand() * 0.45)).toFixed(3)})`;
      ctx.fill();
    }

    // 3. Subtle glossy fresh crimson fleck inside main pool
    if (freshHighlight) {
      ctx.fillStyle = `rgba(158, 16, 20, ${(darkAlpha * 0.34).toFixed(3)})`;
      for (let hIdx = 0; hIdx < 4; hIdx++) {
        ctx.beginPath();
        ctx.ellipse(
          cx + (rand() - 0.5) * rx * 0.85,
          cy + (rand() - 0.5) * ry * 0.85,
          4 + rand() * 14,
          3 + rand() * 9,
          rand() * Math.PI,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }
    ctx.restore();
  };

  const drawDrip = (x: number, yStart: number, length: number, width: number, alpha: number) => {
    ctx.save();
    // Slight organic wobble as gravity pulls blood down glass/lens
    const midY = yStart + length * 0.52;
    const endY = yStart + length;
    const drift1 = (rand() - 0.5) * 4;
    const drift2 = (rand() - 0.5) * 5;
    const grad = ctx.createLinearGradient(x, yStart, x, endY + 8);
    grad.addColorStop(0, `rgba(68, 5, 8, ${alpha.toFixed(3)})`);
    grad.addColorStop(0.68, `rgba(118, 10, 14, ${(alpha * 0.9).toFixed(3)})`);
    grad.addColorStop(1, `rgba(52, 3, 5, ${(alpha * 0.95).toFixed(3)})`);
    ctx.strokeStyle = grad;
    ctx.lineCap = 'round';
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x, yStart);
    ctx.bezierCurveTo(x + drift1, midY - length * 0.14, x + drift2, midY + length * 0.16, x + drift2 * 0.4, endY);
    ctx.stroke();

    // Heavy bulbous bead hanging at drip tip
    ctx.fillStyle = `rgba(98, 7, 10, ${(alpha * 0.95).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(x + drift2 * 0.4, endY + width * 0.35, width * 0.95, width * 1.38, 0, 0, Math.PI * 2);
    ctx.fill();
    // Tiny wet specular pinpoint on tip
    ctx.fillStyle = `rgba(195, 42, 46, ${(alpha * 0.38).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x + drift2 * 0.4 - width * 0.25, endY + width * 0.15, Math.max(0.8, width * 0.26), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const drawSprayMist = (ox: number, oy: number, dirX: number, dirY: number, count: number, spread: number) => {
    for (let i = 0; i < count; i++) {
      const dist = Math.pow(rand(), 1.35) * spread;
      const scatter = (rand() - 0.5) * spread * 0.65;
      const px = ox + dirX * dist - dirY * scatter;
      const py = oy + dirY * dist + dirX * scatter;
      // Keep strict clear ellipse over central 56% sightline
      const nx = (px - w * 0.5) / (w * 0.31);
      const ny = (py - h * 0.48) / (h * 0.34);
      if (nx * nx + ny * ny < 1.0) continue;

      const r = 0.7 + Math.pow(rand(), 2.6) * 6.8;
      const stretch = r > 2.2 ? 1.1 + rand() * 0.9 : 1;
      const red = Math.floor(62 + rand() * 88);
      const alpha = 0.25 + rand() * 0.68;
      ctx.fillStyle = `rgba(${red}, ${Math.floor(4 + rand() * 7)}, ${Math.floor(6 + rand() * 8)}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(px, py, r * stretch, r, Math.atan2(dirY, dirX) + (rand() - 0.5) * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  // Top-left impact smear & hanging drips
  drawOrganicBlotch(44, 34, 148, 92, 18, 0.92, true);
  drawOrganicBlotch(178, 20, 74, 48, 12, 0.78, false);
  drawOrganicBlotch(24, 152, 58, 72, 10, 0.72, false);
  drawSprayMist(40, 28, 0.85, 0.52, 165, 310);
  drawDrip(74, 62, 118, 3.8, 0.88);
  drawDrip(112, 52, 174, 2.6, 0.82);
  drawDrip(164, 32, 86, 2.2, 0.76);
  drawDrip(228, 14, 68, 1.8, 0.68);
  drawDrip(36, 178, 96, 3.2, 0.74);

  // Top-right violent angled burst & vertical streaks
  drawOrganicBlotch(w - 52, 42, 162, 98, 20, 0.94, true);
  drawOrganicBlotch(w - 196, 16, 72, 44, 11, 0.74, false);
  drawOrganicBlotch(w - 22, 168, 62, 84, 12, 0.76, true);
  drawSprayMist(w - 42, 34, -0.84, 0.54, 180, 325);
  drawDrip(w - 86, 68, 142, 3.4, 0.86);
  drawDrip(w - 134, 54, 198, 2.8, 0.84);
  drawDrip(w - 44, 184, 116, 4.1, 0.82);
  drawDrip(w - 216, 22, 74, 2.1, 0.65);

  // Bottom-left pooled smear & diagonal fine spray
  drawOrganicBlotch(64, h - 28, 166, 94, 16, 0.88, true);
  drawOrganicBlotch(212, h - 18, 86, 46, 10, 0.7, false);
  drawOrganicBlotch(22, h - 156, 54, 74, 9, 0.68, false);
  drawSprayMist(46, h - 32, 0.86, -0.5, 155, 290);

  // Bottom-right splash & diagonal spray
  drawOrganicBlotch(w - 58, h - 30, 174, 98, 18, 0.92, true);
  drawOrganicBlotch(w - 208, h - 14, 92, 48, 12, 0.74, false);
  drawOrganicBlotch(w - 26, h - 166, 58, 76, 11, 0.72, true);
  drawSprayMist(w - 44, h - 36, -0.86, -0.5, 170, 310);

  // Subtle side-border brush smears for claustrophobic torn feeling
  drawSprayMist(12, h * 0.5, 0.96, 0.1, 65, 155);
  drawSprayMist(w - 12, h * 0.48, -0.96, 0.08, 65, 155);

  // Crisp vignette fade mask so stains melt seamlessly into the black frame borders
  ctx.globalCompositeOperation = 'destination-in';
  const mask = ctx.createRadialGradient(w * 0.5, h * 0.48, h * 0.28, w * 0.5, h * 0.48, w * 0.66);
  mask.addColorStop(0, 'rgba(0,0,0,0)');
  mask.addColorStop(0.45, 'rgba(0,0,0,0.42)');
  mask.addColorStop(0.8, 'rgba(0,0,0,0.96)');
  mask.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
}

/**
 * Synchronized screen-space horror atmosphere layer complementing the WebGL HorrorPostShader.
 * Ensures heavy radial darkness, flickering candle shadows, and low-health blood splatter stains
 * render identically on both GPU hardware and Software WebGL / Low quality modes.
 */
export const ScreenEffectsOverlay: React.FC<ScreenEffectsOverlayProps> = ({
  floor,
  powerRestored,
  hasLitFlashlight,
  isHiding,
  keeperAlertness,
  attemptsRemaining,
  maxAttempts,
  damageFlash,
  jumpscareIntensity,
}) => {
  const bloodCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bloodSeverity = computeLowHealthSeverity(attemptsRemaining, maxAttempts, damageFlash, 0);
  const candle = computeCandleShadowState(2.4, floor, powerRestored, hasLitFlashlight);
  const darkness = computeRadialDarkness(
    floor,
    powerRestored,
    hasLitFlashlight,
    isHiding,
    keeperAlertness,
    candle.pulse,
    bloodSeverity,
    jumpscareIntensity
  );

  const showBlood = bloodSeverity > 0.04;

  useEffect(() => {
    if (!showBlood) return;
    const canvas = bloodCanvasRef.current;
    if (!canvas) return;
    paintRealisticBloodLayer(canvas);
  }, [showBlood]);

  const isCritical = attemptsRemaining <= 1;
  const darknessStyle = {
    '--darkness-alpha': String(Math.min(0.98, darkness.strength + 0.08).toFixed(3)),
    background:
      floor === 'basement' || floor === 'attic' || !powerRestored
        ? 'radial-gradient(ellipse 58% 58% at 50% 48%, rgba(0,0,0,0) 18%, rgba(3,2,5,0.56) 52%, rgba(2,1,3,0.92) 82%, rgba(0,0,0,0.99) 100%)'
        : 'radial-gradient(ellipse 66% 64% at 50% 49%, rgba(0,0,0,0) 26%, rgba(3,4,7,0.48) 58%, rgba(2,2,5,0.86) 86%, rgba(0,0,0,0.97) 100%)',
    animation: 'candle-darkness-breathe 4.6s ease-in-out infinite',
  } as React.CSSProperties;

  const bloodStyle = {
    '--blood-alpha': String(Math.min(0.96, bloodSeverity).toFixed(3)),
    animation: isCritical
      ? 'blood-heartbeat-pulse 1.15s ease-in-out infinite'
      : 'blood-heartbeat-pulse 2.2s ease-in-out infinite',
  } as React.CSSProperties;

  return (
    <div className="fixed inset-0 pointer-events-none overflow-hidden">
      {/* 1. Heavy radial darkness closing in from corners while preserving the central sightline */}
      <div
        className="fixed inset-0 pointer-events-none"
        data-testid="screen-darkness-overlay"
        style={darknessStyle}
      />

      {/* 2. Flickering candle shadows & subtle warm tallow bounce swaying along the edges */}
      <div
        className="fixed inset-0 pointer-events-none"
        data-testid="candle-shadow-overlay"
        style={{ opacity: Math.min(1, candle.shadowAlpha + 0.2) }}
      >
        {/* Warm guttering candle rim glow (bottom-left & upper-right bounce) */}
        <div
          className="fixed inset-0"
          style={{
            background: `radial-gradient(ellipse 46% 52% at 6% 84%, rgba(218, 122, 34, ${(
              0.28 * candle.warmth
            ).toFixed(3)}) 0%, rgba(132, 52, 12, ${(0.11 * candle.warmth).toFixed(3)}) 46%, rgba(0,0,0,0) 78%),
              radial-gradient(ellipse 40% 44% at 94% 16%, rgba(204, 108, 28, ${(
                0.2 * candle.warmth
              ).toFixed(3)}) 0%, rgba(0,0,0,0) 74%)`,
            animation: 'candle-flame-flicker 3.1s steps(1, end) infinite',
          }}
        />
        {/* Sweeping left wall candle shadow silhouette */}
        <div
          className="fixed -top-[12%] -bottom-[12%] -left-[10%] w-[44%]"
          style={{
            background:
              'radial-gradient(ellipse 84% 64% at 14% 46%, rgba(2, 1, 3, 0.84) 0%, rgba(5, 3, 4, 0.48) 48%, rgba(0, 0, 0, 0) 80%)',
            animation: 'candle-shadow-sway-a 5.3s ease-in-out infinite',
            transformOrigin: 'left center',
          }}
        />
        {/* Sweeping right & upper candle shadow silhouette */}
        <div
          className="fixed -top-[14%] -bottom-[10%] -right-[10%] w-[42%]"
          style={{
            background:
              'radial-gradient(ellipse 82% 62% at 86% 38%, rgba(2, 1, 3, 0.8) 0%, rgba(5, 3, 4, 0.44) 46%, rgba(0, 0, 0, 0) 78%)',
            animation: 'candle-shadow-sway-b 4.7s ease-in-out infinite',
            transformOrigin: 'right center',
          }}
        />
        {/* Soft overhanging ceiling shadow pulsing faintly */}
        <div
          className="fixed top-0 left-0 right-0 h-[30%]"
          style={{
            background:
              'linear-gradient(180deg, rgba(2, 1, 3, 0.72) 0%, rgba(4, 2, 4, 0.28) 55%, rgba(0, 0, 0, 0) 100%)',
            animation: 'candle-flame-flicker 4.4s ease-in-out infinite reverse',
          }}
        />
      </div>

      {/* 3. Low-health realistic procedural blood splatter stains, arterial spray & drips */}
      {bloodSeverity > 0.04 && (
        <div
          className="fixed inset-0 pointer-events-none"
          data-testid="blood-splatter-overlay"
          style={bloodStyle}
        >
          {/* Deep crimson peripheral vignette bleed */}
          <div
            className="fixed inset-0"
            style={{
              background:
                'radial-gradient(ellipse 58% 58% at 50% 50%, rgba(0,0,0,0) 32%, rgba(92, 6, 10, 0.42) 72%, rgba(42, 2, 5, 0.88) 100%)',
            }}
          />
          <canvas
            ref={bloodCanvasRef}
            width={1280}
            height={720}
            className="fixed inset-0 w-full h-full object-cover"
            aria-hidden="true"
          />
        </div>
      )}
    </div>
  );
};
