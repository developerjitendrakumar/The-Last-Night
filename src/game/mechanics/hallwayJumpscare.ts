import type { Difficulty, KeeperAnimAction, KeeperState, RoomDef } from '../core/types';
import { DIFFICULTY_CONFIGS } from '../core/constants';

export type HallwayJumpscareVariant = 'lunge' | 'corridor_rush' | 'shadow_glance';

export interface HallwayJumpscareConfig {
  baseChance: number;
  cooldownSeconds: number;
  initialGraceSeconds: number;
  minKeeperDistance: number;
  durationSeconds: number;
}

export interface HallwayJumpscareState {
  lastRoomId: string | null;
  cooldownRemaining: number;
  graceRemaining: number;
  active: ActiveHallwayJumpscare | null;
  lastVariant: HallwayJumpscareVariant | null;
  totalTriggered: number;
}

export interface ActiveHallwayJumpscare {
  variant: HallwayJumpscareVariant;
  roomId: string;
  elapsed: number;
  duration: number;
  pan: number;
  startDist: number;
  endDist: number;
  sideOffset: number;
  voiceLine: string;
}

export interface HallwayJumpscareCheckInput {
  room: RoomDef | undefined;
  powerRestored: boolean;
  hasFlashlight: boolean;
  flashlightOn: boolean;
  flashlightBattery: number;
  isHiding: boolean;
  isCrouching: boolean;
  isDead: boolean;
  modalOpen: boolean;
  keeperState: KeeperState;
  keeperDistance: number;
  difficulty: Difficulty;
  rngValue: number; // 0..1 deterministic random roll
  variantSeed?: number;
}

export interface HallwayJumpscareFrame {
  /** 0..1 visual intensity for crimson/static flash & camera trauma */
  flashIntensity: number;
  /** 0..1 spectral visibility alpha (strobes sharply during scare) */
  visible: boolean;
  /** Distance ahead of camera (clamped against walls by caller) */
  distanceAhead: number;
  /** Horizontal camera-right offset in meters */
  lateralOffset: number;
  /** Subtle eerie tilt on apparition */
  yawOffset: number;
  /** Camera FOV kick in degrees */
  fovBoost: number;
  /** Camera roll impulse in radians */
  cameraRoll: number;
  /** Multiplier for player flashlight strobe (0.04..1.15) */
  flashlightFlicker: number;
  keeperState: KeeperState;
  keeperAction: KeeperAnimAction;
  keeperActionProgress: number;
  lanternColorHex: number;
  lanternIntensity: number;
}

export const DARK_HALLWAY_ROOM_IDS = new Set<string>([
  'upper_hallway',
  'main_basement',
  'main_attic',
  'hidden_passage',
  'entrance_hall',
  'grand_staircase',
  'storage_tunnels',
]);

const INHERENTLY_DARK_HALLWAYS = new Set<string>([
  'main_basement',
  'main_attic',
  'hidden_passage',
  'storage_tunnels',
]);

const JUMPSCARE_VARIANTS: readonly HallwayJumpscareVariant[] = [
  'lunge',
  'corridor_rush',
  'shadow_glance',
];

const JUMPSCARE_VOICE_LINES: Record<HallwayJumpscareVariant, readonly string[]> = {
  lunge: ['Boo...!', 'I see you...!', 'Gotcha...!'],
  corridor_rush: ['Peek-a-boo...!', 'Run, little mouse...!', 'Right here...!'],
  shadow_glance: ['Shhh... behind you...!', 'Surprise... heh heh...!', 'Found you...!'],
};

const DIFFICULTY_JUMPSCARE_CONFIG: Record<Difficulty, HallwayJumpscareConfig> = {
  easy: {
    baseChance: 0.28,
    cooldownSeconds: 50,
    initialGraceSeconds: 18,
    minKeeperDistance: 6.0,
    durationSeconds: 0.9,
  },
  normal: {
    baseChance: 0.44,
    cooldownSeconds: 36,
    initialGraceSeconds: 12,
    minKeeperDistance: 5.5,
    durationSeconds: 0.98,
  },
  hard: {
    baseChance: 0.58,
    cooldownSeconds: 26,
    initialGraceSeconds: 9,
    minKeeperDistance: 5.0,
    durationSeconds: 1.02,
  },
  nightmare: {
    baseChance: 0.72,
    cooldownSeconds: 18,
    initialGraceSeconds: 6,
    minKeeperDistance: 4.6,
    durationSeconds: 1.08,
  },
};

export function getHallwayJumpscareConfig(difficulty: Difficulty): HallwayJumpscareConfig {
  return DIFFICULTY_JUMPSCARE_CONFIG[difficulty] ?? DIFFICULTY_JUMPSCARE_CONFIG.normal;
}

export function createInitialHallwayJumpscareState(
  difficulty: Difficulty = 'normal',
  initialRoomId: string | null = 'guest_bedroom'
): HallwayJumpscareState {
  const cfg = getHallwayJumpscareConfig(difficulty);
  return {
    lastRoomId: initialRoomId,
    cooldownRemaining: 0,
    graceRemaining: cfg.initialGraceSeconds,
    active: null,
    lastVariant: null,
    totalTriggered: 0,
  };
}

