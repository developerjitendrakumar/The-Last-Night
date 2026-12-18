import assert from 'node:assert/strict';
import test from 'node:test';
import { KeeperAI, type KeeperUpdateInput } from '../ai/keeperAI';
import { DIFFICULTY_CONFIGS, PLAYER_CONFIG } from '../core/constants';
import type { Difficulty, Vec3 } from '../core/types';
import { FLOOR_LEVELS, buildMansionBlueprint } from '../engine/mansionData';
import { NavGraph } from '../navigation/navGraph';

function makeInput(
  bp: ReturnType<typeof buildMansionBlueprint>,
  overrides: Partial<KeeperUpdateInput> = {}
): KeeperUpdateInput {
  const playerPos: Vec3 = overrides.playerPos ?? { x: -12, y: 0, z: 12 };
  const crouching = overrides.playerCrouching ?? false;
  return {
    dt: 0.05,
    playerPos,
    playerEyePos:
      overrides.playerEyePos ?? {
        x: playerPos.x,
        y: playerPos.y + (crouching ? 1.05 : 1.55),
        z: playerPos.z,
      },
    playerCrouching: crouching,
    playerHidingSpotId: null,
    playerFlashlightOn: false,
    act: 1,
    colliders: bp.colliders,
    openDoorIds: new Set<string>(),
    unlockedDoorIds: new Set<string>(),
    doors: bp.doors,
    stairs: bp.stairs,
    rooms: bp.rooms,
    floorLevels: FLOOR_LEVELS,
    hidingSpots: bp.hidingSpots,
    ...overrides,
  };
}

test('Keeper patrol: PATROL -> IDLE -> PATROL transitions, bounded movement speed, and zero teleporting', () => {
  const bp = buildMansionBlueprint();
  const graph = new NavGraph(bp.navNodes);
  const keeper = new KeeperAI(graph, 'normal', { x: 2.1, y: 0, z: -9.8 }, 2025);
  const openDoors = new Set<string>();
  const unlockedDoors = new Set<string>();

  const seenStates = new Set<string>([keeper.state]);
  let maxSingleTickDist = 0;
  let totalTravelDist = 0;

  // Player safely sealed inside Guest Bedroom behind locked door
  const playerPos = { x: -11.5, y: 0, z: 10.5 };
  for (let i = 0; i < 420; i++) {
    const prev = { ...keeper.position };
    const ev = keeper.update(
      makeInput(bp, {
        dt: 0.05,
        playerPos,
        openDoorIds: openDoors,
        unlockedDoorIds: unlockedDoors,
      })
    );
    if (ev.openedDoorId) {
      openDoors.add(ev.openedDoorId);
    }
    seenStates.add(keeper.state);

    const stepDist = Math.hypot(
      keeper.position.x - prev.x,
      keeper.position.y - prev.y,
      keeper.position.z - prev.z
    );
    if (stepDist > maxSingleTickDist) maxSingleTickDist = stepDist;
    totalTravelDist += stepDist;
  }

  assert.equal(seenStates.has('PATROL'), true, 'Expected PATROL state');
  assert.equal(seenStates.has('IDLE'), true, 'Expected IDLE listening pause during patrol');
  assert.ok(totalTravelDist > 12, `Expected substantial patrol movement, got ${totalTravelDist.toFixed(2)}m`);
  assert.ok(
    maxSingleTickDist < 0.35,
    `Keeper must never teleport! Max single-tick step was ${maxSingleTickDist.toFixed(3)}m`
  );
});

test('Keeper vision: never sees through walls or closed doors, sees when door opens, respects FOV & hiding', () => {
  const bp = buildMansionBlueprint();
  const graph = new NavGraph(bp.navNodes);

  // Guest Bedroom door is at x = -8, z = 7. Place Keeper in Main Bedroom at x = -5.6, z = 7 facing -X.
  const keeper = new KeeperAI(graph, 'normal', { x: -5.6, y: 0, z: 7.0 });
  keeper.yaw = -Math.PI * 0.5; // facing -X

  const playerInsideGuest = { x: -10.2, y: 0, z: 7.0 };

  // 1. Closed Guest Bedroom door blocks vision completely
  const seesThroughClosedDoor = keeper.canSeePlayer(
    makeInput(bp, {
      playerPos: playerInsideGuest,
      openDoorIds: new Set<string>(),
    })
  );
  assert.equal(seesThroughClosedDoor, false, 'Keeper MUST NOT see through a closed door');

  // 2. Opening Guest Bedroom door gives clear LOS through the doorway
  const seesThroughOpenDoor = keeper.canSeePlayer(
    makeInput(bp, {
      playerPos: playerInsideGuest,
      openDoorIds: new Set<string>(['door_guest_bedroom']),
    })
  );
  assert.equal(seesThroughOpenDoor, true, 'Keeper should see player directly through an open doorway');

  // 3. Solid interior wall blocks vision even when door elsewhere is open
  const playerBehindSolidWall = { x: -10.5, y: 0, z: 11.5 };
  keeper.yaw = Math.atan2(
    playerBehindSolidWall.x - keeper.position.x,
    playerBehindSolidWall.z - keeper.position.z
  );
  const seesThroughWall = keeper.canSeePlayer(
    makeInput(bp, {
      playerPos: playerBehindSolidWall,
      openDoorIds: new Set<string>(['door_guest_bedroom']),
    })
  );
  assert.equal(seesThroughWall, false, 'Keeper MUST NOT see through solid walls');

  // 4. Facing opposite direction (+X) outside FOV cannot see player behind back
  keeper.yaw = Math.PI * 0.5;
  const seesBehindBack = keeper.canSeePlayer(
    makeInput(bp, {
      playerPos: playerInsideGuest,
      openDoorIds: new Set<string>(['door_guest_bedroom']),
    })
  );
  assert.equal(seesBehindBack, false, 'Keeper should not see player behind its FOV cone');

  // 5. Player inside a hiding spot is unseen by vision cone
  keeper.yaw = -Math.PI * 0.5;
  const seesHidden = keeper.canSeePlayer(
    makeInput(bp, {
      playerPos: playerInsideGuest,
      playerHidingSpotId: 'hide_guest_wardrobe',
      openDoorIds: new Set<string>(['door_guest_bedroom']),
    })
  );
  assert.equal(seesHidden, false, 'Keeper vision must not see a player hidden inside a hiding spot');
});

