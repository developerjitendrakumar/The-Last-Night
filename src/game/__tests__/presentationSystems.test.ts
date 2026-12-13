import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDynamicFov,
  computeFlashlightFlicker,
  computeSpatialAudio,
  createInitialStormState,
  getZoneAtmosphere,
  stepLightningStorm,
} from '../engine/atmosphere';

test('getZoneAtmosphere distinguishes basement, ground, upper, attic, and outdoor fog & lightning response', () => {
  const basementOff = getZoneAtmosphere('basement', false, 0);
  const basementOn = getZoneAtmosphere('basement', true, 0);
  const outdoorCalm = getZoneAtmosphere('outdoor', false, 0);
  const outdoorFlash = getZoneAtmosphere('outdoor', false, 0.9);
  const groundCalm = getZoneAtmosphere('ground', false, 0);

  assert.ok(basementOff.fogDensity > outdoorCalm.fogDensity, 'basement should have denser fog than outdoors');
  assert.ok(basementOff.fogDensity > groundCalm.fogDensity, 'basement should have denser fog than ground floor');
  assert.ok(basementOn.hemiIntensity > basementOff.hemiIntensity, 'restoring power lifts basement ambient slightly');
  assert.ok(outdoorFlash.moonIntensity > outdoorCalm.moonIntensity + 1.5, 'lightning boosts outdoor moonlight');
  assert.notEqual(outdoorFlash.fogHex, outdoorCalm.fogHex, 'lightning shifts outdoor storm sky/fog tint');
});

test('computeFlashlightFlicker returns zero when off or empty, steady when healthy, and sputters on low battery or Keeper proximity', () => {
  const off = computeFlashlightFlicker(80, 20, 1.0, false);
  assert.equal(off.intensityMultiplier, 0);
  assert.equal(off.coneOpacity, 0);
  assert.equal(off.isFlickering, false);

  const empty = computeFlashlightFlicker(0, 20, 1.0, true);
  assert.equal(empty.intensityMultiplier, 0);

  const healthy = computeFlashlightFlicker(90, 18, 2.5, true);
  assert.equal(healthy.intensityMultiplier, 1);
  assert.equal(healthy.isFlickering, false);
  assert.ok(healthy.coneOpacity > 0);

  // Sample across time when battery is low (< 20%)
  let sawLowDip = false;
  for (let i = 0; i < 60; i++) {
    const res = computeFlashlightFlicker(8, 20, i * 0.05, true);
    assert.equal(res.isFlickering, true);
    if (res.intensityMultiplier < 0.75) sawLowDip = true;
  }
  assert.equal(sawLowDip, true, 'low battery must cause visible flashlight sputter dips');

  // Sample across time when Keeper is very close (< 7.5m)
  let sawProximityFlicker = false;
  for (let i = 0; i < 60; i++) {
    const res = computeFlashlightFlicker(95, 2.5, i * 0.05, true);
    if (res.isFlickering && res.intensityMultiplier < 0.85) {
      sawProximityFlicker = true;
    }
  }
  assert.equal(sawProximityFlicker, true, 'nearby Keeper must cause electrical flashlight interference');
});

test('computeSpatialAudio calculates accurate left/right stereo pan, distance rolloff, and floor occlusion', () => {
  const listener = { x: 0, y: 1.68, z: 0 };

  // Listener facing -Z (yaw = 0): +X is right, -X is left, -Z is ahead
  const rightSound = computeSpatialAudio({ x: 5, y: 1.68, z: 0 }, listener, 0, 26);
  const leftSound = computeSpatialAudio({ x: -5, y: 1.68, z: 0 }, listener, 0, 26);
  const frontSound = computeSpatialAudio({ x: 0, y: 1.68, z: -5 }, listener, 0, 26);

  assert.ok(rightSound.pan > 0.9, `expected right pan > 0.9, got ${rightSound.pan}`);
  assert.ok(leftSound.pan < -0.9, `expected left pan < -0.9, got ${leftSound.pan}`);
  assert.ok(Math.abs(frontSound.pan) < 0.05, `expected centered pan for sound ahead, got ${frontSound.pan}`);
  assert.equal(rightSound.sameFloor, true);
  assert.ok(rightSound.gain > 0.5);

  // Beyond max distance -> zero gain
  const tooFar = computeSpatialAudio({ x: 30, y: 1.68, z: 0 }, listener, 0, 26);
  assert.equal(tooFar.gain, 0);

  // Different floor -> attenuated gain and lowpass muffled
  const upstairsSound = computeSpatialAudio({ x: 5, y: 5.4, z: 0 }, listener, 0, 26);
  assert.equal(upstairsSound.sameFloor, false);
  assert.ok(upstairsSound.gain < rightSound.gain, 'different floor should attenuate audio gain');
  assert.ok(upstairsSound.lowpassHz < 1100, 'different floor should muffle frequencies via lowpass');
});

test('computeDynamicFov adjusts smoothly for hiding, sprinting, chasing, and death lunge', () => {
  const base = 70;
  const hiding = computeDynamicFov(base, false, false, true, 0);
  const sprint = computeDynamicFov(base, true, false, false, 0);
  const chase = computeDynamicFov(base, false, true, false, 0);
  const sprintChase = computeDynamicFov(base, true, true, false, 0);
  const deathMid = computeDynamicFov(base, false, false, false, 0.25);

  assert.ok(hiding < base, 'hiding narrows FOV for claustrophobia');
  assert.ok(sprint > base, 'sprinting widens FOV');
  assert.ok(chase > base, 'active chase widens FOV');
  assert.ok(sprintChase <= base + 8.5, 'combined sprint+chase FOV stays bounded');
  assert.ok(deathMid < base, 'death strike initial lunge pulls FOV in tightly');
});

test('stepLightningStorm deterministically triggers a lightning flash and delayed thunder clap', () => {
  let state = createInitialStormState();
  let sawFlash = false;
  let peakFlash = 0;
  let sawThunder = false;

  // Advance 15 seconds in 0.05s steps
  for (let i = 0; i < 300; i++) {
    const step = stepLightningStorm(state, 0.05);
    state = step.nextState;
    if (step.flashIntensity > 0.5) sawFlash = true;
    if (step.flashIntensity > peakFlash) peakFlash = step.flashIntensity;
    if (step.triggerThunder) sawThunder = true;
  }

  assert.equal(sawFlash, true, 'storm should trigger a lightning flash within 15s');
  assert.ok(peakFlash > 0.85, `lightning peak should reach bright intensity, got ${peakFlash}`);
  assert.equal(sawThunder, true, 'delayed thunder clap should fire after the lightning flash');
});
