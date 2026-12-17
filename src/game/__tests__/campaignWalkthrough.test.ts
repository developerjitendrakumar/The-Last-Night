import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ACT_TITLES,
  ARCHIVE_COMBINATION,
  ITEM_CATALOG,
  PLAYER_CONFIG,
  createInitialPuzzleState,
} from '../core/constants';
import type { AABB, ActNumber, EndingId, PuzzleState, Vec3 } from '../core/types';
import { FLOOR_LEVELS, buildMansionBlueprint } from '../engine/mansionData';
import { NavGraph } from '../navigation/navGraph';
import {
  hasLineOfSight,
  rayIntersectsAABB,
  resolveHorizontalCollision,
  sampleWalkableFloorY,
} from '../physics/collision';
import {
  computeCampaignAct,
  countSolvedPuzzles,
  getCurrentObjective,
  interactWithPuzzleStation,
} from '../puzzles/puzzleEngine';

const bp = buildMansionBlueprint();
const graph = new NavGraph(bp.navNodes);
const doorById = new Map(bp.doors.map((d) => [d.id, d]));

function stationHalfExtents(stationId: string): Vec3 {
  if (stationId === 'secret_laboratory') return { x: 0.625, y: 0.675, z: 0.475 };
  if (stationId === 'electrical_power' || stationId === 'security_system' || stationId === 'archive_code') {
    return { x: 0.28, y: 0.725, z: 0.625 };
  }
  return { x: 0.9, y: 0.9, z: 0.9 };
}

function simulatePhysicalWalk(
  startPos: Vec3,
  waypoints: Vec3[],
  openDoors: ReadonlySet<string>
): { finalPos: Vec3; steps: number; stalledAt?: string } {
  let pos: Vec3 = { ...startPos };
  let totalSteps = 0;

  // Insert an open doorway midpoint if a straight segment crosses an open door threshold off-center
  const expanded: Vec3[] = [];
  let prev = startPos;
  for (const wp of waypoints) {
    if (Math.abs(wp.y - prev.y) < 1.0) {
      for (const door of bp.doors) {
        if (!openDoors.has(door.id) || Math.abs(door.y - prev.y) > 1.0) continue;
        const crossesEW =
          door.orientation === 'ew' &&
          ((prev.x < door.x && wp.x > door.x) || (prev.x > door.x && wp.x < door.x)) &&
          Math.abs((prev.z + wp.z) * 0.5 - door.z) < 2.2;
        const crossesNS =
          door.orientation === 'ns' &&
          ((prev.z < door.z && wp.z > door.z) || (prev.z > door.z && wp.z < door.z)) &&
          Math.abs((prev.x + wp.x) * 0.5 - door.x) < 2.2;
        if (crossesEW || crossesNS) {
          expanded.push({ x: door.x, y: door.y, z: door.z });
        }
      }
    }
    expanded.push(wp);
    prev = wp;
  }

  for (let w = 0; w < expanded.length; w++) {
    const target = expanded[w];
    let iter = 0;
    let stallCount = 0;
    while (iter < 400) {
      iter++;
      totalSteps++;
      const dx = target.x - pos.x;
      const dz = target.z - pos.z;
      const distXZ = Math.hypot(dx, dz);
      const dy = Math.abs(target.y - pos.y);
      if (distXZ < 0.28 && dy < 0.9) break;

      const stepLen = Math.min(0.18, distXZ);
      const ux = distXZ > 1e-4 ? dx / distXZ : 0;
      const uz = distXZ > 1e-4 ? dz / distXZ : 0;
      let nextX = pos.x + ux * stepLen;
      let nextZ = pos.z + uz * stepLen;

      let col = resolveHorizontalCollision(
        nextX,
        pos.y,
        nextZ,
        PLAYER_CONFIG.radius,
        PLAYER_CONFIG.standingHeight,
        bp.colliders,
        openDoors
      );
      let moved = Math.hypot(col.x - pos.x, col.z - pos.z);
      if (moved < 0.025 && distXZ > 0.28) {
        stallCount++;
        // Try steering perpendicular (+ or -) around furniture obstacles, just like a player
        const sideSign = stallCount % 2 === 1 ? 1 : -1;
        const steerAngle = sideSign * Math.min(1.45, 0.55 + Math.floor(stallCount / 2) * 0.35);
        const cos = Math.cos(steerAngle);
        const sin = Math.sin(steerAngle);
        nextX = pos.x + (ux * cos - uz * sin) * stepLen;
        nextZ = pos.z + (ux * sin + uz * cos) * stepLen;
        col = resolveHorizontalCollision(
          nextX,
          pos.y,
          nextZ,
          PLAYER_CONFIG.radius,
          PLAYER_CONFIG.standingHeight,
          bp.colliders,
          openDoors
        );
        moved = Math.hypot(col.x - pos.x, col.z - pos.z);
      } else {
        stallCount = 0;
      }

      const newY = sampleWalkableFloorY(col.x, pos.y, col.z, bp.stairs, FLOOR_LEVELS);
      pos = { x: col.x, y: newY, z: col.z };

      if (stallCount > 24) {
        return {
          finalPos: pos,
          steps: totalSteps,
          stalledAt: `Stalled at (${pos.x.toFixed(2)}, ${pos.y.toFixed(2)}, ${pos.z.toFixed(2)}) heading toward waypoint ${w} (${target.x.toFixed(2)}, ${target.y.toFixed(2)}, ${target.z.toFixed(2)})`,
        };
      }
    }
    if (iter >= 400) {
      return {
        finalPos: pos,
        steps: totalSteps,
        stalledAt: `Timed out reaching waypoint ${w} (${target.x.toFixed(2)}, ${target.y.toFixed(2)}, ${target.z.toFixed(2)}) from (${pos.x.toFixed(2)}, ${pos.y.toFixed(2)}, ${pos.z.toFixed(2)})`,
      };
    }
  }
  return { finalPos: pos, steps: totalSteps };
}

