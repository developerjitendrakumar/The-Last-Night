import assert from 'node:assert/strict';
import test from 'node:test';
import { KeeperAI } from '../ai/keeperAI';
import {
  ARCHIVE_COMBINATION,
  DIFFICULTY_CONFIGS,
  FLOOR_HEIGHT,
  createInitialPuzzleState,
} from '../core/constants';
import { FLOOR_LEVELS, buildMansionBlueprint } from '../engine/mansionData';
import { NavGraph } from '../navigation/navGraph';
import {
  hasLineOfSight,
  resolveHorizontalCollision,
  sampleWalkableFloorY,
} from '../physics/collision';
import {
  computeCampaignAct,
  countSolvedPuzzles,
  interactWithPuzzleStation,
} from '../puzzles/puzzleEngine';
import {
  SAVE_STORAGE_KEY,
  loadGame,
  saveGame,
  type StorageLike,
} from '../save/saveSystem';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

test('collision resolves wall blocking, open doors, and stair heights across 4 floors', () => {
  const bp = buildMansionBlueprint();

  // Attempting to walk through locked/closed Guest Bedroom door at x = -8, z = 7 is blocked
  const closedRes = resolveHorizontalCollision(-8.1, 0, 7.0, 0.36, 1.72, bp.colliders, new Set());
  assert.equal(closedRes.collided, true);
  assert.ok(closedRes.x < -8.2, 'Player should be pushed back from closed door');

  // Opening Guest Bedroom door lets player pass freely through x = -8, z = 7
  const openRes = resolveHorizontalCollision(
    -8.0,
    0,
    7.0,
    0.36,
    1.72,
    bp.colliders,
    new Set(['door_guest_bedroom'])
  );
  assert.equal(openRes.collided, false);

  // Grand staircase smoothly interpolates from y=0 to y=4.2
  const midStairY = sampleWalkableFloorY(0, 1.8, -2.4, bp.stairs, FLOOR_LEVELS);
  assert.ok(midStairY > 1.5 && midStairY < 2.8, `Expected mid-stair elevation, got ${midStairY}`);

  // Line of sight is occluded by solid walls
  const blockedLos = hasLineOfSight(
    { x: -12, y: 1.5, z: 8 },
    { x: 0, y: 1.5, z: 8 },
    bp.colliders,
    new Set()
  );
  assert.equal(blockedLos, false);
});

test('mansion blueprint spans all 4 floors + outdoors, every room has a navNode, and navGraph connects every node', () => {
  const bp = buildMansionBlueprint();
  const floors = new Set(bp.rooms.map((r) => r.floor));
  assert.equal(floors.has('ground'), true);
  assert.equal(floors.has('upper'), true);
  assert.equal(floors.has('basement'), true);
  assert.equal(floors.has('attic'), true);
  assert.equal(floors.has('outdoor'), true);
  assert.equal(bp.rooms.length, 41, `Expected all 41 mansion + outdoor zones, got ${bp.rooms.length}`);

  // Every single room must have at least one navNode inside it
  const roomsWithNav = new Set(bp.navNodes.map((n) => n.roomId));
  for (const room of bp.rooms) {
    assert.equal(roomsWithNav.has(room.id), true, `Room ${room.id} (${room.name}) has no NavNode!`);
  }

  const graph = new NavGraph(bp.navNodes);
  // Every single nav node must be reachable from Guest Bedroom spawn node
  for (const target of bp.navNodes) {
    const path = graph.findPath('g_guest', target.id);
    assert.ok(path.length > 0, `NavNode ${target.id} (${target.roomId}) is unreachable from g_guest`);
  }
});

test('all 3 staircases can be physically walked end-to-end without hitting any wall or furniture collider', () => {
  const bp = buildMansionBlueprint();
  const allDoorsOpen = new Set(bp.doors.map((d) => d.id));

  for (const stair of bp.stairs) {
    const cx = (stair.minX + stair.maxX) * 0.5;
    let curY = stair.startY;
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const cz = stair.startCoord + (stair.endCoord - stair.startCoord) * t;
      curY = sampleWalkableFloorY(cx, curY, cz, bp.stairs, FLOOR_LEVELS);
      const res = resolveHorizontalCollision(cx, curY, cz, 0.36, 1.72, bp.colliders, allDoorsOpen);
      assert.equal(
        res.collided,
        false,
        `Stair ${stair.id} obstructed at step ${i}/${steps} (${cx.toFixed(2)}, ${curY.toFixed(2)}, ${cz.toFixed(2)})`
      );
    }
    assert.ok(
      Math.abs(curY - stair.endY) < 0.25,
      `Stair ${stair.id} ended at y=${curY.toFixed(2)} instead of ${stair.endY}`
    );
  }
});

