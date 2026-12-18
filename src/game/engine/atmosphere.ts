import type { FloorId, Vec3 } from '../core/types';

export interface ZoneAtmosphere {
  fogHex: number;
  fogDensity: number;
  hemiIntensity: number;
  moonIntensity: number;
  envIntensity: number;
}

export interface FlashlightFlickerResult {
  intensityMultiplier: number;
  coneOpacity: number;
  isFlickering: boolean;
}

export interface SpatialAudioParams {
  pan: number; // -1 (left) .. +1 (right)
  gain: number; // 0 .. 1 distance + floor attenuated
  distance: number;
  sameFloor: boolean;
  verticalDelta: number; // > +2.2 = overhead floor, < -2.2 = floor below
  lowpassHz: number;
  /** Listener-relative 3D position for HRTF PannerNode (+X right, +Y up, -Z forward) */
  localX?: number;
  localY?: number;
  localZ?: number;
  /** True when solid walls or closed doors block line-of-sight between source and listener */
  occluded?: boolean;
}

export interface LightningStormState {
  cooldown: number;
  flashAge: number; // < 0 means idle; >= 0 means active flash envelope
  thunderDelay: number; // > 0 means pending thunder clap countdown
  cycleIndex: number;
}

/**
 * Computes floor- and weather-adaptive fog, ambient fill, and moonlight parameters.
 * Carefully calibrated to be atmospheric, dark, and disturbing while keeping every hallway playable.
 */
export function getZoneAtmosphere(
  floor: FloorId,
  powerRestored: boolean,
  stormFlash = 0
): ZoneAtmosphere {
  const flash = Math.max(0, Math.min(1, stormFlash));
  switch (floor) {
    case 'basement':
      return {
        fogHex: 0x091012, // cold damp slate-moss darkness
        fogDensity: 0.04,
        hemiIntensity: powerRestored ? 0.62 : 0.46,
        moonIntensity: 0.28 + flash * 0.35,
        envIntensity: 0.38,
      };
    case 'attic':
      return {
        fogHex: 0x0d1016, // dusty cold midnight rafters
        fogDensity: 0.032,
        hemiIntensity: 0.62 + flash * 0.28,
        moonIntensity: 1.0 + flash * 1.4,
        envIntensity: 0.4,
      };
    case 'upper':
      return {
        fogHex: 0x0c1017,
        fogDensity: 0.027,
        hemiIntensity: (powerRestored ? 0.76 : 0.62) + flash * 0.25,
        moonIntensity: 1.1 + flash * 1.3,
        envIntensity: 0.44,
      };
    case 'outdoor':
      return {
        fogHex: flash > 0.25 ? 0x1d2b40 : 0x0b1320, // cold stormy estate night
        fogDensity: 0.022,
        hemiIntensity: 0.86 + flash * 0.65,
        moonIntensity: 1.38 + flash * 2.2,
        envIntensity: 0.54 + flash * 0.22,
      };
    case 'ground':
    default:
      return {
        fogHex: 0x0d0e13, // moody dusty Victorian charcoal-slate
        fogDensity: 0.025,
        hemiIntensity: (powerRestored ? 0.78 : 0.66) + flash * 0.22,
        moonIntensity: 1.1 + flash * 1.25,
        envIntensity: 0.45,
      };
  }
}

/**
 * Evaluates realistic flashlight beam stability with low-battery sputter (<20%)
 * and subtle supernatural electrical interference when The Keeper draws near (<7.5m).
 */
export function computeFlashlightFlicker(
  battery: number,
  keeperDist: number,
  time: number,
  isOn: boolean
): FlashlightFlickerResult {
  if (!isOn || battery <= 0) {
    return { intensityMultiplier: 0, coneOpacity: 0, isFlickering: false };
  }

  let mult = 1.0;
  let isFlickering = false;

  // Low-battery voltage sag & sputter
  if (battery < 20) {
    isFlickering = true;
    const severity = 1 - Math.max(0, battery) / 20;
    const wave = Math.sin(time * 29.3) * Math.cos(time * 17.1) + Math.sin(time * 53.7) * 0.4;
    const drop = wave < -0.35 ? 0.28 + (1 - severity) * 0.35 : 0.82 + wave * 0.14;
    mult *= Math.max(0.22, Math.min(1.0, drop));
  }

  // Supernatural electromagnetic interference when The Keeper stalks within 7.5m
  if (keeperDist < 7.5) {
    const prox = 1 - Math.max(0, keeperDist) / 7.5;
    const pulse = Math.sin(time * 37.5) * Math.sin(time * 11.3);
    if (pulse > 0.55 - prox * 0.28) {
      isFlickering = true;
      mult *= Math.max(0.32, 1 - prox * 0.55);
    }
  }

  return {
    intensityMultiplier: mult,
    coneOpacity: 0.095 * mult,
    isFlickering,
  };
}

/**
 * Pure 3D spatial stereo panning & distance/floor attenuation relative to listener yaw.
 * Convention: camera forward at yaw=0 is (0, 0, -1), camera right is (+1, 0, 0).
 */
