import {
  DEFAULT_SETTINGS,
  DIFFICULTY_CONFIGS,
  ITEM_BY_ID,
  createInitialPuzzleState,
} from '../core/constants';
import type {
  ActNumber,
  CampaignMeta,
  Difficulty,
  EndingId,
  GameSettings,
  SaveDataV1,
} from '../core/types';

export const SAVE_STORAGE_KEY = 'the_last_night_save_v1';
export const SETTINGS_STORAGE_KEY = 'the_last_night_settings_v1';
export const META_STORAGE_KEY = 'the_last_night_meta_v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

class MemoryFallbackStorage implements StorageLike {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

const memoryFallback = new MemoryFallbackStorage();

export function isPersistentStorageAvailable(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    const probeKey = '__tln_storage_probe__';
    window.localStorage.setItem(probeKey, '1');
    window.localStorage.removeItem(probeKey);
    return true;
  } catch {
    return false;
  }
}

function getDefaultStorage(): StorageLike {
  if (isPersistentStorageAvailable()) {
    return window.localStorage;
  }
  return memoryFallback;
}

const VALID_DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard', 'nightmare'];
const VALID_ENDINGS: EndingId[] = ['main_gate', 'garage', 'secret_tunnel'];

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isValidVec3(v: unknown): v is { x: number; y: number; z: number } {
  if (!v || typeof v !== 'object') return false;
  const obj = v as Record<string, unknown>;
  return isFiniteNumber(obj.x) && isFiniteNumber(obj.y) && isFiniteNumber(obj.z);
}

