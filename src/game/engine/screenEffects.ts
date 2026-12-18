import type { FloorId } from '../core/types';

export interface ScreenEffectsInput {
  elapsedTime: number;
  floor: FloorId;
  powerRestored: boolean;
  hasLitFlashlight: boolean;
  isHiding: boolean;
  fear: number; // 0..1 proximity/chase dread
  attemptsRemaining: number;
  maxAttempts: number;
  damageFlash: number; // 0..1
  deathProgress: number; // 0..1 (>0 during death sequence)
  jumpscareIntensity: number; // 0..1
  cameraTrauma: number; // 0..1
}

export interface CandleShadowState {
  /** Normalized -1..1 horizontal sway of guttering candle shadow */
  swayX: number;
  /** Normalized -1..1 vertical sway of guttering candle shadow */
  swayY: number;
  /** 0..1 flickering intensity multiplier (never drops to 0) */
  pulse: number;
  /** 0..1 strength of swirling peripheral candle shadows */
  shadowAlpha: number;
  /** 0..1 warm amber bounce tint near the shadowed rim */
  warmth: number;
}

export interface ScreenEffectsFrame {
  /** Heavy radial edge darkness strength (0.48..0.96) */
  vignetteStrength: number;
  /** Clear central sightline radius in UV units (smaller = heavier closing darkness) */
  darknessInnerRadius: number;
  /** Peripheral dread / chromatic aberration strength (0..1) */
  fear: number;
  /** Instant crimson impact/jumpscare damage flash (0..1) */
  damageFlash: number;
  /** Persistent low-health + injury blood splatter stain intensity (0..1) */
  bloodIntensity: number;
  /** Subtle organic film grain amplitude */
  grain: number;
  /** Guttering candle flame shadow state */
  candle: CandleShadowState;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * Computes persistent low-health severity from remaining Nights (attempts),
 * blended with active hit/death intensity so players clearly feel danger when injured.
 */
export function computeLowHealthSeverity(
  attemptsRemaining: number,
  maxAttempts: number,
  damageFlash = 0,
  deathProgress = 0
): number {
  const safeMax = Math.max(1, maxAttempts);
  const safeRemaining = Math.max(0, attemptsRemaining);

  let baseHealthLoss = 0;
  if (safeRemaining <= 0) {
    baseHealthLoss = 1.0;
  } else if (safeRemaining === 1) {
    // Critical final Night — heavy dried & pulsing blood stains around edges
    baseHealthLoss = 0.88;
  } else if (safeRemaining === 2 && safeMax >= 4) {
    // Battered mid-low state (e.g. 2/4 or 2/5 remaining)
    baseHealthLoss = 0.48;
  } else if (safeRemaining === 2 && safeMax === 3) {
    baseHealthLoss = 0.56;
  } else if (safeRemaining === 3 && safeMax >= 5) {
    baseHealthLoss = 0.2;
  }

  const impactBoost = Math.max(clamp01(damageFlash) * 0.9, clamp01(deathProgress) * 1.0);
  return clamp01(Math.max(baseHealthLoss, impactBoost));
}

/**
 * Organic multi-harmonic candle flame flicker & peripheral shadow sway.
 * Stronger inside dark Victorian corridors (power off, basement/attic) and subtler outdoors.
 */
export function computeCandleShadowState(
  elapsedTime: number,
  floor: FloorId,
  powerRestored: boolean,
  hasLitFlashlight: boolean
): CandleShadowState {
  // Overlapping irrational frequencies emulate real draft-disturbed tallow flames
  const slowDraft = Math.sin(elapsedTime * 1.37) * 0.5 + Math.cos(elapsedTime * 0.83) * 0.5;
  const flickerWave =
    Math.sin(elapsedTime * 6.4) * 0.38 +
    Math.sin(elapsedTime * 13.7 + 1.1) * 0.28 +
    Math.cos(elapsedTime * 23.3 + 2.4) * 0.16;

  // Occasional sharp sputter dip without harsh strobing
  const sputter = Math.max(0, Math.sin(elapsedTime * 0.95) * Math.sin(elapsedTime * 5.2) - 0.55);
  const pulse = clamp01(0.72 + flickerWave * 0.22 - sputter * 0.34);

  const swayX = Math.max(-1, Math.min(1, slowDraft * 0.68 + Math.sin(elapsedTime * 4.1) * 0.22));
  const swayY = Math.max(-1, Math.min(1, Math.cos(elapsedTime * 1.9 + 0.7) * 0.55 + flickerWave * 0.22));

  const floorDarkBias =
    floor === 'basement' || floor === 'attic'
      ? 0.92
      : floor === 'outdoor'
      ? 0.36
      : 0.74;

  const powerFactor = powerRestored ? 0.42 : 1.0;
  const flashlightRelief = hasLitFlashlight ? 0.78 : 1.0;
  const shadowAlpha = clamp01(floorDarkBias * powerFactor * flashlightRelief * (0.8 + (1 - pulse) * 0.35));
  const warmth = clamp01(floorDarkBias * (powerRestored ? 0.32 : 0.78) * (0.55 + pulse * 0.45));

  return { swayX, swayY, pulse, shadowAlpha, warmth };
}

/**
 * Computes heavy radial darkness intensity & inner clear radius.
 */
export function computeRadialDarkness(
  floor: FloorId,
  powerRestored: boolean,
  hasLitFlashlight: boolean,
  isHiding: boolean,
  fear: number,
  candlePulse: number,
  bloodIntensity: number,
  jumpscareIntensity: number
): { strength: number; innerRadius: number } {
  const floorBase =
    floor === 'basement' || floor === 'attic'
      ? 0.72
      : floor === 'outdoor'
      ? 0.48
      : 0.62;

  const powerMod = powerRestored ? -0.12 : 0.04;
  const lightMod = hasLitFlashlight ? -0.06 : 0.05;
  const hidingMod = isHiding ? 0.1 : 0;
  const flickerBreath = (1 - candlePulse) * 0.09;
  const fearTighten = clamp01(fear) * 0.1 + clamp01(bloodIntensity) * 0.06 + clamp01(jumpscareIntensity) * 0.1;

  const strength = Math.max(0.48, Math.min(0.96, floorBase + powerMod + lightMod + hidingMod + flickerBreath + fearTighten));
  const innerRadius = Math.max(
    0.18,
    Math.min(
      0.42,
      0.34 - (powerRestored ? -0.03 : 0.025) - (isHiding ? 0.07 : 0) - clamp01(fear) * 0.055 - clamp01(bloodIntensity) * 0.035 - flickerBreath * 0.25
    )
  );

  return { strength, innerRadius };
}

/**
 * Unified frame evaluator feeding both the GPU HorrorPostShader uniforms
 * and the synchronized GameHUD atmospheric overlay layer.
 */
export function evaluateScreenEffectsFrame(input: ScreenEffectsInput): ScreenEffectsFrame {
  const fear = clamp01(input.fear + input.jumpscareIntensity * 0.6);
  const bloodIntensity = computeLowHealthSeverity(
    input.attemptsRemaining,
    input.maxAttempts,
    input.damageFlash,
    input.deathProgress
  );
  const candle = computeCandleShadowState(
    input.elapsedTime,
    input.floor,
    input.powerRestored,
    input.hasLitFlashlight
  );
  const darkness = computeRadialDarkness(
    input.floor,
    input.powerRestored,
    input.hasLitFlashlight,
    input.isHiding,
    fear,
    candle.pulse,
    bloodIntensity,
    input.jumpscareIntensity
  );

  const damageFlash = clamp01(
    Math.max(
      input.cameraTrauma * 0.48,
      input.damageFlash,
      input.deathProgress > 0 ? 0.72 + input.deathProgress * 0.28 : 0,
      input.jumpscareIntensity * 0.92
    )
  );

  const grain = 0.048 + fear * 0.032 + bloodIntensity * 0.024 + input.jumpscareIntensity * 0.12;

  return {
    vignetteStrength: darkness.strength,
    darknessInnerRadius: darkness.innerRadius,
    fear,
    damageFlash,
    bloodIntensity,
    grain,
    candle,
  };
}
