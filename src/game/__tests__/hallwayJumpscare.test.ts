import assert from 'node:assert/strict';
import test from 'node:test';
import type { RoomDef } from '../core/types';
import {
  computeHallwayDarknessFactor,
  createActiveHallwayJumpscare,
  createInitialHallwayJumpscareState,
  evaluateHallwayJumpscareFrame,
  getHallwayJumpscareConfig,
  isDarkHallwayRoom,
  stepHallwayJumpscare,
} from '../mechanics/hallwayJumpscare';

const UPPER_HALL: RoomDef = {
  id: 'upper_hallway',
  name: 'Upper Hallway',
  floor: 'upper',
  y: 4.2,
  minX: -4,
  maxX: 4,
  minZ: -14,
  maxZ: 12,
  wallColor: 0x39312b,
  floorMaterial: 'carpet',
};

const BASEMENT_HALL: RoomDef = {
  id: 'main_basement',
  name: 'Main Basement',
  floor: 'basement',
  y: -4.2,
  minX: -4,
  maxX: 4,
  minZ: -12,
  maxZ: 12,
  wallColor: 0x2a2c2f,
  floorMaterial: 'concrete',
};

const GUEST_BEDROOM: RoomDef = {
  id: 'guest_bedroom',
  name: 'Guest Bedroom',
  floor: 'ground',
  y: 0,
  minX: -14,
  maxX: -6,
  minZ: 6,
  maxZ: 14,
  wallColor: 0x3a322a,
  floorMaterial: 'wood',
};

function baseInput(overrides: Partial<Parameters<typeof stepHallwayJumpscare>[2]> = {}) {
  return {
    room: BASEMENT_HALL,
    powerRestored: false,
    hasFlashlight: true,
    flashlightOn: true,
    flashlightBattery: 80,
    isHiding: false,
    isCrouching: false,
    isDead: false,
    modalOpen: false,
    keeperState: 'PATROL' as const,
    keeperDistance: 12,
    difficulty: 'normal' as const,
    rngValue: 0.05,
    variantSeed: 0.1,
    ...overrides,
  };
}

test('dark hallway room classification & darkness factor scaling', () => {
  assert.equal(isDarkHallwayRoom(UPPER_HALL), true);
  assert.equal(isDarkHallwayRoom(BASEMENT_HALL), true);
  assert.equal(isDarkHallwayRoom(GUEST_BEDROOM), false);
  assert.equal(isDarkHallwayRoom(undefined), false);

  // Pitch dark when power is off & no flashlight
  assert.equal(computeHallwayDarknessFactor(UPPER_HALL, false, false, false, 0), 1.0);
  // Fully lit non-inherently-dark hallway when power restored and bright flashlight on
  assert.equal(computeHallwayDarknessFactor(UPPER_HALL, true, true, true, 90), 0.0);
  // Inherently dark hallway still carries eerie shadow tension
  assert.ok(computeHallwayDarknessFactor(BASEMENT_HALL, true, true, true, 90) > 0);
  // Safe room is always 0
  assert.equal(computeHallwayDarknessFactor(GUEST_BEDROOM, false, false, false, 0), 0);
});

test('hallway jumpscare respects grace period, gating, and triggers only on room entry', () => {
  let state = createInitialHallwayJumpscareState('normal', 'guest_bedroom');

  // Blocked during initial grace window even on low rng roll
  const duringGrace = stepHallwayJumpscare(state, 0.016, baseInput({ rngValue: 0.01 }));
  assert.equal(duringGrace.triggered, null);

  // Advance past grace inside non-hallway room
  state = { ...createInitialHallwayJumpscareState('normal', 'guest_bedroom'), graceRemaining: 0 };

  // Blocked when hiding
  assert.equal(stepHallwayJumpscare(state, 0.016, baseInput({ isHiding: true })).triggered, null);
  // Blocked when modal open
  assert.equal(stepHallwayJumpscare(state, 0.016, baseInput({ modalOpen: true })).triggered, null);
  // Blocked when dead
  assert.equal(stepHallwayJumpscare(state, 0.016, baseInput({ isDead: true })).triggered, null);
  // Blocked when Keeper is chasing
  assert.equal(stepHallwayJumpscare(state, 0.016, baseInput({ keeperState: 'CHASE' })).triggered, null);
  // Blocked when real Keeper is too close
  assert.equal(stepHallwayJumpscare(state, 0.016, baseInput({ keeperDistance: 3.0 })).triggered, null);
  // Blocked when hallway is brightly lit with restored power & flashlight
  assert.equal(
    stepHallwayJumpscare(state, 0.016, baseInput({ room: UPPER_HALL, powerRestored: true })).triggered,
    null
  );

  // Fires cleanly upon entering dark hallway while eligible
  const fired = stepHallwayJumpscare(state, 0.016, baseInput({ rngValue: 0.05, variantSeed: 0.1 }));
  assert.ok(fired.triggered);
  assert.equal(fired.triggered.roomId, 'main_basement');
  assert.equal(fired.nextState.totalTriggered, 1);
  assert.equal(fired.nextState.cooldownRemaining, getHallwayJumpscareConfig('normal').cooldownSeconds);

  // Never re-triggers merely by staying inside the same room after cooldown expires
  const cooled = { ...fired.nextState, active: null, cooldownRemaining: 0 };
  const stayedInside = stepHallwayJumpscare(cooled, 0.016, baseInput({ room: BASEMENT_HALL, rngValue: 0.01 }));
  assert.equal(stayedInside.triggered, null);
});

