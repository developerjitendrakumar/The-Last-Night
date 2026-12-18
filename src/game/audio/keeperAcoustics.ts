import type { FloorId, RoomDef } from '../core/types';

export type FloorSurface = RoomDef['floorMaterial'];

export interface KeeperSurfaceAcoustics {
  surface: FloorSurface;
  /** Fundamental boot impact frequency in Hz */
  thudBaseHz: number;
  /** Low-end decay in seconds */
  thudDecay: number;
  /** Boot heel/sole transient filter center frequency */
  heelFilterHz: number;
  /** Q sharpness of the heel slap/scrape */
  heelQ: number;
  /** Heel transient level relative to thud */
  heelMix: number;
  /** Probability (0..1) of triggering a wooden floorboard creak/groan under Keeper's weight */
  creakChance: number;
  /** Peak volume multiplier of creaking wood */
  creakGain: number;
  /** Duration range (seconds) of the board groan */
  creakMinDur: number;
  creakMaxDur: number;
  /** Subtle corridor slapback echo send level (0..0.48) */
  echoSend: number;
  /** Delay time for first corridor wall reflection (seconds) */
  echoDelaySec: number;
  /** Overall heavy stomp loudness scalar */
  volumeScale: number;
}

export interface KeeperStepCadenceInput {
  isChasing: boolean;
  stepIndex: number; // alternates left/right boot for subtle limp weight asymmetry
  surface: FloorSurface;
  floor: FloorId;
  distance: number;
  sameFloor: boolean;
  rngValue: number; // 0..1 deterministic trigger roll
}

export interface KeeperStepPlan {
  isHeavyFoot: boolean; // Keeper drags slightly heavier on alternating boot
  pitchMultiplier: number;
  gainMultiplier: number;
  shouldCreak: boolean;
  creakDelaySec: number;
  creakDurationSec: number;
  creakStartHz: number;
  creakEndHz: number;
  cameraThumpStrength: number; // 0..0.16 subtle floor vibration felt when Keeper stomps close
}

const SURFACE_PROFILES: Record<FloorSurface, KeeperSurfaceAcoustics> = {
  wood: {
    surface: 'wood',
    thudBaseHz: 92,
    thudDecay: 0.24,
    heelFilterHz: 480,
    heelQ: 2.1,
    heelMix: 0.56,
    creakChance: 0.72,
    creakGain: 0.42,
    creakMinDur: 0.28,
    creakMaxDur: 0.68,
    echoSend: 0.3,
    echoDelaySec: 0.14,
    volumeScale: 1.05,
  },
  carpet: {
    surface: 'carpet',
    thudBaseHz: 70,
    thudDecay: 0.22,
    heelFilterHz: 280,
    heelQ: 1.4,
    heelMix: 0.32,
    // Old Victorian carpeted corridors still groan loudly from loose wooden subfloor joists!
    creakChance: 0.58,
    creakGain: 0.38,
    creakMinDur: 0.32,
    creakMaxDur: 0.72,
    echoSend: 0.22,
    echoDelaySec: 0.12,
    volumeScale: 0.94,
  },
  concrete: {
    surface: 'concrete',
    thudBaseHz: 84,
    thudDecay: 0.19,
    heelFilterHz: 840,
    heelQ: 2.8,
    heelMix: 0.66,
    creakChance: 0.12,
    creakGain: 0.2,
    creakMinDur: 0.22,
    creakMaxDur: 0.45,
    echoSend: 0.42,
    echoDelaySec: 0.18,
    volumeScale: 1.12,
  },
  stone: {
    surface: 'stone',
    thudBaseHz: 88,
    thudDecay: 0.18,
    heelFilterHz: 980,
    heelQ: 3.1,
    heelMix: 0.7,
    creakChance: 0.08,
    creakGain: 0.16,
    creakMinDur: 0.2,
    creakMaxDur: 0.38,
    echoSend: 0.45,
    echoDelaySec: 0.19,
    volumeScale: 1.1,
  },
  tile: {
    surface: 'tile',
    thudBaseHz: 98,
    thudDecay: 0.16,
    heelFilterHz: 1180,
    heelQ: 3.4,
    heelMix: 0.68,
    creakChance: 0.06,
    creakGain: 0.14,
    creakMinDur: 0.18,
    creakMaxDur: 0.34,
    echoSend: 0.38,
    echoDelaySec: 0.16,
    volumeScale: 1.0,
  },
  grass: {
    surface: 'grass',
    thudBaseHz: 60,
    thudDecay: 0.2,
    heelFilterHz: 320,
    heelQ: 1.1,
    heelMix: 0.45,
    creakChance: 0,
    creakGain: 0,
    creakMinDur: 0.15,
    creakMaxDur: 0.25,
    echoSend: 0.08,
    echoDelaySec: 0.15,
    volumeScale: 0.78,
  },
};

