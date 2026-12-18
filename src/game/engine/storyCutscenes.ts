import type {
  Difficulty,
  EndingId,
  FloorId,
  KeeperAnimAction,
  KeeperState,
  Vec3,
} from '../core/types';
import { DIFFICULTY_CONFIGS } from '../core/constants';

export type StoryCutsceneKind = 'intro' | 'ending';

export type StoryCutscenePhase =
  | 'arrival'
  | 'ambush'
  | 'blackout'
  | 'awakening'
  | 'escape_departure'
  | 'keeper_rage';

export interface StoryCutsceneKeyframe {
  kind: StoryCutsceneKind;
  phase: StoryCutscenePhase;
  elapsed: number;
  duration: number;
  progress: number;
  cameraPos: Vec3;
  lookTarget: Vec3;
  cameraRoll: number;
  fov: number;
  /** 0 = transparent, 1 = solid black screen (used for blink/fade/ambush blackout) */
  fadeAlpha: number;
  /** 0..1 crimson impact flash */
  damageFlash: number;
  floor: FloorId;
  caption: string;
  subtitle: string;
  allowSkip: boolean;
  keeperVisible: boolean;
  keeperPos: Vec3;
  keeperYaw: number;
  keeperState: KeeperState;
  keeperAction: KeeperAnimAction;
  keeperSpeed: number;
  keeperActionProgress: number;
  gateOpenAmount: number;
  carPos?: Vec3;
  carYaw?: number;
  carHeadlights?: boolean;
}

export const INTRO_STORY_DURATION = 16.0;
export const ENDING_STORY_DURATION = 11.2;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    z: lerp(a.z, b.z, t),
  };
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * clamp01(t);
}

export function getIntroWelcomeSpeech(difficulty: Difficulty): string {
  const nights = DIFFICULTY_CONFIGS[difficulty].maxAttempts;
  switch (difficulty) {
    case 'easy':
      return `Sleepy little mouse... wake up... You have ${nights} nights... to play inside my house...`;
    case 'normal':
      return `Heh heh... wake up, little guest... You have ${nights} nights... and I hear every single sound...`;
    case 'hard':
      return `Only ${nights} nights left in the dark... Drop just one thing... and I come running...`;
    case 'nightmare':
      return `Only ${nights} nights... Do not even breathe... Nobody ever leaves my house alive...`;
  }
}

