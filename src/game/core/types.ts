export type Difficulty = 'easy' | 'normal' | 'hard' | 'nightmare';

export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra';

export type GameScreen = 'title' | 'cutscene' | 'playing' | 'paused' | 'gameover' | 'victory';

export type FloorId = 'basement' | 'ground' | 'upper' | 'attic' | 'outdoor';

export type ActNumber = 1 | 2 | 3 | 4 | 5;

export type ItemCategory = 'key' | 'tool' | 'equipment' | 'special';

export type PuzzleId =
  | 'locked_bedroom'
  | 'electrical_power'
  | 'generator'
  | 'security_system'
  | 'archive_code'
  | 'water_system'
  | 'secret_laboratory'
  | 'main_gate';

export type EndingId = 'main_gate' | 'garage' | 'secret_tunnel';

export type KeeperState =
  | 'IDLE'
  | 'PATROL'
  | 'INVESTIGATE'
  | 'SUSPICIOUS'
  | 'SEARCH'
  | 'INSPECT_HIDING'
  | 'CHASE'
  | 'ATTACK'
  | 'STUNNED'
  | 'LOST'
  | 'RETURN';

export type KeeperAnimAction =
  | 'idle'
  | 'walk'
  | 'run'
  | 'search'
  | 'open_door'
  | 'inspect_hiding'
  | 'inspect_under_bed'
  | 'attack_windup'
  | 'attack_strike'
  | 'attack_recover'
  | 'angry'
  | 'stunned';

export type KeeperAudioCueKind =
  | 'lantern_creak'
  | 'raspy_mutter'
  | 'keyring_jangle'
  | 'heavy_exhale'
  | 'knife_scrape'
  | 'distant_thud'
  | 'taunt_mutter'
  | 'frustrated_snarl';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AABB {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  blocksMovement?: boolean;
  blocksVision?: boolean;
  doorId?: string;
}

export interface StairZone {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  axis: 'x' | 'z';
  startCoord: number;
  endCoord: number;
  startY: number;
  endY: number;
}

export interface RoomDef {
  id: string;
  name: string;
  floor: FloorId;
  y: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  wallColor: number;
  floorMaterial: 'wood' | 'stone' | 'tile' | 'carpet' | 'concrete' | 'grass';
  ambientTint?: number;
}

export interface DoorDef {
  id: string;
  name: string;
  floor: FloorId;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  orientation: 'ns' | 'ew'; // ns = doorway faces north/south (wall runs east-west), ew = faces east/west
  locked: boolean;
  requiredKeyId?: string;
  requiredPuzzleId?: PuzzleId;
  isOpen: boolean;
  isGate?: boolean;
  isGarage?: boolean;
  isTunnelExit?: boolean;
  isSecret?: boolean;
  barrierType?: 'boards' | 'bolted_panel';
  swingDir?: 1 | -1;
}

export interface HidingSpotDef {
  id: string;
  name: string;
  type: 'wardrobe' | 'closet' | 'under_bed' | 'cabinet' | 'secret_alcove';
  floor: FloorId;
  position: Vec3;
  exitPosition: Vec3;
  lookYaw: number;
}

export interface ItemDef {
  id: string;
  name: string;
  category: ItemCategory;
  description: string;
  shortRole: string;
  initialPosition: Vec3;
  floor: FloorId;
  roomId: string;
  color: number;
  documentText?: string;
  consumable?: boolean;
}

export interface PuzzleStationDef {
  id: PuzzleId | 'escape_garage_car' | 'escape_tunnel_gate' | 'escape_main_gate';
  title: string;
  prompt: string;
  floor: FloorId;
  roomId: string;
  position: Vec3;
  requiredItems?: string[];
  requiredPuzzles?: PuzzleId[];
}

export interface NavNode {
  id: string;
  floor: FloorId;
  roomId: string;
  x: number;
  y: number;
  z: number;
  neighbors: string[];
  isPatrolPoint?: boolean;
  hidingSpotId?: string;
}

export interface NoiseEvent {
  x: number;
  y: number;
  z: number;
  intensity: number; // Hearing radius in meters
  source: 'walk' | 'sprint' | 'drop' | 'door' | 'puzzle' | 'mechanism';
  timestamp: number;
}

export interface GameSettings {
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  mouseSensitivity: number;
  touchSensitivity: number;
  headBob: boolean;
  quality: QualityLevel;
  mobileButtonScale: number;
  muted: boolean;
  storyMode: boolean;
}

export interface PuzzleState {
  locked_bedroom: boolean;
  electrical_power: boolean;
  generator: boolean;
  security_system: boolean;
  archive_code: boolean;
  water_system: boolean;
  secret_laboratory: boolean;
  main_gate: boolean;
  electricalComponentsInstalled: string[];
  generatorComponentsInstalled: string[];
  carPartsInstalled: string[];
  tunnelStepsCompleted: string[];
}

export interface SaveDataV1 {
  version: 1;
  savedAt: number;
  difficulty: Difficulty;
  act: ActNumber;
  attemptsRemaining: number;
  maxAttempts: number;
  elapsedSeconds: number;
  checkpointId: string;
  playerPosition: Vec3;
  playerYaw: number;
  flashlightBattery: number;
  hasFlashlight: boolean;
  inventoryIds: string[];
  equippedItemId: string | null;
  consumedItemIds: string[];
  droppedItems: Record<string, Vec3>;
  unlockedDoorIds: string[];
  puzzles: PuzzleState;
  readDocumentIds: string[];
  discoveredRooms: string[];
}

export interface CampaignMeta {
  version: 1;
  completedEndings: EndingId[];
  bestTimeSeconds: number | null;
}

export interface DifficultyConfig {
  id: Difficulty;
  label: string;
  subtitle: string;
  maxAttempts: number;
  keeperPatrolSpeed: number;
  keeperChaseSpeed: number;
  keeperVisionRange: number;
  keeperVisionFovDeg: number;
  keeperDetectionSpeed: number;
  keeperHearingMultiplier: number;
  keeperSearchDuration: number;
  keeperHidingCheckChance: number;
  keeperDoorOpenTime: number;
  batteryDrainRate: number;
  staminaDrainRate: number;
}

export interface InteractionPrompt {
  id: string;
  kind: 'item' | 'door' | 'hide' | 'puzzle' | 'escape' | 'checkpoint';
  label: string;
  sublabel?: string;
  actionText: string;
}

export interface CheckpointDef {
  id: string;
  name: string;
  floor: FloorId;
  roomId: string;
  spawnPos: Vec3;
  spawnYaw: number;
  deskPos?: Vec3;
}

export interface DroppedItemInfo {
  itemId: string;
  position: Vec3;
  roomId: string;
  roomName: string;
  floor: FloorId;
}

export interface RunOutcome {
  victory: boolean;
  endingId?: EndingId;
  endingTitle?: string;
  endingSummary?: string;
  elapsedSeconds: number;
  actReached: ActNumber;
  puzzlesSolved: number;
  totalPuzzles: number;
  attemptsUsed: number;
  difficulty: Difficulty;
}
