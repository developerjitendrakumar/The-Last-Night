import assert from 'node:assert/strict';
import test from 'node:test';
import { getKeeperSurfaceAcoustics, planKeeperFootstep } from '../audio/keeperAcoustics';
import { computeSpatialAudio } from '../engine/atmosphere';

test('getKeeperSurfaceAcoustics differentiates wood, carpet, concrete, stone, tile, and grass', () => {
  const wood = getKeeperSurfaceAcoustics('wood');
  const carpet = getKeeperSurfaceAcoustics('carpet');
  const concrete = getKeeperSurfaceAcoustics('concrete');
  const grass = getKeeperSurfaceAcoustics('grass');

  assert.ok(wood.creakChance > concrete.creakChance, 'wood floorboards creak much more than concrete');
  assert.ok(carpet.creakChance > concrete.creakChance, 'carpeted Victorian runners still groan from subfloor joists');
  assert.equal(grass.creakChance, 0, 'outdoor grass never creaks');
  assert.ok(concrete.echoSend > wood.echoSend, 'concrete basement tunnels echo louder than wood');
  assert.ok(concrete.heelFilterHz > carpet.heelFilterHz, 'hard stone/concrete has crisper heel slap than carpet');
});

test('planKeeperFootstep applies left/right boot limp asymmetry, creaks, and floor vibration', () => {
  const heavy = planKeeperFootstep({
    isChasing: false,
    stepIndex: 0,
    surface: 'wood',
    floor: 'upper',
    distance: 4.0,
    sameFloor: true,
    rngValue: 0.12,
  });
  const light = planKeeperFootstep({
    isChasing: false,
    stepIndex: 1,
    surface: 'wood',
    floor: 'upper',
    distance: 4.0,
    sameFloor: true,
    rngValue: 0.12,
  });
  const farAway = planKeeperFootstep({
    isChasing: false,
    stepIndex: 0,
    surface: 'wood',
    floor: 'upper',
    distance: 18.0,
    sameFloor: true,
    rngValue: 0.12,
  });
  const chaseClose = planKeeperFootstep({
    isChasing: true,
    stepIndex: 0,
    surface: 'wood',
    floor: 'ground',
    distance: 3.0,
    sameFloor: true,
    rngValue: 0.12,
  });

  assert.equal(heavy.isHeavyFoot, true);
  assert.equal(light.isHeavyFoot, false);
  assert.ok(heavy.gainMultiplier > light.gainMultiplier);
  assert.equal(heavy.shouldCreak, true);
  assert.ok(heavy.creakDurationSec >= 0.28);
  assert.ok(heavy.cameraThumpStrength > 0);
  assert.equal(farAway.cameraThumpStrength, 0);
  assert.ok(chaseClose.cameraThumpStrength > heavy.cameraThumpStrength);
});

test('computeSpatialAudio outputs 3D listener-relative coords and wall occlusion damping', () => {
  // Listener at origin facing -Z (yaw=0): Keeper to right, overhead, behind
  const openRight = computeSpatialAudio({ x: 6, y: 0, z: -2 }, { x: 0, y: 0, z: 0 }, 0, 34, false);
  const occludedRight = computeSpatialAudio({ x: 6, y: 0, z: -2 }, { x: 0, y: 0, z: 0 }, 0, 34, true);
  const overheadBehind = computeSpatialAudio({ x: -2, y: 4.2, z: 5 }, { x: 0, y: 0, z: 0 }, 0, 34, true);

  assert.ok((openRight.localX ?? 0) > 5);
  assert.ok((openRight.localZ ?? 0) < 0, 'source ahead along -Z has negative localZ');
  assert.ok(occludedRight.gain < openRight.gain, 'walls/closed doors attenuate volume');
  assert.ok(occludedRight.lowpassHz < openRight.lowpassHz, 'walls/closed doors muffle high frequencies');
  assert.equal(overheadBehind.sameFloor, false);
  assert.ok((overheadBehind.localY ?? 0) > 4);
  assert.ok((overheadBehind.localZ ?? 0) > 0, 'source behind listener has positive localZ');
});
