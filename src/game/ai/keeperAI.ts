import { DIFFICULTY_CONFIGS, FLOOR_Y } from '../core/constants';
import type {
  AABB,
  ActNumber,
  Difficulty,
  DoorDef,
  HidingSpotDef,
  KeeperAnimAction,
  KeeperAudioCueKind,
  KeeperState,
  NavNode,
  NoiseEvent,
  RoomDef,
  StairZone,
  Vec3,
} from '../core/types';
import { NavGraph } from '../navigation/navGraph';
import {
  castObstacleRay,
  countOccludingWalls,
  hasLineOfSight,
  hasMultiPointLineOfSight,
  resolveHorizontalCollision,
  sampleWalkableFloorY,
} from '../physics/collision';

const KEEPER_RADIUS = 0.34;
const KEEPER_HEIGHT = 2.02;
const KEEPER_EYE_HEIGHT = 1.82;
const DEFAULT_FLOOR_LEVELS = [FLOOR_Y.basement, FLOOR_Y.ground, FLOOR_Y.upper, FLOOR_Y.attic];

const ATTACK_WINDUP_SEC = 0.24;
const ATTACK_STRIKE_SEC = 0.2;
const ATTACK_RECOVER_SEC = 0.46;
const ATTACK_TOTAL_SEC = ATTACK_WINDUP_SEC + ATTACK_STRIKE_SEC + ATTACK_RECOVER_SEC;

export const KEEPER_ATTACK_TRIGGER_RANGE = 2.75;
export const KEEPER_ATTACK_STRIKE_RANGE = 3.45;
export const KEEPER_ATTACK_DY_LIMIT = 1.65;

export const PATROL_HIDING_CHECK_CHANCE: Record<Difficulty, number> = {
  easy: 0.04,
  normal: 0.18,
  hard: 0.32,
  nightmare: 0.5,
};

export interface KeeperMemory {
  lastKnownPlayerPos: Vec3 | null;
  lastKnownPlayerRoomId: string | null;
  lastHeardNoisePos: Vec3 | null;
  lastHeardNoiseRoomId: string | null;
  timeSinceLastDetection: number;
  searchedNodeIds: string[];
  searchedRoomIds: string[];
  investigationTarget: Vec3 | null;
  searchTargetRoomId: string | null;
  checkedHidingSpotIds: string[];
  witnessedHidingSpotId: string | null;
  roomHeat: Record<string, number>;
  lastInspectedSpotId: string | null;
}

export interface KeeperUpdateInput {
  dt: number;
  playerPos: Vec3;
  playerEyePos: Vec3;
  playerCrouching: boolean;
  playerHidingSpotId: string | null;
  playerFlashlightOn: boolean;
  act: ActNumber;
  colliders: readonly AABB[];
  openDoorIds: ReadonlySet<string>;
  unlockedDoorIds?: ReadonlySet<string>;
  doors?: readonly DoorDef[];
  stairs?: readonly StairZone[];
  rooms?: readonly RoomDef[];
  floorLevels?: readonly number[];
  hidingSpots: readonly HidingSpotDef[];
}

export interface KeeperUpdateEvents {
  detectedPlayer: boolean;
  suspiciousAlert: boolean;
  attackWindup: boolean;
  attackedPlayer: boolean;
  openedDoorId: string | null;
  rattledLockedDoorId: string | null;
  openingHidingSpotId: string | null;
  inspectedHidingSpotId: string | null;
  caughtInHidingSpotId: string | null;
  lostPlayer: boolean;
  returnedToPatrol: boolean;
  audioCue: KeeperAudioCueKind | null;
  patrolReversed: boolean;
  patrolHidingCheckStarted: boolean;
  failedSearchGaveUp: boolean;
  prowlingNearHiddenPlayer: boolean;
  distanceToPlayer: number;
}

export class KeeperAI {
  public position: Vec3;
  public yaw: number;
  public state: KeeperState = 'PATROL';
  public animAction: KeeperAnimAction = 'walk';
  public animProgress = 0;
  public difficulty: Difficulty;
  public memory: KeeperMemory;
  public currentSpeed = 0;
  public detectionMeter = 0; // 0..1 visual awareness gauge

  private readonly navGraph: NavGraph;
  private readonly patrolCircuits: NavNode[][];
  private activeCircuitIndex = 0;
  private patrolIndex = 0;
  private patrolDirection: 1 | -1 = 1;
  private patrolStepCount = 0;
  private currentPath: NavNode[] = [];
  private pathIndex = 0;

  private stateTimer = 0;
  private idleScanStyle: 'sweep' | 'glance_back' | 'still' = 'sweep';
  private idleBaseYaw = 0;
  private attackTimer = 0;
  private attackHitDealt = false;
  private attackCaughtHidingSpotId: string | null = null;
  private attackCooldown = 0;
  private repathTimer = 0;
  private losGraceTimer = 0;
  private stuckTimer = 0;
  private directChaseBlockedTimer = 0;
  private wallSlideSign: 1 | -1 = 1;
  private stuckAnchorPos: Vec3 = { x: 0, y: 0, z: 0 };
  private stuckProgressTimer = 0;
  private consecutiveStuckCount = 0;

  // Closed-door physical opening state (Keeper never walks through closed doors)
  private openingDoorId: string | null = null;
  private openingDoorTimer = 0;
  private openingDoorDuration = 0.6;
  private lockedDoorCooldowns = new Map<string, number>();

  // Room search, dynamic hiding inspection, and unpredictable audio cues
  private searchWaypoints: NavNode[] = [];
  private searchWaypointIndex = 0;
  private searchPauseTimer = 0;
  private inspectTargetSpot: HidingSpotDef | null = null;
  private inspectPhaseTimer = 0;
  private inspectChecked = false;
  private inspectOpenedAnnounced = false;
  private inspectFromPatrol = false;
  private hidingSpotCooldowns = new Map<string, number>();
  private patrolSpotPassCooldowns = new Map<string, number>();
  private lastRoomId: string | null = null;
  private observedOpenDoorIds = new Set<string>();
  private audioCueTimer = 2.6;
  private lastAudioCue: KeeperAudioCueKind | null = null;
  private pendingImmediateAudioCue: KeeperAudioCueKind | null = null;

  private randomSeed = 1337;

  constructor(navGraph: NavGraph, difficulty: Difficulty, startPosition?: Vec3, seed = 1337) {
    this.navGraph = navGraph;
    this.difficulty = difficulty;
    this.randomSeed = seed;
    this.patrolCircuits = this.buildPatrolCircuits(navGraph);

    const startNode = this.patrolCircuits[0]?.[0] ?? navGraph.nodes[0];
    this.position = startPosition
      ? { ...startPosition }
      : startNode
      ? { x: startNode.x, y: startNode.y, z: startNode.z }
      : { x: 2.1, y: 0, z: -9.8 };
    this.yaw = 0;
    this.stuckAnchorPos = { ...this.position };
    this.memory = this.createEmptyMemory();
    this.audioCueTimer = 2.0 + this.nextRandom() * 2.4;
    this.planNextPatrolTarget(new Set(), []);
  }

  private createEmptyMemory(): KeeperMemory {
    return {
      lastKnownPlayerPos: null,
      lastKnownPlayerRoomId: null,
      lastHeardNoisePos: null,
      lastHeardNoiseRoomId: null,
      timeSinceLastDetection: 999,
      searchedNodeIds: [],
      searchedRoomIds: [],
      investigationTarget: null,
      searchTargetRoomId: null,
      checkedHidingSpotIds: [],
      witnessedHidingSpotId: null,
      roomHeat: {},
      lastInspectedSpotId: null,
    };
  }

  /**
   * Builds multiple realistic multi-floor patrol circuits (Ground Wing, Upper Wing, Basement Sweep)
   * so patrol routes span the mansion believably and unpredictably.
   */
  private buildPatrolCircuits(navGraph: NavGraph): NavNode[][] {
    const byId = (ids: string[]): NavNode[] =>
      ids.map((id) => navGraph.getNode(id)).filter((n): n is NavNode => Boolean(n));

    const groundLoop = byId([
      'g_dining',
      'g_stair_aisle_e',
      'g_hall_n',
      'g_living',
      'g_kitchen',
      'g_pantry',
      'g_dining_w',
      'g_dining',
      'g_hall_n',
      'g_library',
      'g_study',
      'g_library',
      'g_hall_n',
      'g_hall_s',
      'g_storage',
      'g_conservatory',
      'g_storage',
      'g_hall_s',
      'g_mainbed',
    ]);

    const upperLoop = byId([
      'g_hall_n',
      'u_hall_n',
      'u_music',
      'u_hidden',
      'u_nursery',
      'u_childrens',
      'u_hall_s',
      'u_hall_e',
      'u_dressing',
      'u_master',
      'u_hall_n',
      'g_hall_n',
    ]);

    const basementLoop = byId([
      'g_storage',
      'b_water_pump',
      'b_hall_mid',
      'b_generator',
      'b_hall_mid',
      'b_hall_n',
      'b_workshop',
      'b_hall_n',
      'b_mechanical',
      'b_hall_n',
      'b_hall_s',
      'b_prison',
      'b_hall_mid',
      'b_water_pump',
      'g_storage',
    ]);

    const fallback = navGraph.getPatrolRoute();
    const circuits = [groundLoop, upperLoop, basementLoop].filter((c) => c.length > 0);
    return circuits.length > 0 ? circuits : [fallback.length > 0 ? fallback : [...navGraph.nodes]];
  }

  public setDifficulty(difficulty: Difficulty): void {
    this.difficulty = difficulty;
  }

  public getCurrentPath(): readonly NavNode[] {
    return this.currentPath;
  }

  public getInspectTargetSpotId(): string | null {
    return this.inspectTargetSpot?.id ?? null;
  }

  public getOpeningDoorId(): string | null {
    return this.openingDoorId;
  }

  public getPatrolDirection(): 1 | -1 {
    return this.patrolDirection;
  }

  public getRoomHeat(roomId: string): number {
    return this.memory.roomHeat[roomId] ?? 0;
  }

  public addRoomHeat(roomId: string | null | undefined, amount: number): void {
    if (!roomId || amount <= 0) return;
    const next = Math.min(2.0, (this.memory.roomHeat[roomId] ?? 0) + amount);
    this.memory.roomHeat[roomId] = next;
  }