export function validateSaveData(raw: unknown): SaveDataV1 | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Record<string, unknown>;
  if (d.version !== 1) return null;
  if (!VALID_DIFFICULTIES.includes(d.difficulty as Difficulty)) return null;
  if (!isFiniteNumber(d.act) || d.act < 1 || d.act > 5) return null;
  if (!isFiniteNumber(d.attemptsRemaining) || d.attemptsRemaining < 0 || d.attemptsRemaining > 10) return null;
  if (!isFiniteNumber(d.maxAttempts) || d.maxAttempts < 1 || d.maxAttempts > 10) return null;
  if (!isFiniteNumber(d.elapsedSeconds) || d.elapsedSeconds < 0) return null;
  if (!isValidVec3(d.playerPosition)) return null;
  if (!isFiniteNumber(d.playerYaw)) return null;
  if (!isFiniteNumber(d.flashlightBattery)) return null;
  if (!Array.isArray(d.inventoryIds) || !Array.isArray(d.consumedItemIds) || !Array.isArray(d.unlockedDoorIds)) {
    return null;
  }
  if (!d.puzzles || typeof d.puzzles !== 'object') return null;

  const consumedSet = new Set(
    (d.consumedItemIds as unknown[]).filter((id): id is string => typeof id === 'string' && Boolean(ITEM_BY_ID[id]))
  );

  // Deduplicate inventory and ensure consumed items are never duplicated back into inventory
  const inventoryIds: string[] = [];
  const seenInv = new Set<string>();
  for (const id of d.inventoryIds) {
    if (typeof id === 'string' && ITEM_BY_ID[id] && !consumedSet.has(id) && !seenInv.has(id)) {
      seenInv.add(id);
      inventoryIds.push(id);
    }
  }

  const droppedItems: Record<string, { x: number; y: number; z: number }> = {};
  if (d.droppedItems && typeof d.droppedItems === 'object') {
    for (const [key, pos] of Object.entries(d.droppedItems as Record<string, unknown>)) {
      if (ITEM_BY_ID[key] && !consumedSet.has(key) && !seenInv.has(key) && isValidVec3(pos)) {
        droppedItems[key] = { x: pos.x, y: pos.y, z: pos.z };
      }
    }
  }

  const rawPuzzles = d.puzzles as Record<string, unknown>;
  const basePuzzles = createInitialPuzzleState();
  const puzzles = {
    locked_bedroom: Boolean(rawPuzzles.locked_bedroom),
    electrical_power: Boolean(rawPuzzles.electrical_power),
    generator: Boolean(rawPuzzles.generator),
    security_system: Boolean(rawPuzzles.security_system),
    archive_code: Boolean(rawPuzzles.archive_code),
    water_system: Boolean(rawPuzzles.water_system),
    secret_laboratory: Boolean(rawPuzzles.secret_laboratory),
    main_gate: Boolean(rawPuzzles.main_gate),
    electricalComponentsInstalled: Array.isArray(rawPuzzles.electricalComponentsInstalled)
      ? rawPuzzles.electricalComponentsInstalled.filter((x): x is string => typeof x === 'string')
      : basePuzzles.electricalComponentsInstalled,
    generatorComponentsInstalled: Array.isArray(rawPuzzles.generatorComponentsInstalled)
      ? rawPuzzles.generatorComponentsInstalled.filter((x): x is string => typeof x === 'string')
      : basePuzzles.generatorComponentsInstalled,
    carPartsInstalled: Array.isArray(rawPuzzles.carPartsInstalled)
      ? rawPuzzles.carPartsInstalled.filter((x): x is string => typeof x === 'string')
      : basePuzzles.carPartsInstalled,
    tunnelStepsCompleted: Array.isArray(rawPuzzles.tunnelStepsCompleted)
      ? rawPuzzles.tunnelStepsCompleted.filter((x): x is string => typeof x === 'string')
      : basePuzzles.tunnelStepsCompleted,
  };

  const equippedItemId =
    typeof d.equippedItemId === 'string' && seenInv.has(d.equippedItemId)
      ? d.equippedItemId
      : inventoryIds[0] ?? null;

  return {
    version: 1,
    savedAt: isFiniteNumber(d.savedAt) ? d.savedAt : Date.now(),
    difficulty: d.difficulty as Difficulty,
    act: Math.round(d.act) as ActNumber,
    attemptsRemaining: Math.min(d.attemptsRemaining, DIFFICULTY_CONFIGS[d.difficulty as Difficulty].maxAttempts),
    maxAttempts: DIFFICULTY_CONFIGS[d.difficulty as Difficulty].maxAttempts,
    elapsedSeconds: d.elapsedSeconds,
    checkpointId: typeof d.checkpointId === 'string' ? d.checkpointId : 'guest_bedroom_spawn',
    playerPosition: {
      x: Math.max(-45, Math.min(45, d.playerPosition.x)),
      y: Math.max(-6, Math.min(12, d.playerPosition.y)),
      z: Math.max(-45, Math.min(45, d.playerPosition.z)),
    },
    playerYaw: d.playerYaw,
    flashlightBattery: Math.max(0, Math.min(100, d.flashlightBattery)),
    hasFlashlight: Boolean(d.hasFlashlight),
    inventoryIds,
    equippedItemId,
    consumedItemIds: Array.from(consumedSet),
    droppedItems,
    unlockedDoorIds: Array.from(
      new Set((d.unlockedDoorIds as unknown[]).filter((x): x is string => typeof x === 'string'))
    ),
    puzzles,
    readDocumentIds: Array.isArray(d.readDocumentIds)
      ? Array.from(new Set(d.readDocumentIds.filter((x): x is string => typeof x === 'string')))
      : [],
    discoveredRooms: Array.isArray(d.discoveredRooms)
      ? Array.from(new Set(d.discoveredRooms.filter((x): x is string => typeof x === 'string')))
      : ['guest_bedroom'],
  };
}

export function saveGame(data: SaveDataV1, storage: StorageLike | null = getDefaultStorage()): boolean {
  if (!storage) return false;
  try {
    const validated = validateSaveData(data);
    if (!validated) return false;
    storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(validated));
    return true;
  } catch {
    return false;
  }
}