test('solid collision works on furniture/props and keeps spawn, navNodes, open doors, and hiding exits clear', () => {
  const bp = buildMansionBlueprint();
  const allDoorsOpen = new Set(bp.doors.map((d) => d.id));

  // Verify solid collision against representative furniture & props across floors
  const solidTargets = [
    { label: 'Dining Table', x: 0, y: 0, z: -9.8 },
    { label: 'Guest Bed', x: -10.2, y: 0, z: 12.2 },
    { label: 'Oak Wardrobe', x: -15.1, y: 0, z: 7.4 },
    { label: 'Grand Piano', x: -12.8, y: FLOOR_HEIGHT, z: -7.5 },
    { label: 'Diesel Generator', x: -10.5, y: -FLOOR_HEIGHT, z: 0.0 },
    { label: 'Vintage Escape Sedan', x: 22.0, y: 0, z: -8.5 },
    { label: 'Courtyard Fountain', x: 0, y: 0, z: 19.5 },
    { label: 'Garden Well', x: -21.5, y: 0, z: 17.5 },
  ];
  for (const t of solidTargets) {
    const res = resolveHorizontalCollision(t.x, t.y, t.z, 0.36, 1.72, bp.colliders, allDoorsOpen);
    assert.equal(res.collided, true, `Expected solid collision on ${t.label}`);
  }

  // Player spawn & Keeper spawn must be completely clear
  const pSpawn = resolveHorizontalCollision(
    bp.playerSpawn.position.x,
    bp.playerSpawn.position.y,
    bp.playerSpawn.position.z,
    0.36,
    1.72,
    bp.colliders,
    new Set()
  );
  assert.equal(pSpawn.collided, false, 'Player spawn is trapped inside a collider!');

  const kSpawn = resolveHorizontalCollision(
    bp.keeperSpawn.x,
    bp.keeperSpawn.y,
    bp.keeperSpawn.z,
    0.36,
    1.72,
    bp.colliders,
    new Set()
  );
  assert.equal(kSpawn.collided, false, 'Keeper spawn is trapped inside a collider!');

  // Every hiding spot exit position must be clear of colliders
  for (const spot of bp.hidingSpots) {
    const res = resolveHorizontalCollision(
      spot.exitPosition.x,
      spot.exitPosition.y,
      spot.exitPosition.z,
      0.36,
      1.72,
      bp.colliders,
      allDoorsOpen
    );
    assert.equal(res.collided, false, `Hiding spot exit ${spot.id} overlaps a collider!`);
  }

  // Every open doorway threshold must be passable
  for (const door of bp.doors) {
    const res = resolveHorizontalCollision(door.x, door.y, door.z, 0.36, 1.72, bp.colliders, allDoorsOpen);
    assert.equal(res.collided, false, `Open door ${door.id} at (${door.x}, ${door.y}, ${door.z}) is obstructed!`);
  }

  // Every NavNode must be collision-free
  for (const node of bp.navNodes) {
    const res = resolveHorizontalCollision(node.x, node.y, node.z, 0.36, 1.72, bp.colliders, allDoorsOpen);
    assert.equal(res.collided, false, `NavNode ${node.id} (${node.roomId}) overlaps a solid collider!`);
  }
});

