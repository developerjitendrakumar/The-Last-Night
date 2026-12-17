import assert from 'node:assert/strict';
import test from 'node:test';
import { ARCHIVE_COMBINATION, ITEM_CATALOG, createInitialPuzzleState } from '../core/constants';
import { FLOOR_LEVELS, buildMansionBlueprint } from '../engine/mansionData';
import {
  CHECKPOINT_DEFS,
  ITEM_PURPOSE_MAP,
  buildDroppedItemsList,
  computeSafeDropPosition,
  getAutoMilestoneCheckpoint,
  getUnassignedItems,
  isDroppedPositionValid,
  pickSafeKeeperRespawn,
  resolveCheckpoint,
  sanitizeDroppedItems,
} from '../mechanics/gameplaySystems';
import { NavGraph } from '../navigation/navGraph';
import { hasLineOfSight, resolveHorizontalCollision } from '../physics/collision';
import {
  computeCampaignAct,
  getCurrentObjective,
  interactWithPuzzleStation,
} from '../puzzles/puzzleEngine';

const blueprint = buildMansionBlueprint();
const navGraph = new NavGraph(blueprint.navNodes);

test('Every single item in ITEM_CATALOG has an explicit verified purpose and real world target', () => {
  assert.equal(getUnassignedItems().length, 0, 'No catalog item may be unassigned');
  assert.equal(Object.keys(ITEM_PURPOSE_MAP).length, ITEM_CATALOG.length);

  const doorMap = new Map(blueprint.doors.map((d) => [d.id, d]));
  const stationIds = new Set<string>(blueprint.puzzleStations.map((s) => s.id));

  for (const item of ITEM_CATALOG) {
    const purpose = ITEM_PURPOSE_MAP[item.id];
    assert.ok(purpose, `Missing purpose for ${item.id}`);
    if (purpose.targetType === 'door') {
      const door = doorMap.get(purpose.targetId);
      assert.ok(door, `Door ${purpose.targetId} must exist for item ${item.id}`);
      assert.equal(
        door.requiredKeyId,
        item.id,
        `Door ${door.id} must require ${item.id}`
      );
    } else if (purpose.targetType === 'station') {
      assert.ok(
        stationIds.has(purpose.targetId),
        `Station ${purpose.targetId} must exist for item ${item.id}`
      );
    }
  }
});

test('Secret passages and tool-sealed attic barrier doors exist and connect navigable rooms', () => {
  const doorMap = new Map(blueprint.doors.map((d) => [d.id, d]));

  const secretN = doorMap.get('door_secret_passage_n');
  const secretS = doorMap.get('door_secret_passage_s');
  const atticBoarded = doorMap.get('door_attic_storage');
  const atticHidden = doorMap.get('door_hidden_attic');

  assert.ok(secretN?.isSecret, 'North secret passage panel must exist and be marked secret');
  assert.ok(secretS?.isSecret, 'South secret passage panel must exist and be marked secret');
  assert.equal(atticBoarded?.barrierType, 'boards');
  assert.equal(atticBoarded?.requiredKeyId, 'hammer');
  assert.equal(atticHidden?.barrierType, 'bolted_panel');
  assert.equal(atticHidden?.requiredKeyId, 'screwdriver');

  // Verify NavGraph connects Music Room -> Hidden Passage -> Abandoned Nursery and Main Attic -> Hidden Attic Room
  const musicNode = blueprint.navNodes.find((n) => n.roomId === 'music_room');
  const nurseryNode = blueprint.navNodes.find((n) => n.roomId === 'abandoned_nursery');
  const atticNode = blueprint.navNodes.find((n) => n.roomId === 'main_attic');
  const hiddenAtticNode = blueprint.navNodes.find((n) => n.roomId === 'hidden_attic_room');

  assert.ok(musicNode && nurseryNode && atticNode && hiddenAtticNode);
  const secretPath = navGraph.findPath(musicNode.id, nurseryNode.id);
  assert.ok(secretPath.length >= 2, 'Secret passage route must be navigable');
  const hiddenPath = navGraph.findPath(atticNode.id, hiddenAtticNode.id);
  assert.ok(hiddenPath.length >= 2, 'Hidden attic must be navigable');
});