test('Keeper doors: never walks through closed unlocked doors (stops & opens), never crosses locked doors', () => {
  const bp = buildMansionBlueprint();
  const graph = new NavGraph(bp.navNodes);

  // Test A: Unlocked closed door (Living Room door at x = -4, z = 1)
  const livingDoor = bp.doors.find((d) => d.id === 'door_living_room');
  assert.ok(livingDoor, 'Expected door_living_room in blueprint');
  assert.equal(livingDoor.locked, false);

  // Start on Entrance Hall side (x = -1.6, z = 1.0)
  const keeperA = new KeeperAI(graph, 'normal', { x: -1.6, y: 0, z: livingDoor.z });
  const openDoorsA = new Set<string>();
  const unlockedDoorsA = new Set<string>();

  // Emit loud drop noise inside Living Room (x = -9.0, z = 1.0)
  const heardA = keeperA.hearNoise(
    { x: -9.0, y: 0, z: livingDoor.z, intensity: 18, source: 'drop', timestamp: 1 },
    { colliders: bp.colliders, openDoorIds: openDoorsA, unlockedDoorIds: unlockedDoorsA, doors: bp.doors, rooms: bp.rooms }
  );
  assert.equal(heardA, true);
  assert.equal(keeperA.state, 'INVESTIGATE');

  let sawOpenDoorAnim = false;
  let openedLivingDoor = false;
  let crossedWhileClosed = false;

  for (let i = 0; i < 160; i++) {
    const ev = keeperA.update(
      makeInput(bp, {
        dt: 0.05,
        playerPos: { x: 12, y: 4.2, z: 12 }, // player out of sight upstairs
        openDoorIds: openDoorsA,
        unlockedDoorIds: unlockedDoorsA,
      })
    );
    if (keeperA.animAction === 'open_door') sawOpenDoorAnim = true;
    if (!openDoorsA.has('door_living_room') && keeperA.position.x < livingDoor.x - 0.05) {
      crossedWhileClosed = true;
    }
    if (ev.openedDoorId === 'door_living_room') {
      openedLivingDoor = true;
      openDoorsA.add(ev.openedDoorId);
    }
    if (openedLivingDoor && keeperA.position.x < livingDoor.x - 0.6) {
      break;
    }
  }

  assert.equal(crossedWhileClosed, false, 'Keeper MUST NEVER walk through a closed door before opening it');
  assert.equal(sawOpenDoorAnim, true, 'Keeper should play open_door animation when approaching closed unlocked door');
  assert.equal(openedLivingDoor, true, 'Keeper should emit openedDoorId after opening timer completes');
  assert.ok(
    keeperA.position.x < livingDoor.x - 0.4,
    `Keeper should physically walk into Living Room after opening door (x=${keeperA.position.x.toFixed(2)})`
  );

  // Test B: Locked closed door (Guest Bedroom door at x = -8, z = 7)
  const guestDoor = bp.doors.find((d) => d.id === 'door_guest_bedroom');
  assert.ok(guestDoor && guestDoor.locked, 'Expected locked door_guest_bedroom in blueprint');

  const keeperB = new KeeperAI(graph, 'normal', { x: -6.2, y: 0, z: guestDoor.z });
  const openDoorsB = new Set<string>();
  const unlockedDoorsB = new Set<string>(); // Guest Bedroom remains LOCKED

  // Noise inside locked Guest Bedroom
  keeperB.hearNoise(
    { x: -10.5, y: 0, z: guestDoor.z, intensity: 18, source: 'drop', timestamp: 2 },
    { colliders: bp.colliders, openDoorIds: openDoorsB, unlockedDoorIds: unlockedDoorsB, doors: bp.doors, rooms: bp.rooms }
  );

  let crossedLockedDoor = false;
  let openedLockedDoor = false;
  for (let i = 0; i < 120; i++) {
    const ev = keeperB.update(
      makeInput(bp, {
        dt: 0.05,
        playerPos: { x: 12, y: 4.2, z: 12 },
        openDoorIds: openDoorsB,
        unlockedDoorIds: unlockedDoorsB,
      })
    );
    if (ev.openedDoorId === 'door_guest_bedroom') openedLockedDoor = true;
    if (keeperB.position.x < guestDoor.x - 0.05) crossedLockedDoor = true;
  }

  assert.equal(openedLockedDoor, false, 'Keeper MUST NOT open a locked door');
  assert.equal(crossedLockedDoor, false, 'Keeper MUST NEVER walk through a locked door');
});