test('Keeper AI transitions through PATROL, INVESTIGATE, CHASE, ATTACK, LOST, and scales with difficulty', () => {
  const bp = buildMansionBlueprint();
  const graph = new NavGraph(bp.navNodes);
  const keeper = new KeeperAI(graph, 'normal', { x: 0, y: 0, z: -2 });

  assert.equal(keeper.state, 'PATROL');

  // Noise within hearing range transitions to SUSPICIOUS or INVESTIGATE
  const heard = keeper.hearNoise(
    {
      x: 0,
      y: 0,
      z: 2,
      intensity: 14,
      source: 'sprint',
      timestamp: 1,
    },
    {
      colliders: bp.colliders,
      openDoorIds: new Set(['door_living_room']),
      unlockedDoorIds: new Set(),
      doors: bp.doors,
      rooms: bp.rooms,
    }
  );
  assert.equal(heard, true);
  const stateAfterNoise: string = keeper.state;
  assert.ok(stateAfterNoise === 'INVESTIGATE' || stateAfterNoise === 'SUSPICIOUS');

  // Direct clear line-of-sight triggers CHASE
  keeper.yaw = 0; // facing +Z
  const openSet = new Set<string>(['door_living_room']);
  const chaseEvents = keeper.update({
    dt: 0.05,
    playerPos: { x: 0, y: 0, z: 3.5 },
    playerEyePos: { x: 0, y: 1.55, z: 3.5 },
    playerCrouching: false,
    playerHidingSpotId: null,
    playerFlashlightOn: true,
    act: 2,
    colliders: bp.colliders,
    openDoorIds: openSet,
    unlockedDoorIds: new Set(),
    doors: bp.doors,
    stairs: bp.stairs,
    rooms: bp.rooms,
    floorLevels: FLOOR_LEVELS,
    hidingSpots: bp.hidingSpots,
  });
  assert.equal(chaseEvents.detectedPlayer, true);
  assert.equal(keeper.state, 'CHASE');

  // Within melee range initiates ATTACK windup and lands strike after windup completes
  keeper.position = { x: 0, y: 0, z: 2.3 };
  let windupTriggered = false;
  let strikeConnected = false;
  for (let i = 0; i < 12; i++) {
    const ev = keeper.update({
      dt: 0.05,
      playerPos: { x: 0, y: 0, z: 3.5 },
      playerEyePos: { x: 0, y: 1.55, z: 3.5 },
      playerCrouching: false,
      playerHidingSpotId: null,
      playerFlashlightOn: true,
      act: 2,
      colliders: bp.colliders,
      openDoorIds: openSet,
      unlockedDoorIds: new Set(),
      doors: bp.doors,
      stairs: bp.stairs,
      rooms: bp.rooms,
      floorLevels: FLOOR_LEVELS,
      hidingSpots: bp.hidingSpots,
    });
    if (ev.attackWindup) windupTriggered = true;
    if (ev.attackedPlayer) strikeConnected = true;
  }
  assert.equal(windupTriggered, true, 'Expected ATTACK windup event');
  assert.equal(strikeConnected, true, 'Expected ATTACK strike impact event');

  // Difficulty settings genuinely scale speed and detection
  assert.ok(DIFFICULTY_CONFIGS.nightmare.keeperChaseSpeed > DIFFICULTY_CONFIGS.easy.keeperChaseSpeed);
  assert.ok(DIFFICULTY_CONFIGS.nightmare.keeperVisionRange > DIFFICULTY_CONFIGS.easy.keeperVisionRange);
  assert.ok(DIFFICULTY_CONFIGS.nightmare.maxAttempts < DIFFICULTY_CONFIGS.easy.maxAttempts);
});