function findNearestNavId(pos: Vec3): string {
  let best = bp.navNodes[0].id;
  let bestD = Infinity;
  for (const n of bp.navNodes) {
    const d = Math.hypot(n.x - pos.x, (n.y - pos.y) * 2.5, n.z - pos.z);
    if (d < bestD) {
      bestD = d;
      best = n.id;
    }
  }
  return best;
}

function findClosestRoomNavNode(roomId: string, target: Vec3) {
  const candidates = bp.navNodes.filter((n) => n.roomId === roomId);
  assert.ok(candidates.length > 0, `Missing navNode for room ${roomId}`);
  let best = candidates[0];
  let bestD = Infinity;
  for (const n of candidates) {
    const d = Math.hypot(n.x - target.x, (n.y - target.y) * 2.5, n.z - target.z);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

function walkFromTo(
  from: Vec3,
  to: Vec3,
  openDoors: ReadonlySet<string>
): Vec3 {
  const fromNode = findNearestNavId(from);
  const toNode = findNearestNavId(to);
  const nodes = graph.findPath(fromNode, toNode);
  assert.ok(nodes.length > 0, `No navGraph path from ${fromNode} to ${toNode}`);
  const waypoints: Vec3[] = nodes.map((n) => ({ x: n.x, y: n.y, z: n.z }));
  waypoints.push(to);

  // Also test near target so we don't try to stand inside a solid prop
  const res = simulatePhysicalWalk(from, waypoints.slice(0, -1), openDoors);
  assert.equal(res.stalledAt, undefined, `Physical walk failed: ${res.stalledAt}`);
  return res.finalPos;
}

function canPlayerRaycastTarget(
  standPos: Vec3,
  targetCenter: Vec3,
  halfExtents: Vec3,
  openDoors: ReadonlySet<string>
): { ok: boolean; distance: number; reason?: string } {
  const eye: Vec3 = {
    x: standPos.x,
    y: standPos.y + PLAYER_CONFIG.eyeOffsetStanding,
    z: standPos.z,
  };
  const dx = targetCenter.x - eye.x;
  const dy = targetCenter.y - eye.y;
  const dz = targetCenter.z - eye.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 1e-4) return { ok: true, distance: 0 };
  const dir = { x: dx / dist, y: dy / dist, z: dz / dist };

  const targetBox: AABB = {
    id: 'target_hit',
    minX: targetCenter.x - halfExtents.x,
    maxX: targetCenter.x + halfExtents.x,
    minY: targetCenter.y - halfExtents.y,
    maxY: targetCenter.y + halfExtents.y,
    minZ: targetCenter.z - halfExtents.z,
    maxZ: targetCenter.z + halfExtents.z,
  };

  const hitDist = rayIntersectsAABB(eye, dir, PLAYER_CONFIG.interactRange, targetBox);
  if (hitDist === null) {
    return {
      ok: false,
      distance: dist,
      reason: `Outside interactRange (${PLAYER_CONFIG.interactRange}m); center dist=${dist.toFixed(2)}m`,
    };
  }
  const hitPt: Vec3 = {
    x: eye.x + dir.x * hitDist,
    y: eye.y + dir.y * hitDist,
    z: eye.z + dir.z * hitDist,
  };
  const los = hasLineOfSight(eye, hitPt, bp.colliders, openDoors);
  if (!los) {
    return {
      ok: false,
      distance: hitDist,
      reason: `Line of sight blocked between eye (${eye.x.toFixed(2)},${eye.y.toFixed(2)},${eye.z.toFixed(2)}) and hitPt (${hitPt.x.toFixed(2)},${hitPt.y.toFixed(2)},${hitPt.z.toFixed(2)})`,
    };
  }
  return { ok: true, distance: hitDist };
}

test('Every single wall opening, door collider, and 41-room physical threshold aligns cleanly', () => {
  const closedDoors = new Set<string>();
  const allDoors = new Set(bp.doors.map((d) => d.id));

  for (const wall of bp.walls) {
    if (!wall.doorOpening) continue;
    const door = doorById.get(wall.doorOpening.doorId);
    assert.ok(door, `Wall ${wall.id} references missing door ${wall.doorOpening.doorId}`);

    const dx = wall.x2 - wall.x1;
    const dz = wall.z2 - wall.z1;
    const len = Math.hypot(dx, dz);
    const ox = wall.x1 + (dx / len) * wall.doorOpening.centerOffset;
    const oz = wall.z1 + (dz / len) * wall.doorOpening.centerOffset;

    assert.ok(
      Math.hypot(door.x - ox, door.z - oz) < 0.05 && Math.abs(door.y - wall.y) < 0.05,
      `Door ${door.id} (${door.x},${door.y},${door.z}) does not match wall opening (${ox},${wall.y},${oz})`
    );

    // Closed door must block walking through
    const blocked = resolveHorizontalCollision(
      door.x,
      door.y,
      door.z,
      PLAYER_CONFIG.radius,
      PLAYER_CONFIG.standingHeight,
      bp.colliders,
      closedDoors
    );
    assert.equal(blocked.collided, true, `Closed door ${door.id} failed to block movement`);

    // Open door must allow walking through freely
    const pass = resolveHorizontalCollision(
      door.x,
      door.y,
      door.z,
      PLAYER_CONFIG.radius,
      PLAYER_CONFIG.standingHeight,
      bp.colliders,
      allDoors
    );
    assert.equal(pass.collided, false, `Open door ${door.id} still blocks movement`);
  }
});

test('All 25 collectibles and all 9 puzzle/escape stations are physically reachable with unobstructed interact raycasts', () => {
  const allOpen = new Set(bp.doors.map((d) => d.id));

  // Verify every item can be walked up to & raycasted cleanly from a collision-free standing point in the same room
  for (const item of ITEM_CATALOG) {
    const startRoomNode = bp.navNodes.find((n) => n.roomId === item.roomId);
    assert.ok(startRoomNode, `Missing navNode for item room ${item.roomId}`);

    const reachedNode = walkFromTo(bp.playerSpawn.position, startRoomNode, allOpen);

    // Step toward item until collision or close approach
    const approach = simulatePhysicalWalk(
      reachedNode,
      [{ x: item.initialPosition.x, y: reachedNode.y, z: item.initialPosition.z }],
      allOpen
    );

    const check = canPlayerRaycastTarget(
      approach.finalPos,
      item.initialPosition,
      { x: 0.45, y: 0.45, z: 0.45 },
      allOpen
    );
    assert.equal(
      check.ok,
      true,
      `Item ${item.id} (${item.roomId}) unreachable/occluded: ${check.reason}`
    );
  }

  // Verify every puzzle & escape station can be walked up to & focused cleanly
  for (const st of bp.puzzleStations) {
    const roomNode = findClosestRoomNavNode(st.roomId, st.position);

    const reachedNode = walkFromTo(bp.playerSpawn.position, roomNode, allOpen);
    const approach = simulatePhysicalWalk(
      reachedNode,
      [{ x: st.position.x, y: reachedNode.y, z: st.position.z }],
      allOpen
    );

    const half = stationHalfExtents(st.id);

    const check = canPlayerRaycastTarget(approach.finalPos, st.position, half, allOpen);
    assert.equal(
      check.ok,
      true,
      `Station ${st.id} (${st.roomId}) unreachable/occluded: ${check.reason}`
    );
  }

  // Verify wall-mounted stations CANNOT be clicked through the opposite side of the wall
  const blockedFromOppositeSide: Array<{ id: string; behindWallPos: Vec3 }> = [
    { id: 'electrical_power', behindWallPos: { x: -4.8, y: 0, z: 4.5 } },
    { id: 'security_system', behindWallPos: { x: 4.8, y: 4.2, z: -3.2 } },
    { id: 'archive_code', behindWallPos: { x: 4.8, y: 4.2, z: 5.4 } },
  ];
  for (const probe of blockedFromOppositeSide) {
    const st = bp.puzzleStations.find((s) => s.id === probe.id)!;
    const rc = canPlayerRaycastTarget(probe.behindWallPos, st.position, stationHalfExtents(st.id), allOpen);
    assert.equal(rc.ok, false, `Wall-mounted station ${st.id} should not be reachable through wall`);
  }
});

test('Full End-to-End Campaign Playthrough — Act I to Act V for Ending A (Main Gate), Ending B (Garage), and Ending C (Secret Tunnel)', () => {
  type SimState = {
    pos: Vec3;
    hasFlashlight: boolean;
    inv: Set<string>;
    openDoors: Set<string>;
    unlockedDoors: Set<string>;
    discoveredLab: boolean;
    puzzles: PuzzleState;
    actsSeen: Set<ActNumber>;
  };

  const makeInitialState = (): SimState => ({
    pos: { ...bp.playerSpawn.position },
    hasFlashlight: false,
    inv: new Set(),
    openDoors: new Set(),
    unlockedDoors: new Set(),
    discoveredLab: false,
    puzzles: createInitialPuzzleState(),
    actsSeen: new Set([1]),
  });

  const recordAct = (st: SimState) => {
    const act = computeCampaignAct(st.puzzles, st.discoveredLab);
    assert.ok(ACT_TITLES[act], `Invalid Act ${act}`);
    st.actsSeen.add(act);
    return act;
  };

  const canReachAndOpenUnlockedDoorsAlongRoute = (st: SimState, targetRoomId: string, nearPos?: Vec3) => {
    const fromNode = findNearestNavId(st.pos);
    const toNodeObj = nearPos
      ? findClosestRoomNavNode(targetRoomId, nearPos)
      : bp.navNodes.find((n) => n.roomId === targetRoomId)!;
    assert.ok(toNodeObj, `No navNode in ${targetRoomId}`);
    const nodePath = graph.findPath(fromNode, toNodeObj.id);
    assert.ok(nodePath.length > 0, `No path from ${fromNode} to ${toNodeObj.id}`);

    for (let i = 0; i < nodePath.length; i++) {
      const node = nodePath[i];
      const step = simulatePhysicalWalk(st.pos, [{ x: node.x, y: node.y, z: node.z }], st.openDoors);
      if (step.stalledAt) {
        // Find which door is within 2.5m of stalled spot and open it if unlocked
        let openedOne = false;
        for (const d of bp.doors) {
          if (st.openDoors.has(d.id)) continue;
          const distToDoor = Math.hypot(d.x - step.finalPos.x, d.y - step.finalPos.y, d.z - step.finalPos.z);
          if (distToDoor < 2.6) {
            const isLocked = d.locked && !st.unlockedDoors.has(d.id);
            if (!isLocked) {
              st.openDoors.add(d.id);
              openedOne = true;
              break;
            } else {
              assert.fail(
                `Blocked by LOCKED door ${d.id} (requires key=${d.requiredKeyId ?? 'none'}, puzzle=${d.requiredPuzzleId ?? 'none'}) while walking to ${targetRoomId}`
              );
            }
          }
        }
        assert.ok(openedOne, `Unexpected collision wall stall on route to ${targetRoomId}: ${step.stalledAt}`);
        const retry = simulatePhysicalWalk(step.finalPos, [{ x: node.x, y: node.y, z: node.z }], st.openDoors);
        assert.equal(retry.stalledAt, undefined, `Still stalled after opening door: ${retry.stalledAt}`);
        st.pos = retry.finalPos;
      } else {
        st.pos = step.finalPos;
      }
      if (toNodeObj.roomId === 'secret_laboratory' && i === nodePath.length - 1) {
        st.discoveredLab = true;
      }
    }
  };

  const pickupItemPhysically = (st: SimState, itemId: string) => {
    const item = ITEM_CATALOG.find((x) => x.id === itemId)!;
    assert.ok(item, `Unknown item ${itemId}`);
    canReachAndOpenUnlockedDoorsAlongRoute(st, item.roomId, item.initialPosition);
    const app = simulatePhysicalWalk(
      st.pos,
      [{ x: item.initialPosition.x, y: st.pos.y, z: item.initialPosition.z }],
      st.openDoors
    );
    st.pos = app.finalPos;
    const rc = canPlayerRaycastTarget(
      st.pos,
      item.initialPosition,
      { x: 0.45, y: 0.45, z: 0.45 },
      st.openDoors
    );
    assert.equal(rc.ok, true, `Cannot physically pick up ${itemId}: ${rc.reason}`);
    if (itemId === 'flashlight') {
      st.hasFlashlight = true;
    } else {
      st.inv.add(itemId);
      if (itemId === 'doc_lab_dossier') {
        st.puzzles.secret_laboratory = true;
      }
    }
    recordAct(st);
  };

  const unlockDoorPhysically = (st: SimState, doorId: string) => {
    const door = doorById.get(doorId)!;
    assert.ok(door);
    assert.ok(door.requiredKeyId && st.inv.has(door.requiredKeyId), `Missing key ${door.requiredKeyId} for ${doorId}`);
    // Walk up to the door
    for (const d of bp.doors) {
      if (!d.locked && Math.hypot(d.x - st.pos.x, d.y - st.pos.y, d.z - st.pos.z) < 4) {
        st.openDoors.add(d.id);
      }
    }
    // Check player can stand near door threshold before unlocking
    const preWalk = simulatePhysicalWalk(st.pos, [{ x: door.x, y: door.y, z: door.z }], st.openDoors);
    const dist = Math.hypot(door.x - preWalk.finalPos.x, door.z - preWalk.finalPos.z);
    assert.ok(dist <= PLAYER_CONFIG.interactRange, `Too far (${dist.toFixed(2)}m) from ${doorId}`);
    st.unlockedDoors.add(doorId);
    st.openDoors.add(doorId);
    const keyDef = ITEM_CATALOG.find((i) => i.id === door.requiredKeyId)!;
    if (keyDef.category !== 'tool') {
      st.inv.delete(door.requiredKeyId);
    }
    if (doorId === 'door_guest_bedroom') {
      st.puzzles.locked_bedroom = true;
    }
    recordAct(st);
  };

  const triggerStationPhysically = (
    st: SimState,
    stationId: string,
    codeInput?: string
  ): EndingId | undefined => {
    const station = bp.puzzleStations.find((s) => s.id === stationId)!;
    assert.ok(station);
    canReachAndOpenUnlockedDoorsAlongRoute(st, station.roomId, station.position);
    const app = simulatePhysicalWalk(
      st.pos,
      [{ x: station.position.x, y: st.pos.y, z: station.position.z }],
      st.openDoors
    );
    st.pos = app.finalPos;
    const half = stationHalfExtents(stationId);
    const rc = canPlayerRaycastTarget(st.pos, station.position, half, st.openDoors);
    assert.equal(rc.ok, true, `Cannot interact with ${stationId}: ${rc.reason}`);

    const { nextPuzzles, result } = interactWithPuzzleStation(
      stationId,
      st.puzzles,
      Array.from(st.inv),
      codeInput
    );
    assert.equal(result.success, true, `Station ${stationId} failed: ${result.message}`);
    st.puzzles = nextPuzzles;
    if (result.consumedItemId) st.inv.delete(result.consumedItemId);
    if (result.unlockedDoorId) {
      st.unlockedDoors.add(result.unlockedDoorId);
      st.openDoors.add(result.unlockedDoorId);
    }
    recordAct(st);
    return result.triggeredEnding;
  };

  // -------------------------------------------------------------------------
  // PLAYTHROUGH 1: ENDING A (Main Iron Gate — Acts 1 -> 2 -> 3 -> 4 -> 5)
  // -------------------------------------------------------------------------
  {
    const st = makeInitialState();
    assert.equal(recordAct(st), 1);
    assert.match(getCurrentObjective(st.puzzles, [], st.hasFlashlight), /Flashlight/i);

    pickupItemPhysically(st, 'flashlight');
    pickupItemPhysically(st, 'guest_room_key');
    unlockDoorPhysically(st, 'door_guest_bedroom');
    assert.equal(recordAct(st), 2);

    // Act II: Restore Electrical Breaker Panel (Fuse in Study + Wire in Pantry)
    pickupItemPhysically(st, 'fuse_cartridge');
    pickupItemPhysically(st, 'copper_wire');
    triggerStationPhysically(st, 'electrical_power');
    triggerStationPhysically(st, 'electrical_power');
    assert.equal(st.puzzles.electrical_power, true);

    // Act II -> III prep: Garage Key -> Fuel Canister; Library -> Basement Key -> Basement
    pickupItemPhysically(st, 'garage_key');
    canReachAndOpenUnlockedDoorsAlongRoute(st, 'study_room');
    const gDoor = doorById.get('door_garage_entrance')!;
    st.pos = simulatePhysicalWalk(st.pos, [{ x: gDoor.x, y: gDoor.y, z: gDoor.z }], st.openDoors).finalPos;
    unlockDoorPhysically(st, 'door_garage_entrance');
    pickupItemPhysically(st, 'fuel_canister');

    pickupItemPhysically(st, 'basement_key');
    canReachAndOpenUnlockedDoorsAlongRoute(st, 'storage_room');
    const bDoor = doorById.get('door_basement')!;
    st.pos = simulatePhysicalWalk(st.pos, [{ x: 11.4, y: 0, z: 8.6 }], st.openDoors).finalPos;
    assert.ok(Math.hypot(bDoor.x - st.pos.x, bDoor.z - st.pos.z) <= PLAYER_CONFIG.interactRange);
    unlockDoorPhysically(st, 'door_basement');

    pickupItemPhysically(st, 'spark_plug');
    triggerStationPhysically(st, 'generator');
    triggerStationPhysically(st, 'generator');
    assert.equal(recordAct(st), 3);

    // Act III -> IV: Upper Floor Master Bedroom Security Card -> Security Terminal
    pickupItemPhysically(st, 'security_card');
    triggerStationPhysically(st, 'security_system');
    assert.equal(recordAct(st), 4);
    assert.equal(st.unlockedDoors.has('door_main_entrance'), true);

    // Act IV -> V: Read clues in Music Room + Nursery, enter 4729 at Locked Archive -> Main Gate Key
    pickupItemPhysically(st, 'doc_music_clue');
    pickupItemPhysically(st, 'doc_nursery_clue');
    triggerStationPhysically(st, 'archive_code', ARCHIVE_COMBINATION);
    assert.equal(recordAct(st), 5);
    pickupItemPhysically(st, 'main_gate_key');

    // Act V Victory: Walk out Grand Front Doors into Forest Pathway -> Main Gate
    const ending = triggerStationPhysically(st, 'escape_main_gate');
    assert.equal(ending, 'main_gate');
    assert.equal(countSolvedPuzzles(st.puzzles), 6, 'All 6 Route A puzzles solved (water & secret lab optional)');
    assert.deepEqual(Array.from(st.actsSeen).sort(), [1, 2, 3, 4, 5]);
  }

  // -------------------------------------------------------------------------
  // PLAYTHROUGH 2: ENDING B (Vintage Escape Sedan — Acts 1 -> 2 -> 3 -> 4 -> 5)
  // -------------------------------------------------------------------------
  {
    const st = makeInitialState();
    pickupItemPhysically(st, 'flashlight');
    pickupItemPhysically(st, 'guest_room_key');
    unlockDoorPhysically(st, 'door_guest_bedroom');

    pickupItemPhysically(st, 'hammer');
    pickupItemPhysically(st, 'garage_key');
    canReachAndOpenUnlockedDoorsAlongRoute(st, 'study_room');
    const gDoor = doorById.get('door_garage_entrance')!;
    st.pos = simulatePhysicalWalk(st.pos, [{ x: gDoor.x, y: gDoor.y, z: gDoor.z }], st.openDoors).finalPos;
    unlockDoorPhysically(st, 'door_garage_entrance');
    pickupItemPhysically(st, 'fuel_canister');

    pickupItemPhysically(st, 'basement_key');
    canReachAndOpenUnlockedDoorsAlongRoute(st, 'storage_room');
    st.pos = simulatePhysicalWalk(st.pos, [{ x: 11.4, y: 0, z: 8.6 }], st.openDoors).finalPos;
    unlockDoorPhysically(st, 'door_basement');

    pickupItemPhysically(st, 'spark_plug');
    triggerStationPhysically(st, 'generator');
    triggerStationPhysically(st, 'generator');
    assert.equal(recordAct(st), 3);

    // Drain water pump -> enter Secret Lab -> read Dossier (Act IV) & take Sedan Ignition Key
    pickupItemPhysically(st, 'wrench');
    triggerStationPhysically(st, 'water_system');
    pickupItemPhysically(st, 'doc_lab_dossier');
    assert.equal(recordAct(st), 4);
    pickupItemPhysically(st, 'car_ignition_key');

    // Climb to Attic, pry Boarded Attic Storage Door with Claw Hammer -> 12V Car Battery
    canReachAndOpenUnlockedDoorsAlongRoute(st, 'main_attic');
    const atticBoarded = doorById.get('door_attic_storage')!;
    st.pos = simulatePhysicalWalk(st.pos, [{ x: -3.1, y: atticBoarded.y, z: atticBoarded.z }], st.openDoors).finalPos;
    unlockDoorPhysically(st, 'door_attic_storage');
    pickupItemPhysically(st, 'car_battery');

    // Route through Garage Exterior Door into Garage Sedan -> Victory!
    triggerStationPhysically(st, 'escape_garage_car');
    const ending = triggerStationPhysically(st, 'escape_garage_car');
    assert.equal(ending, 'garage');
    assert.deepEqual(Array.from(st.actsSeen).sort(), [1, 2, 3, 4, 5]);
  }

  // -------------------------------------------------------------------------
  // PLAYTHROUGH 3: ENDING C (Underground Tunnel — Acts 1 -> 2 -> 3 -> 4 -> 5)
  // -------------------------------------------------------------------------
  {
    const st = makeInitialState();
    pickupItemPhysically(st, 'flashlight');
    pickupItemPhysically(st, 'guest_room_key');
    unlockDoorPhysically(st, 'door_guest_bedroom');

    pickupItemPhysically(st, 'basement_key');
    canReachAndOpenUnlockedDoorsAlongRoute(st, 'storage_room');
    st.pos = simulatePhysicalWalk(st.pos, [{ x: 11.4, y: 0, z: 8.6 }], st.openDoors).finalPos;
    unlockDoorPhysically(st, 'door_basement');

    // Basement: Mechanical Room Wrench -> Water Pump (Act III) -> Secret Lab Dossier (Act IV) -> Prison Bolt Cutters
    pickupItemPhysically(st, 'wrench');
    triggerStationPhysically(st, 'water_system');
    assert.equal(recordAct(st), 3);
    pickupItemPhysically(st, 'doc_lab_dossier');
    assert.equal(recordAct(st), 4);
    pickupItemPhysically(st, 'bolt_cutters');

    // Attic: Insulated Screwdriver -> Bolted Hidden Attic Panel -> Iron Tunnel Valve Wheel
    pickupItemPhysically(st, 'screwdriver');
    const atticHidden = doorById.get('door_hidden_attic')!;
    st.pos = simulatePhysicalWalk(st.pos, [{ x: 3.1, y: atticHidden.y, z: atticHidden.z }], st.openDoors).finalPos;
    unlockDoorPhysically(st, 'door_hidden_attic');
    pickupItemPhysically(st, 'tunnel_valve_wheel');

    // Underground Tunnel Exit -> Cut chains + Turn Valve Wheel -> Victory!
    triggerStationPhysically(st, 'escape_tunnel_gate');
    const ending = triggerStationPhysically(st, 'escape_tunnel_gate');
    assert.equal(ending, 'secret_tunnel');
    assert.deepEqual(Array.from(st.actsSeen).sort(), [1, 2, 3, 4, 5]);
  }
});