test('Keeper hearing, acoustic attenuation, SUSPICIOUS -> INVESTIGATE -> SEARCH -> RETURN -> PATROL', () => {
  const bp = buildMansionBlueprint();
  const graph = new NavGraph(bp.navNodes);

  // Place Keeper in Entrance Hall South (0, 0, 7)
  const keeper = new KeeperAI(graph, 'normal', { x: 0, y: 0, z: 7.0 });
  const openDoors = new Set<string>(['door_living_room', 'door_kitchen', 'door_study', 'door_storage', 'door_conservatory']);
  const unlockedDoors = new Set<string>();

  // 1. Out-of-range walk sound far away on Upper Floor must be ignored
  const heardFar = keeper.hearNoise(
    { x: 12, y: 4.2, z: -10, intensity: 6, source: 'walk', timestamp: 1 },
    { colliders: bp.colliders, openDoorIds: openDoors, unlockedDoorIds: unlockedDoors, doors: bp.doors, rooms: bp.rooms }
  );
  assert.equal(heardFar, false, 'Out-of-range noise across floors must be ignored');
  assert.equal(keeper.state, 'PATROL');

  // 2. Mid-range walk sound in Grand Staircase triggers SUSPICIOUS pause first, then INVESTIGATE -> SEARCH -> RETURN -> PATROL
  const heardFaint = keeper.hearNoise(
    { x: 0, y: 0, z: -2.0, intensity: 11.5, source: 'walk', timestamp: 2 },
    { colliders: bp.colliders, openDoorIds: openDoors, unlockedDoorIds: unlockedDoors, doors: bp.doors, rooms: bp.rooms }
  );
  assert.equal(heardFaint, true, 'Mid-range walk sound in open corridor should be heard');
  assert.equal(keeper.state, 'SUSPICIOUS', 'Edge-of-range walk sound should trigger SUSPICIOUS pause first');

  const statesObserved: string[] = [keeper.state];
  const playerSafeUpstairs = { x: 10, y: 4.2, z: 10 };

  for (let i = 0; i < 700; i++) {
    const ev = keeper.update(
      makeInput(bp, {
        dt: 0.05,
        playerPos: playerSafeUpstairs,
        openDoorIds: openDoors,
        unlockedDoorIds: unlockedDoors,
      })
    );
    if (ev.openedDoorId) openDoors.add(ev.openedDoorId);
    if (statesObserved[statesObserved.length - 1] !== keeper.state) {
      statesObserved.push(keeper.state);
    }
    if (ev.returnedToPatrol) break;
  }

  assert.ok(statesObserved.includes('SUSPICIOUS'), `Expected SUSPICIOUS in ${statesObserved.join(' -> ')}`);
  assert.ok(statesObserved.includes('INVESTIGATE'), `Expected INVESTIGATE in ${statesObserved.join(' -> ')}`);
  assert.ok(statesObserved.includes('SEARCH'), `Expected SEARCH in ${statesObserved.join(' -> ')}`);
  assert.ok(statesObserved.includes('RETURN'), `Expected RETURN in ${statesObserved.join(' -> ')}`);
  assert.equal(keeper.state, 'PATROL', `Expected return to PATROL, got ${keeper.state}`);
  assert.ok(
    keeper.memory.searchedRoomIds.includes('grand_staircase'),
    `Keeper must search the actual room of the noise (searched: ${keeper.memory.searchedRoomIds.join(', ')})`
  );
});

test('Keeper pursuit: remembers lastKnownPlayerPos, genuinely loses player (CHASE -> LOST -> SEARCH -> RETURN -> PATROL)', () => {
  const bp = buildMansionBlueprint();
  const graph = new NavGraph(bp.navNodes);
  const openDoors = new Set<string>(['door_living_room', 'door_kitchen']);
  const unlockedDoors = new Set<string>();

  // Clear unobstructed corridor along Entrance Hall (x = 0, z = 4.0 -> z = 8.2)
  const keeper = new KeeperAI(graph, 'easy', { x: 0, y: 0, z: 4.0 });
  keeper.yaw = 0; // facing +Z

  // Step 1: Spot player in clear line of sight at (0, 0, 8.2) -> enters CHASE
  const visiblePlayerPos = { x: 0, y: 0, z: 8.2 };
  const ev1 = keeper.update(
    makeInput(bp, {
      dt: 0.05,
      playerPos: visiblePlayerPos,
      playerFlashlightOn: true,
      openDoorIds: openDoors,
      unlockedDoorIds: unlockedDoors,
    })
  );
  assert.equal(ev1.detectedPlayer, true);
  assert.equal(keeper.state, 'CHASE');
  assert.ok(keeper.memory.lastKnownPlayerPos, 'Keeper must remember lastKnownPlayerPos');
  assert.ok(
    Math.hypot(
      keeper.memory.lastKnownPlayerPos.x - visiblePlayerPos.x,
      keeper.memory.lastKnownPlayerPos.z - visiblePlayerPos.z
    ) < 0.01
  );

  // Step 2: Player breaks LOS completely (moved upstairs out of sight) -> CHASE -> LOST -> SEARCH -> RETURN -> PATROL
  const hiddenAwayPlayerPos = { x: 11.0, y: 4.2, z: 9.0 };
  const transitions: string[] = [keeper.state];
  let lostEventFired = false;
  let returnedEventFired = false;

  for (let i = 0; i < 700; i++) {
    const ev = keeper.update(
      makeInput(bp, {
        dt: 0.05,
        playerPos: hiddenAwayPlayerPos,
        openDoorIds: openDoors,
        unlockedDoorIds: unlockedDoors,
      })
    );
    if (ev.openedDoorId) openDoors.add(ev.openedDoorId);
    if (ev.lostPlayer) lostEventFired = true;
    if (ev.returnedToPatrol) returnedEventFired = true;
    if (transitions[transitions.length - 1] !== keeper.state) {
      transitions.push(keeper.state);
    }
    if (returnedEventFired) break;
  }

  assert.equal(lostEventFired, true, 'Keeper must emit lostPlayer when LOS breaks');
  assert.ok(transitions.includes('LOST'), `Expected LOST in ${transitions.join(' -> ')}`);
  assert.ok(transitions.includes('SEARCH'), `Expected SEARCH after LOST in ${transitions.join(' -> ')}`);
  assert.ok(transitions.includes('RETURN'), `Expected RETURN after SEARCH in ${transitions.join(' -> ')}`);
  assert.equal(returnedEventFired, true, 'Keeper must emit returnedToPatrol after giving up search');
  assert.equal(keeper.state, 'PATROL');
});

