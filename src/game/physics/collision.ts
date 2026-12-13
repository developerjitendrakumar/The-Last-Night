import type { AABB, StairZone, Vec3 } from '../core/types';

/**
 * Resolves 2D horizontal (XZ) circle-vs-AABB collision with smooth wall sliding,
 * considering only colliders that overlap the actor's vertical span [y, y + height].
 */
export function resolveHorizontalCollision(
  x: number,
  y: number,
  z: number,
  radius: number,
  height: number,
  colliders: readonly AABB[],
  openDoorIds?: ReadonlySet<string>
): { x: number; z: number; collided: boolean } {
  let outX = x;
  let outZ = z;
  let collided = false;
  const actorMinY = y + 0.15; // allow small step clearance
  const actorMaxY = y + height - 0.05;

  // Two passes resolve corner wedging cleanly
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      if (box.blocksMovement === false) continue;
      if (box.doorId && openDoorIds && openDoorIds.has(box.doorId)) continue;
      if (actorMaxY <= box.minY || actorMinY >= box.maxY) continue;

      const closestX = Math.max(box.minX, Math.min(outX, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(outZ, box.maxZ));
      const dx = outX - closestX;
      const dz = outZ - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        collided = true;
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          outX += (dx / dist) * overlap;
          outZ += (dz / dist) * overlap;
        } else {
          // Center inside AABB: push out along shallowest axis
          const penLeft = Math.abs(outX - box.minX);
          const penRight = Math.abs(box.maxX - outX);
          const penTop = Math.abs(outZ - box.minZ);
          const penBottom = Math.abs(box.maxZ - outZ);
          const minPen = Math.min(penLeft, penRight, penTop, penBottom);
          if (minPen === penLeft) outX = box.minX - radius;
          else if (minPen === penRight) outX = box.maxX + radius;
          else if (minPen === penTop) outZ = box.minZ - radius;
          else outZ = box.maxZ + radius;
        }
      }
    }
  }

  return { x: outX, z: outZ, collided };
}

/**
 * Computes the walkable floor Y height at (x, z) given the actor's current Y
 * and all stair ramps / floor levels.
 */
export function sampleWalkableFloorY(
  x: number,
  currentY: number,
  z: number,
  stairs: readonly StairZone[],
  floorLevels: readonly number[]
): number {
  for (let i = 0; i < stairs.length; i++) {
    const s = stairs[i];
    if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ) {
      const minStairY = Math.min(s.startY, s.endY) - 0.9;
      const maxStairY = Math.max(s.startY, s.endY) + 1.2;
      if (currentY >= minStairY && currentY <= maxStairY) {
        const coord = s.axis === 'x' ? x : z;
        const denom = s.endCoord - s.startCoord;
        const t = denom === 0 ? 0 : Math.max(0, Math.min(1, (coord - s.startCoord) / denom));
        return s.startY + (s.endY - s.startY) * t;
      }
    }
  }

  // Otherwise snap to the closest floor level at or below currentY + step tolerance
  let best = floorLevels[0] ?? 0;
  let bestDiff = Infinity;
  for (let i = 0; i < floorLevels.length; i++) {
    const lvl = floorLevels[i];
    if (lvl <= currentY + 0.75) {
      const diff = Math.abs(currentY - lvl);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = lvl;
      }
    }
  }
  return best;
}

/**
 * Slab-method ray-vs-AABB intersection returning hit distance along [0, maxDist] or null.
 */