  public resetToPatrol(startPosition?: Vec3): void {
    const startNode = this.patrolCircuits[0]?.[0] ?? this.navGraph.nodes[0];
    this.position = startPosition
      ? { ...startPosition }
      : startNode
      ? { x: startNode.x, y: startNode.y, z: startNode.z }
      : { x: 2.1, y: 0, z: -9.8 };
    this.state = 'PATROL';
    this.animAction = 'walk';
    this.animProgress = 0;
    this.stateTimer = 0;
    this.idleScanStyle = 'sweep';
    this.idleBaseYaw = this.yaw;
    this.attackTimer = 0;
    this.attackHitDealt = false;
    this.attackCaughtHidingSpotId = null;
    this.attackCooldown = 1.5;
    this.detectionMeter = 0;
    this.losGraceTimer = 0;
    this.stuckTimer = 0;
    this.directChaseBlockedTimer = 0;
    this.wallSlideSign = 1;
    this.stuckAnchorPos = { ...this.position };
    this.stuckProgressTimer = 0;
    this.consecutiveStuckCount = 0;
    this.openingDoorId = null;
    this.openingDoorTimer = 0;
    this.inspectTargetSpot = null;
    this.inspectPhaseTimer = 0;
    this.inspectChecked = false;
    this.inspectOpenedAnnounced = false;
    this.inspectFromPatrol = false;
    this.searchWaypoints = [];
    this.searchWaypointIndex = 0;
    this.lockedDoorCooldowns.clear();
    this.hidingSpotCooldowns.clear();
    this.patrolSpotPassCooldowns.clear();
    this.observedOpenDoorIds.clear();
    this.memory = this.createEmptyMemory();
    this.activeCircuitIndex = 0;
    this.patrolIndex = 0;
    this.patrolDirection = 1;
    this.patrolStepCount = 0;
    this.audioCueTimer = 2.0 + this.nextRandom() * 2.5;
    this.pendingImmediateAudioCue = null;
    this.planNextPatrolTarget(new Set(), []);
  }

  public stun(duration = 3.5): void {
    this.state = 'STUNNED';
    this.animAction = 'stunned';
    this.animProgress = 0;
    this.stateTimer = duration;
    this.currentSpeed = 0;
    this.openingDoorId = null;
    this.inspectTargetSpot = null;
    this.inspectFromPatrol = false;
  }

  /**
   * Processes an actual player-generated sound event (footsteps, sprint, door, drop, puzzle).
   * Applies true 3D distance, vertical floor attenuation, wall-count acoustic muffling,
   * and difficulty scaling. The Keeper never teleports; it routes via NavGraph to the sound's room.
   */
  public hearNoise(
    noise: NoiseEvent,
    context?: {
      colliders?: readonly AABB[];
      openDoorIds?: ReadonlySet<string>;
      unlockedDoorIds?: ReadonlySet<string>;
      doors?: readonly DoorDef[];
      rooms?: readonly RoomDef[];
    }
  ): boolean {
    if (this.state === 'STUNNED' || this.state === 'ATTACK') return false;
    if (this.state === 'INSPECT_HIDING' && this.memory.witnessedHidingSpotId) return false;
    if (noise.intensity <= 0) return false;

    const cfg = DIFFICULTY_CONFIGS[this.difficulty];
    const dx = noise.x - this.position.x;
    const dy = (noise.y - this.position.y) * 1.75; // sound attenuates across floors
    const dz = noise.z - this.position.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

    // Count solid walls/closed doors between Keeper and sound source for realistic muffling
    let wallFactor = 1.0;
    if (context?.colliders && dist > 1.2) {
      const fromPos: Vec3 = { x: this.position.x, y: this.position.y + 1.5, z: this.position.z };
      const toPos: Vec3 = { x: noise.x, y: noise.y + 0.9, z: noise.z };
      const walls = countOccludingWalls(fromPos, toPos, context.colliders, context.openDoorIds);
      wallFactor = Math.max(0.45, 1 - walls * 0.16);
    }

    const effectiveRadius = noise.intensity * cfg.keeperHearingMultiplier * wallFactor;
    if (dist > effectiveRadius) return false;

    const noiseRoomId = this.resolveRoomId(noise, context?.rooms);
    this.memory.lastHeardNoisePos = { x: noise.x, y: noise.y, z: noise.z };
    this.memory.lastHeardNoiseRoomId = noiseRoomId;
    this.memory.investigationTarget = { x: noise.x, y: noise.y, z: noise.z };
    this.memory.searchTargetRoomId = noiseRoomId;
    this.addRoomHeat(noiseRoomId, noise.source === 'sprint' || noise.source === 'drop' || noise.source === 'mechanism' ? 0.8 : 0.48);

    // If actively chasing with clear vision, keep chasing; if LOST/SEARCH/INSPECT/PATROL/IDLE/RETURN, react!
    if (this.state === 'CHASE') {
      return true;
    }

    const loudOrClose =
      dist < effectiveRadius * 0.55 ||
      noise.source === 'drop' ||
      noise.source === 'mechanism' ||
      noise.source === 'sprint';

    const unlocked = context?.unlockedDoorIds ?? new Set<string>();
    const doors = context?.doors ?? [];
    const colliders = context?.colliders ?? [];

    this.inspectTargetSpot = null;
    this.inspectFromPatrol = false;
    this.openingDoorId = null;

    if (loudOrClose) {
      this.state = 'INVESTIGATE';
      this.stateTimer = 0;
      this.pendingImmediateAudioCue = 'heavy_exhale';
      this.pathToPosition(this.memory.investigationTarget, doors, unlocked, colliders, context?.openDoorIds, context?.rooms);
    } else {
      this.state = 'SUSPICIOUS';
      this.stateTimer = 0.95;
      this.currentSpeed = 0;
      this.pendingImmediateAudioCue = 'raspy_mutter';
      this.pathToPosition(this.memory.investigationTarget, doors, unlocked, colliders, context?.openDoorIds, context?.rooms);
    }

    return true;
  }

  /**
   * Raycast-backed vision detection. Never sees through walls or closed doors.
   * Respects FOV cone, distance, crouching, flashlight visibility, difficulty, and hiding state.
   */
  public canSeePlayer(input: KeeperUpdateInput): boolean {
    if (input.playerHidingSpotId) {
      return false;
    }

    const cfg = DIFFICULTY_CONFIGS[this.difficulty];
    const eyeFrom: Vec3 = {
      x: this.position.x,
      y: this.position.y + KEEPER_EYE_HEIGHT,
      z: this.position.z,
    };
    const to = input.playerEyePos;
    const dx = to.x - eyeFrom.x;
    const dy = to.y - eyeFrom.y;
    const dz = to.z - eyeFrom.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

    let maxRange = cfg.keeperVisionRange;
    if (input.playerCrouching) maxRange *= 0.72;
    if (input.playerFlashlightOn) maxRange *= 1.2;
    maxRange *= 1 + (input.act - 1) * 0.04;

    if (dist > maxRange) return false;

    // Close-quarters sixth-sense peripheral awareness within 2.1m (still requires clear raycast LOS!)
    if (dist > 2.1) {
      const horizLen = Math.sqrt(dx * dx + dz * dz) || 1;
      const forwardX = Math.sin(this.yaw);
      const forwardZ = Math.cos(this.yaw);
      const dot = (dx / horizLen) * forwardX + (dz / horizLen) * forwardZ;
      const halfFovRad = ((cfg.keeperVisionFovDeg * 0.5) * Math.PI) / 180;
      if (dot < Math.cos(halfFovRad)) return false;
    }

    return hasMultiPointLineOfSight(
      eyeFrom,
      to,
      input.playerPos,
      input.colliders,
      input.openDoorIds
    );
  }

  /**
   * Notifies the Keeper if the player climbed into a hiding spot while visible or mid-chase nearby.
   */
  public notifyPlayerEnteredHiding(spotId: string, input: KeeperUpdateInput): boolean {
    const spot = input.hidingSpots.find((s) => s.id === spotId);
    if (!spot) return false;

    const eyeFrom: Vec3 = {
      x: this.position.x,
      y: this.position.y + KEEPER_EYE_HEIGHT,
      z: this.position.z,
    };
    const spotEye: Vec3 = { x: spot.exitPosition.x, y: spot.exitPosition.y + 1.35, z: spot.exitPosition.z };
    const playerEye = input.playerEyePos;
    const targetEye = playerEye;
    const dx = targetEye.x - eyeFrom.x;
    const dy = targetEye.y - eyeFrom.y;
    const dz = targetEye.z - eyeFrom.z;
    const distToPlayer = Math.sqrt(dx * dx + dy * dy + dz * dz);

    const sdx = spotEye.x - eyeFrom.x;
    const sdy = spotEye.y - eyeFrom.y;
    const sdz = spotEye.z - eyeFrom.z;
    const distToSpot = Math.sqrt(sdx * sdx + sdy * sdy + sdz * sdz);
    const minDist = Math.min(distToPlayer, distToSpot);

    const cfg = DIFFICULTY_CONFIGS[this.difficulty];
    const inPursuit = this.state === 'CHASE' || this.state === 'LOST';
    let maxRange = cfg.keeperVisionRange;
    if (input.playerFlashlightOn) maxRange *= 1.2;
    maxRange *= 1 + (input.act - 1) * 0.04;
    if (inPursuit) maxRange *= 1.2;

    if (minDist > maxRange || Math.min(Math.abs(dy), Math.abs(sdy)) >= 2.4) {
      return false;
    }

    // Outside active pursuit or close 2.8m peripheral sixth-sense, respect vision cone
    if (!inPursuit && minDist > 2.8) {
      const refDx = distToPlayer <= distToSpot ? dx : sdx;
      const refDz = distToPlayer <= distToSpot ? dz : sdz;
      const horizLen = Math.sqrt(refDx * refDx + refDz * refDz) || 1;
      const forwardX = Math.sin(this.yaw);
      const forwardZ = Math.cos(this.yaw);
      const dot = (refDx / horizLen) * forwardX + (refDz / horizLen) * forwardZ;
      const halfFovRad = ((cfg.keeperVisionFovDeg * 0.5) * Math.PI) / 180;
      if (dot < Math.cos(halfFovRad)) return false;
    }

    const clearLos =
      hasLineOfSight(eyeFrom, playerEye, input.colliders, input.openDoorIds) ||
      hasLineOfSight(eyeFrom, spotEye, input.colliders, input.openDoorIds);

    if (clearLos) {
      this.memory.witnessedHidingSpotId = spotId;
      this.memory.lastKnownPlayerPos = { ...spot.exitPosition };
      const spotRoomId = this.resolveRoomId(spot.exitPosition, input.rooms);
      this.memory.searchTargetRoomId = spotRoomId;
      this.addRoomHeat(spotRoomId, 1.0);
      this.openingDoorId = null;
      this.inspectFromPatrol = false;
      this.pendingImmediateAudioCue = 'knife_scrape';
      this.beginInspectHidingSpot(
        spot,
        input.doors ?? [],
        input.unlockedDoorIds ?? new Set(),
        input.colliders
      );
      return true;
    }
    return false;
  }