test('Keeper hiding-place inspection: witnessed hiding walks physically to spot, inspects, and catches hidden player', () => {
  const bp = buildMansionBlueprint();
  const graph = new NavGraph(bp.navNodes);
  const openDoors = new Set<string>(['door_library']);
  const unlockedDoors = new Set<string>();

  const librarySpot = bp.hidingSpots.find((s) => s.id === 'hide_library_closet');
  assert.ok(librarySpot, 'Expected hide_library_closet in blueprint');

  // Place Keeper inside Library with clear LOS to hide_library_closet exit (13.1, 0, -1.4)
  const keeper = new KeeperAI(graph, 'normal', {
    x: librarySpot.exitPosition.x - 2.6,
    y: librarySpot.exitPosition.y,
    z: librarySpot.exitPosition.z,
  });

  const baseInput = makeInput(bp, {
    playerPos: librarySpot.position,
    playerHidingSpotId: librarySpot.id,
    openDoorIds: openDoors,
    unlockedDoorIds: unlockedDoors,
  });

  const witnessed = keeper.notifyPlayerEnteredHiding(librarySpot.id, baseInput);
  assert.equal(witnessed, true, 'Keeper with clear LOS should witness player entering hiding spot');
  assert.equal(keeper.state, 'INSPECT_HIDING');

  let sawInspectAnim = false;
  let inspectedId: string | null = null;
  let caughtId: string | null = null;
  let attackLanded = false;

  for (let i = 0; i < 160; i++) {
    const ev = keeper.update(
      makeInput(bp, {
        dt: 0.05,
        playerPos: librarySpot.position,
        playerHidingSpotId: librarySpot.id,
        openDoorIds: openDoors,
        unlockedDoorIds: unlockedDoors,
      })
    );
    if (keeper.animAction === 'inspect_hiding') sawInspectAnim = true;
    if (ev.inspectedHidingSpotId) inspectedId = ev.inspectedHidingSpotId;
    if (ev.caughtInHidingSpotId) caughtId = ev.caughtInHidingSpotId;
    if (ev.attackedPlayer) {
      attackLanded = true;
      break;
    }
  }

  assert.equal(sawInspectAnim, true, 'Keeper should physically walk over and play inspect_hiding animation');
  assert.equal(inspectedId, librarySpot.id);
  assert.equal(caughtId, librarySpot.id, 'Keeper should catch player hiding in the inspected spot');
  assert.equal(attackLanded, true, 'Caught hiding player should take the Keeper strike attack');

  // Test empty spot inspection: player is NOT inside -> Keeper leaves without attacking
  const keeperEmpty = new KeeperAI(graph, 'normal', {
    x: librarySpot.exitPosition.x - 1.5,
    y: librarySpot.exitPosition.y,
    z: librarySpot.exitPosition.z,
  });
  keeperEmpty.notifyPlayerEnteredHiding(
    librarySpot.id,
    makeInput(bp, {
      playerPos: { x: 12, y: 4.2, z: 12 },
      playerHidingSpotId: null,
      openDoorIds: openDoors,
      unlockedDoorIds: unlockedDoors,
    })
  );
  let inspectedEmpty = false;
  let attackedEmpty = false;
  for (let i = 0; i < 140; i++) {
    const ev = keeperEmpty.update(
      makeInput(bp, {
        dt: 0.05,
        playerPos: { x: 12, y: 4.2, z: 12 },
        playerHidingSpotId: null,
        openDoorIds: openDoors,
        unlockedDoorIds: unlockedDoors,
      })
    );
    if (ev.inspectedHidingSpotId === librarySpot.id) inspectedEmpty = true;
    if (ev.attackedPlayer) attackedEmpty = true;
    if (keeperEmpty.state === 'RETURN' || keeperEmpty.state === 'SEARCH') break;
  }
  assert.equal(inspectedEmpty, true, 'Keeper should inspect the spot');
  assert.equal(attackedEmpty, false, 'Keeper must not attack when hiding spot is empty');
  assert.ok(
    keeperEmpty.state === 'RETURN' || keeperEmpty.state === 'SEARCH',
    `Keeper should resume SEARCH or RETURN after finding empty spot, got ${keeperEmpty.state}`
  );
});