export function rayIntersectsAABB(
  origin: Vec3,
  dir: Vec3,
  maxDist: number,
  box: AABB
): number | null {
  let tmin = 0;
  let tmax = maxDist;

  // X slab
  if (Math.abs(dir.x) < 1e-8) {
    if (origin.x < box.minX || origin.x > box.maxX) return null;
  } else {
    const inv = 1 / dir.x;
    let t1 = (box.minX - origin.x) * inv;
    let t2 = (box.maxX - origin.x) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  // Y slab
  if (Math.abs(dir.y) < 1e-8) {
    if (origin.y < box.minY || origin.y > box.maxY) return null;
  } else {
    const inv = 1 / dir.y;
    let t1 = (box.minY - origin.y) * inv;
    let t2 = (box.maxY - origin.y) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  // Z slab
  if (Math.abs(dir.z) < 1e-8) {
    if (origin.z < box.minZ || origin.z > box.maxZ) return null;
  } else {
    const inv = 1 / dir.z;
    let t1 = (box.minZ - origin.z) * inv;
    let t2 = (box.maxZ - origin.z) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  return tmin >= 0 && tmin <= maxDist ? tmin : null;
}

/**
 * Checks whether there is clear line-of-sight between two world points
 * considering all vision-blocking walls and closed doors.
 */
export function hasLineOfSight(
  from: Vec3,
  to: Vec3,
  colliders: readonly AABB[],
  openDoorIds?: ReadonlySet<string>
): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist < 1e-5) return true;

  const dir = { x: dx / dist, y: dy / dist, z: dz / dist };

  for (let i = 0; i < colliders.length; i++) {
    const box = colliders[i];
    if (box.blocksVision === false) continue;
    if (box.doorId && openDoorIds && openDoorIds.has(box.doorId)) continue;

    const hit = rayIntersectsAABB(from, dir, dist - 0.15, box);
    if (hit !== null && hit > 0.15) {
      return false;
    }
  }
  return true;
}

export interface RayHit {
  distance: number;
  collider: AABB;
  point: Vec3;
}

/**
 * Casts a movement/obstacle ray from `origin` along normalized `dir` up to `maxDist`,
 * returning the closest blocking AABB hit (including closed doors and solid furniture).
 */
export function castObstacleRay(
  origin: Vec3,
  dir: Vec3,
  maxDist: number,
  colliders: readonly AABB[],
  openDoorIds?: ReadonlySet<string>,
  options?: { includeOpenDoors?: boolean; movementOnly?: boolean }
): RayHit | null {
  const movementOnly = options?.movementOnly ?? true;
  const includeOpenDoors = options?.includeOpenDoors ?? false;
  let closestDist = maxDist;
  let closestBox: AABB | null = null;

  for (let i = 0; i < colliders.length; i++) {
    const box = colliders[i];
    if (movementOnly && box.blocksMovement === false) continue;
    if (!movementOnly && box.blocksVision === false) continue;
    if (!includeOpenDoors && box.doorId && openDoorIds && openDoorIds.has(box.doorId)) {
      continue;
    }

    const hit = rayIntersectsAABB(origin, dir, closestDist, box);
    if (hit !== null && hit > 0.04 && hit < closestDist) {
      closestDist = hit;
      closestBox = box;
    }
  }

  if (!closestBox) return null;
  return {
    distance: closestDist,
    collider: closestBox,
    point: {
      x: origin.x + dir.x * closestDist,
      y: origin.y + dir.y * closestDist,
      z: origin.z + dir.z * closestDist,
    },
  };
}

/**
 * Casts multiple vision rays (eye-to-eye and eye-to-torso) so partial cover behaves naturally
 * while guaranteeing the Keeper can NEVER see through solid walls or closed doors.
 */
export function hasMultiPointLineOfSight(
  eyeFrom: Vec3,
  targetEyePos: Vec3,
  targetFeetPos: Vec3,
  colliders: readonly AABB[],
  openDoorIds?: ReadonlySet<string>
): boolean {
  if (hasLineOfSight(eyeFrom, targetEyePos, colliders, openDoorIds)) {
    return true;
  }
  const chestPos: Vec3 = {
    x: targetFeetPos.x,
    y: targetFeetPos.y + Math.max(0.55, (targetEyePos.y - targetFeetPos.y) * 0.68),
    z: targetFeetPos.z,
  };
  return hasLineOfSight(eyeFrom, chestPos, colliders, openDoorIds);
}

/**
 * Counts how many solid vision-blocking walls/closed doors lie between two points
 * for realistic sound attenuation through rooms.
 */
export function countOccludingWalls(
  from: Vec3,
  to: Vec3,
  colliders: readonly AABB[],
  openDoorIds?: ReadonlySet<string>
): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist < 0.25) return 0;

  const dir = { x: dx / dist, y: dy / dist, z: dz / dist };
  let count = 0;
  for (let i = 0; i < colliders.length; i++) {
    const box = colliders[i];
    if (box.blocksVision === false) continue;
    if (box.doorId && openDoorIds && openDoorIds.has(box.doorId)) continue;
    const hit = rayIntersectsAABB(from, dir, dist - 0.15, box);
    if (hit !== null && hit > 0.15) {
      count++;
      if (count >= 4) break;
    }
  }
  return count;
}