test('Anti-softlock safe item drop never clips inside walls or across closed doors', () => {
  const closedDoors = new Set<string>();
  // Stand pressed close to the Guest Bedroom east wall (-8) facing east into the closed Guest Bedroom Door
  const nearWallPos = { x: -8.55, y: 0, z: 7.0 };
  const facingEastYaw = -Math.PI / 2;

  const dropPos = computeSafeDropPosition(
    nearWallPos,
    facingEastYaw,
    blueprint.colliders,
    closedDoors,
    blueprint.stairs,
    FLOOR_LEVELS
  );

  // Must remain on the player's side of the wall (x < -8.0) and never clip into a collider
  assert.ok(dropPos.x < -8.05, `Dropped item crossed wall/closed door: x=${dropPos.x}`);
  assert.ok(
    isDroppedPositionValid(dropPos, blueprint.colliders, closedDoors),
    'Dropped item position must pass collision validity check'
  );
  assert.ok(
    hasLineOfSight(
      { x: nearWallPos.x, y: nearWallPos.y + 0.65, z: nearWallPos.z },
      { x: dropPos.x, y: dropPos.y + 0.45, z: dropPos.z },
      blueprint.colliders,
      closedDoors
    ),
    'Player must retain line of sight to dropped item'
  );

  // Sanitizer recovers out-of-bounds or wall-embedded items cleanly
  const { validDropped, recoveredIds } = sanitizeDroppedItems(
    {
      guest_room_key: dropPos,
      basement_key: { x: 99, y: 0, z: 99 }, // out of bounds
      garage_key: { x: -8.0, y: 0.16, z: 7.0 }, // embedded inside wall/closed door
    },
    blueprint.colliders,
    closedDoors
  );
  assert.ok(validDropped.guest_room_key, 'Valid drop must be preserved');
  assert.ok(recoveredIds.includes('basement_key'), 'Out-of-bounds drop must be recovered');
  assert.ok(recoveredIds.includes('garage_key'), 'Collider-embedded drop must be recovered');

  const list = buildDroppedItemsList(validDropped, blueprint.rooms);
  assert.equal(list.length, 1);
  assert.equal(list[0].roomId, 'guest_bedroom');
});

test('Checkpoints are collision-free, auto-advance on milestones, and keep Keeper >= 14m away on respawn', () => {
  const closedDoors = new Set<string>();
  for (const cp of CHECKPOINT_DEFS) {
    assert.equal(resolveCheckpoint(cp.id).id, cp.id);
    const col = resolveHorizontalCollision(
      cp.spawnPos.x,
      cp.spawnPos.y,
      cp.spawnPos.z,
      0.34,
      1.72,
      blueprint.colliders,
      closedDoors
    );
    assert.equal(col.collided, false, `Checkpoint ${cp.id} spawn must not collide with walls/furniture`);

    const keeperSpawn = pickSafeKeeperRespawn(
      cp.spawnPos,
      blueprint.navNodes,
      blueprint.keeperSpawn
    );
    const dist = Math.hypot(
      keeperSpawn.x - cp.spawnPos.x,
      (keeperSpawn.y - cp.spawnPos.y) * 2.2,
      keeperSpawn.z - cp.spawnPos.z
    );
    assert.ok(dist >= 14, `Keeper respawn for ${cp.id} must be >= 14m away, got ${dist.toFixed(2)}m`);
  }

  let puzzles = createInitialPuzzleState();
  assert.equal(getAutoMilestoneCheckpoint(puzzles, 'guest_bedroom_spawn'), 'guest_bedroom_spawn');
  puzzles.electrical_power = true;
  assert.equal(getAutoMilestoneCheckpoint(puzzles, 'guest_bedroom_spawn'), 'entrance_hall_hub');
  puzzles.generator = true;
  assert.equal(getAutoMilestoneCheckpoint(puzzles, 'entrance_hall_hub'), 'basement_workshop_hub');
  puzzles.security_system = true;
  assert.equal(getAutoMilestoneCheckpoint(puzzles, 'basement_workshop_hub'), 'upper_hall_landing');
});

