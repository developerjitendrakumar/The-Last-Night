import { ITEM_BY_ID, ITEM_CATALOG } from '../core/constants';
import type {
  AABB,
  CheckpointDef,
  DroppedItemInfo,
  FloorId,
  NavNode,
  PuzzleState,
  RoomDef,
  StairZone,
  Vec3,
} from '../core/types';
import {
  hasLineOfSight,
  resolveHorizontalCollision,
  sampleWalkableFloorY,
} from '../physics/collision';

export const CHECKPOINT_DEFS: readonly CheckpointDef[] = [
  {
    id: 'guest_bedroom_spawn',
    name: 'Guest Bedroom',
    floor: 'ground',
    roomId: 'guest_bedroom',
    spawnPos: { x: -11.5, y: 0, z: 10.5 },
    spawnYaw: -0.65,
  },
  {
    id: 'entrance_hall_hub',
    name: 'Entrance Hall Ledger',
    floor: 'ground',
    roomId: 'entrance_hall',
    spawnPos: { x: 1.8, y: 0, z: 4.5 },
    spawnYaw: Math.PI,
    deskPos: { x: 3.35, y: 0, z: 4.5 },
  },
  {
    id: 'upper_hall_landing',
    name: 'Upper Hallway Ledger',
    floor: 'upper',
    roomId: 'upper_hallway',
    spawnPos: { x: -1.8, y: 4.2, z: 2.2 },
    spawnYaw: 0,
    deskPos: { x: -3.35, y: 4.2, z: 2.2 },
  },
  {
    id: 'basement_workshop_hub',
    name: 'Basement Landing Ledger',
    floor: 'basement',
    roomId: 'main_basement',
    spawnPos: { x: 1.8, y: -4.2, z: -2.2 },
    spawnYaw: Math.PI,
    deskPos: { x: 3.35, y: -4.2, z: -2.2 },
  },
];

export const CHECKPOINT_BY_ID: Record<string, CheckpointDef> = Object.fromEntries(
  CHECKPOINT_DEFS.map((c) => [c.id, c])
);

/**
 * Explicit verified purpose registry for every single item in ITEM_CATALOG.
 * Guarantees zero unused/orphan items and drives item inspection tooltips.
 */
export const ITEM_PURPOSE_MAP: Record<
  string,
  { targetType: 'door' | 'station' | 'consumable' | 'document' | 'equipment'; targetId: string; summary: string }
> = {
  flashlight: { targetType: 'equipment', targetId: 'flashlight', summary: 'Illuminates dark rooms and hallways [F].' },
  guest_room_key: { targetType: 'door', targetId: 'door_guest_bedroom', summary: 'Unlocks the Guest Bedroom Door (Act I).' },
  doc_awakening: { targetType: 'document', targetId: 'doc_awakening', summary: 'Reveals survival advice and points to the Library Basement Key.' },
  fuse_cartridge: { targetType: 'station', targetId: 'electrical_power', summary: 'Installs in the Entrance Hall Breaker Panel (1/2).' },
  copper_wire: { targetType: 'station', targetId: 'electrical_power', summary: 'Bridges the Entrance Hall Breaker Panel terminals (2/2).' },
  basement_key: { targetType: 'door', targetId: 'door_basement', summary: 'Unlocks the Basement Cellar Door.' },
  garage_key: { targetType: 'door', targetId: 'door_garage_entrance', summary: 'Unlocks the East Garage Annex (Fuel & Escape Car).' },
  battery_pack_1: { targetType: 'consumable', targetId: 'flashlight', summary: 'Recharges flashlight battery by +55%.' },
  hammer: { targetType: 'door', targetId: 'door_attic_storage', summary: 'Pries off nailed timber planks sealing Attic Storage.' },
  fuel_canister: { targetType: 'station', targetId: 'generator', summary: 'Fuels the Basement Backup Diesel Generator (1/2).' },
  security_card: { targetType: 'station', targetId: 'security_system', summary: 'Overrides the Upper Hall Security Terminal lockdown.' },
  doc_music_clue: { targetType: 'document', targetId: 'archive_code', summary: 'Contains digits 4-7-_-_ of the Locked Archive code.' },
  doc_nursery_clue: { targetType: 'document', targetId: 'archive_code', summary: 'Contains digits _-_-2-9 (full code 4729) for the Archive.' },
  main_gate_key: { targetType: 'station', targetId: 'escape_main_gate', summary: 'Unlocks the Main Iron Gate (Ending A).' },
  archive_key: { targetType: 'station', targetId: 'archive_code', summary: 'Mechanically unlocks the Locked Archive Vault without keypad.' },
  battery_pack_2: { targetType: 'consumable', targetId: 'flashlight', summary: 'Recharges flashlight battery by +55%.' },
  spark_plug: { targetType: 'station', targetId: 'generator', summary: 'Restores ignition to the Basement Generator (2/2).' },
  wrench: { targetType: 'station', targetId: 'water_system', summary: 'Cranks the corroded Water Pump Valve to drain the sump.' },
  bolt_cutters: { targetType: 'station', targetId: 'escape_tunnel_gate', summary: 'Severs the iron padlock chains on the Underground Tunnel exit (Ending C).' },
  car_ignition_key: { targetType: 'station', targetId: 'escape_garage_car', summary: 'Starts the Garage Vintage Escape Sedan (Ending B).' },
  doc_lab_dossier: { targetType: 'station', targetId: 'secret_laboratory', summary: 'Completes the Secret Laboratory investigation and reveals all 3 escape routes.' },
  car_battery: { targetType: 'station', targetId: 'escape_garage_car', summary: 'Powers the Garage Vintage Escape Sedan (Ending B).' },
  tunnel_valve_wheel: { targetType: 'station', targetId: 'escape_tunnel_gate', summary: 'Opens the Underground Tunnel storm bulkhead (Ending C).' },
  medkit: { targetType: 'consumable', targetId: 'stamina', summary: 'Restores 100% stamina and steadies heartbeat.' },
  screwdriver: { targetType: 'door', targetId: 'door_hidden_attic', summary: 'Unscrews the bolted Secret Attic Partition leading to the Valve Wheel.' },
};