  public update(input: KeeperUpdateInput): KeeperUpdateEvents {
    const dt = Math.min(0.05, Math.max(0.0001, input.dt));
    const cfg = DIFFICULTY_CONFIGS[this.difficulty];
    const actSpeedMult = 1 + (input.act - 1) * 0.05;
    const doors = input.doors ?? [];
    const unlockedDoorIds = input.unlockedDoorIds ?? new Set<string>();
    const stairs = input.stairs ?? [];
    const floorLevels = input.floorLevels ?? DEFAULT_FLOOR_LEVELS;

    const dxP = input.playerPos.x - this.position.x;
    const dyP = input.playerPos.y - this.position.y;
    const dzP = input.playerPos.z - this.position.z;
    const distToPlayer = Math.sqrt(dxP * dxP + dyP * dyP + dzP * dzP);

    const events: KeeperUpdateEvents = {
      detectedPlayer: false,
      suspiciousAlert: false,
      attackWindup: false,
      attackedPlayer: false,
      openedDoorId: null,
      rattledLockedDoorId: null,
      openingHidingSpotId: null,
      inspectedHidingSpotId: null,
      caughtInHidingSpotId: null,
      lostPlayer: false,
      returnedToPatrol: false,
      audioCue: null,
      patrolReversed: false,
      patrolHidingCheckStarted: false,
      failedSearchGaveUp: false,
      prowlingNearHiddenPlayer: false,
      distanceToPlayer: distToPlayer,
    };

    if (this.attackCooldown > 0) this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    if (this.repathTimer > 0) this.repathTimer = Math.max(0, this.repathTimer - dt);
    if (this.directChaseBlockedTimer > 0) {
      this.directChaseBlockedTimer = Math.max(0, this.directChaseBlockedTimer - dt);
    }
    this.memory.timeSinceLastDetection += dt;
    for (const [dId, cd] of this.lockedDoorCooldowns) {
      if (cd - dt <= 0) this.lockedDoorCooldowns.delete(dId);
      else this.lockedDoorCooldowns.set(dId, cd - dt);
    }
    for (const [sId, cd] of this.hidingSpotCooldowns) {
      if (cd - dt <= 0) {
        this.hidingSpotCooldowns.delete(sId);
        this.memory.checkedHidingSpotIds = this.memory.checkedHidingSpotIds.filter((id) => id !== sId);
      } else {
        this.hidingSpotCooldowns.set(sId, cd - dt);
      }
    }
    for (const [sId, cd] of this.patrolSpotPassCooldowns) {
      if (cd - dt <= 0) this.patrolSpotPassCooldowns.delete(sId);
      else this.patrolSpotPassCooldowns.set(sId, cd - dt);
    }
    for (const rId of Object.keys(this.memory.roomHeat)) {
      const next = this.memory.roomHeat[rId] - 0.022 * dt;
      if (next <= 0.01) delete this.memory.roomHeat[rId];
      else this.memory.roomHeat[rId] = next;
    }

    const currentRoom = this.resolveRoomId(this.position, input.rooms);
    if (currentRoom) this.lastRoomId = currentRoom;

    // Notice newly opened doors in immediate vicinity while patrolling/searching -> warm room heat
    for (let i = 0; i < doors.length; i++) {
      const d = doors[i];
      if (!input.openDoorIds.has(d.id)) {
        this.observedOpenDoorIds.delete(d.id);
        continue;
      }
      if (!this.observedOpenDoorIds.has(d.id)) {
        const doorDist = Math.hypot(d.x - this.position.x, d.z - this.position.z);
        if (doorDist <= 6.5 && Math.abs(d.y - this.position.y) < 1.8) {
          this.observedOpenDoorIds.add(d.id);
          const nearRoom = this.resolveRoomId({ x: d.x, y: d.y, z: d.z }, input.rooms);
          this.addRoomHeat(nearRoom, 0.28);
        }
      }
    }

    // 1. Handle STUNNED state
    if (this.state === 'STUNNED') {
      this.stateTimer -= dt;
      this.currentSpeed = 0;
      this.animAction = 'stunned';
      this.animProgress = 0;
      if (this.stateTimer <= 0) {
        this.enterSearchState(this.lastRoomId, doors, unlockedDoorIds, input.colliders);
      }
      return events;
    }

    // 2. Handle active ATTACK state (3-phase windup -> strike -> recovery)
    if (this.state === 'ATTACK') {
      this.updateAttackState(dt, input, distToPlayer, dyP, doors, unlockedDoorIds, events);
      return events;
    }

    // 3. Evaluate raycast vision detection (never sees through walls or closed doors)
    const seesPlayer = this.canSeePlayer(input);
    if (seesPlayer) {
      this.memory.lastKnownPlayerPos = { ...input.playerPos };
      this.memory.lastKnownPlayerRoomId = this.resolveRoomId(input.playerPos, input.rooms);
      this.memory.searchTargetRoomId = this.memory.lastKnownPlayerRoomId;
      this.addRoomHeat(this.memory.lastKnownPlayerRoomId, Math.min(0.45, dt * 1.8));
      this.memory.timeSinceLastDetection = 0;
      const losGraceByDiff: Record<Difficulty, number> = {
        easy: 0.35,
        normal: 0.55,
        hard: 0.85,
        nightmare: 1.15,
      };
      this.losGraceTimer = losGraceByDiff[this.difficulty];

      // Difficulty-scaled instant close detection & build-up
      const instantDist =
        this.difficulty === 'easy'
          ? 4.5
          : this.difficulty === 'normal'
          ? 6.0
          : this.difficulty === 'hard'
          ? 7.5
          : 9.2;
      const proximityBoost = distToPlayer <= instantDist ? 25 : distToPlayer < instantDist + 3.5 ? 2.6 : 1.15;
      const flashlightBoost = input.playerFlashlightOn ? 1.45 : 1.0;
      const crouchFactor = input.playerCrouching ? 0.72 : 1.0;
      const fillRate = cfg.keeperDetectionSpeed * proximityBoost * flashlightBoost * crouchFactor;

      if (this.state === 'CHASE' || this.state === 'LOST') {
        this.detectionMeter = 1;
      } else {
        this.detectionMeter = Math.min(1, this.detectionMeter + dt * fillRate);
      }

      if (this.detectionMeter >= 1) {
        if (this.state !== 'CHASE') {
          events.detectedPlayer = true;
          this.state = 'CHASE';
          this.openingDoorId = null;
          this.inspectTargetSpot = null;
          this.inspectFromPatrol = false;
          this.directChaseBlockedTimer = 0;
          this.pathToPosition(input.playerPos, doors, unlockedDoorIds, input.colliders, input.openDoorIds, input.rooms);
          this.repathTimer = 0.45;
        }
      } else if (this.detectionMeter >= 0.35 && this.state !== 'SUSPICIOUS' && this.state !== 'INVESTIGATE') {
        events.suspiciousAlert = true;
        this.state = 'SUSPICIOUS';
        this.stateTimer = 0.85;
        this.pendingImmediateAudioCue = 'heavy_exhale';
        this.memory.investigationTarget = { ...input.playerPos };
        this.pathToPosition(input.playerPos, doors, unlockedDoorIds, input.colliders, input.openDoorIds, input.rooms);
      }
    } else {
      this.detectionMeter = Math.max(0, this.detectionMeter - dt * 0.45);
      if (this.losGraceTimer > 0) {
        this.losGraceTimer = Math.max(0, this.losGraceTimer - dt);
      }
    }

    // 4. If currently pausing to open an unlocked closed door, finish opening before stepping through
    if (this.openingDoorId) {
      const stillClosed = !input.openDoorIds.has(this.openingDoorId);
      const door = doors.find((d) => d.id === this.openingDoorId);
      if (!stillClosed || !door) {
        this.openingDoorId = null;
        this.openingDoorTimer = 0;
      } else if (door.locked && !unlockedDoorIds.has(door.id)) {
        // Door became locked; cannot pass
        events.rattledLockedDoorId = door.id;
        this.lockedDoorCooldowns.set(door.id, 3.0);
        this.openingDoorId = null;
        this.handleBlockedByLockedDoor(doors, unlockedDoorIds, input.colliders);
        return events;
      } else {
        this.currentSpeed = 0;
        this.animAction = 'open_door';
        this.turnToward({ x: door.x, y: door.y, z: door.z }, dt * 7.5);
        this.openingDoorTimer -= dt;
        this.animProgress = 1 - Math.max(0, this.openingDoorTimer / Math.max(0.05, this.openingDoorDuration));
        if (this.openingDoorTimer <= 0) {
          events.openedDoorId = door.id;
          this.observedOpenDoorIds.add(door.id);
          this.openingDoorId = null;
          this.openingDoorTimer = 0;
        }
        return events;
      }
    }

    // 5. Execute State Machine
    switch (this.state) {
      case 'IDLE': {
        this.currentSpeed = 0;
        this.animAction = 'idle';
        this.animProgress = 0;
        this.stateTimer -= dt;

        // Unpredictable listening scan: sweep, glance over shoulder, or hold eerie stillness
        if (this.idleScanStyle === 'glance_back') {
          const phase = Math.sin(this.stateTimer * 2.3);
          const targetYaw = this.idleBaseYaw + phase * 2.05;
          let diff = targetYaw - this.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.yaw += Math.max(-dt * 2.8, Math.min(dt * 2.8, diff));
        } else if (this.idleScanStyle === 'still') {
          this.yaw += Math.sin(this.stateTimer * 4.2) * dt * 0.08;
        } else {
          this.yaw += Math.sin(this.stateTimer * 1.45) * dt * 0.42;
        }

        if (this.stateTimer <= 0) {
          if (this.tryPatrolDynamicHidingCheck(input, doors, unlockedDoorIds, events)) {
            break;
          }
          this.state = 'PATROL';
          const reversed = this.planNextPatrolTarget(unlockedDoorIds, doors, input.colliders);
          if (reversed) events.patrolReversed = true;
        }
        break;
      }

      case 'PATROL': {
        if (this.tryPatrolDynamicHidingCheck(input, doors, unlockedDoorIds, events)) {
          break;
        }
        const speed = cfg.keeperPatrolSpeed * actSpeedMult;
        this.animAction = 'walk';
        this.animProgress = 0;
        const stepRes = this.followPath(speed, dt, input, doors, unlockedDoorIds, stairs, floorLevels, events);
        if (stepRes === 'reached') {
          this.state = 'IDLE';
          this.idleBaseYaw = this.yaw;
          const styleRoll = this.nextRandom();
          this.idleScanStyle = styleRoll < 0.28 ? 'glance_back' : styleRoll < 0.46 ? 'still' : 'sweep';
          this.stateTimer =
            this.idleScanStyle === 'still'
              ? 0.8 + this.nextRandom() * 0.8
              : 1.05 + this.nextRandom() * 1.75;
          this.currentSpeed = 0;
          this.animAction = 'idle';
          if (this.nextRandom() < 0.36) {
            this.pendingImmediateAudioCue =
              this.idleScanStyle === 'glance_back' ? 'keyring_jangle' : 'raspy_mutter';
          }
        } else if (stepRes === 'blocked_locked') {
          this.handleBlockedByLockedDoor(doors, unlockedDoorIds, input.colliders);
        }
        break;
      }

      case 'SUSPICIOUS': {
        this.currentSpeed = 0;
        this.animAction = 'search';
        this.animProgress = 0;
        const lookTarget = seesPlayer ? input.playerPos : this.memory.investigationTarget;
        if (lookTarget) {
          this.turnToward(lookTarget, dt * 5.2);
        }
        this.stateTimer -= dt;
        if (this.stateTimer <= 0) {
          if (this.memory.investigationTarget) {
            this.state = 'INVESTIGATE';
            this.pathToPosition(this.memory.investigationTarget, doors, unlockedDoorIds, input.colliders);
          } else {
            this.state = 'RETURN';
            this.planReturnPath(unlockedDoorIds, doors, input.colliders);
          }
        }
        break;
      }

      case 'INVESTIGATE': {
        const speed = cfg.keeperPatrolSpeed * 1.24 * actSpeedMult;
        this.animAction = 'walk';
        this.animProgress = 0;
        const stepRes = this.followPath(speed, dt, input, doors, unlockedDoorIds, stairs, floorLevels, events);
        if (stepRes === 'reached' || stepRes === 'blocked_locked') {
          const roomToSearch =
            this.memory.searchTargetRoomId ??
            this.resolveRoomId(this.position, input.rooms);
          this.enterSearchState(roomToSearch, doors, unlockedDoorIds, input.colliders);
        }
        break;
      }

      case 'SEARCH': {
        this.updateSearchState(dt, input, cfg, actSpeedMult, doors, unlockedDoorIds, stairs, floorLevels, events);
        break;
      }

      case 'INSPECT_HIDING': {
        this.updateInspectHidingState(dt, input, cfg, actSpeedMult, doors, unlockedDoorIds, stairs, floorLevels, events);
        break;
      }

      case 'CHASE': {
        const chaseSpeed = cfg.keeperChaseSpeed * actSpeedMult;
        this.animAction = 'run';
        this.animProgress = 0;

        // If player is within extended melee range with unobstructed LOS, start structured ATTACK!
        if (
          seesPlayer &&
          distToPlayer <= KEEPER_ATTACK_TRIGGER_RANGE &&
          Math.abs(dyP) < KEEPER_ATTACK_DY_LIMIT &&
          this.attackCooldown <= 0
        ) {
          this.beginAttack(null);
          events.attackWindup = true;
          return events;
        }

        if (seesPlayer || this.losGraceTimer > 0) {
          const target = seesPlayer
            ? input.playerPos
            : this.memory.lastKnownPlayerPos ?? input.playerPos;

          // Only use direct straight-line pursuit if same floor, hysteresis allows it,
          // and full Keeper capsule + stair elevation check is completely unobstructed!
          const canDirectPursue =
            seesPlayer &&
            this.directChaseBlockedTimer <= 0 &&
            Math.abs(dyP) < 0.72 &&
            distToPlayer < 6.5 &&
            !this.hasDirectObstacle(
              this.position,
              target,
              input.colliders,
              input.openDoorIds,
              stairs,
              floorLevels
            );

          if (canDirectPursue) {
            const directRes = this.movePhysicalToward(
              target,
              chaseSpeed,
              dt,
              input,
              doors,
              unlockedDoorIds,
              stairs,
              floorLevels,
              events
            );
            // If direct pursuit gets jammed despite corridor ray, lock direct mode briefly and route around via NavGraph
            if (directRes === 'moving' && this.currentSpeed < chaseSpeed * 0.22 && distToPlayer > 2.2) {
              this.stuckTimer += dt;
              if (this.stuckTimer > 0.28) {
                this.stuckTimer = 0;
                this.directChaseBlockedTimer = 1.35;
                this.pathToPosition(target, doors, unlockedDoorIds, input.colliders, input.openDoorIds, input.rooms);
                this.repathTimer = 0.48;
              }
            }
          } else {
            if (this.repathTimer <= 0 || this.pathIndex >= this.currentPath.length) {
              this.pathToPosition(target, doors, unlockedDoorIds, input.colliders, input.openDoorIds, input.rooms);
              this.repathTimer = 0.48;
            }
            if (this.pathIndex < this.currentPath.length) {
              const stepRes = this.followPath(chaseSpeed, dt, input, doors, unlockedDoorIds, stairs, floorLevels, events);
              if (stepRes === 'blocked_locked') {
                // Player slipped behind a locked door — lose pursuit and search outside
                this.state = 'LOST';
                events.lostPlayer = true;
              }
            } else {
              // Already at player's nearest NavNode (same room around an obstacle): steer physically toward player
              this.movePhysicalToward(target, chaseSpeed, dt, input, doors, unlockedDoorIds, stairs, floorLevels, events);
            }
          }
        } else {
          // Genuinely lost visual contact: transition to LOST and pursue last known position
          this.state = 'LOST';
          events.lostPlayer = true;
          this.pendingImmediateAudioCue = input.playerHidingSpotId ? 'taunt_mutter' : 'heavy_exhale';
          if (this.memory.lastKnownPlayerPos) {
            this.pathToPosition(
              this.memory.lastKnownPlayerPos,
              doors,
              unlockedDoorIds,
              input.colliders,
              input.openDoorIds,
              input.rooms
            );
          }
        }
        break;
      }

      case 'LOST': {
        const lostSpeed = cfg.keeperChaseSpeed * 0.88 * actSpeedMult;
        this.animAction = 'run';
        this.animProgress = 0;
        const stepRes = this.followPath(lostSpeed, dt, input, doors, unlockedDoorIds, stairs, floorLevels, events);
        if (stepRes === 'reached' || stepRes === 'blocked_locked') {
          const roomToSearch =
            this.memory.lastKnownPlayerRoomId ??
            this.memory.searchTargetRoomId ??
            this.resolveRoomId(this.position, input.rooms);
          this.enterSearchState(roomToSearch, doors, unlockedDoorIds, input.colliders);
        }
        break;
      }

      case 'RETURN': {
        const speed = cfg.keeperPatrolSpeed * actSpeedMult;
        this.animAction = 'walk';
        this.animProgress = 0;
        const stepRes = this.followPath(speed, dt, input, doors, unlockedDoorIds, stairs, floorLevels, events);
        if (stepRes === 'reached' || stepRes === 'blocked_locked') {
          this.state = 'PATROL';
          this.memory.investigationTarget = null;
          this.memory.searchTargetRoomId = null;
          this.memory.witnessedHidingSpotId = null;
          events.returnedToPatrol = true;
          this.planNextPatrolTarget(unlockedDoorIds, doors, input.colliders);
        }
        break;
      }
    }

    // Net-displacement stuck recovery (prevents corner jitter or stair-boundary oscillation)
    this.updateMovementProgress(dt, input, doors, unlockedDoorIds, events);

    const playerHidingNear =
      Boolean(input.playerHidingSpotId) &&
      distToPlayer <= 16.5 &&
      Math.abs(dyP) < 3.8 &&
      (this.state === 'SEARCH' ||
        this.state === 'LOST' ||
        this.state === 'INVESTIGATE' ||
        this.state === 'SUSPICIOUS' ||
        this.state === 'INSPECT_HIDING' ||
        distToPlayer <= 12.0);
    events.prowlingNearHiddenPlayer = playerHidingNear;

    // Emit periodic or state-triggered unpredictable spatialized Keeper audio cues
    this.stepAudioCue(dt, events, playerHidingNear);

    return events;
  }