test('Keeper STUNNED -> SEARCH recovery and full 4-tier difficulty scaling', () => {
  const bp = buildMansionBlueprint();
  const graph = new NavGraph(bp.navNodes);
  const keeper = new KeeperAI(graph, 'hard', { x: 0, y: 0, z: -2 });

  keeper.stun(0.5);
  assert.equal(keeper.state, 'STUNNED');
  assert.equal(keeper.animAction, 'stunned');

  for (let i = 0; i < 12; i++) {
    keeper.update(makeInput(bp, { dt: 0.05, playerPos: { x: 12, y: 4.2, z: 12 } }));
  }
  assert.equal(keeper.state, 'SEARCH', 'Keeper should transition from STUNNED to SEARCH upon recovery');

  // Verify monotonic scaling across all 4 difficulty presets
  const order: Difficulty[] = ['easy', 'normal', 'hard', 'nightmare'];
  for (let i = 0; i < order.length - 1; i++) {
    const lo = DIFFICULTY_CONFIGS[order[i]];
    const hi = DIFFICULTY_CONFIGS[order[i + 1]];
    assert.ok(hi.keeperPatrolSpeed > lo.keeperPatrolSpeed, `${order[i + 1]} patrolSpeed > ${order[i]}`);
    assert.ok(hi.keeperChaseSpeed > lo.keeperChaseSpeed, `${order[i + 1]} chaseSpeed > ${order[i]}`);
    assert.ok(hi.keeperVisionRange > lo.keeperVisionRange, `${order[i + 1]} visionRange > ${order[i]}`);
    assert.ok(hi.keeperVisionFovDeg > lo.keeperVisionFovDeg, `${order[i + 1]} FOV > ${order[i]}`);
    assert.ok(hi.keeperDetectionSpeed > lo.keeperDetectionSpeed, `${order[i + 1]} detectionSpeed > ${order[i]}`);
    assert.ok(hi.keeperHearingMultiplier > lo.keeperHearingMultiplier, `${order[i + 1]} hearing > ${order[i]}`);
    assert.ok(hi.keeperHidingCheckChance > lo.keeperHidingCheckChance, `${order[i + 1]} hidingCheck > ${order[i]}`);
    assert.ok(hi.keeperDoorOpenTime < lo.keeperDoorOpenTime, `${order[i + 1]} opens doors faster than ${order[i]}`);
    assert.ok(hi.batteryDrainRate > lo.batteryDrainRate, `${order[i + 1]} drains battery faster than ${order[i]}`);
    assert.ok(hi.staminaDrainRate > lo.staminaDrainRate, `${order[i + 1]} drains stamina faster than ${order[i]}`);
    assert.ok(hi.maxAttempts <= lo.maxAttempts, `${order[i + 1]} attempts <= ${order[i]}`);
  }

  assert.ok(
    DIFFICULTY_CONFIGS.easy.keeperChaseSpeed < PLAYER_CONFIG.walkSpeed,
    'Easy mode Keeper chase must stay slower than player walk speed'
  );
  assert.ok(
    DIFFICULTY_CONFIGS.nightmare.keeperChaseSpeed >= PLAYER_CONFIG.sprintSpeed - 0.2,
    'Nightmare mode Keeper chase must push near player sprint speed'
  );

  // Practical behavioral gap: 13m clear hallway sight + 9.5m moderate noise
  const easyKeeper = new KeeperAI(graph, 'easy', { x: 0, y: 0, z: -4.0 }, 99);
  easyKeeper.yaw = 0;
  const nightmareKeeper = new KeeperAI(graph, 'nightmare', { x: 0, y: 0, z: -4.0 }, 99);
  nightmareKeeper.yaw = 0;

  // Noise at intensity 10m from 9.5m away: Easy (0.55x => 5.5m) misses it; Nightmare (1.78x => 17.8m) hears it
  const noiseCtx = {
    colliders: bp.colliders,
    openDoorIds: new Set<string>(),
    unlockedDoorIds: new Set<string>(),
    doors: bp.doors,
    rooms: bp.rooms,
  };
  const easyHeard = easyKeeper.hearNoise({ x: 0, y: 0, z: 5.5, intensity: 10.0, source: 'sprint', timestamp: 1 }, noiseCtx);
  const nmHeard = nightmareKeeper.hearNoise({ x: 0, y: 0, z: 5.5, intensity: 10.0, source: 'sprint', timestamp: 1 }, noiseCtx);
  assert.equal(easyHeard, false, 'Easy Keeper should ignore distant moderate noise');
  assert.equal(nmHeard, true, 'Nightmare Keeper should hear distant moderate noise');
  assert.equal(easyKeeper.state, 'PATROL', 'Easy Keeper remains in PATROL');
  assert.equal(nightmareKeeper.state, 'INVESTIGATE', 'Nightmare Keeper investigates distant noise');

  // Vision check at 13m in clear corridor: Easy (9.5m max) stays in PATROL, Nightmare (21.5m max) detects rapidly
  const easySight = new KeeperAI(graph, 'easy', { x: 0, y: 0, z: -4.0 }, 77);
  easySight.yaw = 0;
  const nmSight = new KeeperAI(graph, 'nightmare', { x: 0, y: 0, z: -4.0 }, 77);
  nmSight.yaw = 0;
  for (let i = 0; i < 12; i++) {
    easySight.update(makeInput(bp, { dt: 0.05, playerPos: { x: 0, y: 0, z: 9.0 } }));
    nmSight.update(makeInput(bp, { dt: 0.05, playerPos: { x: 0, y: 0, z: 9.0 } }));
  }
  assert.equal(easySight.state, 'PATROL', 'Easy Keeper should not spot player from 13m');
  assert.equal(nmSight.state, 'CHASE', 'Nightmare Keeper should spot and chase player down a 13m corridor');
});

test('Keeper extended attack range triggers at ~2.5m and lunges cleanly, but never hits through closed doors', () => {
  const bp = buildMansionBlueprint();
  const graph = new NavGraph(bp.navNodes);
  const openDoors = new Set<string>(['door_living_room', 'door_kitchen']);
  const unlockedDoors = new Set<string>();

  // Clear Entrance Hall corridor: Keeper at (0, 0, 5.0) facing +Z toward player at (0, 0, 7.5) => 2.5m (> old 1.75m, <= new 2.75m)
  const keeper = new KeeperAI(graph, 'normal', { x: 0, y: 0, z: 5.0 });
  keeper.yaw = 0;

  const playerPos = { x: 0, y: 0, z: 7.5 };
  let windupFired = false;
  let strikeLanded = false;

  for (let i = 0; i < 40; i++) {
    const ev = keeper.update(
      makeInput(bp, {
        dt: 0.05,
        playerPos,
        openDoorIds: openDoors,
        unlockedDoorIds: unlockedDoors,
      })
    );
    if (ev.attackWindup) windupFired = true;
    if (ev.attackedPlayer) {
      strikeLanded = true;
      break;
    }
  }

  assert.equal(windupFired, true, 'Keeper should enter ATTACK windup at 2.5m extended trigger range');
  assert.equal(strikeLanded, true, 'Keeper extended-range strike should connect in clear hallway');

  // Verify closed door still blocks attack even within 2.0m
  const doorKeeper = new KeeperAI(graph, 'normal', { x: -7.0, y: 0, z: 7.0 });
  doorKeeper.yaw = -Math.PI / 2;
  const blockedDoorEv = doorKeeper.update(
    makeInput(bp, {
      dt: 0.05,
      playerPos: { x: -9.0, y: 0, z: 7.0 },
      openDoorIds: new Set<string>(),
      unlockedDoorIds: new Set<string>(),
    })
  );
  assert.equal(blockedDoorEv.attackWindup, false, 'Keeper must NOT attack through a closed door');
});