export function evaluateIntroStoryKeyframe(
  elapsedRaw: number,
  difficulty: Difficulty,
  baseFov = 68
): StoryCutsceneKeyframe {
  const t = Math.max(0, Math.min(INTRO_STORY_DURATION, elapsedRaw));
  const nights = DIFFICULTY_CONFIGS[difficulty].maxAttempts;
  const diffLabel = DIFFICULTY_CONFIGS[difficulty].label;
  const subtitle = `${diffLabel} · ${nights} Night${nights === 1 ? '' : 's'}`;

  // SHOT 1 (0.0 .. 5.4s): Walking up the rain-swept forest road toward the mansion porch
  if (t < 5.4) {
    const p = t / 5.4;
    const stepBob = Math.sin(t * 7.2) * 0.042;
    const stepSway = Math.cos(t * 3.6) * 0.055;

    // Curve smoothly from gate (x=0, z=36) around courtyard fountain (z=17.4..21.6, x=-2.1..2.1) onto porch steps
    let camX = 0;
    let camZ = 36.2;
    if (p < 0.45) {
      const k = p / 0.45;
      camX = lerp(0.0, 2.75, smoothstep(k)) + stepSway;
      camZ = lerp(36.2, 23.2, k);
    } else {
      const k = (p - 0.45) / 0.55;
      camX = lerp(2.75, 0.2, smoothstep(k)) + stepSway;
      camZ = lerp(23.2, 16.7, k);
    }

    const fadeIn = t < 0.85 ? 1 - smoothstep(t / 0.85) : 0;

    // Look smoothly up across the wet cobblestone courtyard toward the lit facade and porch doors
    return {
      kind: 'intro',
      phase: 'arrival',
      elapsed: t,
      duration: INTRO_STORY_DURATION,
      progress: t / INTRO_STORY_DURATION,
      cameraPos: { x: camX, y: 1.62 + stepBob, z: camZ },
      lookTarget: { x: lerp(0.1, 0, smoothstep(p)), y: lerp(4.5, 2.35, p), z: 13.5 },
      cameraRoll: Math.sin(t * 3.6) * 0.012,
      fov: baseFov - 2,
      fadeAlpha: fadeIn,
      damageFlash: 0,
      floor: 'outdoor',
      caption: 'Lost in the storm, you follow the forest road to Blackwood Manor.',
      subtitle,
      allowSkip: t >= 0.4,
      keeperVisible: false,
      keeperPos: { x: 0, y: 0, z: 22.0 },
      keeperYaw: Math.PI,
      keeperState: 'PATROL',
      keeperAction: 'walk',
      keeperSpeed: 1.5,
      keeperActionProgress: 0,
      gateOpenAmount: 0.58,
    };
  }

  // SHOT 2 (5.4 .. 9.4s): Stepping onto the porch, turning around to see The Keeper lunging!
  if (t < 9.4) {
    const localT = t - 5.4; // 0..4.0s
    const walkStop = clamp01(localT / 0.8);
    const camPos: Vec3 = {
      x: lerp(0.2, 0.0, walkStop),
      y: 1.56 + Math.sin(t * 7.2) * 0.032 * (1 - walkStop),
      z: lerp(16.7, 14.95, walkStop),
    };

    // Between 0.85s..1.65s inside this shot, whip 180 deg back toward the dark courtyard behind you
    const turnT = smoothstep((localT - 0.85) / 0.82);
    const forwardTarget: Vec3 = { x: 0.0, y: 1.8, z: 12.2 };
    const ambushTarget: Vec3 = { x: 0.0, y: 1.66, z: 17.2 };
    // Swing look vector smoothly past -X side so rotation feels organic (not snapping through floor)
    let lookTarget: Vec3;
    if (turnT < 0.5) {
      const a = turnT * 2;
      lookTarget = lerpVec3(forwardTarget, { x: -4.0, y: 1.65, z: 15.0 }, a);
    } else {
      const a = (turnT - 0.5) * 2;
      lookTarget = lerpVec3({ x: -4.0, y: 1.65, z: 15.0 }, ambushTarget, a);
    }

    // Keeper storms forward from courtyard (z = 21.6 -> 17.05) keeping raised iron hook clearly inside letterbox frame
    const approachT = smoothstep(localT / 2.95);
    const keeperPos: Vec3 = {
      x: 0.0,
      y: 0,
      z: lerp(21.6, 17.05, approachT),
    };
    let keeperAction: KeeperAnimAction = 'run';
    let keeperActionProgress = 0;
    let keeperState: KeeperState = 'CHASE';
    let keeperSpeed = 3.8;
    if (localT >= 2.0 && localT < 2.8) {
      keeperAction = 'attack_windup';
      keeperState = 'ATTACK';
      keeperSpeed = 1.4;
      keeperActionProgress = (localT - 2.0) / 0.8;
    } else if (localT >= 2.8) {
      keeperAction = 'attack_strike';
      keeperState = 'ATTACK';
      keeperSpeed = 0.4;
      keeperActionProgress = Math.min(1, (localT - 2.8) / 0.55);
    }

    const hitWindow = clamp01((localT - 2.98) / 0.25);
    const blackoutFade = smoothstep((localT - 3.12) / 0.55);
    const cameraRoll = hitWindow * 0.46;
    const pitchLift = hitWindow * 0.22;

    return {
      kind: 'intro',
      phase: 'ambush',
      elapsed: t,
      duration: INTRO_STORY_DURATION,
      progress: t / INTRO_STORY_DURATION,
      cameraPos: {
        x: camPos.x,
        y: camPos.y - hitWindow * 0.35,
        z: camPos.z,
      },
      lookTarget: {
        x: lookTarget.x,
        y: lookTarget.y + pitchLift,
        z: lookTarget.z,
      },
      cameraRoll,
      fov: lerp(baseFov - 2, baseFov + 8, clamp01((localT - 2.4) / 0.8)),
      fadeAlpha: blackoutFade,
      damageFlash: localT >= 2.95 ? Math.max(0, 1 - (localT - 2.95) * 0.85) : 0,
      floor: 'outdoor',
      caption:
        localT < 1.3
          ? 'The front doors are bolted from within...'
          : 'Heavy footsteps crush the gravel right behind you!',
      subtitle,
      allowSkip: true,
      keeperVisible: true,
      keeperPos,
      keeperYaw: Math.PI, // facing -Z directly toward player on porch
      keeperState,
      keeperAction,
      keeperSpeed,
      keeperActionProgress,
      gateOpenAmount: 0.42,
    };
  }

  // SHOT 2.5 (9.4 .. 10.6s): Pure blackout beat after impact
  if (t < 10.6) {
    return {
      kind: 'intro',
      phase: 'blackout',
      elapsed: t,
      duration: INTRO_STORY_DURATION,
      progress: t / INTRO_STORY_DURATION,
      cameraPos: { x: -12.6, y: 0.72, z: 10.8 },
      lookTarget: { x: -12.2, y: 3.1, z: 8.8 },
      cameraRoll: 0.22,
      fov: baseFov - 4,
      fadeAlpha: 1,
      damageFlash: 0,
      floor: 'ground',
      caption: 'Everything goes dark...',
      subtitle,
      allowSkip: true,
      keeperVisible: true,
      keeperPos: { x: -6.4, y: 0, z: 4.5 },
      keeperYaw: 0,
      keeperState: 'PATROL',
      keeperAction: 'walk',
      keeperSpeed: 1.5,
      keeperActionProgress: 0,
      gateOpenAmount: 0,
    };
  }

  // SHOT 3 (10.6 .. 16.0s): Groggy blink awake in Guest Bedroom, rising cleanly into playerSpawn
  const wakeT = t - 10.6; // 0..5.4s
  const wakeNorm = clamp01(wakeT / 5.4);
  const sitUp = smoothstep((wakeT - 0.85) / 2.6);
  const settleSpawn = smoothstep((wakeT - 3.3) / 1.8);

  // Subtle sleepy eye blink at wakeT = 1.05..1.55s
  const openIn = 1 - smoothstep(wakeT / 0.95);
  const blinkWave =
    wakeT > 0.95 && wakeT < 1.6 ? Math.sin(((wakeT - 0.95) / 0.65) * Math.PI) * 0.68 : 0;
  const fadeAlpha = Math.max(openIn, blinkWave);

  // Rise seamlessly into exact Guest Bedroom playerSpawn { x: -11.9, y: 1.56, z: 9.4, yaw: 0.08 }
  const startPos: Vec3 = { x: -12.65, y: 0.72, z: 10.85 };
  const spawnEyePos: Vec3 = { x: -11.9, y: 1.56, z: 9.4 };
  const camPos = lerpVec3(startPos, spawnEyePos, smoothstep((wakeT - 0.7) / 3.8));

  const lookCeiling: Vec3 = { x: -12.2, y: 2.95, z: 8.4 };
  const lookDeskAndDoor: Vec3 = {
    x: lerp(-12.2, -11.9 - Math.sin(0.08) * 6.0, settleSpawn),
    y: lerp(1.15, 1.56 - 0.3, settleSpawn),
    z: lerp(6.2, 9.4 - Math.cos(0.08) * 6.0, settleSpawn),
  };
  const lookTarget = lerpVec3(lookCeiling, lookDeskAndDoor, sitUp);

  // Outside locked door (z=7.0, x=-8), Keeper walks slowly along corridor (x=-6.2, z=4.2..10.2)
  const keeperWalkZ = lerp(4.2, 10.2, wakeNorm);

  return {
    kind: 'intro',
    phase: 'awakening',
    elapsed: t,
    duration: INTRO_STORY_DURATION,
    progress: t / INTRO_STORY_DURATION,
    cameraPos: camPos,
    lookTarget,
    cameraRoll: (1 - sitUp) * 0.16,
    fov: lerp(baseFov - 5, baseFov, sitUp),
    fadeAlpha,
    damageFlash: 0,
    floor: 'ground',
    caption:
      wakeT < 2.6
        ? 'Day 1 — You awaken locked inside the Guest Bedroom.'
        : `Find the key and escape before all ${nights} night${nights === 1 ? '' : 's'} expire.`,
    subtitle,
    allowSkip: true,
    keeperVisible: true,
    keeperPos: { x: -6.2, y: 0, z: keeperWalkZ },
    keeperYaw: 0,
    keeperState: 'PATROL',
    keeperAction: 'walk',
    keeperSpeed: 1.4,
    keeperActionProgress: 0,
    gateOpenAmount: 0,
  };
}

