import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeCandleShadowState,
  computeLowHealthSeverity,
  computeRadialDarkness,
  evaluateScreenEffectsFrame,
} from '../engine/screenEffects';

test('computeLowHealthSeverity scales cleanly with remaining Nights and injury flashes', () => {
  // Full health (4/4 or 3/3) has zero persistent blood stains
  assert.equal(computeLowHealthSeverity(4, 4), 0);
  assert.equal(computeLowHealthSeverity(3, 3), 0);
  // Mid-low remaining nights shows moderate dried staining
  assert.ok(computeLowHealthSeverity(2, 4) > 0.35);
  assert.ok(computeLowHealthSeverity(2, 4) < 0.7);
  // Final Night (1 remaining) triggers critical heavy blood staining
  assert.ok(computeLowHealthSeverity(1, 4) >= 0.85);
  assert.ok(computeLowHealthSeverity(1, 2) >= 0.85);
  // Instant damage or death overrides up toward maximum severity
  assert.ok(computeLowHealthSeverity(4, 4, 0.9, 0) >= 0.8);
  assert.equal(computeLowHealthSeverity(4, 4, 0, 1.0), 1.0);
});

test('computeCandleShadowState flickers organically and weakens when power or outdoors', () => {
  const darkA = computeCandleShadowState(1.2, 'basement', false, false);
  const darkB = computeCandleShadowState(2.7, 'basement', false, false);
  const lit = computeCandleShadowState(1.2, 'ground', true, true);
  const outdoor = computeCandleShadowState(1.2, 'outdoor', false, false);

  assert.ok(darkA.pulse > 0.1 && darkA.pulse <= 1);
  assert.ok(Math.abs(darkA.swayX - darkB.swayX) > 0.01 || Math.abs(darkA.pulse - darkB.pulse) > 0.01);
  assert.ok(darkA.shadowAlpha > lit.shadowAlpha, 'dark basement shadows should outweigh lit room');
  assert.ok(darkA.shadowAlpha > outdoor.shadowAlpha, 'indoor shadows should outweigh outdoor grounds');
  assert.ok(darkA.warmth > lit.warmth);
});

test('computeRadialDarkness intensifies in basement, hiding, darkness, low health, and fear', () => {
  const safeLit = computeRadialDarkness('ground', true, true, false, 0, 0.9, 0, 0);
  const darkBasement = computeRadialDarkness('basement', false, false, false, 0, 0.65, 0, 0);
  const hidingScared = computeRadialDarkness('ground', false, false, true, 0.9, 0.4, 0.88, 0);

  assert.ok(darkBasement.strength > safeLit.strength);
  assert.ok(darkBasement.innerRadius < safeLit.innerRadius);
  assert.ok(hidingScared.strength > darkBasement.strength);
  assert.ok(hidingScared.innerRadius < darkBasement.innerRadius);
  assert.ok(hidingScared.strength <= 0.96);
  assert.ok(hidingScared.innerRadius >= 0.18);
});

test('evaluateScreenEffectsFrame combines darkness, candle shadows, fear, and blood cleanly', () => {
  const healthy = evaluateScreenEffectsFrame({
    elapsedTime: 3.1,
    floor: 'ground',
    powerRestored: true,
    hasLitFlashlight: true,
    isHiding: false,
    fear: 0,
    attemptsRemaining: 4,
    maxAttempts: 4,
    damageFlash: 0,
    deathProgress: 0,
    jumpscareIntensity: 0,
    cameraTrauma: 0,
  });

  const critical = evaluateScreenEffectsFrame({
    elapsedTime: 3.1,
    floor: 'basement',
    powerRestored: false,
    hasLitFlashlight: false,
    isHiding: false,
    fear: 0.72,
    attemptsRemaining: 1,
    maxAttempts: 4,
    damageFlash: 0.2,
    deathProgress: 0,
    jumpscareIntensity: 0,
    cameraTrauma: 0.3,
  });

  assert.equal(healthy.bloodIntensity, 0);
  assert.ok(critical.bloodIntensity >= 0.85);
  assert.ok(critical.vignetteStrength > healthy.vignetteStrength);
  assert.ok(critical.candle.shadowAlpha > healthy.candle.shadowAlpha);
  assert.ok(critical.grain > healthy.grain);
});
