import type { FloorId, GameScreen, KeeperState, NoiseEvent, QualityLevel, Vec3 } from '../core/types';

export interface RenderPerformanceBudget {
  textureSize: 256 | 512 | 1024;
  anisotropy: number;
  maxPixelRatio: number;
  moonShadowsEnabled: boolean;
  moonShadowMapSize: 512 | 1024 | 2048;
  flashlightShadowsEnabled: boolean;
  flashlightShadowMapSize: 256 | 512 | 1024;
  softShadows: boolean;
  particleDensityScale: number;
  postProcessingEnabled: boolean;
  bloomEnabled: boolean;
  normalMapsEnabled: boolean;
}

/**
 * Computes optimal GPU memory, shadow map, post-processing, and texture budgets across desktop & mobile tiers.
 */
export function resolveRenderBudget(
  quality: QualityLevel,
  isMobileTouch: boolean,
  isSoftwareGl: boolean,
  hardwareMaxAnisotropy: number,
  hardwareMaxTextureSize = 4096
): RenderPerformanceBudget {
  if (isSoftwareGl) {
    return {
      textureSize: 256,
      anisotropy: 1,
      maxPixelRatio: 1,
      moonShadowsEnabled: false,
      moonShadowMapSize: 512,
      flashlightShadowsEnabled: false,
      flashlightShadowMapSize: 256,
      softShadows: false,
      particleDensityScale: 0.55,
      postProcessingEnabled: false,
      bloomEnabled: false,
      normalMapsEnabled: true,
    };
  }

  const maxAniso = Math.max(1, Math.min(8, hardwareMaxAnisotropy || 1));
  const smallTex = quality === 'low' || isMobileTouch || hardwareMaxTextureSize < 2048;

  switch (quality) {
    case 'low':
      return {
        textureSize: 256,
        anisotropy: 1,
        maxPixelRatio: 1,
        moonShadowsEnabled: false,
        moonShadowMapSize: 512,
        flashlightShadowsEnabled: false,
        flashlightShadowMapSize: 256,
        softShadows: false,
        particleDensityScale: 0.5,
        postProcessingEnabled: false,
        bloomEnabled: false,
        normalMapsEnabled: true,
      };
    case 'medium':
      return {
        textureSize: smallTex ? 256 : 512,
        anisotropy: Math.min(2, maxAniso),
        maxPixelRatio: isMobileTouch ? 1.2 : 1.35,
        moonShadowsEnabled: true,
        moonShadowMapSize: isMobileTouch ? 512 : 1024,
        flashlightShadowsEnabled: false,
        flashlightShadowMapSize: 256,
        softShadows: false,
        particleDensityScale: isMobileTouch ? 0.65 : 0.85,
        postProcessingEnabled: !isMobileTouch,
        bloomEnabled: !isMobileTouch,
        normalMapsEnabled: true,
      };
    case 'high':
      return {
        textureSize: smallTex ? 256 : 512,
        anisotropy: Math.min(4, maxAniso),
        maxPixelRatio: isMobileTouch ? 1.45 : 1.75,
        moonShadowsEnabled: true,
        moonShadowMapSize: isMobileTouch ? 1024 : 2048,
        flashlightShadowsEnabled: !isMobileTouch,
        flashlightShadowMapSize: 1024,
        softShadows: true,
        particleDensityScale: isMobileTouch ? 0.8 : 1.0,
        postProcessingEnabled: true,
        bloomEnabled: true,
        normalMapsEnabled: true,
      };
    case 'ultra':
    default:
      return {
        textureSize: hardwareMaxTextureSize < 2048 ? 256 : isMobileTouch ? 512 : 1024,
        anisotropy: Math.min(8, maxAniso),
        maxPixelRatio: isMobileTouch ? 1.6 : 2.0,
        moonShadowsEnabled: true,
        moonShadowMapSize: 2048,
        flashlightShadowsEnabled: true,
        flashlightShadowMapSize: 1024,
        softShadows: true,
        particleDensityScale: 1.0,
        postProcessingEnabled: true,
        bloomEnabled: true,
        normalMapsEnabled: true,
      };
  }
}

export interface PooledSconceEntry<T> {
  idx: number;
  distSq: number;
  item: T;
}

/**
 * Zero-GC pre-allocated sconce light pool selector.
 * Replaces per-frame Array.map() + object allocation with in-place insertion selection.
 */
export class SconceLightSelector<T extends { pos: Vec3 }> {
  private readonly topSlots: PooledSconceEntry<T>[];
  private readonly capacity: number;

  constructor(capacity: number) {
    this.capacity = Math.max(1, capacity);
    this.topSlots = [];
  }