test('hallway jumpscare never repeats same variant back-to-back and cleans up on expiry or hiding', () => {
  const ready = {
    ...createInitialHallwayJumpscareState('hard', 'guest_bedroom'),
    graceRemaining: 0,
    lastVariant: 'lunge' as const,
  };
  const first = stepHallwayJumpscare(ready, 0.016, baseInput({ difficulty: 'hard', variantSeed: 0.05 }));
  assert.ok(first.triggered);
  assert.notEqual(first.triggered.variant, 'lunge');

  // Hiding mid-scare cleanly dismisses active apparition
  const hiddenExit = stepHallwayJumpscare(first.nextState, 0.05, baseInput({ isHiding: true }));
  assert.equal(hiddenExit.ended, true);
  assert.equal(hiddenExit.nextState.active, null);

  // Normal expiry across steps clears active state
  let running = first.nextState;
  let sawEnd = false;
  for (let i = 0; i < 12; i++) {
    const step = stepHallwayJumpscare(running, 0.15, baseInput({ difficulty: 'hard' }));
    running = step.nextState;
    if (step.ended) {
      sawEnd = true;
      break;
    }
  }
  assert.equal(sawEnd, true);
  assert.equal(running.active, null);
});

test('difficulty scales jumpscare intensity & cooldown cleanly', () => {
  const easy = getHallwayJumpscareConfig('easy');
  const normal = getHallwayJumpscareConfig('normal');
  const hard = getHallwayJumpscareConfig('hard');
  const nightmare = getHallwayJumpscareConfig('nightmare');

  assert.ok(easy.baseChance < normal.baseChance);
  assert.ok(normal.baseChance < hard.baseChance);
  assert.ok(hard.baseChance < nightmare.baseChance);
  assert.ok(easy.cooldownSeconds > normal.cooldownSeconds);
  assert.ok(normal.cooldownSeconds > hard.cooldownSeconds);
  assert.ok(hard.cooldownSeconds > nightmare.cooldownSeconds);
});

test('evaluateHallwayJumpscareFrame produces crisp lunge, flash spike, and strobe across all variants', () => {
  for (const variant of ['lunge', 'corridor_rush', 'shadow_glance'] as const) {
    const startScare = createActiveHallwayJumpscare('main_basement', variant, 'normal', 0.6);
    const startFrame = evaluateHallwayJumpscareFrame(startScare);
    const midFrame = evaluateHallwayJumpscareFrame({ ...startScare, elapsed: startScare.duration * 0.16 });
    const lateFrame = evaluateHallwayJumpscareFrame({ ...startScare, elapsed: startScare.duration * 0.92 });

    assert.ok(startFrame.distanceAhead > lateFrame.distanceAhead, `${variant} should lunge closer over time`);
    assert.ok(midFrame.flashIntensity > 0.5, `${variant} should spike flash intensity early`);
    assert.ok(lateFrame.flashIntensity < midFrame.flashIntensity, `${variant} should fade out cleanly`);
    assert.equal(lateFrame.flashlightFlicker, 1.0, `${variant} should restore flashlight near end`);
    assert.ok(midFrame.fovBoost > 0, `${variant} should kick camera FOV`);
    assert.ok(startScare.voiceLine.length > 0, `${variant} should include spoken Granny/Grandpa line`);
  }
});