  // =========================================================================
  // STATE HANDLERS (SEARCH, INSPECT_HIDING, ATTACK)
  // =========================================================================
  private enterSearchState(
    roomId: string | null,
    doors: readonly DoorDef[],
    unlockedDoorIds: ReadonlySet<string>,
    colliders: readonly AABB[]
  ): void {
    const cfg = DIFFICULTY_CONFIGS[this.difficulty];
    this.state = 'SEARCH';
    this.stateTimer = cfg.keeperSearchDuration;
    this.searchPauseTimer = 1.1;
    this.memory.searchTargetRoomId = roomId;

    const edgeFilter = this.makeEdgeFilter(doors, unlockedDoorIds, colliders);
    const curNode = this.navGraph.findNearestNode(this.position);
    const waypoints: NavNode[] = [];

    if (roomId) {
      const roomNodes = this.navGraph.getNodesInRoom(roomId);
      for (const n of roomNodes) {
        if (!waypoints.some((w) => w.id === n.id)) waypoints.push(n);
      }
      if (!this.memory.searchedRoomIds.includes(roomId)) {
        this.memory.searchedRoomIds.push(roomId);
        if (this.memory.searchedRoomIds.length > 10) this.memory.searchedRoomIds.shift();
      }
    }

    if (curNode) {
      if (!this.memory.searchedNodeIds.includes(curNode.id)) {
        this.memory.searchedNodeIds.push(curNode.id);
        if (this.memory.searchedNodeIds.length > 14) this.memory.searchedNodeIds.shift();
      }
      const neighbors = this.navGraph.getAdjacentRoomNodes(curNode.id, edgeFilter);
      // Prefer warmer or unsearched adjacent room nodes so the Keeper checks connected doorways intelligently
      neighbors.sort((a, b) => {
        const aHeat = this.memory.roomHeat[a.roomId] ?? 0;
        const bHeat = this.memory.roomHeat[b.roomId] ?? 0;
        if (Math.abs(bHeat - aHeat) > 0.15) return bHeat - aHeat;
        const aSeen = this.memory.searchedNodeIds.includes(a.id) ? 1 : 0;
        const bSeen = this.memory.searchedNodeIds.includes(b.id) ? 1 : 0;
        return aSeen - bSeen;
      });
      for (let i = 0; i < Math.min(2, neighbors.length); i++) {
        if (!waypoints.some((w) => w.id === neighbors[i].id)) {
          waypoints.push(neighbors[i]);
        }
      }
    }

    this.searchWaypoints = waypoints;
    this.searchWaypointIndex = 0;
    this.currentPath = [];
    this.pathIndex = 0;
  }

  private updateSearchState(
    dt: number,
    input: KeeperUpdateInput,
    cfg: (typeof DIFFICULTY_CONFIGS)[Difficulty],
    actSpeedMult: number,
    doors: readonly DoorDef[],
    unlockedDoorIds: ReadonlySet<string>,
    stairs: readonly StairZone[],
    floorLevels: readonly number[],
    events: KeeperUpdateEvents
  ): void {
    this.stateTimer -= dt;

    // 1. If Keeper witnessed player enter a hiding spot, immediately inspect it
    if (this.memory.witnessedHidingSpotId) {
      const witnessed = input.hidingSpots.find((s) => s.id === this.memory.witnessedHidingSpotId);
      if (witnessed) {
        this.inspectFromPatrol = false;
        this.beginInspectHidingSpot(witnessed, doors, unlockedDoorIds, input.colliders);
        return;
      }
    }

    // 2. Dynamically check highest-priority unchecked hiding spot in the room/trail being searched
    const candidateSpot = this.findSearchRoomHidingSpot(
      input.hidingSpots,
      input.rooms,
      doors,
      unlockedDoorIds,
      input.colliders
    );
    if (candidateSpot && this.searchPauseTimer <= 0.65) {
      this.markHidingSpotChecked(candidateSpot.id);
      const spotRoom = this.resolveRoomId(candidateSpot.exitPosition, input.rooms);
      const roomHeat = spotRoom ? this.memory.roomHeat[spotRoom] ?? 0 : 0;
      const checkChance = Math.min(0.95, cfg.keeperHidingCheckChance + roomHeat * 0.2);
      if (this.nextRandom() < checkChance) {
        this.inspectFromPatrol = false;
        this.pendingImmediateAudioCue =
          candidateSpot.type === 'under_bed' ? 'heavy_exhale' : 'knife_scrape';
        this.beginInspectHidingSpot(candidateSpot, doors, unlockedDoorIds, input.colliders);
        return;
      }
    }

    // 3. Sweep lantern during search pause, then walk to next room search waypoint
    if (this.searchPauseTimer > 0) {
      this.searchPauseTimer -= dt;
      this.currentSpeed = 0;
      this.animAction = 'search';
      this.animProgress = 0;
      this.yaw += Math.sin(this.stateTimer * 2.1) * dt * 1.25;
    } else if (this.searchWaypointIndex < this.searchWaypoints.length) {
      const targetWp = this.searchWaypoints[this.searchWaypointIndex];
      if (this.pathIndex >= this.currentPath.length) {
        this.pathToPosition({ x: targetWp.x, y: targetWp.y, z: targetWp.z }, doors, unlockedDoorIds, input.colliders);
      }
      this.animAction = 'walk';
      const stepRes = this.followPath(
        cfg.keeperPatrolSpeed * 0.92 * actSpeedMult,
        dt,
        input,
        doors,
        unlockedDoorIds,
        stairs,
        floorLevels,
        events
      );
      if (stepRes === 'reached' || stepRes === 'blocked_locked') {
        if (!this.memory.searchedNodeIds.includes(targetWp.id)) {
          this.memory.searchedNodeIds.push(targetWp.id);
        }
        this.searchWaypointIndex++;
        this.searchPauseTimer = 1.4;
        this.currentPath = [];
        this.pathIndex = 0;
      }
    } else {
      this.currentSpeed = 0;
      this.animAction = 'search';
      this.yaw += Math.sin(this.stateTimer * 2.1) * dt * 1.15;
    }

    if (this.stateTimer <= 0) {
      events.failedSearchGaveUp = true;
      this.pendingImmediateAudioCue = 'frustrated_snarl';
      this.state = 'RETURN';
      this.memory.lastKnownPlayerPos = null;
      this.memory.lastKnownPlayerRoomId = null;
      this.planReturnPath(unlockedDoorIds, doors, input.colliders);
    }
  }