  public selectClosest(items: readonly T[], refPos: Vec3): readonly PooledSconceEntry<T>[] {
    let count = 0;
    const cap = this.capacity;

    for (let i = 0; i < items.length; i++) {
      const s = items[i];
      const dx = s.pos.x - refPos.x;
      const dy = (s.pos.y - refPos.y) * 2.2;
      const dz = s.pos.z - refPos.z;
      const distSq = dx * dx + dy * dy + dz * dz;

      if (count < cap) {
        let slot = this.topSlots[count];
        if (!slot) {
          slot = { idx: i, distSq, item: s };
          this.topSlots[count] = slot;
        } else {
          slot.idx = i;
          slot.distSq = distSq;
          slot.item = s;
        }
        // Bubble left to maintain ascending distance order
        let pos = count;
        while (pos > 0 && this.topSlots[pos].distSq < this.topSlots[pos - 1].distSq) {
          const tmp = this.topSlots[pos - 1];
          this.topSlots[pos - 1] = this.topSlots[pos];
          this.topSlots[pos] = tmp;
          pos--;
        }
        count++;
      } else if (distSq < this.topSlots[cap - 1].distSq) {
        const slot = this.topSlots[cap - 1];
        slot.idx = i;
        slot.distSq = distSq;
        slot.item = s;
        let pos = cap - 1;
        while (pos > 0 && this.topSlots[pos].distSq < this.topSlots[pos - 1].distSq) {
          const tmp = this.topSlots[pos - 1];
          this.topSlots[pos - 1] = this.topSlots[pos];
          this.topSlots[pos] = tmp;
          pos--;
        }
      }
    }

    this.topSlots.length = count;
    return this.topSlots;
  }
}

/**
 * Fixed-capacity ring-buffer Object Pool for NoiseEvent structs so footsteps,
 * door swings, and mechanical triggers generate zero heap garbage during gameplay.
 */
export class NoiseEventPool {
  private readonly pool: NoiseEvent[];
  private cursor = 0;

  constructor(size = 16) {
    this.pool = Array.from({ length: Math.max(4, size) }, () => ({
      x: 0,
      y: 0,
      z: 0,
      intensity: 0,
      source: 'walk',
      timestamp: 0,
    }));
  }

  public acquire(
    x: number,
    y: number,
    z: number,
    intensity: number,
    source: NoiseEvent['source'],
    timestamp: number
  ): NoiseEvent {
    const ev = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    ev.x = x;
    ev.y = y;
    ev.z = z;
    ev.intensity = intensity;
    ev.source = source;
    ev.timestamp = timestamp;
    return ev;
  }
}

export interface KeeperTickDecision {
  shouldStepAI: boolean;
  stepDt: number;
  shouldAnimateRig: boolean;
  highDetailModel: boolean;
}

/**
 * Distance- and floor-aware LOD scheduler for The Keeper.
 * Runs full 60Hz AI & skeletal animation whenever Keeper is nearby, on the same floor,
 * or actively pursuing/attacking; smoothly steps distant off-floor patrols at ~15Hz
 * with exact accumulated delta-time so patrol speed & timing stay 100% faithful.
 */
export class KeeperUpdateScheduler {
  private accumDt = 0;

  public reset(): void {
    this.accumDt = 0;
  }

  public evaluate(
    dt: number,
    distance: number,
    sameFloor: boolean,
    state: KeeperState
  ): KeeperTickDecision {
    const urgent =
      sameFloor ||
      distance < 18 ||
      state === 'CHASE' ||
      state === 'ATTACK' ||
      state === 'INSPECT_HIDING' ||
      state === 'STUNNED';

    const highDetailModel = distance < 19 || sameFloor;

    if (urgent) {
      const stepDt = this.accumDt + dt;
      this.accumDt = 0;
      return {
        shouldStepAI: true,
        stepDt,
        shouldAnimateRig: true,
        highDetailModel,
      };
    }

    // Distant off-floor calm patrol/return: step deterministically at ~15Hz
    this.accumDt += dt;
    if (this.accumDt >= 0.066) {
      const stepDt = Math.min(0.12, this.accumDt);
      this.accumDt = 0;
      return {
        shouldStepAI: true,
        stepDt,
        shouldAnimateRig: distance < 28,
        highDetailModel: false,
      };
    }

    return {
      shouldStepAI: false,
      stepDt: 0,
      shouldAnimateRig: false,
      highDetailModel: false,
    };
  }
}

/**
 * Coarse floor-level visibility culling for exterior weather/foliage and basement drips.
 * Cuts unnecessary off-floor draw calls without ever popping visible geometry.
 */
export function computeFloorVisibilityFlags(
  playerFloor: FloorId,
  screen: GameScreen
): {
  showOutdoorWeather: boolean;
  showBasementDrips: boolean;
} {
  if (screen !== 'playing') {
    return { showOutdoorWeather: true, showBasementDrips: false };
  }
  return {
    showOutdoorWeather: playerFloor !== 'basement',
    showBasementDrips: playerFloor === 'basement',
  };
}