test('Keeper under-bed hiding kill: visible hiding survives noise, emits openingHidingSpotId, plays inspect_under_bed, and kills', () => {
  const bp = buildMansionBlueprint();
  const graph = new NavGraph(bp.navNodes);
  const openDoors = new Set<string>(['door_main_bedroom']);
  const unlockedDoors = new Set<string>(['door_guest_bedroom']);

  const bedSpot = bp.hidingSpots.find((s) => s.id === 'hide_main_bed');
  assert.ok(bedSpot, 'Expected hide_main_bed in blueprint');

  // Keeper standing in Entrance Hall / Main Bedroom doorway line of sight (~6.2m away facing -X toward bed exit (-6.2, 0, 7.3))
  const keeper = new KeeperAI(graph, 'normal', { x: -1.8, y: 0, z: 7.3 });
  keeper.yaw = -Math.PI / 2; // facing -X toward (-6.2, 0, 7.3)

  const witnessed = keeper.notifyPlayerEnteredHiding(
    bedSpot.id,
    makeInput(bp, {
      playerPos: bedSpot.exitPosition,
      playerEyePos: { x: bedSpot.exitPosition.x, y: 1.65, z: bedSpot.exitPosition.z },
      playerHidingSpotId: bedSpot.id,
      openDoorIds: openDoors,
      unlockedDoorIds: unlockedDoors,
    })
  );
  assert.equal(witnessed, true, 'Keeper in clear sight should witness player diving under the bed');
  assert.equal(keeper.state, 'INSPECT_HIDING');

  // Subsequent nearby noise MUST NOT distract Keeper away from witnessed hiding kill
  const distracted = keeper.hearNoise(
    { x: 0, y: 0, z: 9.0, intensity: 14, source: 'walk', timestamp: 1 },
    { colliders: bp.colliders, openDoorIds: openDoors, unlockedDoorIds: unlockedDoors, doors: bp.doors, rooms: bp.rooms }
  );
  assert.equal(distracted, false, 'Noise must not cancel witnessed hiding spot kill');
  assert.equal(keeper.state, 'INSPECT_HIDING');

  let openedSpotId: string | null = null;
  let sawUnderBedAnim = false;
  let caughtId: string | null = null;
  let attackLanded = false;

  for (let i = 0; i < 160; i++) {
    const ev = keeper.update(
      makeInput(bp, {
        dt: 0.05,
        playerPos: bedSpot.position,
        playerEyePos: { x: bedSpot.position.x, y: 0.36, z: bedSpot.position.z },
        playerHidingSpotId: bedSpot.id,
        openDoorIds: openDoors,
        unlockedDoorIds: unlockedDoors,
      })
    );
    if (ev.openingHidingSpotId) openedSpotId = ev.openingHidingSpotId;
    if (keeper.animAction === 'inspect_under_bed') sawUnderBedAnim = true;
    if (ev.caughtInHidingSpotId) caughtId = ev.caughtInHidingSpotId;
    if (ev.attackedPlayer) {
      attackLanded = true;
      break;
    }
  }

  assert.equal(openedSpotId, bedSpot.id, 'Keeper should emit openingHidingSpotId on reaching under-bed spot');
  assert.equal(sawUnderBedAnim, true, 'Keeper should play inspect_under_bed kneeling animation');
  assert.equal(caughtId, bedSpot.id, 'Keeper should catch player hiding under the bed');
  assert.equal(attackLanded, true, 'Keeper should kill player after looking under the bed');
});

test('Keeper patrol emits varied non-repeating unpredictable audio cues and reverses patrol direction', () => {
  const bp = buildMansionBlueprint();
  const graph = new NavGraph(bp.navNodes);
  const keeper = new KeeperAI(graph, 'normal', { x: 2.1, y: 0, z: -9.8 }, 777);
  const openDoors = new Set<string>(['door_living_room', 'door_kitchen', 'door_library']);
  const unlockedDoors = new Set<string>();

  const cueKinds = new Set<string>();
  const cueTimes: number[] = [];
  let prevCue: string | null = null;
  let immediateRepeat = false;
  let reversedCount = 0;

  // Player stays safely sealed upstairs out of sight
  const safePlayer = { x: -12, y: 4.2, z: 12 };
  for (let i = 0; i < 900; i++) {
    const ev = keeper.update(
      makeInput(bp, {
        dt: 0.05,
        playerPos: safePlayer,
        openDoorIds: openDoors,
        unlockedDoorIds: unlockedDoors,
      })
    );
    if (ev.openedDoorId) openDoors.add(ev.openedDoorId);
    if (ev.patrolReversed) reversedCount++;
    if (ev.audioCue) {
      if (ev.audioCue === prevCue) immediateRepeat = true;
      prevCue = ev.audioCue;
      cueKinds.add(ev.audioCue);
      cueTimes.push(i * 0.05);
    }
  }

  assert.ok(cueKinds.size >= 3, `Expected varied unpredictable audio cues (>=3 types), got ${[...cueKinds].join(', ')}`);
  assert.equal(immediateRepeat, false, 'Consecutive periodic audio cues should vary instead of repeating');
  assert.ok(cueTimes.length >= 4, `Expected multiple audio cues over 45s patrol, got ${cueTimes.length}`);
  assert.ok(reversedCount >= 1, 'Keeper should unpredictably reverse patrol direction during extended patrol');
});