  private beginInspectHidingSpot(
    spot: HidingSpotDef,
    doors: readonly DoorDef[],
    unlockedDoorIds: ReadonlySet<string>,
    colliders: readonly AABB[]
  ): void {
    this.state = 'INSPECT_HIDING';
    this.inspectTargetSpot = spot;
    this.inspectPhaseTimer = 1.45;
    this.inspectChecked = false;
    this.inspectOpenedAnnounced = false;
    this.pathToPosition(spot.exitPosition, doors, unlockedDoorIds, colliders);
  }

  private updateInspectHidingState(
    dt: number,
    input: KeeperUpdateInput,
    cfg: (typeof DIFFICULTY_CONFIGS)[Difficulty],
    actSpeedMult: number,
    doors: readonly DoorDef[],
    unlockedDoorIds: ReadonlySet<string>,
    stairs: readonly StairZone[],
    floorLevels: readonly number[],
    events: KeeperUpdateEvents
  ): void {
    const spot = this.inspectTargetSpot;
    if (!spot) {
      this.state = 'RETURN';
      this.planReturnPath(unlockedDoorIds, doors, input.colliders);
      return;
    }

    const dx = spot.exitPosition.x - this.position.x;
    const dy = spot.exitPosition.y - this.position.y;
    const dz = spot.exitPosition.z - this.position.z;
    const distToExit = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const isWitnessed = this.memory.witnessedHidingSpotId === spot.id;

    // Phase A: Physically walk/run to the hiding spot's exit position (never teleport!)
    if (distToExit > 0.92) {
      this.animAction = isWitnessed ? 'run' : 'walk';
      this.animProgress = 0;
      const moveSpeed = (isWitnessed ? cfg.keeperChaseSpeed * 0.85 : cfg.keeperPatrolSpeed * 1.15) * actSpeedMult;
      const canDirectReach =
        Math.abs(dy) < 0.72 &&
        distToExit < 7.5 &&
        !this.hasDirectObstacle(
          this.position,
          spot.exitPosition,
          input.colliders,
          input.openDoorIds,
          stairs,
          floorLevels
        );

      if (!canDirectReach && this.pathIndex < this.currentPath.length) {
        const res = this.followPath(moveSpeed, dt, input, doors, unlockedDoorIds, stairs, floorLevels, events);
        if (res === 'blocked_locked') {
          this.inspectTargetSpot = null;
          this.memory.witnessedHidingSpotId = null;
          this.state = 'RETURN';
          this.planReturnPath(unlockedDoorIds, doors, input.colliders);
        }
      } else {
        this.movePhysicalToward(spot.exitPosition, moveSpeed, dt, input, doors, unlockedDoorIds, stairs, floorLevels, events);
      }
      return;
    }

    // Phase B: Physically wrench doors open or kneel to look under the bed
    this.currentSpeed = 0;
    this.animAction = spot.type === 'under_bed' ? 'inspect_under_bed' : 'inspect_hiding';
    this.turnToward(spot.position, dt * 7.5);
    this.inspectPhaseTimer -= dt;
    this.animProgress = Math.min(1, 1 - Math.max(0, this.inspectPhaseTimer / 1.45));

    if (!this.inspectOpenedAnnounced) {
      this.inspectOpenedAnnounced = true;
      events.openingHidingSpotId = spot.id;
    }

    if (!this.inspectChecked && this.inspectPhaseTimer <= 0.35) {
      this.inspectChecked = true;
      events.inspectedHidingSpotId = spot.id;
      this.memory.lastInspectedSpotId = spot.id;
      this.markHidingSpotChecked(spot.id);
      if (this.memory.witnessedHidingSpotId === spot.id) {
        this.memory.witnessedHidingSpotId = null;
      }

      if (input.playerHidingSpotId === spot.id) {
        // Caught hiding inside this exact spot!
        events.caughtInHidingSpotId = spot.id;
        this.inspectTargetSpot = null;
        this.inspectFromPatrol = false;
        this.beginAttack(spot.id);
        events.attackWindup = true;
        return;
      }
    }

    if (this.inspectPhaseTimer <= 0) {
      this.inspectTargetSpot = null;
      events.failedSearchGaveUp = true;
      this.pendingImmediateAudioCue = 'frustrated_snarl';
      if (this.inspectFromPatrol) {
        this.inspectFromPatrol = false;
        this.state = 'PATROL';
        this.planNextPatrolTarget(unlockedDoorIds, doors, input.colliders);
      } else if (this.stateTimer > 0.8) {
        this.state = 'SEARCH';
      } else {
        this.state = 'RETURN';
        this.planReturnPath(unlockedDoorIds, doors, input.colliders);
      }
    }
  }

  private beginAttack(caughtSpotId: string | null): void {
    const cooldownByDiff: Record<Difficulty, number> = {
      easy: 3.2,
      normal: 2.4,
      hard: 1.85,
      nightmare: 1.35,
    };
    this.state = 'ATTACK';
    this.attackTimer = 0;
    this.attackHitDealt = false;
    this.attackCaughtHidingSpotId = caughtSpotId;
    this.attackCooldown = cooldownByDiff[this.difficulty];
    this.currentSpeed = 0;
    this.animAction = 'attack_windup';
    this.animProgress = 0;
  }

  private updateAttackState(
    dt: number,
    input: KeeperUpdateInput,
    distToPlayer: number,
    dyP: number,
    doors: readonly DoorDef[],
    unlockedDoorIds: ReadonlySet<string>,
    events: KeeperUpdateEvents
  ): void {
    this.currentSpeed = 0;
    this.turnToward(input.playerPos, dt * 9.5);
    this.attackTimer += dt;

    // Aggressive forward lunge during open-space windup/strike (collision & closed-door safe)
    if (
      this.attackCaughtHidingSpotId === null &&
      this.attackTimer < ATTACK_WINDUP_SEC + ATTACK_STRIKE_SEC &&
      distToPlayer > 1.15 &&
      Math.abs(dyP) < KEEPER_ATTACK_DY_LIMIT
    ) {
      const dx = input.playerPos.x - this.position.x;
      const dz = input.playerPos.z - this.position.z;
      const hDist = Math.hypot(dx, dz) || 1;
      const lungeSpeed = 2.6;
      const step = Math.min(hDist - 1.0, lungeSpeed * dt);
      if (step > 0.001) {
        const resolved = resolveHorizontalCollision(
          this.position.x + (dx / hDist) * step,
          this.position.y,
          this.position.z + (dz / hDist) * step,
          KEEPER_RADIUS,
          KEEPER_HEIGHT,
          input.colliders,
          input.openDoorIds
        );
        this.position.x = resolved.x;
        this.position.z = resolved.z;
      }
    }

    if (this.attackTimer < ATTACK_WINDUP_SEC) {
      this.animAction = 'attack_windup';
      this.animProgress = this.attackTimer / ATTACK_WINDUP_SEC;
      return;
    }

    if (this.attackTimer < ATTACK_WINDUP_SEC + ATTACK_STRIKE_SEC) {
      this.animAction = 'attack_strike';
      this.animProgress = (this.attackTimer - ATTACK_WINDUP_SEC) / ATTACK_STRIKE_SEC;

      if (!this.attackHitDealt && this.animProgress >= 0.35) {
        this.attackHitDealt = true;
        const caughtInHiding =
          this.attackCaughtHidingSpotId !== null &&
          input.playerHidingSpotId === this.attackCaughtHidingSpotId;
        const eyeFrom: Vec3 = {
          x: this.position.x,
          y: this.position.y + 1.45,
          z: this.position.z,
        };
        const hitOpen =
          distToPlayer <= KEEPER_ATTACK_STRIKE_RANGE &&
          Math.abs(dyP) < KEEPER_ATTACK_DY_LIMIT &&
          hasLineOfSight(eyeFrom, input.playerEyePos, input.colliders, input.openDoorIds);

        if (caughtInHiding || hitOpen) {
          events.attackedPlayer = true;
        }
      }
      return;
    }

    if (this.attackTimer < ATTACK_TOTAL_SEC) {
      this.animAction = 'attack_recover';
      this.animProgress =
        (this.attackTimer - (ATTACK_WINDUP_SEC + ATTACK_STRIKE_SEC)) / ATTACK_RECOVER_SEC;
      return;
    }

    // Attack finished: if hit connected, return to patrol; if dodged, resume chase/lost
    this.attackCaughtHidingSpotId = null;
    if (this.canSeePlayer(input)) {
      this.state = 'CHASE';
      this.pathToPosition(input.playerPos, doors, unlockedDoorIds, input.colliders);
    } else {
      this.state = 'RETURN';
      this.planReturnPath(unlockedDoorIds, doors, input.colliders);
    }
  }

  // =========================================================================
  // UNPREDICTABLE PATROL, AUDIO CUES & LOCKED-DOOR-AWARE PATHFINDING
  // =========================================================================
  private stepAudioCue(dt: number, events: KeeperUpdateEvents, playerHidingNear = false): void {
    if (this.pendingImmediateAudioCue) {
      this.flushPendingAudioCue(events, playerHidingNear);
      return;
    }

    const baseCadence =
      this.state === 'SEARCH' ||
      this.state === 'SUSPICIOUS' ||
      this.state === 'INSPECT_HIDING' ||
      this.state === 'LOST'
        ? 1.45
        : this.state === 'INVESTIGATE'
        ? 1.25
        : 1.0;
    const cadenceMult = baseCadence * (playerHidingNear ? 1.35 : 1.0);

    this.audioCueTimer -= dt * cadenceMult;
    if (this.audioCueTimer > 0) return;

    this.audioCueTimer = this.computeNextAudioCueDelay();
    const pool = this.getAudioCuePoolForState(playerHidingNear);
    if (pool.length === 0) return;

    let candidate = pool[Math.floor(this.nextRandom() * pool.length)];
    if (candidate === this.lastAudioCue && pool.length > 1) {
      const alt = pool.filter((c) => c !== this.lastAudioCue);
      candidate = alt[Math.floor(this.nextRandom() * alt.length)];
    }
    this.lastAudioCue = candidate;
    events.audioCue = candidate;
  }