export function isDarkHallwayRoom(room: RoomDef | undefined): boolean {
  if (!room) return false;
  return DARK_HALLWAY_ROOM_IDS.has(room.id);
}

/**
 * Returns 0 (lit/safe) .. 1 (pitch-dark hallway primed for a scare).
 */
export function computeHallwayDarknessFactor(
  room: RoomDef | undefined,
  powerRestored: boolean,
  hasFlashlight: boolean,
  flashlightOn: boolean,
  flashlightBattery: number
): number {
  if (!isDarkHallwayRoom(room) || !room) return 0;

  const lightActive = hasFlashlight && flashlightOn && flashlightBattery > 12;
  const lowBattery = hasFlashlight && flashlightOn && flashlightBattery <= 25;
  const inherentlyDark = INHERENTLY_DARK_HALLWAYS.has(room.id);

  if (!powerRestored && !lightActive) return 1.0;
  if (!powerRestored && lowBattery) return 0.85;
  if (!powerRestored && lightActive) return inherentlyDark ? 0.78 : 0.62;
  if (powerRestored && !lightActive) return inherentlyDark ? 0.68 : 0.44;
  // Power on & bright flashlight on
  return inherentlyDark ? 0.34 : 0.0;
}

function pickVariant(
  prev: HallwayJumpscareVariant | null,
  seed: number
): HallwayJumpscareVariant {
  const baseIdx = Math.abs(Math.floor(seed * JUMPSCARE_VARIANTS.length)) % JUMPSCARE_VARIANTS.length;
  let picked = JUMPSCARE_VARIANTS[baseIdx];
  if (picked === prev) {
    picked = JUMPSCARE_VARIANTS[(baseIdx + 1) % JUMPSCARE_VARIANTS.length];
  }
  return picked;
}

export function createActiveHallwayJumpscare(
  roomId: string,
  variant: HallwayJumpscareVariant,
  difficulty: Difficulty,
  seed = 0.5
): ActiveHallwayJumpscare {
  const cfg = getHallwayJumpscareConfig(difficulty);
  const pool = JUMPSCARE_VOICE_LINES[variant];
  const lineIdx = Math.abs(Math.floor(seed * pool.length * 7.3)) % pool.length;
  const sideSign = seed >= 0.5 ? 1 : -1;

  if (variant === 'corridor_rush') {
    return {
      variant,
      roomId,
      elapsed: 0,
      duration: cfg.durationSeconds + 0.14,
      pan: sideSign * 0.28,
      startDist: 3.9,
      endDist: 1.05,
      sideOffset: sideSign * 0.36,
      voiceLine: pool[lineIdx],
    };
  }
  if (variant === 'shadow_glance') {
    return {
      variant,
      roomId,
      elapsed: 0,
      duration: Math.max(0.78, cfg.durationSeconds - 0.1),
      pan: sideSign * 0.18,
      startDist: 1.65,
      endDist: 1.12,
      sideOffset: sideSign * 0.2,
      voiceLine: pool[lineIdx],
    };
  }
  return {
    variant: 'lunge',
    roomId,
    elapsed: 0,
    duration: cfg.durationSeconds,
    pan: 0,
    startDist: 2.85,
    endDist: 1.08,
    sideOffset: 0,
    voiceLine: pool[lineIdx],
  };
}

/**
 * Pure step/transition check run during active gameplay.
 * Triggers ONLY when entering a dark hallway from another room while eligible.
 */