test('Objective text and Campaign Act update dynamically with game events', () => {
  let puzzles = createInitialPuzzleState();
  assert.equal(computeCampaignAct(puzzles, false), 1);
  assert.match(getCurrentObjective(puzzles, [], false), /Brass Flashlight/i);
  assert.match(getCurrentObjective(puzzles, ['guest_room_key'], true), /Unlock the Guest Bedroom/i);

  puzzles.locked_bedroom = true;
  assert.equal(computeCampaignAct(puzzles, false), 2);
  assert.match(getCurrentObjective(puzzles, [], true), /Restore Mansion Power/i);

  puzzles.electrical_power = true;
  assert.match(getCurrentObjective(puzzles, [], true), /Generator/i);

  puzzles.generator = true;
  assert.equal(computeCampaignAct(puzzles, false), 3);
  assert.match(getCurrentObjective(puzzles, [], true), /Security Access Card/i);

  puzzles.security_system = true;
  assert.equal(computeCampaignAct(puzzles, false), 4);

  puzzles.archive_code = true;
  assert.equal(computeCampaignAct(puzzles, false), 5);
  assert.match(getCurrentObjective(puzzles, [], true), /Complete an escape route/i);
});

test('Ending A (Main Iron Gate) is independently completable without Garage or Tunnel escape items', () => {
  let puzzles = createInitialPuzzleState();
  puzzles.locked_bedroom = true;

  // Repair Generator (Diesel + Spark Plug)
  let step = interactWithPuzzleStation('generator', puzzles, ['fuel_canister']);
  assert.equal(step.result.success, true);
  puzzles = step.nextPuzzles;

  step = interactWithPuzzleStation('generator', puzzles, ['spark_plug']);
  assert.equal(step.result.success, true);
  puzzles = step.nextPuzzles;
  assert.equal(puzzles.generator, true);

  // Override Security Terminal with Security Card
  step = interactWithPuzzleStation('security_system', puzzles, ['security_card']);
  assert.equal(step.result.success, true);
  assert.equal(step.result.unlockedDoorId, 'door_main_entrance');
  puzzles = step.nextPuzzles;

  // Unlock Archive Vault with 4729 combination
  step = interactWithPuzzleStation('archive_code', puzzles, [], ARCHIVE_COMBINATION);
  assert.equal(step.result.success, true);
  assert.equal(step.result.unlockedDoorId, 'door_locked_archive');
  puzzles = step.nextPuzzles;

  // Escape through Main Iron Gate with Main Gate Key
  step = interactWithPuzzleStation('escape_main_gate', puzzles, ['main_gate_key']);
  assert.equal(step.result.success, true);
  assert.equal(step.result.triggeredEnding, 'main_gate');
});

test('Ending B (Garage Escape Sedan) is independently completable without Security Terminal, Archive, or Tunnel items', () => {
  let puzzles = createInitialPuzzleState();
  puzzles.locked_bedroom = true;

  // Verify Claw Hammer unlocks boarded Attic Storage for Car Battery
  const atticBoarded = blueprint.doors.find((d) => d.id === 'door_attic_storage');
  assert.equal(atticBoarded?.requiredKeyId, 'hammer');

  // Repair Generator
  puzzles = interactWithPuzzleStation('generator', puzzles, ['fuel_canister']).nextPuzzles;
  puzzles = interactWithPuzzleStation('generator', puzzles, ['spark_plug']).nextPuzzles;
  assert.equal(puzzles.generator, true);

  // Drain Water Pump with Pipe Wrench to enter Secret Lab for Ignition Key
  let step = interactWithPuzzleStation('water_system', puzzles, ['wrench']);
  assert.equal(step.result.success, true);
  assert.equal(step.result.unlockedDoorId, 'door_secret_lab');
  puzzles = step.nextPuzzles;

  // Fit 12V Car Battery & start Sedan with Ignition Key
  step = interactWithPuzzleStation('escape_garage_car', puzzles, ['car_battery']);
  assert.equal(step.result.success, true);
  puzzles = step.nextPuzzles;

  step = interactWithPuzzleStation('escape_garage_car', puzzles, ['car_ignition_key']);
  assert.equal(step.result.success, true);
  assert.equal(step.result.triggeredEnding, 'garage');
  assert.equal(puzzles.security_system, false, 'Ending B does not require Security Terminal');
  assert.equal(puzzles.archive_code, false, 'Ending B does not require Locked Archive');
});