  private flushPendingAudioCue(events: KeeperUpdateEvents, playerHidingNear = false): void {
    if (!this.pendingImmediateAudioCue || events.audioCue) return;
    let cue = this.pendingImmediateAudioCue;
    this.pendingImmediateAudioCue = null;
    if (cue === this.lastAudioCue && cue !== 'frustrated_snarl') {
      if (this.state === 'INSPECT_HIDING') {
        cue = cue === 'knife_scrape' ? 'heavy_exhale' : 'knife_scrape';
      } else {
        const pool = this.getAudioCuePoolForState(playerHidingNear).filter((c) => c !== this.lastAudioCue);
        if (pool.length > 0) {
          cue = pool[Math.floor(this.nextRandom() * pool.length)];
        }
      }
    }
    this.lastAudioCue = cue;
    this.audioCueTimer = this.computeNextAudioCueDelay();
    events.audioCue = cue;
  }

  private computeNextAudioCueDelay(): number {
    // Irregular intervals (3.4s - 8.6s base) so audio tells never feel rhythmic or metronomic
    return 3.4 + this.nextRandom() * 3.1 + this.nextRandom() * 2.1;
  }

  private getAudioCuePoolForState(playerHidingNear = false): KeeperAudioCueKind[] {
    if (playerHidingNear && this.state !== 'CHASE' && this.state !== 'ATTACK') {
      return ['taunt_mutter', 'heavy_exhale', 'knife_scrape', 'keyring_jangle', 'raspy_mutter'];
    }
    switch (this.state) {
      case 'IDLE':
        return ['raspy_mutter', 'heavy_exhale', 'keyring_jangle', 'lantern_creak'];
      case 'SUSPICIOUS':
      case 'INVESTIGATE':
        return ['heavy_exhale', 'knife_scrape', 'keyring_jangle', 'raspy_mutter', 'taunt_mutter'];
      case 'SEARCH':
      case 'LOST':
        return ['taunt_mutter', 'knife_scrape', 'heavy_exhale', 'raspy_mutter', 'lantern_creak'];
      case 'INSPECT_HIDING':
        return ['knife_scrape', 'heavy_exhale', 'keyring_jangle'];
      case 'RETURN':
        return ['frustrated_snarl', 'raspy_mutter', 'lantern_creak', 'distant_thud'];
      case 'CHASE':
        return ['heavy_exhale', 'knife_scrape'];
      case 'PATROL':
      default:
        return ['lantern_creak', 'raspy_mutter', 'keyring_jangle', 'distant_thud', 'heavy_exhale'];
    }
  }

  private markHidingSpotChecked(spotId: string): void {
    const cooldownByDiff: Record<Difficulty, number> = {
      easy: 38,
      normal: 30,
      hard: 22,
      nightmare: 15,
    };
    this.hidingSpotCooldowns.set(spotId, cooldownByDiff[this.difficulty]);
    if (!this.memory.checkedHidingSpotIds.includes(spotId)) {
      this.memory.checkedHidingSpotIds.push(spotId);
    }
  }