export function resolveCheckpoint(checkpointId: string | null | undefined): CheckpointDef {
  if (checkpointId && CHECKPOINT_BY_ID[checkpointId]) {
    return CHECKPOINT_BY_ID[checkpointId];
  }
  return CHECKPOINT_DEFS[0];
}

export function getAutoMilestoneCheckpoint(puzzles: PuzzleState, currentCheckpointId: string): string {
  if (puzzles.security_system || puzzles.archive_code) {
    return 'upper_hall_landing';
  }
  if (puzzles.generator || puzzles.water_system) {
    return 'basement_workshop_hub';
  }
  if (puzzles.electrical_power) {
    return 'entrance_hall_hub';
  }
  return CHECKPOINT_BY_ID[currentCheckpointId] ? currentCheckpointId : 'guest_bedroom_spawn';
}

/**
 * Picks a safe patrol spawn node for The Keeper at least 14m away from the player's
 * respawn checkpoint so the player is never spawn-killed after losing a night.
 */
export function pickSafeKeeperRespawn(
  checkpointPos: Vec3,
  navNodes: readonly NavNode[],
  fallback: Vec3
): Vec3 {
  let best = fallback;
  let bestScore = -1;
  const patrolNodes = navNodes.filter((n) => n.isPatrolPoint && n.floor === 'ground');
  const pool = patrolNodes.length > 0 ? patrolNodes : navNodes;

  for (let i = 0; i < pool.length; i++) {
    const n = pool[i];
    const dist = Math.hypot(
      n.x - checkpointPos.x,
      (n.y - checkpointPos.y) * 2.2,
      n.z - checkpointPos.z
    );
    if (dist >= 14 && dist < 34) {
      // Prefer ~18-24m away so Keeper is actively patrolling the mansion but never camping spawn
      const score = 40 - Math.abs(dist - 20);
      if (score > bestScore) {
        bestScore = score;
        best = { x: n.x, y: n.y, z: n.z };
      }
    }
  }
  return best;
}

export function resolveRoomForPosition(
  pos: Vec3,
  rooms: readonly RoomDef[]
): { roomId: string; roomName: string; floor: FloorId } {
  for (let i = 0; i < rooms.length; i++) {
    const r = rooms[i];
    if (
      Math.abs(pos.y - r.y) < 2.2 &&
      pos.x >= r.minX &&
      pos.x <= r.maxX &&
      pos.z >= r.minZ &&
      pos.z <= r.maxZ
    ) {
      return { roomId: r.id, roomName: r.name, floor: r.floor };
    }
  }
  return { roomId: 'mansion', roomName: 'Mansion', floor: 'ground' };
}

/**
 * Anti-softlock safe item drop placement:
 * Guarantees a dropped item NEVER clips into walls, furniture, floors, or behind closed doors.
 * Always snaps Y onto the real walkable floor/stair surface.
 */