export function stepHallwayJumpscare(
  state: HallwayJumpscareState,
  dt: number,
  input: HallwayJumpscareCheckInput
): {
  nextState: HallwayJumpscareState;
  triggered: ActiveHallwayJumpscare | null;
  ended: boolean;
} {
  const safeDt = Math.max(0, Math.min(0.25, dt));
  let cooldownRemaining = Math.max(0, state.cooldownRemaining - safeDt);
  const graceRemaining = Math.max(0, state.graceRemaining - safeDt);
  let active = state.active;
  let ended = false;

  if (active) {
    const nextElapsed = active.elapsed + safeDt;
    if (nextElapsed >= active.duration || input.isDead || input.isHiding) {
      active = null;
      ended = true;
    } else {
      active = { ...active, elapsed: nextElapsed };
    }
  }

  const roomId = input.room?.id ?? null;
  const enteredNewRoom = roomId !== null && roomId !== state.lastRoomId;
  let triggered: ActiveHallwayJumpscare | null = null;
  let lastVariant = state.lastVariant;
  let totalTriggered = state.totalTriggered;

  if (
    enteredNewRoom &&
    !active &&
    !input.modalOpen &&
    !input.isHiding &&
    !input.isDead &&
    graceRemaining <= 0 &&
    cooldownRemaining <= 0 &&
    isDarkHallwayRoom(input.room)
  ) {
    const cfg = getHallwayJumpscareConfig(input.difficulty);
    const keeperBusy =
      input.keeperState === 'CHASE' ||
      input.keeperState === 'ATTACK' ||
      input.keeperState === 'INSPECT_HIDING';

    if (!keeperBusy && input.keeperDistance >= cfg.minKeeperDistance) {
      const darkness = computeHallwayDarknessFactor(
        input.room,
        input.powerRestored,
        input.hasFlashlight,
        input.flashlightOn,
        input.flashlightBattery
      );
      if (darkness > 0) {
        // Difficulty scales both base probability and how aggressively darkness increases risk
        const attemptScale = Math.max(0.9, 1 + (5 - DIFFICULTY_CONFIGS[input.difficulty].maxAttempts) * 0.04);
        const triggerChance = Math.min(0.82, cfg.baseChance * darkness * attemptScale);
        if (input.rngValue < triggerChance) {
          const seed = input.variantSeed ?? (input.rngValue * 3.7) % 1;
          const variant = pickVariant(lastVariant, seed);
          triggered = createActiveHallwayJumpscare(roomId!, variant, input.difficulty, seed);
          active = triggered;
          lastVariant = variant;
          cooldownRemaining = cfg.cooldownSeconds;
          totalTriggered += 1;
        }
      }
    }
  }

  return {
    nextState: {
      lastRoomId: roomId,
      cooldownRemaining,
      graceRemaining,
      active,
      lastVariant,
      totalTriggered,
    },
    triggered,
    ended,
  };
}

/**
 * Evaluates frame-by-frame pose, distance, flashlight strobe, and screen glitch values
 * for an active hallway jumpscare.
 */
export function evaluateHallwayJumpscareFrame(scare: ActiveHallwayJumpscare): HallwayJumpscareFrame {
  const p = Math.max(0, Math.min(1, scare.elapsed / Math.max(0.1, scare.duration)));
  const easeOut = 1 - Math.pow(1 - p, 2.4);

  // Brief high-contrast strobe dropouts make the apparition look haunting & unstable
  const strobeWave = Math.sin(scare.elapsed * 58);
  const visible = p < 0.14 || p > 0.86 ? true : strobeWave > -0.62;

  // Sharp attack spike that tapers smoothly out without lingering
  const flashIntensity =
    p < 0.18
      ? Math.min(1, p / 0.1)
      : Math.max(0, Math.pow(1 - (p - 0.18) / 0.82, 1.55)) * (strobeWave > 0.35 ? 1.0 : 0.72);

  // Distance lunge curve
  let distanceAhead = scare.startDist + (scare.endDist - scare.startDist) * easeOut;
  let lateralOffset = scare.sideOffset * (1 - easeOut * 0.85);
  let keeperState: KeeperState = 'ATTACK';
  let keeperAction: KeeperAnimAction = 'attack_strike';
  let keeperActionProgress = Math.min(1, p * 1.3);
  let yawOffset = Math.sin(scare.elapsed * 32) * 0.08;

  if (scare.variant === 'corridor_rush') {
    if (p < 0.3) {
      distanceAhead = scare.startDist;
      keeperState = 'SEARCH';
      keeperAction = 'angry';
      keeperActionProgress = p / 0.3;
    } else {
      const rushP = (p - 0.3) / 0.7;
      const rushEase = rushP * rushP;
      distanceAhead = scare.startDist + (scare.endDist - scare.startDist) * rushEase;
      keeperState = 'CHASE';
      keeperAction = rushP > 0.6 ? 'attack_strike' : 'run';
      keeperActionProgress = Math.min(1, rushP * 1.25);
    }
    lateralOffset = scare.sideOffset * (1 - p);
  } else if (scare.variant === 'shadow_glance') {
    distanceAhead = scare.startDist + (scare.endDist - scare.startDist) * Math.sin(p * Math.PI * 0.5);
    keeperState = 'ATTACK';
    keeperAction = p < 0.45 ? 'angry' : 'attack_windup';
    keeperActionProgress = Math.min(1, p * 1.15);
    yawOffset = (scare.sideOffset >= 0 ? -0.18 : 0.18) + Math.sin(scare.elapsed * 42) * 0.06;
  }

  const fovBoost = Math.sin(Math.min(1, p * 1.4) * Math.PI) * 12.5;
  const cameraRoll = Math.sin(scare.elapsed * 44) * 0.11 * flashIntensity;
  const flashlightFlicker = p < 0.85 ? (strobeWave > 0.2 ? 0.06 : strobeWave < -0.5 ? 1.2 : 0.28) : 1.0;

  return {
    flashIntensity,
    visible,
    distanceAhead,
    lateralOffset,
    yawOffset,
    fovBoost,
    cameraRoll,
    flashlightFlicker,
    keeperState,
    keeperAction,
    keeperActionProgress,
    lanternColorHex: p < 0.45 ? 0xff2818 : 0xff6b24,
    lanternIntensity: 3.8 + flashIntensity * 4.2,
  };
}