export function loadGame(storage: StorageLike | null = getDefaultStorage()): SaveDataV1 | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const validated = validateSaveData(parsed);
    if (!validated) {
      // Gracefully clear corrupted save
      storage.removeItem(SAVE_STORAGE_KEY);
      return null;
    }
    return validated;
  } catch {
    try {
      storage.removeItem(SAVE_STORAGE_KEY);
    } catch {
      // Ignore
    }
    return null;
  }
}

export function clearSave(storage: StorageLike | null = getDefaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(SAVE_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function loadSettings(storage: StorageLike | null = getDefaultStorage()): GameSettings {
  if (!storage) return { ...DEFAULT_SETTINGS };
  try {
    const raw = storage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      masterVolume: isFiniteNumber(parsed.masterVolume)
        ? Math.max(0, Math.min(1, parsed.masterVolume))
        : DEFAULT_SETTINGS.masterVolume,
      musicVolume: isFiniteNumber(parsed.musicVolume)
        ? Math.max(0, Math.min(1, parsed.musicVolume))
        : DEFAULT_SETTINGS.musicVolume,
      sfxVolume: isFiniteNumber(parsed.sfxVolume)
        ? Math.max(0, Math.min(1, parsed.sfxVolume))
        : DEFAULT_SETTINGS.sfxVolume,
      mouseSensitivity: isFiniteNumber(parsed.mouseSensitivity)
        ? Math.max(0.25, Math.min(2.5, parsed.mouseSensitivity))
        : DEFAULT_SETTINGS.mouseSensitivity,
      touchSensitivity: isFiniteNumber(parsed.touchSensitivity)
        ? Math.max(0.25, Math.min(2.5, parsed.touchSensitivity))
        : DEFAULT_SETTINGS.touchSensitivity,
      headBob: typeof parsed.headBob === 'boolean' ? parsed.headBob : DEFAULT_SETTINGS.headBob,
      quality:
        parsed.quality === 'low' ||
        parsed.quality === 'medium' ||
        parsed.quality === 'high' ||
        parsed.quality === 'ultra'
          ? parsed.quality
          : DEFAULT_SETTINGS.quality,
      mobileButtonScale: isFiniteNumber(parsed.mobileButtonScale)
        ? Math.max(0.8, Math.min(1.3, parsed.mobileButtonScale))
        : DEFAULT_SETTINGS.mobileButtonScale,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_SETTINGS.muted,
      storyMode: typeof parsed.storyMode === 'boolean' ? parsed.storyMode : DEFAULT_SETTINGS.storyMode,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(
  settings: GameSettings,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}

export function loadCampaignMeta(storage: StorageLike | null = getDefaultStorage()): CampaignMeta {
  const empty: CampaignMeta = { version: 1, completedEndings: [], bestTimeSeconds: null };
  if (!storage) return empty;
  try {
    const raw = storage.getItem(META_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<CampaignMeta>;
    const completedEndings = Array.isArray(parsed.completedEndings)
      ? Array.from(new Set(parsed.completedEndings.filter((e): e is EndingId => VALID_ENDINGS.includes(e as EndingId))))
      : [];
    const bestTimeSeconds = isFiniteNumber(parsed.bestTimeSeconds) && parsed.bestTimeSeconds > 0
      ? parsed.bestTimeSeconds
      : null;
    return { version: 1, completedEndings, bestTimeSeconds };
  } catch {
    return empty;
  }
}

export function recordEndingCompletion(
  endingId: EndingId,
  elapsedSeconds: number,
  storage: StorageLike | null = getDefaultStorage()
): CampaignMeta {
  const current = loadCampaignMeta(storage);
  const completedEndings = current.completedEndings.includes(endingId)
    ? current.completedEndings
    : [...current.completedEndings, endingId];
  const bestTimeSeconds =
    current.bestTimeSeconds === null
      ? elapsedSeconds
      : Math.min(current.bestTimeSeconds, elapsedSeconds);
  const next: CampaignMeta = { version: 1, completedEndings, bestTimeSeconds };
  if (storage) {
    try {
      storage.setItem(META_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}