export function evaluateEndingStoryKeyframe(
  elapsedRaw: number,
  endingId: EndingId,
  baseFov = 68
): StoryCutsceneKeyframe {
  const t = Math.max(0, Math.min(ENDING_STORY_DURATION, elapsedRaw));
  const split = 5.2;

  // PART 1 (0.0 .. 5.2s): Prove the player has left the mansion grounds behind
  if (t < split) {
    const p = t / split;
    const cutFlashOut = t > split - 0.35 ? smoothstep((t - (split - 0.35)) / 0.35) : 0;

    if (endingId === 'garage') {
      // Vintage sedan leaves the garage carport (x=22, z=-8.5), sweeps through courtyard & out the open gate onto the road
      const routeT = smoothstep(p);
      let carX = 22.0;
      let carZ = -8.5;
      let carYaw = 0;

      if (routeT < 0.42) {
        const k = routeT / 0.42;
        carX = 22.0;
        carZ = lerp(-8.5, 16.0, k);
        carYaw = 0;
      } else if (routeT < 0.72) {
        const k = (routeT - 0.42) / 0.3;
        const s = smoothstep(k);
        carX = lerp(22.0, 1.2, s);
        carZ = lerp(16.0, 26.5, s);
        carYaw = lerpAngle(0, -1.05, Math.sin(k * Math.PI));
      } else {
        const k = (routeT - 0.72) / 0.28;
        carX = lerp(1.2, 0.0, smoothstep(k));
        carZ = lerp(26.5, 45.0, k);
        carYaw = 0;
      }

      const camPos: Vec3 = {
        x: carX - Math.sin(carYaw) * 6.4 - 2.4 * (1 - p * 0.5),
        y: lerp(2.55, 3.1, p),
        z: carZ - Math.cos(carYaw) * 6.4,
      };

      return {
        kind: 'ending',
        phase: 'escape_departure',
        elapsed: t,
        duration: ENDING_STORY_DURATION,
        progress: t / ENDING_STORY_DURATION,
        cameraPos: camPos,
        lookTarget: { x: carX, y: 1.1, z: carZ + 3.0 },
        cameraRoll: 0,
        fov: baseFov + 4,
        fadeAlpha: Math.max(t < 0.4 ? 1 - t / 0.4 : 0, cutFlashOut),
        damageFlash: 0,
        floor: 'outdoor',
        caption: 'The sedan tears out of the estate drive into the storm, leaving Blackwood Manor behind.',
        subtitle: 'Ending B — Escaped the Grounds',
        allowSkip: t >= 0.75,
        keeperVisible: true,
        keeperPos: { x: 0.4, y: 0, z: 24.0 },
        keeperYaw: 0,
        keeperState: 'CHASE',
        keeperAction: 'run',
        keeperSpeed: 4.0,
        keeperActionProgress: 0,
        gateOpenAmount: 1.48,
        carPos: { x: carX, y: 0, z: carZ },
        carYaw,
        carHeadlights: true,
      };
    }

    if (endingId === 'secret_tunnel') {
      // Crawl/sprint out of the culvert (-20.5 -> -35.0), climbing clear above the estate iron perimeter fence
      const exitX = lerp(-20.2, -35.5, smoothstep(p));
      const riseY = lerp(-2.4, 2.05, smoothstep(clamp01((p - 0.16) / 0.58)));
      const exitZ = lerp(-8.0, -3.5, smoothstep(clamp01((p - 0.35) / 0.65)));
      const glanceBack = smoothstep((p - 0.36) / 0.42);
      const lookTarget: Vec3 = lerpVec3(
        { x: -46.0, y: riseY + 0.3, z: -5.0 },
        { x: -18.0, y: 2.3, z: -4.0 },
        glanceBack
      );

      return {
        kind: 'ending',
        phase: 'escape_departure',
        elapsed: t,
        duration: ENDING_STORY_DURATION,
        progress: t / ENDING_STORY_DURATION,
        cameraPos: { x: exitX, y: riseY, z: exitZ },
        lookTarget,
        cameraRoll: 0,
        fov: baseFov + 3,
        fadeAlpha: Math.max(t < 0.4 ? 1 - t / 0.4 : 0, cutFlashOut),
        damageFlash: 0,
        floor: exitX < -23.5 ? 'outdoor' : 'basement',
        caption: 'You break clear of the flooded culvert beyond the estate walls into the valley night.',
        subtitle: 'Ending C — Outside the Perimeter',
        allowSkip: t >= 0.75,
        keeperVisible: true,
        keeperPos: { x: -19.5, y: 0, z: -4.8 },
        keeperYaw: -Math.PI * 0.5,
        keeperState: 'CHASE',
        keeperAction: 'run',
        keeperSpeed: 3.6,
        keeperActionProgress: 0,
        gateOpenAmount: 0,
      };
    }

    // main_gate: Sprint cleanly down center driveway clear of open gate leaves, then look straight back at Manor & chasing Keeper
    const forwardZ = lerp(24.5, 42.8, smoothstep(p));
    const glanceBack = smoothstep((p - 0.38) / 0.4);
    let lookTarget: Vec3;
    if (glanceBack < 0.5) {
      lookTarget = lerpVec3({ x: 0, y: 2.0, z: 54 }, { x: -7.5, y: 2.4, z: 38.0 }, glanceBack * 2);
    } else {
      lookTarget = lerpVec3({ x: -7.5, y: 2.4, z: 38.0 }, { x: 0, y: 3.1, z: 16.0 }, (glanceBack - 0.5) * 2);
    }

    return {
      kind: 'ending',
      phase: 'escape_departure',
      elapsed: t,
      duration: ENDING_STORY_DURATION,
      progress: t / ENDING_STORY_DURATION,
      cameraPos: {
        x: Math.sin(t * 2.2) * 0.22 * (1 - glanceBack),
        y: 1.78 + Math.sin(t * 7.8) * 0.04 * (1 - glanceBack) + p * 0.32,
        z: forwardZ,
      },
      lookTarget,
      cameraRoll: 0,
      fov: baseFov + 4,
      fadeAlpha: Math.max(t < 0.4 ? 1 - t / 0.4 : 0, cutFlashOut),
      damageFlash: 0,
      floor: 'outdoor',
      caption: 'You burst past the iron gates onto the forest road, leaving the manor behind.',
      subtitle: 'Ending A — Free of the Estate',
      allowSkip: t >= 0.75,
      keeperVisible: true,
      keeperPos: { x: 0, y: 0, z: lerp(21.0, 28.0, p) },
      keeperYaw: 0,
      keeperState: 'CHASE',
      keeperAction: 'run',
      keeperSpeed: 4.1,
      keeperActionProgress: 0,
      gateOpenAmount: Math.min(1.48, 0.55 + t * 0.85),
    };
  }

  // PART 2 (5.2 .. 11.2s): Cut back to perimeter — The Keeper storms out & stands glaring furiously!
  const rageT = t - split; // 0..6.0s
  const cutInFade = rageT < 0.35 ? 1 - smoothstep(rageT / 0.35) : 0;
  const endFadeOut = t > ENDING_STORY_DURATION - 0.6 ? smoothstep((t - (ENDING_STORY_DURATION - 0.6)) / 0.6) * 0.45 : 0;
  const stalkIn = smoothstep(rageT / 1.15);
  const halted = rageT >= 1.15;

  const subtleZoom = smoothstep(rageT / 5.5);

  if (endingId === 'secret_tunnel') {
    // Positioned at z = -11.4 between fence posts (x = -28), completely clear of wooden post and cypress trees
    const keeperPos: Vec3 = {
      x: lerp(-21.6, -26.35, stalkIn),
      y: 0,
      z: -11.4,
    };
    const camPos: Vec3 = {
      x: lerp(-31.5, -30.0, subtleZoom),
      y: lerp(1.5, 1.44, subtleZoom),
      z: lerp(-11.8, -11.45, subtleZoom),
    };

    return {
      kind: 'ending',
      phase: 'keeper_rage',
      elapsed: t,
      duration: ENDING_STORY_DURATION,
      progress: t / ENDING_STORY_DURATION,
      cameraPos: camPos,
      lookTarget: { x: keeperPos.x, y: 1.64, z: keeperPos.z },
      cameraRoll: 0,
      fov: lerp(baseFov - 9, baseFov - 16, subtleZoom),
      fadeAlpha: Math.max(cutInFade, endFadeOut),
      damageFlash: 0,
      floor: 'outdoor',
      caption: 'At the iron fence, The Keeper stops and stares furiously after you into the dark.',
      subtitle: 'He Watches From Within',
      allowSkip: true,
      keeperVisible: true,
      keeperPos,
      keeperYaw: -Math.PI * 0.5, // Facing -X directly toward escaped player
      keeperState: halted ? 'SEARCH' : 'CHASE',
      keeperAction: halted ? 'angry' : 'run',
      keeperSpeed: halted ? 0 : 4.2,
      keeperActionProgress: halted ? clamp01((rageT - 1.15) / 4.2) : 0,
      gateOpenAmount: 0,
    };
  }

  // For both Main Gate & Garage escapes, Keeper reaches the open estate gate & glares down the dark forest road (+Z)
  const keeperPos: Vec3 = {
    x: endingId === 'garage' ? lerp(1.6, 0.25, stalkIn) : 0.22,
    y: 0,
    z: lerp(27.2, 31.7, stalkIn),
  };
  const camPos: Vec3 = {
    x: lerp(0.55, 0.18, subtleZoom),
    y: lerp(1.44, 1.38, subtleZoom),
    z: lerp(34.45, 33.45, subtleZoom),
  };

  return {
    kind: 'ending',
    phase: 'keeper_rage',
    elapsed: t,
    duration: ENDING_STORY_DURATION,
    progress: t / ENDING_STORY_DURATION,
    cameraPos: camPos,
    lookTarget: { x: keeperPos.x, y: 1.64, z: keeperPos.z },
    cameraRoll: 0,
    fov: lerp(baseFov - 10, baseFov - 17, subtleZoom),
    fadeAlpha: Math.max(cutInFade, endFadeOut),
    damageFlash: 0,
    floor: 'outdoor',
    caption: 'At the open gate, The Keeper stands motionless — glaring in fury as you disappear.',
    subtitle: 'Nobody Was Supposed to Leave',
    allowSkip: true,
    keeperVisible: true,
    keeperPos,
    keeperYaw: -0.14, // Slight 3/4 menacing turn facing toward escaped player
    keeperState: halted ? 'SEARCH' : 'CHASE',
    keeperAction: halted ? 'angry' : 'run',
    keeperSpeed: halted ? 0 : 4.5,
    keeperActionProgress: halted ? clamp01((rageT - 1.15) / 4.2) : 0,
    gateOpenAmount: 1.48,
    carPos: endingId === 'garage' ? { x: 0, y: 0, z: 54 } : undefined,
    carYaw: 0,
    carHeadlights: endingId === 'garage',
  };
}