export function getKeeperSurfaceAcoustics(surface: FloorSurface = 'wood'): KeeperSurfaceAcoustics {
  return SURFACE_PROFILES[surface] ?? SURFACE_PROFILES.wood;
}

/**
 * Generates deterministic per-stride asymmetry (heavy dragging left boot vs firmer right boot),
 * floorboard creak timing/pitch bend, and close-range camera vibration.
 */
export function planKeeperFootstep(input: KeeperStepCadenceInput): KeeperStepPlan {
  const profile = getKeeperSurfaceAcoustics(input.surface);
  const isHeavyFoot = input.stepIndex % 2 === 0;
  const r = Math.max(0, Math.min(0.999, input.rngValue));

  // Attic & upper timber corridors groan even more readily when The Keeper stalks above you
  const floorCreakBoost = input.floor === 'attic' ? 0.18 : input.floor === 'upper' ? 0.1 : 0;
  const chaseCreakMod = input.isChasing ? 0.12 : 0;
  const effectiveCreakChance = Math.min(0.92, profile.creakChance + (profile.creakChance > 0 ? floorCreakBoost + chaseCreakMod : 0));

  const shouldCreak = effectiveCreakChance > 0 && r < effectiveCreakChance;
  const creakSeed = (r * 7.13) % 1;
  const creakDurationSec =
    profile.creakMinDur + (profile.creakMaxDur - profile.creakMinDur) * creakSeed;

  // Pitch rises or sags organically like stressed antique oak planks shifting under weight
  const ascendingGroan = ((input.stepIndex * 3 + Math.floor(r * 11)) % 2) === 0;
  const creakStartHz = ascendingGroan ? 102 + creakSeed * 58 : 185 + creakSeed * 92;
  const creakEndHz = ascendingGroan ? creakStartHz + 64 + creakSeed * 46 : Math.max(68, creakStartHz - 76 - creakSeed * 42);

  // Subtle floor tremor felt through camera when heavy boot slams nearby (or directly overhead!)
  const maxFeelDist = input.sameFloor ? 8.2 : 6.4;
  const prox = Math.max(0, 1 - input.distance / maxFeelDist);
  const cameraThumpStrength =
    prox > 0
      ? Math.min(0.16, prox * prox * (input.isChasing ? 0.15 : 0.085) * (isHeavyFoot ? 1.18 : 0.85))
      : 0;

  return {
    isHeavyFoot,
    pitchMultiplier: isHeavyFoot ? 0.92 + creakSeed * 0.08 : 1.03 + creakSeed * 0.09,
    gainMultiplier: (isHeavyFoot ? 1.16 : 0.9) * (input.isChasing ? 1.15 : 1.0) * profile.volumeScale,
    shouldCreak,
    creakDelaySec: isHeavyFoot ? 0.065 + creakSeed * 0.045 : 0.09 + creakSeed * 0.06,
    creakDurationSec,
    creakStartHz,
    creakEndHz,
    cameraThumpStrength,
  };
}