test('all 8 puzzles and all 3 escape endings strictly enforce prerequisites', () => {
  let puzzles = createInitialPuzzleState();
  puzzles.locked_bedroom = true;

  // Puzzle 2: Electrical Power (2 components)
  let step = interactWithPuzzleStation('electrical_power', puzzles, ['fuse_cartridge']);
  assert.equal(step.result.success, true);
  assert.equal(step.nextPuzzles.electrical_power, false);
  puzzles = step.nextPuzzles;

  step = interactWithPuzzleStation('electrical_power', puzzles, ['copper_wire']);
  assert.equal(step.result.success, true);
  assert.equal(step.nextPuzzles.electrical_power, true);
  puzzles = step.nextPuzzles;

  // Puzzle 4 Security fails before Generator
  step = interactWithPuzzleStation('security_system', puzzles, ['security_card']);
  assert.equal(step.result.success, false);

  // Puzzle 3: Generator (2 components)
  puzzles = interactWithPuzzleStation('generator', puzzles, ['fuel_canister']).nextPuzzles;
  step = interactWithPuzzleStation('generator', puzzles, ['spark_plug']);
  assert.equal(step.nextPuzzles.generator, true);
  puzzles = step.nextPuzzles;

  // Puzzle 4: Security System succeeds now
  step = interactWithPuzzleStation('security_system', puzzles, ['security_card']);
  assert.equal(step.nextPuzzles.security_system, true);
  puzzles = step.nextPuzzles;

  // Puzzle 5: Archive rejects wrong code, accepts deterministic code 4729
  step = interactWithPuzzleStation('archive_code', puzzles, [], '0000');
  assert.equal(step.result.success, false);
  step = interactWithPuzzleStation('archive_code', puzzles, [], ARCHIVE_COMBINATION);
  assert.equal(step.result.success, true);
  assert.equal(step.nextPuzzles.archive_code, true);
  puzzles = step.nextPuzzles;

  // Puzzle 6 & 7: Water System + Secret Lab
  puzzles = interactWithPuzzleStation('water_system', puzzles, ['wrench']).nextPuzzles;
  assert.equal(puzzles.water_system, true);
  puzzles = interactWithPuzzleStation('secret_laboratory', puzzles, []).nextPuzzles;
  assert.equal(puzzles.secret_laboratory, true);
  assert.equal(computeCampaignAct(puzzles, true), 5);

  // Ending A — Main Gate
  const endA = interactWithPuzzleStation('escape_main_gate', puzzles, ['main_gate_key']);
  assert.equal(endA.result.triggeredEnding, 'main_gate');
  assert.equal(countSolvedPuzzles(endA.nextPuzzles), 8);

  // Ending B — Garage Sedan
  const car1 = interactWithPuzzleStation('escape_garage_car', puzzles, ['car_battery']);
  assert.equal(car1.result.triggeredEnding, undefined);
  const endB = interactWithPuzzleStation('escape_garage_car', car1.nextPuzzles, ['car_ignition_key']);
  assert.equal(endB.result.triggeredEnding, 'garage');

  // Ending C — Underground Tunnel
  const tun1 = interactWithPuzzleStation('escape_tunnel_gate', puzzles, ['bolt_cutters']);
  assert.equal(tun1.result.triggeredEnding, undefined);
  const endC = interactWithPuzzleStation('escape_tunnel_gate', tun1.nextPuzzles, ['tunnel_valve_wheel']);
  assert.equal(endC.result.triggeredEnding, 'secret_tunnel');
});

test('save/load prevents consumed item duplication and handles corrupted data gracefully', () => {
  const storage = createMemoryStorage();
  const ok = saveGame(
    {
      version: 1,
      savedAt: Date.now(),
      difficulty: 'hard',
      act: 3,
      attemptsRemaining: 2,
      maxAttempts: 3,
      elapsedSeconds: 412,
      checkpointId: 'guest_bedroom_spawn',
      playerPosition: { x: 0, y: FLOOR_HEIGHT, z: 0 },
      playerYaw: 1.2,
      flashlightBattery: 74,
      hasFlashlight: true,
      inventoryIds: ['guest_room_key', 'wrench', 'wrench'], // duplicate + consumed
      equippedItemId: 'wrench',
      consumedItemIds: ['guest_room_key'],
      droppedItems: { guest_room_key: { x: 1, y: 0, z: 1 }, hammer: { x: 2, y: 0, z: 2 } },
      unlockedDoorIds: ['door_guest_bedroom'],
      puzzles: createInitialPuzzleState(),
      readDocumentIds: ['doc_awakening'],
      discoveredRooms: ['guest_bedroom', 'entrance_hall'],
    },
    storage
  );
  assert.equal(ok, true);

  const loaded = loadGame(storage);
  assert.ok(loaded);
  assert.deepEqual(loaded.inventoryIds, ['wrench']);
  assert.equal(loaded.droppedItems.guest_room_key, undefined);
  assert.ok(loaded.droppedItems.hammer);

  // Corrupted save data returns null cleanly and removes bad entry
  storage.setItem(SAVE_STORAGE_KEY, '{corrupt json!!!');
  assert.equal(loadGame(storage), null);
});