test('Ending C (Underground Tunnel) is independently completable without Breaker, Generator, Security, or Car items', () => {
  let puzzles = createInitialPuzzleState();
  puzzles.locked_bedroom = true;

  // Verify Insulated Screwdriver unscrews Hidden Attic Partition for Tunnel Valve Wheel
  const hiddenAttic = blueprint.doors.find((d) => d.id === 'door_hidden_attic');
  assert.equal(hiddenAttic?.requiredKeyId, 'screwdriver');

  // Drain Water Pump with Pipe Wrench
  let step = interactWithPuzzleStation('water_system', puzzles, ['wrench']);
  assert.equal(step.result.success, true);
  puzzles = step.nextPuzzles;

  // Cut chains with Bolt Cutters & open bulkhead with Iron Tunnel Valve Wheel
  step = interactWithPuzzleStation('escape_tunnel_gate', puzzles, ['bolt_cutters']);
  assert.equal(step.result.success, true);
  puzzles = step.nextPuzzles;

  step = interactWithPuzzleStation('escape_tunnel_gate', puzzles, ['tunnel_valve_wheel']);
  assert.equal(step.result.success, true);
  assert.equal(step.result.triggeredEnding, 'secret_tunnel');
  assert.equal(puzzles.electrical_power, false, 'Ending C does not require Electrical Breaker');
  assert.equal(puzzles.generator, false, 'Ending C does not require Diesel Generator');
  assert.equal(puzzles.security_system, false, 'Ending C does not require Security Terminal');
});

test('All collectible items and puzzle stations have non-overlapping hitboxes and are unobstructed', () => {
  const itemHitRadius = 0.58;

  // 1. No two items overlap their 0.58m pickup spheres
  for (let i = 0; i < ITEM_CATALOG.length; i++) {
    for (let j = i + 1; j < ITEM_CATALOG.length; j++) {
      const a = ITEM_CATALOG[i];
      const b = ITEM_CATALOG[j];
      const dist = Math.hypot(
        a.initialPosition.x - b.initialPosition.x,
        a.initialPosition.y - b.initialPosition.y,
        a.initialPosition.z - b.initialPosition.z
      );
      assert.ok(
        dist >= itemHitRadius * 2,
        `Items ${a.id} and ${b.id} pickup hitboxes overlap (dist=${dist.toFixed(2)}m)`
      );
    }
  }

  // 2. No puzzle station hitMesh box engulfs or overlaps any collectible item sphere
  for (const st of blueprint.puzzleStations) {
    const isWallPanel =
      st.id === 'electrical_power' || st.id === 'security_system' || st.id === 'archive_code';
    const hx = st.id === 'secret_laboratory' ? 0.625 : isWallPanel ? 0.28 : 0.9;
    const hy = st.id === 'secret_laboratory' ? 0.675 : isWallPanel ? 0.725 : 0.9;
    const hz = st.id === 'secret_laboratory' ? 0.475 : isWallPanel ? 0.625 : 0.9;

    for (const item of ITEM_CATALOG) {
      const cx = Math.max(st.position.x - hx, Math.min(item.initialPosition.x, st.position.x + hx));
      const cy = Math.max(st.position.y - hy, Math.min(item.initialPosition.y, st.position.y + hy));
      const cz = Math.max(st.position.z - hz, Math.min(item.initialPosition.z, st.position.z + hz));
      const distToStation = Math.hypot(
        item.initialPosition.x - cx,
        item.initialPosition.y - cy,
        item.initialPosition.z - cz
      );
      assert.ok(
        distToStation >= itemHitRadius,
        `Station ${st.id} hitbox overlaps item ${item.id} (clearance=${distToStation.toFixed(2)}m)`
      );
    }
  }

  // 3. No item spawns inside a vision-blocking collider
  for (const item of ITEM_CATALOG) {
    const { x, y, z } = item.initialPosition;
    for (const c of blueprint.colliders) {
      if (!c.blocksVision) continue;
      const inside =
        x > c.minX + 0.02 &&
        x < c.maxX - 0.02 &&
        y > c.minY + 0.02 &&
        y < c.maxY - 0.02 &&
        z > c.minZ + 0.02 &&
        z < c.maxZ - 0.02;
      assert.equal(inside, false, `Item ${item.id} spawns inside vision-blocking collider ${c.id}`);
    }
  }
});