test('Keeper dynamically inspects hiding spots during patrol & respects room heat, cooldowns, and locked doors', () => {
  const bp = buildMansionBlueprint();
  const graph = new NavGraph(bp.navNodes);
  const librarySpot = bp.hidingSpots.find((s) => s.id === 'hide_library_closet');
  assert.ok(librarySpot, 'Expected hide_library_closet');

  // 1. Place Keeper in Library patrolling near hide_library_closet with warm room heat on Nightmare
  const openDoors = new Set<string>(['door_library']);
  const unlockedDoors = new Set<string>();
  const keeper = new KeeperAI(
    graph,
    'nightmare',
    { x: librarySpot.exitPosition.x - 1.6, y: librarySpot.exitPosition.y, z: librarySpot.exitPosition.z },
    42
  );
  keeper.addRoomHeat('library', 1.2);
  assert.ok(keeper.getRoomHeat('library') >= 1.19);

  let patrolCheckStarted = false;
  let openedSpot: string | null = null;
  let caughtInCloset = false;
  let killedHidden = false;
  let emittedPreCheckCue = false;

  // Player hidden inside closet (NOT witnessed entering!) — dynamic patrol check should catch them
  for (let i = 0; i < 160; i++) {
    const ev = keeper.update(
      makeInput(bp, {
        dt: 0.05,
        playerPos: librarySpot.position,
        playerHidingSpotId: librarySpot.id,
        openDoorIds: openDoors,
        unlockedDoorIds: unlockedDoors,
      })
    );
    if (ev.patrolHidingCheckStarted) {
      patrolCheckStarted = true;
      if (ev.audioCue === 'knife_scrape' || ev.audioCue === 'heavy_exhale') {
        emittedPreCheckCue = true;
      }
    }
    if (ev.openingHidingSpotId === librarySpot.id) openedSpot = ev.openingHidingSpotId;
    if (ev.caughtInHidingSpotId === librarySpot.id) caughtInCloset = true;
    if (ev.attackedPlayer) {
      killedHidden = true;
      break;
    }
  }

  assert.equal(patrolCheckStarted, true, 'Keeper should dynamically decide to check nearby warm hiding spot during patrol');
  assert.equal(emittedPreCheckCue, true, 'Keeper should emit a spatial audio cue when locking onto a hiding spot');
  assert.equal(openedSpot, librarySpot.id, 'Keeper should physically open the hiding spot doors');
  assert.equal(caughtInCloset, true, 'Keeper should catch player hidden inside spot during patrol check');
  assert.equal(killedHidden, true, 'Keeper should attack caught player');

  // 2. Verify locked doors still prevent patrol checks across sealed rooms
  const guestSpot = bp.hidingSpots.find((s) => s.id === 'hide_guest_wardrobe');
  assert.ok(guestSpot);
  const sealedKeeper = new KeeperAI(
    graph,
    'nightmare',
    { x: -6.2, y: 0, z: 7.4 }, // outside locked Guest Bedroom wall
    99
  );
  sealedKeeper.addRoomHeat('guest_bedroom', 1.5);
  let checkedLockedSpot = false;
  for (let i = 0; i < 40; i++) {
    const ev = sealedKeeper.update(
      makeInput(bp, {
        dt: 0.05,
        playerPos: guestSpot.position,
        playerHidingSpotId: guestSpot.id,
        openDoorIds: new Set<string>(),
        unlockedDoorIds: new Set<string>(),
      })
    );
    if (ev.openingHidingSpotId === guestSpot.id) checkedLockedSpot = true;
  }
  assert.equal(checkedLockedSpot, false, 'Keeper must never target a hiding spot sealed behind a locked door');
});

test('Keeper emits prowling cues and frustrated_snarl when player is hidden and Keeper fails to find them', () => {
  const bp = buildMansionBlueprint();
  const graph = new NavGraph(bp.navNodes);
  const hidingSpot = bp.hidingSpots.find((s) => s.id === 'hide_guest_wardrobe');
  assert.ok(hidingSpot);

  // Place Keeper on Easy in Guest Bedroom corridor area after hearing a noise in Dining Room (far from Guest wardrobe)
  const openDoors = new Set<string>(bp.doors.filter((d) => !d.locked).map((d) => d.id));
  openDoors.add('door_guest_bedroom');
  const unlockedDoors = new Set<string>(bp.doors.map((d) => d.id));

  const keeper = new KeeperAI(graph, 'easy', { x: -7.5, y: 0, z: 7.2 }, 555);
  // Trigger a search around Main Bedroom / Guest Bedroom edge while player hides safely inside Guest Wardrobe
  keeper.hearNoise(
    { x: -6.0, y: 0, z: 7.2, intensity: 14, source: 'drop', timestamp: 1 },
    { colliders: bp.colliders, openDoorIds: openDoors, unlockedDoorIds: unlockedDoors, doors: bp.doors, rooms: bp.rooms }
  );

  let sawProwlingNearHidden = false;
  let sawFailedSearchGaveUp = false;
  let sawFrustratedSnarl = false;
  const emittedCues: string[] = [];

  for (let i = 0; i < 420; i++) {
    const ev = keeper.update(
      makeInput(bp, {
        dt: 0.05,
        playerPos: hidingSpot.position,
        playerHidingSpotId: hidingSpot.id,
        openDoorIds: openDoors,
        unlockedDoorIds: unlockedDoors,
      })
    );
    if (ev.prowlingNearHiddenPlayer) sawProwlingNearHidden = true;
    if (ev.failedSearchGaveUp) sawFailedSearchGaveUp = true;
    if (ev.audioCue) {
      emittedCues.push(ev.audioCue);
      if (ev.audioCue === 'frustrated_snarl') sawFrustratedSnarl = true;
    }
    if (ev.attackedPlayer) break;
    if (sawFailedSearchGaveUp && sawFrustratedSnarl) break;
  }

  assert.equal(sawProwlingNearHidden, true, 'Keeper should recognize prowling near a hidden player');
  assert.equal(
    sawFailedSearchGaveUp,
    true,
    'Keeper should emit failedSearchGaveUp when search/inspection fails to locate hidden player'
  );
  assert.equal(
    sawFrustratedSnarl,
    true,
    `Expected frustrated_snarl audio cue when failing to find hidden player, got [${emittedCues.join(', ')}]`
  );
});