export function computeSafeDropPosition(
  playerPos: Vec3,
  playerYaw: number,
  colliders: readonly AABB[],
  openDoorIds: ReadonlySet<string>,
  stairs: readonly StairZone[],
  floorLevels: readonly number[]
): Vec3 {
  const fwdX = -Math.sin(playerYaw);
  const fwdZ = -Math.cos(playerYaw);
  const rightX = Math.cos(playerYaw);
  const rightZ = -Math.sin(playerYaw);

  const candidates: Array<{ x: number; z: number }> = [
    { x: playerPos.x + fwdX * 0.78, z: playerPos.z + fwdZ * 0.78 },
    { x: playerPos.x + fwdX * 0.52, z: playerPos.z + fwdZ * 0.52 },
    { x: playerPos.x + fwdX * 0.42 + rightX * 0.36, z: playerPos.z + fwdZ * 0.42 + rightZ * 0.36 },
    { x: playerPos.x + fwdX * 0.42 - rightX * 0.36, z: playerPos.z + fwdZ * 0.42 - rightZ * 0.36 },
    { x: playerPos.x + fwdX * 0.24, z: playerPos.z + fwdZ * 0.24 },
    { x: playerPos.x, z: playerPos.z },
  ];

  const eyeStart: Vec3 = { x: playerPos.x, y: playerPos.y + 0.65, z: playerPos.z };

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const floorY = sampleWalkableFloorY(c.x, playerPos.y, c.z, stairs, floorLevels);
    const probeEnd: Vec3 = { x: c.x, y: floorY + 0.65, z: c.z };

    // Must have clear unobstructed line from player to drop point (never drop across a wall or closed door!)
    if (i < candidates.length - 1 && !hasLineOfSight(eyeStart, probeEnd, colliders, openDoorIds)) {
      continue;
    }

    // Must not overlap any solid wall, furniture, or closed door collider
    const col = resolveHorizontalCollision(c.x, floorY, c.z, 0.22, 0.55, colliders, openDoorIds);
    if (!col.collided) {
      return { x: c.x, y: floorY + 0.16, z: c.z };
    }
  }

  // Absolute fallback: directly at the player's own guaranteed-valid standing feet
  const safeY = sampleWalkableFloorY(playerPos.x, playerPos.y, playerPos.z, stairs, floorLevels);
  return { x: playerPos.x, y: safeY + 0.16, z: playerPos.z };
}

/**
 * Verifies whether a world item position is valid, in-bounds, and not trapped inside a solid collider.
 */
export function isDroppedPositionValid(
  pos: Vec3,
  colliders: readonly AABB[],
  openDoorIds: ReadonlySet<string>
): boolean {
  if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z)) return false;
  if (Math.abs(pos.x) > 35 || Math.abs(pos.z) > 38 || pos.y < -5.5 || pos.y > 11.5) return false;
  const col = resolveHorizontalCollision(pos.x, Math.max(-4.2, pos.y - 0.16), pos.z, 0.16, 0.45, colliders, openDoorIds);
  return !col.collided;
}

/**
 * Sanitizes dropped items (e.g., on save load or night respawn) so no critical item can
 * ever remain trapped inside a collider or outside valid estate bounds.
 * Returns a cleaned map of droppedItems and a list of recovered item IDs returned to their safe spawns.
 */
export function sanitizeDroppedItems(
  droppedItems: Record<string, Vec3>,
  colliders: readonly AABB[],
  openDoorIds: ReadonlySet<string>
): { validDropped: Record<string, Vec3>; recoveredIds: string[] } {
  const validDropped: Record<string, Vec3> = {};
  const recoveredIds: string[] = [];

  for (const [itemId, pos] of Object.entries(droppedItems)) {
    if (!ITEM_BY_ID[itemId]) continue;
    if (isDroppedPositionValid(pos, colliders, openDoorIds)) {
      validDropped[itemId] = { ...pos };
    } else {
      recoveredIds.push(itemId);
    }
  }

  return { validDropped, recoveredIds };
}

export function buildDroppedItemsList(
  droppedItems: Record<string, Vec3>,
  rooms: readonly RoomDef[]
): DroppedItemInfo[] {
  const result: DroppedItemInfo[] = [];
  for (const [itemId, pos] of Object.entries(droppedItems)) {
    if (!ITEM_BY_ID[itemId]) continue;
    const room = resolveRoomForPosition(pos, rooms);
    result.push({
      itemId,
      position: { ...pos },
      roomId: room.roomId,
      roomName: room.roomName,
      floor: room.floor,
    });
  }
  return result;
}

/**
 * Checks that every single item in ITEM_CATALOG has a registered gameplay purpose.
 */
export function getUnassignedItems(): string[] {
  return ITEM_CATALOG.filter((item) => !ITEM_PURPOSE_MAP[item.id]).map((i) => i.id);
}