export function computeSpatialAudio(
  sourcePos: Vec3,
  listenerPos: Vec3,
  listenerYaw: number,
  maxDistance = 34,
  occluded = false
): SpatialAudioParams {
  const dx = sourcePos.x - listenerPos.x;
  const dy = sourcePos.y - listenerPos.y;
  const dz = sourcePos.z - listenerPos.z;
  const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const sameFloor = Math.abs(dy) < 2.2;

  // Transform world delta into camera/listener coordinates (+X right, +Y up, -Z forward)
  const fx = -Math.sin(listenerYaw);
  const fz = -Math.cos(listenerYaw);
  const rx = Math.cos(listenerYaw);
  const rz = -Math.sin(listenerYaw);
  const localX = dx * rx + dz * rz;
  const localY = dy;
  const localZ = -(dx * fx + dz * fz);

  if (distance >= maxDistance || maxDistance <= 0) {
    return {
      pan: 0,
      gain: 0,
      distance,
      sameFloor,
      verticalDelta: dy,
      lowpassHz: sameFloor ? 4800 : 850,
      localX,
      localY,
      localZ,
      occluded,
    };
  }

  const horizDist = Math.hypot(dx, dz);
  const rawPan = horizDist > 0.15 ? localX / horizDist : 0;
  const pan = Math.max(-1, Math.min(1, rawPan));

  // Smooth terror-range rolloff + floor & wall/door occlusion damping
  const norm = Math.max(0, 1 - distance / maxDistance);
  const floorMult = sameFloor ? 1.0 : 0.6;
  const occlusionMult = occluded ? 0.68 : 1.0;
  const gain = Math.pow(norm, 1.32) * floorMult * occlusionMult;

  const baseLowpass = sameFloor
    ? 1450 + norm * 4200
    : 460 + norm * 540;
  const lowpassHz = Math.round(occluded ? baseLowpass * 0.52 : baseLowpass);

  return { pan, gain, distance, sameFloor, verticalDelta: dy, lowpassHz, localX, localY, localZ, occluded };
}

/**
 * Smooth horror FOV targets reacting to sprint, active chase, tight hiding spots, and death impact.
 */
export function computeDynamicFov(
  baseFov: number,
  isSprinting: boolean,
  isChasing: boolean,
  isHiding: boolean,
  deathProgress = 0
): number {
  if (deathProgress > 0) {
    // Tight claustrophobic lunge zoom on initial strike, then slight wide collapse
    const lunge = Math.sin(Math.min(1, deathProgress * 1.8) * Math.PI);
    return baseFov - lunge * 7.5 + deathProgress * 4.0;
  }
  if (isHiding) {
    return baseFov - 4.0;
  }
  let target = baseFov;
  if (isSprinting) target += 4.2;
  if (isChasing) target += 5.0;
  return Math.min(baseFov + 8.5, target);
}

/**
 * Deterministic storm lightning cycle (double-flicker flash followed by delayed spatial thunder).
 */
export function createInitialStormState(): LightningStormState {
  return {
    cooldown: 11.5,
    flashAge: -1,
    thunderDelay: -1,
    cycleIndex: 0,
  };
}

export function stepLightningStorm(
  state: LightningStormState,
  dt: number
): { nextState: LightningStormState; flashIntensity: number; triggerThunder: boolean } {
  const safeDt = Math.max(0, Math.min(0.1, dt));
  let { cooldown, flashAge, thunderDelay, cycleIndex } = state;
  let flashIntensity = 0;
  let triggerThunder = false;

  if (thunderDelay > 0) {
    thunderDelay -= safeDt;
    if (thunderDelay <= 0) {
      thunderDelay = -1;
      triggerThunder = true;
    }
  }

  if (flashAge >= 0) {
    flashAge += safeDt;
    // Double-pulse natural lightning envelope over 0.62s
    if (flashAge < 0.08) {
      flashIntensity = flashAge / 0.08;
    } else if (flashAge < 0.19) {
      flashIntensity = 1 - (flashAge - 0.08) / 0.11 * 0.72;
    } else if (flashAge < 0.28) {
      flashIntensity = 0.28 + ((flashAge - 0.19) / 0.09) * 0.62;
    } else if (flashAge < 0.62) {
      flashIntensity = 0.9 * (1 - (flashAge - 0.28) / 0.34);
    } else {
      flashAge = -1;
      flashIntensity = 0;
    }
  } else {
    cooldown -= safeDt;
    if (cooldown <= 0) {
      cycleIndex += 1;
      // Deterministic varied storm interval between 14s and 26s
      cooldown = 14.5 + ((cycleIndex * 7) % 11);
      flashAge = 0;
      thunderDelay = 0.85 + ((cycleIndex * 3) % 5) * 0.32;
      flashIntensity = 0.25;
    }
  }

  return {
    nextState: { cooldown, flashAge, thunderDelay, cycleIndex },
    flashIntensity: Math.max(0, Math.min(1, flashIntensity)),
    triggerThunder,
  };
}