  private tryPatrolDynamicHidingCheck(
    input: KeeperUpdateInput,
    doors: readonly DoorDef[],
    unlockedDoorIds: ReadonlySet<string>,
    events: KeeperUpdateEvents
  ): boolean {
    if (this.patrolStepCount < 1 || this.inspectTargetSpot) return false;
    const edgeFilter = this.makeEdgeFilter(doors, unlockedDoorIds, input.colliders);
    let candidate: HidingSpotDef | null = null;
    let bestDistSq = Infinity;

    for (let i = 0; i < input.hidingSpots.length; i++) {
      const s = input.hidingSpots[i];
      if (s.id === this.memory.lastInspectedSpotId) continue;
      if (this.hidingSpotCooldowns.has(s.id) || this.patrolSpotPassCooldowns.has(s.id)) continue;
      if (Math.abs(s.exitPosition.y - this.position.y) > 1.55) continue;

      const dx = s.exitPosition.x - this.position.x;
      const dz = s.exitPosition.z - this.position.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > 28) continue; // within ~5.3m patrol suspicion range

      // Must be genuinely reachable without crossing locked doors
      const path = this.navGraph.findPathBetweenPositions(this.position, s.exitPosition, edgeFilter);
      if (path.length === 0) continue;

      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        candidate = s;
      }
    }

    if (!candidate) return false;
    // Roll once per room pass so patrolling never spams evaluations every frame
    this.patrolSpotPassCooldowns.set(candidate.id, 11.5);

    const spotRoomId = this.resolveRoomId(candidate.exitPosition, input.rooms);
    const heat = spotRoomId ? this.memory.roomHeat[spotRoomId] ?? 0 : 0;
    const chance = Math.min(
      0.78,
      PATROL_HIDING_CHECK_CHANCE[this.difficulty] + Math.min(0.28, heat * 0.34)
    );

    if (this.nextRandom() < chance) {
      this.inspectFromPatrol = true;
      this.pendingImmediateAudioCue =
        candidate.type === 'under_bed' ? 'heavy_exhale' : 'knife_scrape';
      events.patrolHidingCheckStarted = true;
      this.beginInspectHidingSpot(candidate, doors, unlockedDoorIds, input.colliders);
      return true;
    }
    return false;
  }

  private planNextPatrolTarget(
    unlockedDoorIds: ReadonlySet<string>,
    doors: readonly DoorDef[],
    colliders: readonly AABB[] = []
  ): boolean {
    const edgeFilter = this.makeEdgeFilter(doors, unlockedDoorIds, colliders);
    let circuit = this.patrolCircuits[this.activeCircuitIndex] ?? this.patrolCircuits[0];
    if (!circuit || circuit.length === 0) return false;

    this.patrolStepCount += 1;
    let reversed = false;

    // 18% chance after initial step to unpredictably double-back / reverse patrol direction
    if (this.patrolStepCount > 1 && this.nextRandom() < 0.18) {
      this.patrolDirection = this.patrolDirection === 1 ? -1 : 1;
      reversed = true;
    }

    // 15% chance to skip a waypoint stride so route timing stays unpredictable
    const stride = this.patrolStepCount > 1 && this.nextRandom() < 0.15 ? 2 : 1;
    const nextIdx = this.patrolIndex + this.patrolDirection * stride;
    const wrapped = nextIdx < 0 || nextIdx >= circuit.length;
    this.patrolIndex = ((nextIdx % circuit.length) + circuit.length) % circuit.length;

    // Switch floor/wing circuits at loop boundaries OR occasionally (22%) mid-circuit
    if ((wrapped || (this.patrolStepCount > 2 && this.nextRandom() < 0.22)) && this.patrolCircuits.length > 1) {
      const basementUnlocked = unlockedDoorIds.has('door_basement');
      const availableCircuits = basementUnlocked ? [0, 1, 2] : [0, 1];
      const pick = availableCircuits[Math.floor(this.nextRandom() * availableCircuits.length)];
      this.activeCircuitIndex = pick ?? 0;
      circuit = this.patrolCircuits[this.activeCircuitIndex] ?? circuit;
      this.patrolIndex = this.patrolIndex % circuit.length;
    }

    let targetNode = circuit[this.patrolIndex % circuit.length];

    // Prefer a side-room detour biased toward warm rooms, or 25% random adjacent room check
    const sideNodes = this.navGraph.getAdjacentRoomNodes(targetNode.id, edgeFilter);
    if (sideNodes.length > 0) {
      const warmSide = sideNodes
        .filter((n) => (this.memory.roomHeat[n.roomId] ?? 0) >= 0.2)
        .sort((a, b) => (this.memory.roomHeat[b.roomId] ?? 0) - (this.memory.roomHeat[a.roomId] ?? 0));
      if (warmSide.length > 0 && this.nextRandom() < 0.45) {
        targetNode = warmSide[0];
      } else if (this.nextRandom() < 0.25) {
        targetNode = sideNodes[Math.floor(this.nextRandom() * sideNodes.length)];
      }
    }

    const path = this.navGraph.findPathBetweenPositions(
      this.position,
      { x: targetNode.x, y: targetNode.y, z: targetNode.z },
      edgeFilter
    );
    if (path.length > 0) {
      this.currentPath = path;
      this.pathIndex = 0;
    } else {
      // Fallback to Ground circuit node if chosen wing is currently locked
      this.activeCircuitIndex = 0;
      const fallback = this.patrolCircuits[0][0];
      if (fallback) {
        this.currentPath = this.navGraph.findPathBetweenPositions(
          this.position,
          { x: fallback.x, y: fallback.y, z: fallback.z },
          edgeFilter
        );
        this.pathIndex = 0;
      }
    }
    return reversed;
  }

  private planReturnPath(
    unlockedDoorIds: ReadonlySet<string>,
    doors: readonly DoorDef[],
    colliders: readonly AABB[]
  ): void {
    const edgeFilter = this.makeEdgeFilter(doors, unlockedDoorIds, colliders);
    const patrolNodes = this.navGraph.getPatrolRoute();
    let closest = patrolNodes[0] ?? this.patrolCircuits[0]?.[0];
    let bestScore = Infinity;

    for (const p of patrolNodes) {
      const dx = p.x - this.position.x;
      const dy = (p.y - this.position.y) * 2.2;
      const dz = p.z - this.position.z;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq < bestScore) {
        const testPath = this.navGraph.findPathBetweenPositions(
          this.position,
          { x: p.x, y: p.y, z: p.z },
          edgeFilter
        );
        if (testPath.length > 0) {
          bestScore = dSq;
          closest = p;
        }
      }
    }

    if (closest) {
      this.pathToPosition({ x: closest.x, y: closest.y, z: closest.z }, doors, unlockedDoorIds, colliders);
    }
  }

  private handleBlockedByLockedDoor(
    doors: readonly DoorDef[],
    unlockedDoorIds: ReadonlySet<string>,
    colliders: readonly AABB[]
  ): void {
    this.currentPath = [];
    this.pathIndex = 0;
    if (this.state === 'PATROL' || this.state === 'RETURN') {
      this.planNextPatrolTarget(unlockedDoorIds, doors, colliders);
    } else {
      this.state = 'RETURN';
      this.planReturnPath(unlockedDoorIds, doors, colliders);
    }
  }

  private pathToPosition(
    target: Vec3,
    doors: readonly DoorDef[],
    unlockedDoorIds: ReadonlySet<string>,
    colliders: readonly AABB[],
    openDoorIds?: ReadonlySet<string>,
    rooms?: readonly RoomDef[]
  ): void {
    const edgeFilter = this.makeEdgeFilter(doors, unlockedDoorIds, colliders);
    const fromPenalty = this.makeNodePenalty(this.position, colliders, rooms);
    const toPenalty = this.makeNodePenalty(target, colliders, rooms);
    let path = this.navGraph.findPathBetweenPositions(this.position, target, edgeFilter, fromPenalty, toPenalty);
    if (path.length === 0) {
      // Target is behind a locked door — route to the closest reachable node outside that door
      const nearestReachable = this.navGraph.findNearestReachableNode(this.position, target, edgeFilter);
      if (nearestReachable) {
        path = this.navGraph.findPathBetweenPositions(
          this.position,
          { x: nearestReachable.x, y: nearestReachable.y, z: nearestReachable.z },
          edgeFilter,
          fromPenalty
        );
      }
    }
    if (path.length > 0) {
      this.currentPath = path;
      this.pathIndex = 0;

      // Advance past any starting waypoints that sit behind Keeper relative to the next clear waypoint
      while (this.pathIndex + 1 < path.length) {
        const cur = path[this.pathIndex];
        const nxt = path[this.pathIndex + 1];
        if (Math.abs(nxt.y - this.position.y) >= 1.1) break;

        const toCurX = cur.x - this.position.x;
        const toCurZ = cur.z - this.position.z;
        const toNxtX = nxt.x - this.position.x;
        const toNxtZ = nxt.z - this.position.z;
        const segX = nxt.x - cur.x;
        const segZ = nxt.z - cur.z;

        const distCur = Math.hypot(toCurX, toCurZ);
        const betweenCurAndNxt = toCurX * toNxtX + toCurZ * toNxtZ < 0;
        const pastStartOnSeg = segX * (this.position.x - cur.x) + segZ * (this.position.z - cur.z) > 0;

        if (
          (distCur < 0.9 || betweenCurAndNxt || pastStartOnSeg) &&
          !this.hasDirectObstacle(this.position, nxt, colliders, openDoorIds ?? new Set(), undefined, undefined, true)
        ) {
          this.pathIndex += 1;
        } else {
          break;
        }
      }
    }
  }

  private makeNodePenalty(
    pos: Vec3,
    colliders: readonly AABB[],
    rooms?: readonly RoomDef[]
  ): ((node: NavNode) => number) | undefined {
    if (colliders.length === 0 && !rooms?.length) return undefined;
    const roomId = rooms ? this.resolveRoomId(pos, rooms) : null;
    const solidWallColliders = colliders.filter((c) => c.blocksMovement !== false && !c.doorId);
    return (node: NavNode) => {
      if (Math.abs(node.y - pos.y) > 1.8) return 1800;
      if (solidWallColliders.length > 0) {
        const from: Vec3 = { x: pos.x, y: pos.y + 1.15, z: pos.z };
        const to: Vec3 = { x: node.x, y: node.y + 1.15, z: node.z };
        if (hasLineOfSight(from, to, solidWallColliders)) return 0;
      }
      if (roomId && node.roomId === roomId) return 0;
      return solidWallColliders.length === 0 ? 0 : 2400;
    };
  }

  /**
   * Filters out NavGraph edges that pass through a currently LOCKED door so the Keeper
   * never plots impossible routes through sealed rooms (e.g. locked Guest Bedroom or Basement).
   */
  private makeEdgeFilter(
    doors: readonly DoorDef[],
    unlockedDoorIds: ReadonlySet<string>,
    colliders: readonly AABB[]
  ): ((from: NavNode, to: NavNode) => boolean) | undefined {
    if (doors.length === 0 || colliders.length === 0) return undefined;
    const lockedIds = new Set<string>();
    for (let i = 0; i < doors.length; i++) {
      const d = doors[i];
      if (d.locked && !unlockedDoorIds.has(d.id)) {
        lockedIds.add(d.id);
      }
    }
    if (lockedIds.size === 0) return undefined;

    const lockedColliders = colliders.filter((c) => c.doorId && lockedIds.has(c.doorId));
    if (lockedColliders.length === 0) return undefined;

    return (a: NavNode, b: NavNode) => {
      const from: Vec3 = { x: a.x, y: a.y + 1.1, z: a.z };
      const to: Vec3 = { x: b.x, y: b.y + 1.1, z: b.z };
      return hasLineOfSight(from, to, lockedColliders);
    };
  }

  // =========================================================================
  // PHYSICAL MOVEMENT, OBSTACLE RAYCASTING & CLOSED-DOOR INTERACTION
  // =========================================================================
  private followPath(
    speed: number,
    dt: number,
    input: KeeperUpdateInput,
    doors: readonly DoorDef[],
    unlockedDoorIds: ReadonlySet<string>,
    stairs: readonly StairZone[],
    floorLevels: readonly number[],
    events: KeeperUpdateEvents
  ): 'moving' | 'reached' | 'opening_door' | 'blocked_locked' {
    if (this.pathIndex >= this.currentPath.length) {
      this.currentSpeed = 0;
      return 'reached';
    }

    const wp = this.currentPath[this.pathIndex];
    const wpPos: Vec3 = { x: wp.x, y: wp.y, z: wp.z };
    const dx = wpPos.x - this.position.x;
    const dy = wpPos.y - this.position.y;
    const dz = wpPos.z - this.position.z;
    const horizDist = Math.hypot(dx, dz);

    if (horizDist < 0.5 && Math.abs(dy) < 1.1) {
      this.pathIndex++;
      this.stuckTimer = 0;
      if (this.pathIndex >= this.currentPath.length) {
        this.currentSpeed = 0;
        return 'reached';
      }
      return 'moving';
    }

    // Smart doorway threshold centering: if a doorway sits between Keeper and waypoint, steer through center
    let steerTarget = wpPos;
    const doorway = this.findDoorAlongSegment(this.position, wpPos, doors, input.colliders);
    if (doorway) {
      const distToDoor = Math.hypot(doorway.x - this.position.x, doorway.z - this.position.z);
      if (distToDoor > 0.35 && distToDoor < horizDist - 0.2) {
        steerTarget = { x: doorway.x, y: doorway.y, z: doorway.z };
      }
    }

    return this.movePhysicalToward(
      steerTarget,
      speed,
      dt,
      input,
      doors,
      unlockedDoorIds,
      stairs,
      floorLevels,
      events
    );
  }

  private movePhysicalToward(
    target: Vec3,
    speed: number,
    dt: number,
    input: KeeperUpdateInput,
    doors: readonly DoorDef[],
    unlockedDoorIds: ReadonlySet<string>,
    stairs: readonly StairZone[],
    floorLevels: readonly number[],
    events: KeeperUpdateEvents
  ): 'moving' | 'reached' | 'opening_door' | 'blocked_locked' {
    const dx = target.x - this.position.x;
    const dy = target.y - this.position.y;
    const dz = target.z - this.position.z;
    const horizDist = Math.hypot(dx, dz);

    if (horizDist < 0.05) {
      this.currentSpeed = 0;
      return 'reached';
    }

    const dirX = dx / horizDist;
    const dirZ = dz / horizDist;

    // 1. Forward obstacle raycast to detect closed doors BEFORE walking into them!
    const rayOrigin: Vec3 = {
      x: this.position.x,
      y: this.position.y + 1.15,
      z: this.position.z,
    };
    const rayDir: Vec3 = { x: dirX, y: 0, z: dirZ };
    const obstacleHit = castObstacleRay(
      rayOrigin,
      rayDir,
      Math.min(1.45, horizDist + 0.35),
      input.colliders,
      input.openDoorIds
    );

    if (obstacleHit?.collider.doorId) {
      const doorId = obstacleHit.collider.doorId;
      const door = doors.find((d) => d.id === doorId);
      if (door && !input.openDoorIds.has(doorId)) {
        if (door.locked && !unlockedDoorIds.has(doorId)) {
          // Locked door! Cannot walk through — rattle & block
          this.currentSpeed = 0;
          this.turnToward({ x: door.x, y: door.y, z: door.z }, dt * 8);
          if (!this.lockedDoorCooldowns.has(doorId)) {
            events.rattledLockedDoorId = doorId;
            this.lockedDoorCooldowns.set(doorId, 3.0);
          }
          return 'blocked_locked';
        }
        // Unlocked closed door! Stop in front and physically open it
        const cfg = DIFFICULTY_CONFIGS[this.difficulty];
        const chaseFactor = this.state === 'CHASE' || this.state === 'LOST' ? 0.72 : 1.0;
        this.openingDoorId = doorId;
        this.openingDoorDuration = Math.max(0.22, cfg.keeperDoorOpenTime * chaseFactor);
        this.openingDoorTimer = this.openingDoorDuration;
        this.currentSpeed = 0;
        this.animAction = 'open_door';
        this.animProgress = 0;
        return 'opening_door';
      }
    }

    // 2. Bounded physical step + solid collision resolution (never walks through walls, furniture, or closed doors)
    const step = Math.min(horizDist, speed * dt);
    const rawNextX = this.position.x + dirX * step;
    const rawNextZ = this.position.z + dirZ * step;

    let resolved = resolveHorizontalCollision(
      rawNextX,
      this.position.y,
      rawNextZ,
      KEEPER_RADIUS,
      KEEPER_HEIGHT,
      input.colliders,
      input.openDoorIds
    );

    let actualMoved = Math.hypot(resolved.x - this.position.x, resolved.z - this.position.z);

    // Corner / doorframe / furniture tangent steering: if straight motion catches on an obstacle,
    // smoothly slide around it instead of wedging into walls or corners.
    if (resolved.collided && actualMoved < step * 0.6 && step > 0.004) {
      const s = this.wallSlideSign;
      const probeAngles = [
        (35 * Math.PI) / 180 * s,
        (-35 * Math.PI) / 180 * s,
        (68 * Math.PI) / 180 * s,
        (-68 * Math.PI) / 180 * s,
        (100 * Math.PI) / 180 * s,
        (-100 * Math.PI) / 180 * s,
      ];

      let bestCand = resolved;
      let bestScore = actualMoved;
      let bestAngleSign = s;

      for (let i = 0; i < probeAngles.length; i++) {
        const ang = probeAngles[i];
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        const pDirX = dirX * cosA - dirZ * sinA;
        const pDirZ = dirX * sinA + dirZ * cosA;
        const cand = resolveHorizontalCollision(
          this.position.x + pDirX * step,
          this.position.y,
          this.position.z + pDirZ * step,
          KEEPER_RADIUS,
          KEEPER_HEIGHT,
          input.colliders,
          input.openDoorIds
        );
        const moved = Math.hypot(cand.x - this.position.x, cand.z - this.position.z);
        const forwardDot = ((cand.x - this.position.x) * dirX + (cand.z - this.position.z) * dirZ);
        const score = moved * 0.75 + Math.max(-step * 0.25, forwardDot) * 0.65;
        if (moved > step * 0.35 && score > bestScore) {
          bestScore = score;
          bestCand = cand;
          bestAngleSign = ang >= 0 ? 1 : -1;
        }
      }

      if (bestScore > actualMoved + 0.002) {
        resolved = bestCand;
        actualMoved = Math.hypot(resolved.x - this.position.x, resolved.z - this.position.z);
        this.wallSlideSign = bestAngleSign;
      }
    }

    this.position.x = resolved.x;
    this.position.z = resolved.z;

    // Smooth vertical elevation along stairs & floor slabs
    if (stairs.length > 0) {
      const targetY = sampleWalkableFloorY(
        this.position.x,
        this.position.y,
        this.position.z,
        stairs,
        floorLevels
      );
      const yStep = Math.min(Math.abs(targetY - this.position.y), Math.max(3.5, speed * 1.4) * dt);
      if (Math.abs(targetY - this.position.y) > 0.005) {
        this.position.y += Math.sign(targetY - this.position.y) * yStep;
      } else {
        this.position.y = targetY;
      }
    } else if (Math.abs(dy) > 0.01) {
      const yStep = Math.min(Math.abs(dy), speed * dt);
      this.position.y += Math.sign(dy) * yStep;
    }

    this.currentSpeed = dt > 0 ? actualMoved / dt : 0;
    this.turnToward(target, dt * (this.state === 'CHASE' ? 9.0 : 6.2));

    // Quick waypoint skip if jammed directly on a corner
    if (resolved.collided && actualMoved < step * 0.2) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 0.45) {
        this.stuckTimer = 0;
        this.pathIndex = Math.min(this.currentPath.length, this.pathIndex + 1);
      }
    } else {
      this.stuckTimer = Math.max(0, this.stuckTimer - dt * 2);
    }

    return 'moving';
  }

  private updateMovementProgress(
    dt: number,
    input: KeeperUpdateInput,
    doors: readonly DoorDef[],
    unlockedDoorIds: ReadonlySet<string>,
    events: KeeperUpdateEvents
  ): void {
    const isActiveMove =
      !this.openingDoorId &&
      !(this.state === 'SEARCH' && this.searchPauseTimer > 0) &&
      !(this.state === 'INSPECT_HIDING' && this.inspectTargetSpot && Math.hypot(this.inspectTargetSpot.exitPosition.x - this.position.x, this.inspectTargetSpot.exitPosition.z - this.position.z) <= 0.92) &&
      (this.state === 'PATROL' ||
        this.state === 'INVESTIGATE' ||
        this.state === 'SEARCH' ||
        this.state === 'INSPECT_HIDING' ||
        this.state === 'CHASE' ||
        this.state === 'LOST' ||
        this.state === 'RETURN');

    if (!isActiveMove) {
      this.stuckAnchorPos = { ...this.position };
      this.stuckProgressTimer = 0;
      return;
    }

    this.stuckProgressTimer += dt;
    if (this.stuckProgressTimer < 0.55) return;

    const netDist =
      Math.hypot(this.position.x - this.stuckAnchorPos.x, this.position.z - this.stuckAnchorPos.z) +
      Math.abs(this.position.y - this.stuckAnchorPos.y);
    this.stuckAnchorPos = { ...this.position };
    this.stuckProgressTimer = 0;

    if (netDist >= 0.28) {
      this.consecutiveStuckCount = 0;
      return;
    }

    // Net displacement was negligible (wall snag or oscillation): actively recover!
    this.wallSlideSign = this.wallSlideSign === 1 ? -1 : 1;
    this.consecutiveStuckCount += 1;

    // Gentle de-penetration nudge out of any overlapping collider
    const depen = resolveHorizontalCollision(
      this.position.x,
      this.position.y,
      this.position.z,
      KEEPER_RADIUS + 0.03,
      KEEPER_HEIGHT,
      input.colliders,
      input.openDoorIds
    );
    this.position.x = depen.x;
    this.position.z = depen.z;

    if (this.state === 'CHASE') {
      this.directChaseBlockedTimer = 1.4;
      const chaseTarget = this.memory.lastKnownPlayerPos ?? input.playerPos;
      this.pathToPosition(chaseTarget, doors, unlockedDoorIds, input.colliders, input.openDoorIds, input.rooms);
      if (this.consecutiveStuckCount >= 2 && this.pathIndex + 1 < this.currentPath.length) {
        this.pathIndex += 1;
      }
    } else if (this.state === 'INSPECT_HIDING') {
      if (this.consecutiveStuckCount >= 2) {
        if (this.inspectTargetSpot) {
          this.markHidingSpotChecked(this.inspectTargetSpot.id);
        }
        this.inspectTargetSpot = null;
        this.memory.witnessedHidingSpotId = null;
        this.inspectFromPatrol = false;
        this.state = 'RETURN';
        this.planReturnPath(unlockedDoorIds, doors, input.colliders);
      } else if (this.inspectTargetSpot) {
        this.pathToPosition(
          this.inspectTargetSpot.exitPosition,
          doors,
          unlockedDoorIds,
          input.colliders,
          input.openDoorIds,
          input.rooms
        );
      }
    } else if (this.state === 'PATROL') {
      if (this.consecutiveStuckCount >= 2) {
        const reversed = this.planNextPatrolTarget(unlockedDoorIds, doors, input.colliders);
        if (reversed) events.patrolReversed = true;
        this.consecutiveStuckCount = 0;
      } else if (this.pathIndex + 1 < this.currentPath.length) {
        this.pathIndex += 1;
      } else {
        this.planNextPatrolTarget(unlockedDoorIds, doors, input.colliders);
      }
    } else if (this.pathIndex + 1 < this.currentPath.length) {
      this.pathIndex += 1;
    } else if (this.state === 'SEARCH') {
      this.searchWaypointIndex += 1;
      this.currentPath = [];
      this.pathIndex = 0;
    } else {
      this.state = 'RETURN';
      this.planReturnPath(unlockedDoorIds, doors, input.colliders);
    }
  }

  private hasDirectObstacle(
    from: Vec3,
    to: Vec3,
    colliders: readonly AABB[],
    openDoorIds: ReadonlySet<string>,
    stairs?: readonly StairZone[],
    floorLevels?: readonly number[],
    ignoreDoors = false
  ): boolean {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.2) return false;

    const dirX = dx / dist;
    const dirZ = dz / dist;
    const dir: Vec3 = { x: dirX, y: 0, z: dirZ };
    const perpX = -dirZ * (KEEPER_RADIUS + 0.04);
    const perpZ = dirX * (KEEPER_RADIUS + 0.04);
    const rayMaxDist = Math.max(0.1, dist - 0.22);

    const activeColliders = ignoreDoors
      ? colliders.filter((c) => !c.doorId)
      : colliders;

    // Check 3 shoulder-width horizontal lanes (left, center, right) across BOTH knee height
    // (catches tables/beds/fountains) and chest height (catches walls/doorframes)
    const heights = [0.42, 1.18];
    const offsets = [
      { ox: 0, oz: 0 },
      { ox: perpX, oz: perpZ },
      { ox: -perpX, oz: -perpZ },
    ];

    for (let h = 0; h < heights.length; h++) {
      const hy = heights[h];
      for (let o = 0; o < offsets.length; o++) {
        const origin: Vec3 = {
          x: from.x + offsets[o].ox,
          y: from.y + hy,
          z: from.z + offsets[o].oz,
        };
        if (castObstacleRay(origin, dir, rayMaxDist, activeColliders, openDoorIds) !== null) {
          return true;
        }
      }
    }

    // Prevent direct cutting across steep stair ramps/side drops when target is on flat ground
    if (stairs && stairs.length > 0 && floorLevels && Math.abs(to.y - from.y) < 0.65) {
      const samples = Math.min(4, Math.max(1, Math.floor(dist / 1.4)));
      for (let s = 1; s <= samples; s++) {
        const t = s / (samples + 1);
        const sx = from.x + dx * t;
        const sz = from.z + dz * t;
        const sy = sampleWalkableFloorY(sx, from.y, sz, stairs, floorLevels);
        if (Math.abs(sy - from.y) > 0.65) {
          return true;
        }
      }
    }

    return false;
  }

  private findDoorAlongSegment(
    from: Vec3,
    to: Vec3,
    doors: readonly DoorDef[],
    colliders: readonly AABB[]
  ): DoorDef | null {
    if (doors.length === 0) return null;
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.6 || Math.abs(to.y - from.y) > 1.5) return null;

    const hit = castObstacleRay(
      { x: from.x, y: from.y + 1.15, z: from.z },
      { x: dx / dist, y: 0, z: dz / dist },
      dist,
      colliders,
      undefined,
      { includeOpenDoors: true, movementOnly: true }
    );
    if (!hit?.collider.doorId) return null;
    return doors.find((d) => d.id === hit.collider.doorId) ?? null;
  }

  private findSearchRoomHidingSpot(
    spots: readonly HidingSpotDef[],
    rooms?: readonly RoomDef[],
    doors: readonly DoorDef[] = [],
    unlockedDoorIds: ReadonlySet<string> = new Set(),
    colliders: readonly AABB[] = []
  ): HidingSpotDef | null {
    const targetRoomId = this.memory.searchTargetRoomId ?? this.lastRoomId;
    const edgeFilter = this.makeEdgeFilter(doors, unlockedDoorIds, colliders);
    const refPos = this.memory.lastKnownPlayerPos ?? this.memory.lastHeardNoisePos ?? this.position;

    let best: HidingSpotDef | null = null;
    let bestScore = -Infinity;

    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      if (s.id === this.memory.lastInspectedSpotId) continue;
      if (this.hidingSpotCooldowns.has(s.id) || this.memory.checkedHidingSpotIds.includes(s.id)) continue;
      if (Math.abs(s.position.y - this.position.y) > 1.6) continue;

      const spotRoomId = this.resolveRoomId(s.exitPosition, rooms);
      const dx = s.exitPosition.x - this.position.x;
      const dz = s.exitPosition.z - this.position.z;
      const dSq = dx * dx + dz * dz;

      const sameRoom = Boolean(targetRoomId && spotRoomId === targetRoomId);
      if (!((sameRoom && dSq < 110) || dSq < 38)) continue;

      // Ensure hiding spot isn't sealed behind a locked door
      if (doors.length > 0) {
        const path = this.navGraph.findPathBetweenPositions(this.position, s.exitPosition, edgeFilter);
        if (path.length === 0) continue;
      }

      const refDist = Math.hypot(s.exitPosition.x - refPos.x, s.exitPosition.z - refPos.z);
      const heat = spotRoomId ? this.memory.roomHeat[spotRoomId] ?? 0 : 0;
      const score =
        (sameRoom ? 60 : 0) +
        heat * 35 -
        refDist * 2.2 -
        Math.sqrt(dSq) * 0.8 +
        this.nextRandom() * 4.5;

      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }
    return best;
  }

  private resolveRoomId(pos: Vec3, rooms?: readonly RoomDef[]): string | null {
    if (rooms) {
      for (let i = 0; i < rooms.length; i++) {
        const r = rooms[i];
        if (
          Math.abs(pos.y - r.y) < 2.2 &&
          pos.x >= r.minX &&
          pos.x <= r.maxX &&
          pos.z >= r.minZ &&
          pos.z <= r.maxZ
        ) {
          return r.id;
        }
      }
    }
    const nearest = this.navGraph.findNearestNode(pos);
    return nearest?.roomId ?? null;
  }

  private turnToward(target: Vec3, maxDelta: number): void {
    const dx = target.x - this.position.x;
    const dz = target.z - this.position.z;
    if (dx * dx + dz * dz < 1e-5) return;
    const desired = Math.atan2(dx, dz);
    let diff = desired - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += Math.max(-maxDelta, Math.min(maxDelta, diff));
  }

  private nextRandom(): number {
    this.randomSeed = (this.randomSeed * 1664525 + 1013904223) % 4294967296;
    return this.randomSeed / 4294967296;
  }
}