test('Keeper never gets stuck in walls, furniture, doorways, or staircases when seeing and chasing player', () => {
  const bp = buildMansionBlueprint();
  const graph = new NavGraph(bp.navNodes);
  const unlockedDoors = new Set<string>(bp.doors.map((d) => d.id));
  const openDoors = new Set<string>(bp.doors.map((d) => d.id));

  const chaseScenarios: Array<{ name: string; kPos: Vec3; pPos: Vec3 }> = [
    { name: 'Across Dining Table', kPos: { x: 2.1, y: 0, z: -9.8 }, pPos: { x: -2.0, y: 0, z: -9.8 } },
    { name: 'Courtyard Fountain', kPos: { x: 0, y: 0, z: 16.5 }, pPos: { x: 0, y: 0, z: 23.0 } },
    { name: 'Guest Bed Obstacle', kPos: { x: -10.5, y: 0, z: 8.5 }, pPos: { x: -13.5, y: 0, z: 11.0 } },
    { name: 'Grand Staircase West Aisle', kPos: { x: 2.5, y: 0, z: 1.5 }, pPos: { x: -2.5, y: 0, z: -3.0 } },
    { name: 'Kitchen Island', kPos: { x: -8.0, y: 0, z: -4.2 }, pPos: { x: -12.5, y: 0, z: -4.2 } },
    { name: 'Study to Library Wall Corner', kPos: { x: 9.0, y: 0, z: 0.5 }, pPos: { x: 9.0, y: 0, z: -7.0 } },
  ];

  for (const sc of chaseScenarios) {
    const keeper = new KeeperAI(graph, 'hard', sc.kPos, 42);
    keeper.yaw = Math.atan2(sc.pPos.x - sc.kPos.x, sc.pPos.z - sc.kPos.z);

    let killed = false;
    let stuckEpisodes = 0;
    let zeroTicks = 0;
    let prev = { ...keeper.position };

    for (let i = 0; i < 240; i++) {
      const ev = keeper.update(
        makeInput(bp, {
          dt: 0.05,
          playerPos: sc.pPos,
          playerFlashlightOn: true,
          openDoorIds: openDoors,
          unlockedDoorIds: unlockedDoors,
        })
      );
      if (ev.attackedPlayer) {
        killed = true;
        break;
      }
      const moved = Math.hypot(keeper.position.x - prev.x, keeper.position.z - prev.z);
      if ((keeper.state === 'CHASE' || keeper.state === 'LOST') && moved < 0.015) {
        zeroTicks++;
        if (zeroTicks === 18) stuckEpisodes++;
      } else {
        zeroTicks = 0;
      }
      prev = { ...keeper.position };
    }

    assert.equal(stuckEpisodes, 0, `${sc.name}: Keeper got stuck during sight/chase`);
    assert.equal(killed, true, `${sc.name}: Keeper should cleanly navigate around obstacles and reach player`);
  }
});

test('Keeper completes extended multi-floor patrol without getting stuck on walls or doorframes', () => {
  const bp = buildMansionBlueprint();
  const graph = new NavGraph(bp.navNodes);
  const unlockedDoors = new Set<string>(bp.doors.map((d) => d.id));
  const openDoors = new Set<string>();
  const keeper = new KeeperAI(graph, 'normal', { x: 2.1, y: 0, z: -9.8 }, 777);

  let anchor = { ...keeper.position };
  let moveWindowTicks = 0;
  let stuckWindows = 0;

  for (let i = 0; i < 3000; i++) {
    const ev = keeper.update(
      makeInput(bp, {
        dt: 0.05,
        act: 3,
        playerPos: { x: -20, y: 8.4, z: 5 },
        openDoorIds: openDoors,
        unlockedDoorIds: unlockedDoors,
      })
    );
    if (ev.openedDoorId) openDoors.add(ev.openedDoorId);
    if (keeper.state === 'PATROL') {
      moveWindowTicks++;
      if (moveWindowTicks === 40) {
        const net =
          Math.hypot(keeper.position.x - anchor.x, keeper.position.z - anchor.z) +
          Math.abs(keeper.position.y - anchor.y);
        if (net < 0.35) stuckWindows++;
        anchor = { ...keeper.position };
        moveWindowTicks = 0;
      }
    } else {
      moveWindowTicks = 0;
      anchor = { ...keeper.position };
    }
  }

  assert.equal(stuckWindows, 0, 'Keeper must never stall in walls or doorframes during extended multi-floor patrol');
});


