import { FLOOR_HEIGHT, FLOOR_Y } from '../core/constants';
import type {
  AABB,
  DoorDef,
  FloorId,
  HidingSpotDef,
  NavNode,
  PuzzleStationDef,
  RoomDef,
  StairZone,
  Vec3,
} from '../core/types';

export interface WallSegmentDef {
  id: string;
  floor: FloorId;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  y: number;
  height: number;
  thickness: number;
  material: 'plaster' | 'wood' | 'concrete' | 'brick' | 'iron_fence';
  doorOpening?: {
    doorId: string;
    centerOffset: number;
    width: number;
    height: number;
  };
  openArchway?: {
    centerOffset: number;
    width: number;
    height: number;
  };
}

export interface SlabCutoutDef {
  id: string;
  floor: FloorId;
  kind: 'floor' | 'ceiling';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface WindowDef {
  id: string;
  floor: FloorId;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  orientation: 'ns' | 'ew';
  glowing?: boolean;
  greenhouse?: boolean;
}

export type PropKind =
  | 'table'
  | 'bed'
  | 'bookshelf'
  | 'cabinet'
  | 'sofa'
  | 'chair'
  | 'fireplace'
  | 'bathtub'
  | 'piano'
  | 'stove'
  | 'boiler'
  | 'crib'
  | 'clock'
  | 'crate_stack'
  | 'barrel'
  | 'planter'
  | 'cell_bars'
  | 'garden_bench'
  | 'hedge'
  | 'garage_pillar'
  | 'painting';

export interface PropDef {
  id: string;
  kind: PropKind;
  floor: FloorId;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  yaw?: number;
  solid?: boolean;
  blocksVision?: boolean;
}

export interface MansionBlueprint {
  rooms: RoomDef[];
  doors: DoorDef[];
  walls: WallSegmentDef[];
  slabCutouts: SlabCutoutDef[];
  windows: WindowDef[];
  props: PropDef[];
  colliders: AABB[];
  stairs: StairZone[];
  hidingSpots: HidingSpotDef[];
  puzzleStations: PuzzleStationDef[];
  navNodes: NavNode[];
  sconcePositions: { pos: Vec3; floor: FloorId; color: number; emergency?: boolean }[];
  playerSpawn: { position: Vec3; yaw: number };
  keeperSpawn: Vec3;
}

export const FLOOR_LEVELS = [FLOOR_Y.basement, FLOOR_Y.ground, FLOOR_Y.upper, FLOOR_Y.attic];

export function buildMansionBlueprint(): MansionBlueprint {
  const H = FLOOR_HEIGHT;
  const atticY = H * 2;

  const rooms: RoomDef[] = [
    // LEVEL 1 — GROUND FLOOR (14 rooms)
    { id: 'entrance_hall', name: 'Main Entrance Hall', floor: 'ground', y: 0, minX: -4, maxX: 4, minZ: 2, maxZ: 14, wallColor: 0x3b332c, floorMaterial: 'carpet' },
    { id: 'grand_staircase', name: 'Grand Staircase', floor: 'ground', y: 0, minX: -4, maxX: 4, minZ: -6, maxZ: 2, wallColor: 0x383029, floorMaterial: 'wood' },
    { id: 'living_room', name: 'Living Room', floor: 'ground', y: 0, minX: -16, maxX: -4, minZ: -2, maxZ: 4, wallColor: 0x363a35, floorMaterial: 'wood' },
    { id: 'dining_room', name: 'Dining Room', floor: 'ground', y: 0, minX: -4, maxX: 4, minZ: -14, maxZ: -6, wallColor: 0x422d29, floorMaterial: 'wood' },
    { id: 'main_kitchen', name: 'Main Kitchen', floor: 'ground', y: 0, minX: -16, maxX: -4, minZ: -8, maxZ: -2, wallColor: 0x3d403d, floorMaterial: 'tile' },
    { id: 'pantry', name: 'Pantry', floor: 'ground', y: 0, minX: -16, maxX: -4, minZ: -14, maxZ: -8, wallColor: 0x36322b, floorMaterial: 'stone' },
    { id: 'guest_bedroom', name: 'Guest Bedroom', floor: 'ground', y: 0, minX: -16, maxX: -8, minZ: 4, maxZ: 14, wallColor: 0x3f362e, floorMaterial: 'wood' },
    { id: 'main_bedroom', name: 'Main Bedroom', floor: 'ground', y: 0, minX: -8, maxX: -4, minZ: 4, maxZ: 10, wallColor: 0x3a2f32, floorMaterial: 'carpet' },
    { id: 'ground_bathroom', name: 'Ground Bathroom', floor: 'ground', y: 0, minX: -8, maxX: -4, minZ: 10, maxZ: 14, wallColor: 0x354042, floorMaterial: 'tile' },
    { id: 'study_room', name: 'Study Room', floor: 'ground', y: 0, minX: 4, maxX: 16, minZ: -10, maxZ: -4, wallColor: 0x362b24, floorMaterial: 'wood' },
    { id: 'library', name: 'Library', floor: 'ground', y: 0, minX: 4, maxX: 16, minZ: -4, maxZ: 4, wallColor: 0x312620, floorMaterial: 'wood' },
    { id: 'storage_room', name: 'Storage Room', floor: 'ground', y: 0, minX: 4, maxX: 16, minZ: 4, maxZ: 10, wallColor: 0x34322f, floorMaterial: 'stone' },
    { id: 'conservatory', name: 'Conservatory', floor: 'ground', y: 0, minX: 4, maxX: 16, minZ: 10, maxZ: 14, wallColor: 0x2c3834, floorMaterial: 'tile' },
    { id: 'garage_entrance', name: 'Garage Entrance', floor: 'ground', y: 0, minX: 4, maxX: 16, minZ: -14, maxZ: -10, wallColor: 0x35373a, floorMaterial: 'concrete' },

    // LEVEL 2 — UPPER FLOOR (10 rooms)
    { id: 'upper_hallway', name: 'Upper Hallway', floor: 'upper', y: H, minX: -4, maxX: 4, minZ: -14, maxZ: 12, wallColor: 0x39312b, floorMaterial: 'carpet' },
    { id: 'childrens_bedroom', name: "Children's Bedroom", floor: 'upper', y: H, minX: -10, maxX: -4, minZ: 4, maxZ: 12, wallColor: 0x383a44, floorMaterial: 'wood' },
    { id: 'master_bedroom', name: 'Master Bedroom', floor: 'upper', y: H, minX: 4, maxX: 16, minZ: -12, maxZ: -4, wallColor: 0x3f2b2e, floorMaterial: 'carpet' },
    { id: 'dressing_room', name: 'Dressing Room', floor: 'upper', y: H, minX: 4, maxX: 16, minZ: -4, maxZ: 2, wallColor: 0x3d3531, floorMaterial: 'wood' },
    { id: 'upper_bathroom', name: 'Upper Bathroom', floor: 'upper', y: H, minX: -10, maxX: -4, minZ: -4, maxZ: 4, wallColor: 0x333f42, floorMaterial: 'tile' },
    { id: 'music_room', name: 'Music Room', floor: 'upper', y: H, minX: -16, maxX: -4, minZ: -12, maxZ: -4, wallColor: 0x3a2e28, floorMaterial: 'wood' },
    { id: 'abandoned_nursery', name: 'Abandoned Nursery', floor: 'upper', y: H, minX: -16, maxX: -10, minZ: 2, maxZ: 12, wallColor: 0x393733, floorMaterial: 'wood' },
    { id: 'locked_archive', name: 'Locked Archive', floor: 'upper', y: H, minX: 4, maxX: 16, minZ: 2, maxZ: 12, wallColor: 0x2c2b28, floorMaterial: 'stone' },
    { id: 'balcony', name: 'Upper Balcony', floor: 'upper', y: H, minX: -4, maxX: 4, minZ: 12, maxZ: 15.5, wallColor: 0x2c3038, floorMaterial: 'stone' },
    { id: 'hidden_passage', name: 'Hidden Passage', floor: 'upper', y: H, minX: -16, maxX: -10, minZ: -4, maxZ: 2, wallColor: 0x292522, floorMaterial: 'wood' },

    // LEVEL 3 — BASEMENT (8 rooms)
    { id: 'main_basement', name: 'Main Basement', floor: 'basement', y: -H, minX: -4, maxX: 4, minZ: -12, maxZ: 12, wallColor: 0x2a2c2f, floorMaterial: 'concrete' },
    { id: 'generator_room', name: 'Generator Room', floor: 'basement', y: -H, minX: -16, maxX: -4, minZ: -4, maxZ: 4, wallColor: 0x2e2c28, floorMaterial: 'concrete' },
    { id: 'workshop', name: 'Basement Workshop', floor: 'basement', y: -H, minX: -16, maxX: -4, minZ: -12, maxZ: -4, wallColor: 0x332f2a, floorMaterial: 'concrete' },
    { id: 'prison_cells', name: 'Prison Cells', floor: 'basement', y: -H, minX: -16, maxX: -4, minZ: 4, maxZ: 12, wallColor: 0x26282a, floorMaterial: 'stone' },
    { id: 'storage_tunnels', name: 'Underground Tunnel', floor: 'basement', y: -H, minX: -24, maxX: -16, minZ: -12, maxZ: -4, wallColor: 0x222424, floorMaterial: 'stone' },
    { id: 'mechanical_room', name: 'Mechanical Room', floor: 'basement', y: -H, minX: 4, maxX: 16, minZ: -12, maxZ: -4, wallColor: 0x2c2b29, floorMaterial: 'concrete' },
    { id: 'water_pump_room', name: 'Water Pump Room', floor: 'basement', y: -H, minX: 4, maxX: 16, minZ: -4, maxZ: 4, wallColor: 0x253033, floorMaterial: 'concrete' },
    { id: 'secret_laboratory', name: 'Secret Underground Laboratory', floor: 'basement', y: -H, minX: 4, maxX: 12.4, minZ: 4, maxZ: 12, wallColor: 0x2c3435, floorMaterial: 'tile' },

    // LEVEL 4 — ATTIC (5 rooms)
    { id: 'main_attic', name: 'Main Attic', floor: 'attic', y: atticY, minX: -4, maxX: 4, minZ: -13, maxZ: 8, wallColor: 0x332a22, floorMaterial: 'wood' },
    { id: 'attic_storage', name: 'Attic Storage', floor: 'attic', y: atticY, minX: -14, maxX: -4, minZ: -8, maxZ: 2, wallColor: 0x302821, floorMaterial: 'wood' },
    { id: 'hidden_attic_room', name: 'Hidden Attic Room', floor: 'attic', y: atticY, minX: 4, maxX: 14, minZ: 2, maxZ: 8, wallColor: 0x2b2420, floorMaterial: 'wood' },
    { id: 'secret_observation_room', name: 'Secret Observation Room', floor: 'attic', y: atticY, minX: 4, maxX: 14, minZ: -8, maxZ: 2, wallColor: 0x2a2724, floorMaterial: 'wood' },
    { id: 'rooftop_access', name: 'Rooftop Access', floor: 'attic', y: atticY, minX: -14, maxX: -4, minZ: 2, maxZ: 8, wallColor: 0x2c2d31, floorMaterial: 'stone' },

    // OUTDOOR ENVIRONMENT (4 zones)
    { id: 'courtyard', name: 'Mansion Courtyard', floor: 'outdoor', y: 0, minX: -16, maxX: 16, minZ: 14, maxZ: 24, wallColor: 0x22262c, floorMaterial: 'stone' },
    { id: 'garage_exterior', name: 'Estate Garage', floor: 'outdoor', y: 0, minX: 16, maxX: 28, minZ: -14, maxZ: -2, wallColor: 0x292b2e, floorMaterial: 'concrete' },
    { id: 'garden', name: 'Overgrown Garden & Well', floor: 'outdoor', y: 0, minX: -28, maxX: -16, minZ: 4, maxZ: 24, wallColor: 0x1c2520, floorMaterial: 'grass' },
    { id: 'forest_pathway', name: 'Forest Pathway & Main Gate', floor: 'outdoor', y: 0, minX: -12, maxX: 12, minZ: 24, maxZ: 33, wallColor: 0x18201d, floorMaterial: 'stone' },
  ];

  const doors: DoorDef[] = [
    // Ground Floor Doors
    { id: 'door_guest_bedroom', name: 'Guest Bedroom Door', floor: 'ground', x: -8, y: 0, z: 7.0, width: 2.0, height: 2.8, orientation: 'ew', locked: true, requiredKeyId: 'guest_room_key', isOpen: false, swingDir: -1 },
    { id: 'door_main_bedroom', name: 'Main Bedroom Door', floor: 'ground', x: -4, y: 0, z: 7.0, width: 2.0, height: 2.8, orientation: 'ew', locked: false, isOpen: false },
    { id: 'door_ground_bath', name: 'Bathroom Door', floor: 'ground', x: -6, y: 0, z: 10.0, width: 1.8, height: 2.7, orientation: 'ns', locked: false, isOpen: false },
    { id: 'door_living_room', name: 'Living Room Door', floor: 'ground', x: -4, y: 0, z: 1.0, width: 2.2, height: 2.8, orientation: 'ew', locked: false, isOpen: false },
    { id: 'door_kitchen', name: 'Kitchen Door', floor: 'ground', x: -10, y: 0, z: -2.0, width: 2.0, height: 2.8, orientation: 'ns', locked: false, isOpen: false },
    { id: 'door_pantry', name: 'Pantry Door', floor: 'ground', x: -10, y: 0, z: -8.0, width: 1.9, height: 2.7, orientation: 'ns', locked: false, isOpen: false },
    { id: 'door_library', name: 'Library Door', floor: 'ground', x: 4, y: 0, z: 0.5, width: 2.2, height: 2.8, orientation: 'ew', locked: false, isOpen: false },
    { id: 'door_study', name: 'Study Door', floor: 'ground', x: 10, y: 0, z: -4.0, width: 2.0, height: 2.8, orientation: 'ns', locked: false, isOpen: false },
    { id: 'door_garage_entrance', name: 'Garage Annex Door', floor: 'ground', x: 10, y: 0, z: -10.0, width: 2.0, height: 2.8, orientation: 'ns', locked: true, requiredKeyId: 'garage_key', isOpen: false },
    { id: 'door_garage_exterior', name: 'Garage Exterior Door', floor: 'ground', x: 16, y: 0, z: -12.0, width: 2.4, height: 2.9, orientation: 'ew', locked: false, isOpen: false, isGarage: true },
    { id: 'door_storage', name: 'Storage Room Door', floor: 'ground', x: 4, y: 0, z: 7.0, width: 2.0, height: 2.8, orientation: 'ew', locked: false, isOpen: false },
    { id: 'door_basement', name: 'Basement Cellar Door', floor: 'ground', x: 12.2, y: 0, z: 8.6, width: 2.0, height: 2.8, orientation: 'ew', locked: true, requiredKeyId: 'basement_key', isOpen: false },
    { id: 'door_conservatory', name: 'Conservatory Door', floor: 'ground', x: 6.8, y: 0, z: 10.0, width: 2.2, height: 2.8, orientation: 'ns', locked: false, isOpen: false },
    { id: 'door_main_entrance', name: 'Grand Front Doors', floor: 'ground', x: 0, y: 0, z: 14.0, width: 2.8, height: 3.1, orientation: 'ns', locked: true, requiredPuzzleId: 'security_system', isOpen: false },

    // Upper Floor Doors
    { id: 'door_master_bedroom', name: 'Master Bedroom Door', floor: 'upper', x: 4, y: H, z: -8.0, width: 2.0, height: 2.8, orientation: 'ew', locked: false, isOpen: false },
    { id: 'door_dressing_room', name: 'Dressing Room Door', floor: 'upper', x: 10, y: H, z: -4.0, width: 1.9, height: 2.7, orientation: 'ns', locked: false, isOpen: false },
    { id: 'door_locked_archive', name: 'Locked Archive Vault Door', floor: 'upper', x: 4, y: H, z: 7.0, width: 2.0, height: 2.8, orientation: 'ew', locked: true, requiredPuzzleId: 'archive_code', isOpen: false },
    { id: 'door_music_room', name: 'Music Room Door', floor: 'upper', x: -4, y: H, z: -8.0, width: 2.0, height: 2.8, orientation: 'ew', locked: false, isOpen: false },
    { id: 'door_upper_bath', name: 'Upper Bathroom Door', floor: 'upper', x: -4, y: H, z: 0.0, width: 1.9, height: 2.7, orientation: 'ew', locked: false, isOpen: false },
    { id: 'door_childrens', name: "Children's Room Door", floor: 'upper', x: -4, y: H, z: 8.0, width: 2.0, height: 2.8, orientation: 'ew', locked: false, isOpen: false },
    { id: 'door_nursery', name: 'Nursery Door', floor: 'upper', x: -10, y: H, z: 7.0, width: 1.9, height: 2.7, orientation: 'ew', locked: false, isOpen: false },
    { id: 'door_balcony', name: 'Balcony French Doors', floor: 'upper', x: 0, y: H, z: 12.0, width: 2.4, height: 2.9, orientation: 'ns', locked: false, isOpen: false },
    { id: 'door_secret_passage_n', name: 'Concealed Music Room Panel', floor: 'upper', x: -13.0, y: H, z: -4.0, width: 2.0, height: 2.7, orientation: 'ns', locked: false, isOpen: false, isSecret: true },
    { id: 'door_secret_passage_s', name: 'Concealed Nursery Panel', floor: 'upper', x: -13.0, y: H, z: 2.0, width: 2.0, height: 2.7, orientation: 'ns', locked: false, isOpen: false, isSecret: true },

    // Basement Doors
    { id: 'door_generator', name: 'Generator Room Door', floor: 'basement', x: -4, y: -H, z: 0.0, width: 2.2, height: 2.8, orientation: 'ew', locked: false, isOpen: false },
    { id: 'door_workshop', name: 'Workshop Door', floor: 'basement', x: -4, y: -H, z: -8.0, width: 2.0, height: 2.8, orientation: 'ew', locked: false, isOpen: false },
    { id: 'door_prison', name: 'Cellblock Iron Door', floor: 'basement', x: -4, y: -H, z: 8.0, width: 2.0, height: 2.8, orientation: 'ew', locked: false, isOpen: false },
    { id: 'door_mechanical', name: 'Mechanical Room Door', floor: 'basement', x: 4, y: -H, z: -8.0, width: 2.0, height: 2.8, orientation: 'ew', locked: false, isOpen: false },
    { id: 'door_water_pump', name: 'Water Pump Room Door', floor: 'basement', x: 4, y: -H, z: 0.0, width: 2.2, height: 2.8, orientation: 'ew', locked: false, isOpen: false },
    { id: 'door_secret_lab', name: 'Secret Lab Bulkhead', floor: 'basement', x: 4, y: -H, z: 8.0, width: 2.2, height: 2.8, orientation: 'ew', locked: true, requiredPuzzleId: 'water_system', isOpen: false },
    { id: 'door_tunnel_entry', name: 'Underground Tunnel Hatch', floor: 'basement', x: -16, y: -H, z: -8.0, width: 2.2, height: 2.7, orientation: 'ew', locked: false, isOpen: false },

    // Attic Doors (Tool-locked secret & boarded barriers)
    { id: 'door_attic_storage', name: 'Boarded Attic Storage Door', floor: 'attic', x: -4, y: atticY, z: -3.0, width: 2.0, height: 2.6, orientation: 'ew', locked: true, requiredKeyId: 'hammer', isOpen: false, barrierType: 'boards' },
    { id: 'door_rooftop', name: 'Rooftop Access Hatch', floor: 'attic', x: -4, y: atticY, z: 5.0, width: 2.0, height: 2.6, orientation: 'ew', locked: false, isOpen: false },
    { id: 'door_observation', name: 'Observation Room Door', floor: 'attic', x: 4, y: atticY, z: -3.0, width: 2.0, height: 2.6, orientation: 'ew', locked: false, isOpen: false },
    { id: 'door_hidden_attic', name: 'Bolted Secret Attic Panel', floor: 'attic', x: 4, y: atticY, z: 5.0, width: 2.0, height: 2.6, orientation: 'ew', locked: true, requiredKeyId: 'screwdriver', isOpen: false, isSecret: true, barrierType: 'bolted_panel' },
  ];

  const walls: WallSegmentDef[] = [];
  let wallCounter = 0;

  const addWall = (
    floor: FloorId,
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    y: number,
    material: WallSegmentDef['material'] = 'plaster',
    opts?: {
      doorId?: string;
      doorCenter?: number;
      doorWidth?: number;
      doorHeight?: number;
      archCenter?: number;
      archWidth?: number;
      height?: number;
      thickness?: number;
    }
  ) => {
    const segLen = Math.hypot(x2 - x1, z2 - z1);
    const id = `wall_${floor}_${++wallCounter}`;
    walls.push({
      id,
      floor,
      x1,
      z1,
      x2,
      z2,
      y,
      height: opts?.height ?? H,
      thickness: opts?.thickness ?? 0.34,
      material,
      doorOpening: opts?.doorId
        ? {
            doorId: opts.doorId,
            centerOffset: opts.doorCenter ?? segLen * 0.5,
            width: opts.doorWidth ?? 2.0,
            height: opts.doorHeight ?? 2.8,
          }
        : undefined,
      openArchway:
        opts?.archCenter !== undefined
          ? {
              centerOffset: opts.archCenter,
              width: opts.archWidth ?? 2.8,
              height: 3.1,
            }
          : undefined,
    });
  };

  // =========================================================================
  // LEVEL 1 — GROUND FLOOR WALLS (y = 0)
  // =========================================================================
  addWall('ground', -16, -14, 16, -14, 0, 'brick'); // North exterior
  addWall('ground', -16, -14, -16, 14, 0, 'brick'); // West exterior
  addWall('ground', -16, 14, -4, 14, 0, 'brick'); // South-west exterior
  addWall('ground', -4, 14, 4, 14, 0, 'brick', {
    doorId: 'door_main_entrance',
    doorCenter: 4.0,
    doorWidth: 2.8,
    doorHeight: 3.1,
  });
  addWall('ground', 4, 14, 16, 14, 0, 'brick'); // South-east exterior (Conservatory glass window inset)
  addWall('ground', 16, -14, 16, -10, 0, 'brick', {
    doorId: 'door_garage_exterior',
    doorCenter: 2.0,
    doorWidth: 2.4,
    doorHeight: 2.9,
  });
  addWall('ground', 16, -10, 16, 14, 0, 'brick'); // East exterior

  // West Corridor Wall (x = -4)
  addWall('ground', -4, -14, -4, -6, 0, 'plaster', { archCenter: 4.0, archWidth: 2.4 }); // Dining <-> Pantry
  addWall('ground', -4, -6, -4, 4, 0, 'plaster', { doorId: 'door_living_room', doorCenter: 7.0, doorWidth: 2.2 });
  addWall('ground', -4, 4, -4, 14, 0, 'plaster', { doorId: 'door_main_bedroom', doorCenter: 3.0, doorWidth: 2.0 });

  // East Corridor Wall (x = 4)
  addWall('ground', 4, -14, 4, -6, 0, 'plaster');
  addWall('ground', 4, -6, 4, 4, 0, 'plaster', { doorId: 'door_library', doorCenter: 6.5, doorWidth: 2.2 });
  addWall('ground', 4, 4, 4, 14, 0, 'plaster', { doorId: 'door_storage', doorCenter: 3.0, doorWidth: 2.0 });

  // West-side room partitions
  addWall('ground', -16, -8, -4, -8, 0, 'plaster', { doorId: 'door_pantry', doorCenter: 6.0, doorWidth: 1.9 });
  addWall('ground', -16, -2, -4, -2, 0, 'plaster', { doorId: 'door_kitchen', doorCenter: 6.0, doorWidth: 2.0 });
  addWall('ground', -16, 4, -4, 4, 0, 'plaster');
  addWall('ground', -8, 4, -8, 14, 0, 'plaster', { doorId: 'door_guest_bedroom', doorCenter: 3.0, doorWidth: 2.0 });
  addWall('ground', -8, 10, -4, 10, 0, 'plaster', { doorId: 'door_ground_bath', doorCenter: 2.0, doorWidth: 1.8 });

  // East-side room partitions
  addWall('ground', 4, -10, 16, -10, 0, 'plaster', { doorId: 'door_garage_entrance', doorCenter: 6.0, doorWidth: 2.0 });
  addWall('ground', 4, -4, 16, -4, 0, 'plaster', { doorId: 'door_study', doorCenter: 6.0, doorWidth: 2.0 });
  addWall('ground', 4, 4, 16, 4, 0, 'plaster');
  addWall('ground', 4, 10, 16, 10, 0, 'plaster', { doorId: 'door_conservatory', doorCenter: 2.8, doorWidth: 2.2 });
  // Basement stairwell cellar bulkhead partition inside east Storage Room (x = 12.2, door at z = 8.6)
  addWall('ground', 12.2, 4, 12.2, 10, 0, 'concrete', { doorId: 'door_basement', doorCenter: 4.6, doorWidth: 2.0 });

  // =========================================================================
  // LEVEL 2 — UPPER FLOOR WALLS (y = 4.2)
  // =========================================================================
  addWall('upper', -16, -14, 16, -14, H, 'brick');
  addWall('upper', -16, -14, -16, 12, H, 'brick');
  addWall('upper', 16, -14, 16, 12, H, 'brick');
  addWall('upper', -16, 12, -4, 12, H, 'brick');
  addWall('upper', -4, 12, 4, 12, H, 'brick', { doorId: 'door_balcony', doorCenter: 4.0, doorWidth: 2.4, doorHeight: 2.9 });
  addWall('upper', 4, 12, 16, 12, H, 'brick');
  // Balcony waist-high stone balustrades
  addWall('upper', -4, 15.5, 4, 15.5, H, 'brick', { height: 1.25 });
  addWall('upper', -4, 12, -4, 15.5, H, 'brick', { height: 1.25 });
  addWall('upper', 4, 12, 4, 15.5, H, 'brick', { height: 1.25 });

  // Upper Hallway walls (x = -4 and x = 4)
  addWall('upper', -4, -14, -4, -12, H, 'plaster');
  addWall('upper', -4, -12, -4, -4, H, 'plaster', { doorId: 'door_music_room', doorCenter: 4.0, doorWidth: 2.0 });
  addWall('upper', -4, -4, -4, 4, H, 'plaster', { doorId: 'door_upper_bath', doorCenter: 4.0, doorWidth: 1.9 });
  addWall('upper', -4, 4, -4, 12, H, 'plaster', { doorId: 'door_childrens', doorCenter: 4.0, doorWidth: 2.0 });

  addWall('upper', 4, -14, 4, -12, H, 'plaster');
  addWall('upper', 4, -12, 4, -4, H, 'plaster', { doorId: 'door_master_bedroom', doorCenter: 4.0, doorWidth: 2.0 });
  addWall('upper', 4, -4, 4, 2, H, 'plaster', { archCenter: 3.0, archWidth: 2.2 });
  addWall('upper', 4, 2, 4, 12, H, 'plaster', { doorId: 'door_locked_archive', doorCenter: 5.0, doorWidth: 2.0 });

  // Upper west room partitions (Concealed Secret Passage linking Music Room <-> Hidden Passage <-> Nursery)
  addWall('upper', -16, -4, -10, -4, H, 'wood', { doorId: 'door_secret_passage_n', doorCenter: 3.0, doorWidth: 2.0 });
  addWall('upper', -10, -4, -4, -4, H, 'plaster');
  addWall('upper', -16, 2, -10, 2, H, 'wood', { doorId: 'door_secret_passage_s', doorCenter: 3.0, doorWidth: 2.0 });
  addWall('upper', -10, 4, -4, 4, H, 'plaster');
  addWall('upper', -10, -4, -10, 4, H, 'plaster');
  addWall('upper', -10, 4, -10, 12, H, 'plaster', { doorId: 'door_nursery', doorCenter: 3.0, doorWidth: 1.9 });

  // Upper east room partitions
  addWall('upper', 4, -4, 16, -4, H, 'plaster', { doorId: 'door_dressing_room', doorCenter: 6.0, doorWidth: 1.9 });
  addWall('upper', 4, 2, 16, 2, H, 'plaster');

  // =========================================================================
  // LEVEL 3 — BASEMENT WALLS (y = -4.2)
  // =========================================================================
  addWall('basement', -16, -12, 16, -12, -H, 'concrete');
  addWall('basement', -16, 12, 16, 12, -H, 'concrete');
  addWall('basement', 16, -12, 16, 12, -H, 'concrete');
  addWall('basement', -16, -12, -16, -4, -H, 'concrete', { doorId: 'door_tunnel_entry', doorCenter: 4.0, doorWidth: 2.2 });
  addWall('basement', -16, -4, -16, 12, -H, 'concrete');

  // Underground Storage Tunnel outer walls extending west (x = -24..-16)
  addWall('basement', -24, -12, -16, -12, -H, 'concrete');
  addWall('basement', -24, -4, -16, -4, -H, 'concrete');
  addWall('basement', -24, -12, -24, -4, -H, 'concrete');

  // Basement Spine Corridor (x = -4 and x = 4)
  addWall('basement', -4, -12, -4, -4, -H, 'concrete', { doorId: 'door_workshop', doorCenter: 4.0, doorWidth: 2.0 });
  addWall('basement', -4, -4, -4, 4, -H, 'concrete', { doorId: 'door_generator', doorCenter: 4.0, doorWidth: 2.2 });
  addWall('basement', -4, 4, -4, 12, -H, 'concrete', { doorId: 'door_prison', doorCenter: 4.0, doorWidth: 2.0 });

  addWall('basement', 4, -12, 4, -4, -H, 'concrete', { doorId: 'door_mechanical', doorCenter: 4.0, doorWidth: 2.0 });
  addWall('basement', 4, -4, 4, 4, -H, 'concrete', { doorId: 'door_water_pump', doorCenter: 4.0, doorWidth: 2.2 });
  addWall('basement', 4, 4, 4, 12, -H, 'concrete', { doorId: 'door_secret_lab', doorCenter: 4.0, doorWidth: 2.2 });

  // Basement side room dividers
  addWall('basement', -16, -4, -4, -4, -H, 'concrete');
  addWall('basement', -16, 4, -4, 4, -H, 'concrete');
  addWall('basement', 4, -4, 16, -4, -H, 'concrete');
  // South Water Pump / Secret Lab wall stops at x = 12.4 so the Basement Stairwell shaft (x = 12.4..16) descends cleanly into Water Pump Room!
  addWall('basement', 4, 4, 12.4, 4, -H, 'concrete');
  // Concrete stairwell shaft separation wall keeping Secret Laboratory sealed from the Basement Stairwell
  addWall('basement', 12.4, 4, 12.4, 12, -H, 'concrete');

  // =========================================================================
  // LEVEL 4 — ATTIC WALLS (y = 8.4)
  // =========================================================================
  // Main Attic north stairhead enclosure (x = -4..4, z = -13..-8) so Attic stairs rise unobstructed
  addWall('attic', -4, -13, 4, -13, atticY, 'wood');
  addWall('attic', -4, -13, -4, -8, atticY, 'wood');
  addWall('attic', 4, -13, 4, -8, atticY, 'wood');
  // Wing perimeter walls
  addWall('attic', -14, -8, -4, -8, atticY, 'wood');
  addWall('attic', 4, -8, 14, -8, atticY, 'wood');
  addWall('attic', -14, 8, 14, 8, atticY, 'wood');
  addWall('attic', -14, -8, -14, 8, atticY, 'wood');
  addWall('attic', 14, -8, 14, 8, atticY, 'wood');

  // Attic corridor walls with doors
  addWall('attic', -4, -8, -4, 2, atticY, 'wood', { doorId: 'door_attic_storage', doorCenter: 5.0, doorWidth: 2.0 });
  addWall('attic', -4, 2, -4, 8, atticY, 'wood', { doorId: 'door_rooftop', doorCenter: 3.0, doorWidth: 2.0 });
  addWall('attic', 4, -8, 4, 2, atticY, 'wood', { doorId: 'door_observation', doorCenter: 5.0, doorWidth: 2.0 });
  addWall('attic', 4, 2, 4, 8, atticY, 'wood', { doorId: 'door_hidden_attic', doorCenter: 3.0, doorWidth: 2.0 });

  addWall('attic', -14, 2, -4, 2, atticY, 'wood');
  addWall('attic', 4, 2, 14, 2, atticY, 'wood');

  // =========================================================================
  // OUTDOOR PERIMETER WROUGHT-IRON ESTATE FENCE (Terrain extends far beyond)
  // =========================================================================
  addWall('outdoor', -28, 32, -3.2, 32, 0, 'iron_fence', { height: 3.1, thickness: 0.28 });
  addWall('outdoor', 3.2, 32, 28, 32, 0, 'iron_fence', { height: 3.1, thickness: 0.28 });
  addWall('outdoor', -28, -16, -28, 32, 0, 'iron_fence', { height: 3.1, thickness: 0.28 });
  addWall('outdoor', 28, -16, 28, 32, 0, 'iron_fence', { height: 3.1, thickness: 0.28 });
  addWall('outdoor', -28, -16, 28, -16, 0, 'iron_fence', { height: 3.1, thickness: 0.28 });

  // =========================================================================
  // WALKABLE STAIRCASES CONNECTING ALL 4 LEVELS (100% UNOBSTRUCTED)
  // =========================================================================
  const stairs: StairZone[] = [
    // Grand Staircase: Ground (z=0.6, y=0) -> Upper (z=-5.4, y=4.2)
    {
      id: 'stair_grand',
      minX: -2.0,
      maxX: 2.0,
      minZ: -5.6,
      maxZ: 0.8,
      axis: 'z',
      startCoord: 0.6,
      endCoord: -5.4,
      startY: 0,
      endY: H,
    },
    // Basement Stairwell: Ground Storage east cellar bay (z=8.0, y=0) -> Basement Water Pump Room (z=2.6, y=-4.2)
    {
      id: 'stair_basement',
      minX: 12.7,
      maxX: 15.4,
      minZ: 2.4,
      maxZ: 8.1,
      axis: 'z',
      startCoord: 8.0,
      endCoord: 2.6,
      startY: 0,
      endY: -H,
    },
    // Attic Stairs: Upper Hallway north center (z=-12.6, y=4.2) -> Main Attic (z=-7.2, y=8.4)
    {
      id: 'stair_attic',
      minX: -1.15,
      maxX: 1.15,
      minZ: -12.7,
      maxZ: -7.1,
      axis: 'z',
      startCoord: -12.6,
      endCoord: -7.2,
      startY: H,
      endY: atticY,
    },
  ];

  // =========================================================================
  // FLOOR & CEILING STAIRWELL CUTOUTS (Zero slab clipping on any staircase)
  // =========================================================================
  const slabCutouts: SlabCutoutDef[] = [
    // Grand staircase shaft opening in Upper Hallway floor & Ground ceiling
    { id: 'cut_grand_floor', floor: 'upper', kind: 'floor', minX: -2.1, maxX: 2.1, minZ: -5.5, maxZ: 0.85 },
    { id: 'cut_grand_ceil', floor: 'ground', kind: 'ceiling', minX: -2.1, maxX: 2.1, minZ: -5.5, maxZ: 0.85 },
    // Basement stairwell opening in Storage Room floor & Water Pump ceiling
    { id: 'cut_base_floor', floor: 'ground', kind: 'floor', minX: 12.5, maxX: 15.65, minZ: 4.0, maxZ: 8.15 },
    { id: 'cut_base_ceil', floor: 'basement', kind: 'ceiling', minX: 12.5, maxX: 15.65, minZ: 4.0, maxZ: 8.15 },
    // Attic stairwell opening in Upper Hallway ceiling & Main Attic floor
    { id: 'cut_attic_ceil', floor: 'upper', kind: 'ceiling', minX: -1.25, maxX: 1.25, minZ: -12.75, maxZ: -7.05 },
    { id: 'cut_attic_floor', floor: 'attic', kind: 'floor', minX: -1.25, maxX: 1.25, minZ: -12.75, maxZ: -7.05 },
  ];

  // =========================================================================
  // ARCHITECTURAL WINDOWS (Visible from BOTH interior rooms & exterior facade)
  // =========================================================================
  const windows: WindowDef[] = [
    // Ground floor south facade (Guest Bedroom, Main Bath, Conservatory)
    { id: 'win_g_guest_s', floor: 'ground', x: -12.0, y: 2.1, z: 14.0, width: 2.2, height: 2.3, orientation: 'ns', glowing: true },
    { id: 'win_g_bath_s', floor: 'ground', x: -6.0, y: 2.2, z: 14.0, width: 1.5, height: 1.8, orientation: 'ns', glowing: false },
    { id: 'win_g_cons_s1', floor: 'ground', x: 7.5, y: 2.0, z: 14.0, width: 2.8, height: 2.6, orientation: 'ns', glowing: true, greenhouse: true },
    { id: 'win_g_cons_s2', floor: 'ground', x: 12.5, y: 2.0, z: 14.0, width: 2.8, height: 2.6, orientation: 'ns', glowing: false, greenhouse: true },
    // Ground floor west exterior (Guest Bedroom, Living Room, Kitchen)
    { id: 'win_g_guest_w', floor: 'ground', x: -16.0, y: 2.1, z: 11.2, width: 2.0, height: 2.2, orientation: 'ew', glowing: false },
    { id: 'win_g_living_w', floor: 'ground', x: -16.0, y: 2.1, z: 1.0, width: 2.4, height: 2.3, orientation: 'ew', glowing: true },
    { id: 'win_g_kitchen_w', floor: 'ground', x: -16.0, y: 2.2, z: -5.0, width: 1.8, height: 1.8, orientation: 'ew', glowing: false },
    // Ground floor east exterior (Conservatory, Library, Study)
    { id: 'win_g_cons_e', floor: 'ground', x: 16.0, y: 2.0, z: 12.0, width: 2.4, height: 2.6, orientation: 'ew', glowing: true, greenhouse: true },
    { id: 'win_g_lib_e', floor: 'ground', x: 16.0, y: 2.2, z: 0.0, width: 2.2, height: 2.2, orientation: 'ew', glowing: true },
    { id: 'win_g_study_e', floor: 'ground', x: 16.0, y: 2.2, z: -7.0, width: 2.0, height: 2.1, orientation: 'ew', glowing: false },
    // Ground floor north exterior (Dining Room)
    { id: 'win_g_dining_n', floor: 'ground', x: 0.0, y: 2.1, z: -14.0, width: 2.6, height: 2.3, orientation: 'ns', glowing: false },

    // Upper floor south facade (Nursery, Children's, Locked Archive)
    { id: 'win_u_nursery_s', floor: 'upper', x: -13.0, y: H + 2.1, z: 12.0, width: 2.0, height: 2.2, orientation: 'ns', glowing: false },
    { id: 'win_u_child_s', floor: 'upper', x: -7.0, y: H + 2.1, z: 12.0, width: 2.0, height: 2.2, orientation: 'ns', glowing: true },
    { id: 'win_u_arch_s1', floor: 'upper', x: 7.5, y: H + 2.1, z: 12.0, width: 2.0, height: 2.2, orientation: 'ns', glowing: false },
    { id: 'win_u_arch_s2', floor: 'upper', x: 12.5, y: H + 2.1, z: 12.0, width: 2.0, height: 2.2, orientation: 'ns', glowing: true },
    // Upper floor west & east
    { id: 'win_u_music_w', floor: 'upper', x: -16.0, y: H + 2.1, z: -8.0, width: 2.4, height: 2.3, orientation: 'ew', glowing: true },
    { id: 'win_u_master_e', floor: 'upper', x: 16.0, y: H + 2.1, z: -8.0, width: 2.4, height: 2.3, orientation: 'ew', glowing: true },
    { id: 'win_u_dress_e', floor: 'upper', x: 16.0, y: H + 2.1, z: -1.0, width: 1.8, height: 2.0, orientation: 'ew', glowing: false },

    // Attic dormer & observation windows
    { id: 'win_a_main_s', floor: 'attic', x: 0.0, y: atticY + 1.9, z: 8.0, width: 2.0, height: 1.7, orientation: 'ns', glowing: true },
    { id: 'win_a_obs_e', floor: 'attic', x: 14.0, y: atticY + 1.9, z: -3.0, width: 1.8, height: 1.6, orientation: 'ew', glowing: false },
    { id: 'win_a_roof_w', floor: 'attic', x: -14.0, y: atticY + 1.9, z: 5.0, width: 1.8, height: 1.6, orientation: 'ew', glowing: false },
  ];

  // =========================================================================
  // FUNCTIONAL HIDING SPOTS (Wardrobes, Closets, Under Beds, Cabinets, Secret Alcove)
  // =========================================================================
  const hidingSpots: HidingSpotDef[] = [
    {
      id: 'hide_guest_wardrobe',
      name: 'Oak Wardrobe',
      type: 'wardrobe',
      floor: 'ground',
      position: { x: -15.1, y: 0, z: 7.4 },
      exitPosition: { x: -13.4, y: 0, z: 7.4 },
      lookYaw: -Math.PI / 2,
    },
    {
      id: 'hide_main_bed',
      name: 'Under Four-Poster Bed',
      type: 'under_bed',
      floor: 'ground',
      position: { x: -6.2, y: 0, z: 5.5 },
      exitPosition: { x: -6.2, y: 0, z: 7.3 },
      lookYaw: Math.PI,
    },
    {
      id: 'hide_library_closet',
      name: 'Library Storage Closet',
      type: 'closet',
      floor: 'ground',
      position: { x: 14.9, y: 0, z: -1.4 },
      exitPosition: { x: 13.1, y: 0, z: -1.4 },
      lookYaw: Math.PI / 2,
    },
    {
      id: 'hide_master_bed',
      name: 'Under Master Bed',
      type: 'under_bed',
      floor: 'upper',
      position: { x: 13.4, y: H, z: -9.6 },
      exitPosition: { x: 11.2, y: H, z: -9.6 },
      lookYaw: Math.PI / 2,
    },
    {
      id: 'hide_dressing_wardrobe',
      name: 'Dressing Room Wardrobe',
      type: 'wardrobe',
      floor: 'upper',
      position: { x: 14.9, y: H, z: 0.4 },
      exitPosition: { x: 13.1, y: H, z: 0.4 },
      lookYaw: Math.PI / 2,
    },
    {
      id: 'hide_secret_passage',
      name: 'Hidden Passage Alcove',
      type: 'secret_alcove',
      floor: 'upper',
      position: { x: -15.0, y: H, z: -0.8 },
      exitPosition: { x: -13.3, y: H, z: -0.8 },
      lookYaw: -Math.PI / 2,
    },
    {
      id: 'hide_basement_cabinet',
      name: 'Steel Locker Cabinet',
      type: 'cabinet',
      floor: 'basement',
      position: { x: -14.9, y: -H, z: 1.8 },
      exitPosition: { x: -13.1, y: -H, z: 1.8 },
      lookYaw: -Math.PI / 2,
    },
    {
      id: 'hide_attic_wardrobe',
      name: 'Dusty Attic Wardrobe',
      type: 'wardrobe',
      floor: 'attic',
      position: { x: -12.9, y: atticY, z: -2.2 },
      exitPosition: { x: -11.1, y: atticY, z: -2.2 },
      lookYaw: -Math.PI / 2,
    },
  ];

  // =========================================================================
  // UNIFIED SOLID FURNITURE & ENVIRONMENTAL PROPS (Visuals + Exact Colliders)
  // =========================================================================
  const props: PropDef[] = [
    // --- GROUND FLOOR ---
    // Guest Bedroom (bed where player woke, bedside table with lamp/flashlight/note, vanity with key)
    { id: 'prop_guest_table', kind: 'table', floor: 'ground', x: -12.0, y: 0, z: 5.9, width: 2.2, height: 0.78, depth: 1.0, solid: true },
    { id: 'prop_guest_vanity', kind: 'table', floor: 'ground', x: -14.8, y: 0, z: 9.8, width: 1.2, height: 0.82, depth: 0.8, solid: true },
    { id: 'prop_guest_bed', kind: 'bed', floor: 'ground', x: -10.2, y: 0, z: 12.2, width: 2.0, height: 1.15, depth: 2.2, solid: true },
    { id: 'prop_guest_painting', kind: 'painting', floor: 'ground', x: -12.0, y: 2.1, z: 4.22, width: 1.3, height: 1.0, depth: 0.08, solid: false },

    // Ground Bathroom
    { id: 'prop_gbath_tub', kind: 'bathtub', floor: 'ground', x: -7.1, y: 0, z: 12.6, width: 1.0, height: 0.75, depth: 1.85, solid: true },
    { id: 'prop_gbath_vanity', kind: 'cabinet', floor: 'ground', x: -4.7, y: 0, z: 12.8, width: 0.75, height: 0.88, depth: 1.1, solid: true },

    // Main Entrance Hall
    { id: 'prop_hall_clock', kind: 'clock', floor: 'ground', x: 3.3, y: 0, z: 11.4, width: 0.75, height: 2.55, depth: 0.55, solid: true, blocksVision: true },
    { id: 'prop_hall_console', kind: 'cabinet', floor: 'ground', x: -3.3, y: 0, z: 11.2, width: 0.65, height: 0.9, depth: 1.6, solid: true },
    { id: 'prop_hall_painting', kind: 'painting', floor: 'ground', x: -3.78, y: 2.2, z: 11.2, width: 0.08, height: 1.35, depth: 1.1, solid: false },

    // Living Room (fireplace, velvet sofa, coffee table, armchair, painting)
    { id: 'prop_living_fireplace', kind: 'fireplace', floor: 'ground', x: -10.2, y: 0, z: 3.35, width: 2.6, height: 2.2, depth: 0.85, solid: true, blocksVision: true },
    { id: 'prop_living_sofa', kind: 'sofa', floor: 'ground', x: -13.8, y: 0, z: 0.9, width: 1.05, height: 0.95, depth: 2.5, yaw: Math.PI / 2, solid: true },
    { id: 'prop_living_coffee', kind: 'table', floor: 'ground', x: -11.4, y: 0, z: 0.9, width: 1.3, height: 0.52, depth: 0.8, solid: true },
    { id: 'prop_living_chair', kind: 'chair', floor: 'ground', x: -7.6, y: 0, z: 2.6, width: 0.85, height: 0.95, depth: 0.85, yaw: -0.6, solid: true },
    { id: 'prop_living_painting', kind: 'painting', floor: 'ground', x: -10.2, y: 2.75, z: 3.76, width: 1.5, height: 1.0, depth: 0.08, solid: false },

    // Dining Room (grand banquet table + chairs + sideboard)
    { id: 'prop_dining_table', kind: 'table', floor: 'ground', x: 0, y: 0, z: -9.8, width: 1.9, height: 0.82, depth: 4.2, solid: true },
    { id: 'prop_dining_sideboard', kind: 'cabinet', floor: 'ground', x: 3.35, y: 0, z: -10.2, width: 0.65, height: 1.05, depth: 2.2, solid: true },
    { id: 'prop_dining_painting', kind: 'painting', floor: 'ground', x: 3.78, y: 2.2, z: -10.2, width: 0.08, height: 1.25, depth: 1.6, solid: false },

    // Main Kitchen & Pantry
    { id: 'prop_kitchen_counter', kind: 'table', floor: 'ground', x: -7.4, y: 0, z: -4.6, width: 2.2, height: 0.82, depth: 1.0, solid: true },
    { id: 'prop_kitchen_stove', kind: 'stove', floor: 'ground', x: -14.8, y: 0, z: -4.8, width: 1.1, height: 1.25, depth: 1.5, solid: true },
    { id: 'prop_kitchen_cabinet', kind: 'cabinet', floor: 'ground', x: -5.4, y: 0, z: -6.8, width: 1.8, height: 1.95, depth: 0.72, solid: true, blocksVision: true },
    { id: 'prop_pantry_table', kind: 'table', floor: 'ground', x: -13.6, y: 0, z: -9.8, width: 1.6, height: 0.85, depth: 0.8, solid: true },
    { id: 'prop_pantry_shelf', kind: 'bookshelf', floor: 'ground', x: -15.2, y: 0, z: -12.2, width: 0.72, height: 2.6, depth: 2.2, solid: true, blocksVision: true },
    { id: 'prop_pantry_crates', kind: 'crate_stack', floor: 'ground', x: -7.2, y: 0, z: -12.6, width: 1.4, height: 1.2, depth: 1.2, solid: true },

    // Library & Study Room
    { id: 'prop_lib_desk', kind: 'table', floor: 'ground', x: 13.8, y: 0, z: 2.2, width: 1.6, height: 0.82, depth: 0.9, solid: true },
    { id: 'prop_lib_shelf_1', kind: 'bookshelf', floor: 'ground', x: 15.35, y: 0, z: -2.5, width: 0.65, height: 3.1, depth: 2.0, solid: true, blocksVision: true },
    { id: 'prop_lib_shelf_2', kind: 'bookshelf', floor: 'ground', x: 15.35, y: 0, z: 0.0, width: 0.65, height: 3.1, depth: 2.0, solid: true, blocksVision: true },
    { id: 'prop_lib_shelf_3', kind: 'bookshelf', floor: 'ground', x: 8.6, y: 0, z: 3.35, width: 2.2, height: 3.1, depth: 0.65, yaw: Math.PI / 2, solid: true, blocksVision: true },
    { id: 'prop_lib_chair', kind: 'chair', floor: 'ground', x: 7.4, y: 0, z: -2.2, width: 0.9, height: 0.95, depth: 0.9, yaw: 0.8, solid: true },
    { id: 'prop_study_desk', kind: 'table', floor: 'ground', x: 12.2, y: 0, z: -7.5, width: 2.0, height: 0.78, depth: 1.0, solid: true },
    { id: 'prop_study_shelf', kind: 'bookshelf', floor: 'ground', x: 5.2, y: 0, z: -7.0, width: 0.65, height: 2.9, depth: 2.4, solid: true, blocksVision: true },

    // Storage Room, Conservatory & Garage Entrance
    { id: 'prop_storage_bench', kind: 'table', floor: 'ground', x: 6.4, y: 0, z: 5.2, width: 1.6, height: 0.76, depth: 0.9, solid: true },
    { id: 'prop_storage_crates', kind: 'crate_stack', floor: 'ground', x: 10.6, y: 0, z: 5.3, width: 1.4, height: 1.35, depth: 1.2, solid: true },
    { id: 'prop_cons_planter_1', kind: 'planter', floor: 'ground', x: 13.8, y: 0, z: 12.4, width: 1.6, height: 1.4, depth: 1.1, solid: true },
    { id: 'prop_cons_planter_2', kind: 'planter', floor: 'ground', x: 9.8, y: 0, z: 12.6, width: 1.5, height: 1.3, depth: 1.0, solid: true },
    { id: 'prop_cons_bench', kind: 'table', floor: 'ground', x: 5.4, y: 0, z: 12.8, width: 1.4, height: 0.78, depth: 0.75, solid: true },
    { id: 'prop_garage_crate', kind: 'crate_stack', floor: 'ground', x: 13.8, y: 0, z: -13.25, width: 0.95, height: 0.44, depth: 0.95, solid: true },
    { id: 'prop_garage_barrels', kind: 'barrel', floor: 'ground', x: 6.2, y: 0, z: -12.4, width: 1.3, height: 1.05, depth: 0.8, solid: true },

    // --- UPPER FLOOR ---
    { id: 'prop_master_vanity', kind: 'table', floor: 'upper', x: 11.4, y: H, z: -7.8, width: 1.6, height: 0.8, depth: 0.9, solid: true },
    { id: 'prop_master_fire', kind: 'fireplace', floor: 'upper', x: 10.0, y: H, z: -13.2, width: 2.4, height: 2.1, depth: 0.85, solid: true, blocksVision: true },
    { id: 'prop_dress_table', kind: 'table', floor: 'upper', x: 13.8, y: H, z: -1.6, width: 1.4, height: 0.78, depth: 0.8, solid: true },
    { id: 'prop_archive_desk', kind: 'table', floor: 'upper', x: 12.6, y: H, z: 7.5, width: 1.8, height: 0.8, depth: 0.9, solid: true },
    { id: 'prop_archive_cab1', kind: 'cabinet', floor: 'upper', x: 15.1, y: H, z: 4.5, width: 0.85, height: 2.2, depth: 2.2, solid: true, blocksVision: true },
    { id: 'prop_archive_cab2', kind: 'cabinet', floor: 'upper', x: 15.1, y: H, z: 9.2, width: 0.85, height: 2.2, depth: 2.2, solid: true, blocksVision: true },
    { id: 'prop_child_dresser', kind: 'table', floor: 'upper', x: -5.5, y: H, z: 10.7, width: 1.2, height: 0.78, depth: 0.8, solid: true },
    { id: 'prop_child_bed', kind: 'bed', floor: 'upper', x: -8.6, y: H, z: 10.2, width: 1.4, height: 1.0, depth: 2.0, solid: true },
    { id: 'prop_nursery_table', kind: 'table', floor: 'upper', x: -12.6, y: H, z: 7.4, width: 1.2, height: 0.78, depth: 0.8, solid: true },
    { id: 'prop_nursery_crib', kind: 'crib', floor: 'upper', x: -14.2, y: H, z: 10.2, width: 1.5, height: 1.15, depth: 1.0, solid: true },
    { id: 'prop_ubath_tub', kind: 'bathtub', floor: 'upper', x: -8.6, y: H, z: 2.4, width: 1.85, height: 0.75, depth: 1.0, yaw: Math.PI / 2, solid: true },
    { id: 'prop_ubath_vanity', kind: 'cabinet', floor: 'upper', x: -8.8, y: H, z: -2.4, width: 0.85, height: 0.88, depth: 1.2, solid: true },
    { id: 'prop_music_piano', kind: 'piano', floor: 'upper', x: -12.8, y: H, z: -7.5, width: 2.2, height: 1.35, depth: 1.65, solid: true },
    { id: 'prop_music_chair', kind: 'chair', floor: 'upper', x: -7.2, y: H, z: -10.5, width: 0.85, height: 0.95, depth: 0.85, solid: true },
    { id: 'prop_hidden_crates', kind: 'crate_stack', floor: 'upper', x: -11.1, y: H, z: 0.6, width: 1.0, height: 1.1, depth: 1.0, solid: true },
    { id: 'prop_uhall_painting', kind: 'painting', floor: 'upper', x: 0, y: H + 2.2, z: -13.78, width: 1.5, height: 1.2, depth: 0.08, solid: false },

    // --- BASEMENT ---
    { id: 'prop_work_bench', kind: 'table', floor: 'basement', x: -12.2, y: -H, z: -6.4, width: 2.4, height: 0.8, depth: 1.0, solid: true },
    { id: 'prop_work_barrels', kind: 'barrel', floor: 'basement', x: -14.2, y: -H, z: -10.5, width: 1.4, height: 1.05, depth: 1.0, solid: true },
    { id: 'prop_mech_bench', kind: 'table', floor: 'basement', x: 11.4, y: -H, z: -7.6, width: 1.6, height: 0.78, depth: 0.9, solid: true },
    { id: 'prop_mech_boiler', kind: 'boiler', floor: 'basement', x: 13.8, y: -H, z: -10.2, width: 2.2, height: 2.4, depth: 1.8, solid: true, blocksVision: true },
    { id: 'prop_prison_bench', kind: 'table', floor: 'basement', x: -12.8, y: -H, z: 7.4, width: 1.4, height: 0.78, depth: 0.8, solid: true },
    { id: 'prop_prison_bars', kind: 'cell_bars', floor: 'basement', x: -9.5, y: -H, z: 10.2, width: 4.2, height: 3.4, depth: 0.24, solid: true, blocksVision: false },
    { id: 'prop_lab_table', kind: 'table', floor: 'basement', x: 9.2, y: -H, z: 8.2, width: 2.6, height: 0.82, depth: 1.1, solid: true },
    { id: 'prop_lab_cab', kind: 'cabinet', floor: 'basement', x: 11.4, y: -H, z: 5.2, width: 1.0, height: 2.2, depth: 1.6, solid: true, blocksVision: true },
    { id: 'prop_tunnel_barrels', kind: 'barrel', floor: 'basement', x: -19.2, y: -H, z: -5.4, width: 1.2, height: 1.0, depth: 0.8, solid: true },

    // --- ATTIC ---
    { id: 'prop_attic_crate_bat', kind: 'crate_stack', floor: 'attic', x: -10.8, y: atticY, z: -6.2, width: 1.3, height: 0.72, depth: 1.1, solid: true },
    { id: 'prop_attic_crates_w', kind: 'crate_stack', floor: 'attic', x: -11.5, y: atticY, z: 0.4, width: 1.6, height: 1.3, depth: 1.2, solid: true },
    { id: 'prop_attic_hid_tbl', kind: 'table', floor: 'attic', x: 10.6, y: atticY, z: 5.8, width: 1.4, height: 0.7, depth: 0.9, solid: true },
    { id: 'prop_attic_obs_tbl', kind: 'table', floor: 'attic', x: 8.4, y: atticY, z: -6.5, width: 1.4, height: 0.68, depth: 0.9, solid: true },
    { id: 'prop_attic_main_tbl', kind: 'table', floor: 'attic', x: 2.2, y: atticY, z: 6.8, width: 1.2, height: 0.7, depth: 0.8, solid: true },
    { id: 'prop_attic_roof_crates', kind: 'crate_stack', floor: 'attic', x: -11.6, y: atticY, z: 6.4, width: 1.6, height: 1.25, depth: 1.2, solid: true },

    // --- OUTDOOR (Garage Shelter Pillars, Mechanic Benches, Garden Benches & Hedges) ---
    { id: 'prop_garage_pil_1', kind: 'garage_pillar', floor: 'outdoor', x: 26.8, y: 0, z: -13.6, width: 0.65, height: 3.6, depth: 0.65, solid: true, blocksVision: true },
    { id: 'prop_garage_pil_2', kind: 'garage_pillar', floor: 'outdoor', x: 26.8, y: 0, z: -3.2, width: 0.65, height: 3.6, depth: 0.65, solid: true, blocksVision: true },
    { id: 'prop_garage_pil_3', kind: 'garage_pillar', floor: 'outdoor', x: 17.0, y: 0, z: -3.2, width: 0.65, height: 3.6, depth: 0.65, solid: true, blocksVision: true },
    { id: 'prop_garage_bench_ext', kind: 'table', floor: 'outdoor', x: 25.5, y: 0, z: -8.5, width: 1.0, height: 0.85, depth: 2.6, solid: true },
    { id: 'prop_garden_bench_1', kind: 'garden_bench', floor: 'outdoor', x: -18.2, y: 0, z: 21.5, width: 2.0, height: 0.85, depth: 0.75, solid: true },
    { id: 'prop_garden_bench_2', kind: 'garden_bench', floor: 'outdoor', x: -24.8, y: 0, z: 12.2, width: 0.8, height: 0.85, depth: 2.0, yaw: Math.PI / 2, solid: true },
    { id: 'prop_garden_hedge_1', kind: 'hedge', floor: 'outdoor', x: -21.5, y: 0, z: 8.4, width: 5.4, height: 1.35, depth: 1.1, solid: true },
    { id: 'prop_garden_hedge_2', kind: 'hedge', floor: 'outdoor', x: -21.5, y: 0, z: 23.6, width: 5.4, height: 1.35, depth: 1.1, solid: true },
  ];

  // =========================================================================
  // COMPILE AABB COLLIDERS FROM WALLS, DOORS, FURNITURE, HIDING SPOTS & LANDMARKS
  // =========================================================================
  const colliders: AABB[] = [];

  for (const w of walls) {
    const dx = w.x2 - w.x1;
    const dz = w.z2 - w.z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;
    const isHorizX = Math.abs(dx) >= Math.abs(dz);
    const halfT = w.thickness * 0.5;

    const opening = w.doorOpening ?? w.openArchway;
    if (!opening) {
      colliders.push({
        id: w.id,
        minX: Math.min(w.x1, w.x2) - (isHorizX ? 0 : halfT),
        maxX: Math.max(w.x1, w.x2) + (isHorizX ? 0 : halfT),
        minY: w.y,
        maxY: w.y + w.height,
        minZ: Math.min(w.z1, w.z2) - (isHorizX ? halfT : 0),
        maxZ: Math.max(w.z1, w.z2) + (isHorizX ? halfT : 0),
        blocksMovement: true,
        blocksVision: w.material !== 'iron_fence',
      });
    } else {
      const halfOpen = opening.width * 0.5;
      const startGap = Math.max(0, opening.centerOffset - halfOpen);
      const endGap = Math.min(len, opening.centerOffset + halfOpen);
      const ux = dx / len;
      const uz = dz / len;

      if (startGap > 0.1) {
        const ax = w.x1;
        const az = w.z1;
        const bx = w.x1 + ux * startGap;
        const bz = w.z1 + uz * startGap;
        colliders.push({
          id: `${w.id}_a`,
          minX: Math.min(ax, bx) - (isHorizX ? 0 : halfT),
          maxX: Math.max(ax, bx) + (isHorizX ? 0 : halfT),
          minY: w.y,
          maxY: w.y + w.height,
          minZ: Math.min(az, bz) - (isHorizX ? halfT : 0),
          maxZ: Math.max(az, bz) + (isHorizX ? halfT : 0),
          blocksMovement: true,
          blocksVision: true,
        });
      }
      if (len - endGap > 0.1) {
        const ax = w.x1 + ux * endGap;
        const az = w.z1 + uz * endGap;
        const bx = w.x2;
        const bz = w.z2;
        colliders.push({
          id: `${w.id}_b`,
          minX: Math.min(ax, bx) - (isHorizX ? 0 : halfT),
          maxX: Math.max(ax, bx) + (isHorizX ? 0 : halfT),
          minY: w.y,
          maxY: w.y + w.height,
          minZ: Math.min(az, bz) - (isHorizX ? halfT : 0),
          maxZ: Math.max(az, bz) + (isHorizX ? halfT : 0),
          blocksMovement: true,
          blocksVision: true,
        });
      }
      if (w.doorOpening) {
        const ax = w.x1 + ux * startGap;
        const az = w.z1 + uz * startGap;
        const bx = w.x1 + ux * endGap;
        const bz = w.z1 + uz * endGap;
        colliders.push({
          id: `col_${w.doorOpening.doorId}`,
          doorId: w.doorOpening.doorId,
          minX: Math.min(ax, bx) - (isHorizX ? 0 : halfT),
          maxX: Math.max(ax, bx) + (isHorizX ? 0 : halfT),
          minY: w.y,
          maxY: w.y + w.doorOpening.height,
          minZ: Math.min(az, bz) - (isHorizX ? halfT : 0),
          maxZ: Math.max(az, bz) + (isHorizX ? halfT : 0),
          blocksMovement: true,
          blocksVision: true,
        });
      }
    }
  }

  // Solid prop & furniture colliders
  for (const p of props) {
    if (p.solid === false) continue;
    colliders.push({
      id: `col_${p.id}`,
      minX: p.x - p.width * 0.5,
      maxX: p.x + p.width * 0.5,
      minY: p.y,
      maxY: p.y + p.height,
      minZ: p.z - p.depth * 0.5,
      maxZ: p.z + p.depth * 0.5,
      blocksMovement: true,
      blocksVision: Boolean(p.blocksVision),
    });
  }

  // Solid colliders for every hiding spot wardrobe / bed / closet / cabinet (exitPosition stays cleanly outside)
  for (const spot of hidingSpots) {
    const isBed = spot.type === 'under_bed';
    const rot90 = Math.abs(Math.sin(spot.lookYaw)) > 0.7;
    const rawW = isBed ? 1.96 : 1.45;
    const rawD = isBed ? 2.24 : 0.92;
    const w = rot90 ? rawD : rawW;
    const d = rot90 ? rawW : rawD;
    const h = isBed ? 1.15 : 2.35;
    colliders.push({
      id: `col_${spot.id}`,
      minX: spot.position.x - w * 0.5,
      maxX: spot.position.x + w * 0.5,
      minY: spot.position.y,
      maxY: spot.position.y + h,
      minZ: spot.position.z - d * 0.5,
      maxZ: spot.position.z + d * 0.5,
      blocksMovement: true,
      blocksVision: !isBed,
    });
  }

  // Stairwell safety balustrade colliders (prevents walking off open stairwell edges)
  colliders.push(
    // Upper Hallway around Grand Staircase opening
    { id: 'col_rail_grand_w', minX: -2.22, maxX: -2.02, minY: H, maxY: H + 1.15, minZ: -5.5, maxZ: 0.9, blocksMovement: true, blocksVision: false },
    { id: 'col_rail_grand_e', minX: 2.02, maxX: 2.22, minY: H, maxY: H + 1.15, minZ: -5.5, maxZ: 0.9, blocksMovement: true, blocksVision: false },
    { id: 'col_rail_grand_s', minX: -2.22, maxX: 2.22, minY: H, maxY: H + 1.15, minZ: 0.78, maxZ: 0.98, blocksMovement: true, blocksVision: false },
    // Main Attic around Attic Stairwell opening
    { id: 'col_rail_attic_w', minX: -1.36, maxX: -1.18, minY: atticY, maxY: atticY + 1.15, minZ: -12.75, maxZ: -7.1, blocksMovement: true, blocksVision: false },
    { id: 'col_rail_attic_e', minX: 1.18, maxX: 1.36, minY: atticY, maxY: atticY + 1.15, minZ: -12.75, maxZ: -7.1, blocksMovement: true, blocksVision: false },
    { id: 'col_rail_attic_n', minX: -1.36, maxX: 1.36, minY: atticY, maxY: atticY + 1.15, minZ: -12.82, maxZ: -12.64, blocksMovement: true, blocksVision: false }
  );

  // Main Iron Gate collider (closed until Ending A)
  colliders.push({
    id: 'col_main_gate',
    doorId: 'main_iron_gate_exit',
    minX: -3.2,
    maxX: 3.2,
    minY: 0,
    maxY: 3.4,
    minZ: 31.7,
    maxZ: 32.3,
    blocksMovement: true,
    blocksVision: false,
  });

  // Outdoor Fountain, Well, Porch Columns, Escape Sedan & Basement Generator solid colliders
  colliders.push(
    { id: 'col_fountain', minX: -2.1, maxX: 2.1, minY: 0, maxY: 2.0, minZ: 17.4, maxZ: 21.6, blocksMovement: true, blocksVision: false },
    { id: 'col_well', minX: -22.7, maxX: -20.3, minY: 0, maxY: 2.0, minZ: 16.3, maxZ: 18.7, blocksMovement: true, blocksVision: false },
    { id: 'col_escape_car', minX: 20.9, maxX: 23.1, minY: 0, maxY: 1.7, minZ: -10.8, maxZ: -6.2, blocksMovement: true, blocksVision: false },
    { id: 'col_generator', minX: -11.65, maxX: -9.35, minY: -H, maxY: -H + 1.8, minZ: -0.68, maxZ: 0.68, blocksMovement: true, blocksVision: false }
  );
  for (const px of [-3.6, -1.8, 1.8, 3.6]) {
    colliders.push({
      id: `col_porch_col_${px}`,
      minX: px - 0.36,
      maxX: px + 0.36,
      minY: 0,
      maxY: 4.1,
      minZ: 15.24,
      maxZ: 15.96,
      blocksMovement: true,
      blocksVision: false,
    });
  }

  // =========================================================================
  // INTERACTIVE PUZZLE & ESCAPE STATIONS
  // =========================================================================
  const puzzleStations: PuzzleStationDef[] = [
    {
      id: 'electrical_power',
      title: 'Main Electrical Breaker Panel',
      prompt: 'Inspect Electrical Breaker Panel',
      floor: 'ground',
      roomId: 'entrance_hall',
      position: { x: -3.55, y: 1.4, z: 4.5 },
      requiredItems: ['fuse_cartridge', 'copper_wire'],
    },
    {
      id: 'generator',
      title: 'Backup Diesel Generator',
      prompt: 'Repair Backup Generator',
      floor: 'basement',
      roomId: 'generator_room',
      position: { x: -10.5, y: -H + 1.0, z: 0.0 },
      requiredItems: ['fuel_canister', 'spark_plug'],
    },
    {
      id: 'security_system',
      title: 'Estate Security Terminal',
      prompt: 'Use Security Override Terminal',
      floor: 'upper',
      roomId: 'upper_hallway',
      position: { x: 3.55, y: H + 1.45, z: -3.2 },
      requiredItems: ['security_card'],
      requiredPuzzles: ['generator'],
    },
    {
      id: 'archive_code',
      title: 'Locked Archive Keypad',
      prompt: 'Enter Archive Combination',
      floor: 'upper',
      roomId: 'upper_hallway',
      position: { x: 3.55, y: H + 1.4, z: 5.4 },
    },
    {
      id: 'water_system',
      title: 'Water Pump Main Valve',
      prompt: 'Turn Water Pump Valve',
      floor: 'basement',
      roomId: 'water_pump_room',
      position: { x: 10.0, y: -H + 1.1, z: -1.4 },
      requiredItems: ['wrench'],
    },
    {
      id: 'secret_laboratory',
      title: 'Secret Lab Research Console',
      prompt: 'Inspect Laboratory Console',
      floor: 'basement',
      roomId: 'secret_laboratory',
      position: { x: 9.2, y: -H + 1.35, z: 11.65 },
    },
    {
      id: 'escape_main_gate',
      title: 'Main Iron Gate (Ending A)',
      prompt: 'Unlock & Escape Through Main Gate',
      floor: 'outdoor',
      roomId: 'forest_pathway',
      position: { x: 0, y: 1.4, z: 31.2 },
      requiredItems: ['main_gate_key'],
      requiredPuzzles: ['generator', 'security_system'],
    },
    {
      id: 'escape_garage_car',
      title: 'Vintage Escape Sedan (Ending B)',
      prompt: 'Repair & Start Escape Sedan',
      floor: 'outdoor',
      roomId: 'garage_exterior',
      position: { x: 22.0, y: 1.0, z: -8.5 },
      requiredItems: ['car_battery', 'car_ignition_key'],
      requiredPuzzles: ['generator'],
    },
    {
      id: 'escape_tunnel_gate',
      title: 'Underground Tunnel Exit (Ending C)',
      prompt: 'Open Underground Tunnel Exit',
      floor: 'basement',
      roomId: 'storage_tunnels',
      position: { x: -23.1, y: -H + 1.2, z: -8.0 },
      requiredItems: ['bolt_cutters', 'tunnel_valve_wheel'],
      requiredPuzzles: ['water_system'],
    },
  ];

  // =========================================================================
  // MULTI-FLOOR NAVIGATION GRAPH (100% CONNECTED ACROSS ALL 41 ROOMS & 3 STAIRS)
  // =========================================================================
  const navNodes: NavNode[] = [
    // Ground Floor (14 rooms)
    { id: 'g_guest', floor: 'ground', roomId: 'guest_bedroom', x: -11.5, y: 0, z: 7.0, neighbors: ['g_mainbed'] },
    { id: 'g_mainbed', floor: 'ground', roomId: 'main_bedroom', x: -6.0, y: 0, z: 7.0, neighbors: ['g_guest', 'g_bath', 'g_hall_s'] },
    { id: 'g_bath', floor: 'ground', roomId: 'ground_bathroom', x: -6.0, y: 0, z: 11.4, neighbors: ['g_mainbed'] },
    { id: 'g_hall_s', floor: 'ground', roomId: 'entrance_hall', x: 0, y: 0, z: 7.0, neighbors: ['g_mainbed', 'g_hall_n', 'g_storage', 'o_courtyard'], isPatrolPoint: true },
    { id: 'g_hall_n', floor: 'ground', roomId: 'entrance_hall', x: 0, y: 0, z: 1.0, neighbors: ['g_hall_s', 'g_living', 'g_library', 'g_stair_mid', 'g_stair_aisle_e', 'g_stair_aisle_w'], isPatrolPoint: true },
    { id: 'g_stair_aisle_e', floor: 'ground', roomId: 'grand_staircase', x: 2.9, y: 0, z: -2.4, neighbors: ['g_hall_n', 'g_dining_s'] },
    { id: 'g_stair_aisle_w', floor: 'ground', roomId: 'grand_staircase', x: -2.9, y: 0, z: -2.4, neighbors: ['g_hall_n', 'g_dining_sw'] },
    { id: 'g_living', floor: 'ground', roomId: 'living_room', x: -9.8, y: 0, z: 1.0, neighbors: ['g_hall_n', 'g_kitchen'], isPatrolPoint: true },
    { id: 'g_kitchen', floor: 'ground', roomId: 'main_kitchen', x: -10.0, y: 0, z: -4.2, neighbors: ['g_living', 'g_pantry'], isPatrolPoint: true },
    { id: 'g_pantry', floor: 'ground', roomId: 'pantry', x: -10.0, y: 0, z: -10.0, neighbors: ['g_kitchen', 'g_dining_w'] },
    { id: 'g_dining_w', floor: 'ground', roomId: 'dining_room', x: -2.4, y: 0, z: -10.0, neighbors: ['g_pantry', 'g_dining_sw'] },
    { id: 'g_dining_sw', floor: 'ground', roomId: 'dining_room', x: -2.2, y: 0, z: -6.7, neighbors: ['g_dining_w', 'g_dining_s', 'g_stair_aisle_w'] },
    { id: 'g_dining_s', floor: 'ground', roomId: 'dining_room', x: 2.1, y: 0, z: -6.7, neighbors: ['g_dining_sw', 'g_dining', 'g_stair_aisle_e'] },
    { id: 'g_dining', floor: 'ground', roomId: 'dining_room', x: 2.1, y: 0, z: -9.8, neighbors: ['g_dining_s'], isPatrolPoint: true },
    { id: 'g_library', floor: 'ground', roomId: 'library', x: 10.0, y: 0, z: 0.5, neighbors: ['g_hall_n', 'g_study'], isPatrolPoint: true },
    { id: 'g_study', floor: 'ground', roomId: 'study_room', x: 10.0, y: 0, z: -7.0, neighbors: ['g_library', 'g_garage_in'] },
    { id: 'g_garage_in', floor: 'ground', roomId: 'garage_entrance', x: 10.0, y: 0, z: -12.0, neighbors: ['g_study', 'o_garage'] },
    { id: 'g_storage', floor: 'ground', roomId: 'storage_room', x: 7.4, y: 0, z: 7.0, neighbors: ['g_hall_s', 'g_conservatory', 'g_base_top'] },
    { id: 'g_conservatory', floor: 'ground', roomId: 'conservatory', x: 6.8, y: 0, z: 11.4, neighbors: ['g_storage'] },
    { id: 'g_base_top', floor: 'ground', roomId: 'storage_room', x: 14.0, y: 0, z: 8.6, neighbors: ['g_storage', 'b_stair_mid'] },

    // Staircase Midpoint Bridges
    { id: 'g_stair_mid', floor: 'ground', roomId: 'grand_staircase', x: 0, y: H * 0.5, z: -2.4, neighbors: ['g_hall_n', 'u_hall_n'] },
    { id: 'b_stair_mid', floor: 'basement', roomId: 'water_pump_room', x: 14.0, y: -H * 0.5, z: 5.3, neighbors: ['g_base_top', 'b_water_pump'] },
    { id: 'a_stair_mid', floor: 'attic', roomId: 'main_attic', x: 0, y: H * 1.5, z: -9.9, neighbors: ['u_attic_bot', 'a_main_n'] },

    // Upper Floor (10 rooms)
    { id: 'u_hall_n', floor: 'upper', roomId: 'upper_hallway', x: 0, y: H, z: -8.0, neighbors: ['g_stair_mid', 'u_hall_nw', 'u_hall_ne', 'u_music', 'u_master'], isPatrolPoint: true },
    { id: 'u_hall_nw', floor: 'upper', roomId: 'upper_hallway', x: -3.0, y: H, z: -6.4, neighbors: ['u_hall_n', 'u_hall_w', 'u_attic_land_w'] },
    { id: 'u_hall_ne', floor: 'upper', roomId: 'upper_hallway', x: 3.0, y: H, z: -6.4, neighbors: ['u_hall_n', 'u_hall_e', 'u_attic_land_e'] },
    { id: 'u_attic_land_w', floor: 'upper', roomId: 'upper_hallway', x: -2.6, y: H, z: -13.0, neighbors: ['u_attic_bot', 'u_hall_nw'] },
    { id: 'u_attic_land_e', floor: 'upper', roomId: 'upper_hallway', x: 2.6, y: H, z: -13.0, neighbors: ['u_attic_bot', 'u_hall_ne'] },
    { id: 'u_hall_w', floor: 'upper', roomId: 'upper_hallway', x: -3.0, y: H, z: 0.0, neighbors: ['u_hall_nw', 'u_hall_sw', 'u_bath'] },
    { id: 'u_hall_sw', floor: 'upper', roomId: 'upper_hallway', x: -3.0, y: H, z: 7.6, neighbors: ['u_hall_w', 'u_hall_s', 'u_childrens'] },
    { id: 'u_hall_e', floor: 'upper', roomId: 'upper_hallway', x: 3.0, y: H, z: -1.0, neighbors: ['u_hall_ne', 'u_hall_se', 'u_dressing'], isPatrolPoint: true },
    { id: 'u_hall_se', floor: 'upper', roomId: 'upper_hallway', x: 3.0, y: H, z: 7.0, neighbors: ['u_hall_e', 'u_hall_s', 'u_archive'] },
    { id: 'u_hall_s', floor: 'upper', roomId: 'upper_hallway', x: 0, y: H, z: 7.2, neighbors: ['u_hall_sw', 'u_hall_se', 'u_balcony'], isPatrolPoint: true },
    { id: 'u_music', floor: 'upper', roomId: 'music_room', x: -8.5, y: H, z: -8.0, neighbors: ['u_hall_n', 'u_music_door'] },
    { id: 'u_music_door', floor: 'upper', roomId: 'music_room', x: -13.0, y: H, z: -5.4, neighbors: ['u_music', 'u_hidden'] },
    { id: 'u_hidden', floor: 'upper', roomId: 'hidden_passage', x: -13.0, y: H, z: -1.0, neighbors: ['u_music_door', 'u_nursery_n'] },
    { id: 'u_nursery_n', floor: 'upper', roomId: 'abandoned_nursery', x: -13.0, y: H, z: 4.5, neighbors: ['u_hidden', 'u_nursery'] },
    { id: 'u_nursery', floor: 'upper', roomId: 'abandoned_nursery', x: -11.2, y: H, z: 7.0, neighbors: ['u_nursery_n', 'u_childrens'] },
    { id: 'u_childrens', floor: 'upper', roomId: 'childrens_bedroom', x: -6.8, y: H, z: 7.45, neighbors: ['u_hall_sw', 'u_nursery'] },
    { id: 'u_bath', floor: 'upper', roomId: 'upper_bathroom', x: -6.4, y: H, z: 0.0, neighbors: ['u_hall_w'] },
    { id: 'u_master', floor: 'upper', roomId: 'master_bedroom', x: 10.0, y: H, z: -8.0, neighbors: ['u_hall_n', 'u_dressing'] },
    { id: 'u_dressing', floor: 'upper', roomId: 'dressing_room', x: 10.0, y: H, z: -1.0, neighbors: ['u_hall_e', 'u_master'] },
    { id: 'u_archive', floor: 'upper', roomId: 'locked_archive', x: 9.2, y: H, z: 7.0, neighbors: ['u_hall_se'] },
    { id: 'u_balcony', floor: 'upper', roomId: 'balcony', x: 0, y: H, z: 13.8, neighbors: ['u_hall_s'] },
    { id: 'u_attic_bot', floor: 'upper', roomId: 'upper_hallway', x: 0, y: H, z: -13.1, neighbors: ['u_attic_land_w', 'u_attic_land_e', 'a_stair_mid'] },

    // Basement (8 rooms)
    { id: 'b_water_pump', floor: 'basement', roomId: 'water_pump_room', x: 13.6, y: -H, z: 0.0, neighbors: ['b_stair_mid', 'b_hall_mid'] },
    { id: 'b_hall_mid', floor: 'basement', roomId: 'main_basement', x: 0, y: -H, z: 0.0, neighbors: ['b_water_pump', 'b_hall_n', 'b_hall_s', 'b_generator'], isPatrolPoint: true },
    { id: 'b_hall_n', floor: 'basement', roomId: 'main_basement', x: 0, y: -H, z: -8.0, neighbors: ['b_hall_mid', 'b_workshop', 'b_mechanical'] },
    { id: 'b_hall_s', floor: 'basement', roomId: 'main_basement', x: 0, y: -H, z: 8.0, neighbors: ['b_hall_mid', 'b_prison', 'b_lab'] },
    { id: 'b_generator', floor: 'basement', roomId: 'generator_room', x: -7.5, y: -H, z: 0.0, neighbors: ['b_hall_mid'] },
    { id: 'b_workshop', floor: 'basement', roomId: 'workshop', x: -9.2, y: -H, z: -8.0, neighbors: ['b_hall_n', 'b_tunnel'] },
    { id: 'b_tunnel', floor: 'basement', roomId: 'storage_tunnels', x: -20.0, y: -H, z: -8.0, neighbors: ['b_workshop'] },
    { id: 'b_prison', floor: 'basement', roomId: 'prison_cells', x: -9.0, y: -H, z: 8.0, neighbors: ['b_hall_s'] },
    { id: 'b_mechanical', floor: 'basement', roomId: 'mechanical_room', x: 8.6, y: -H, z: -8.0, neighbors: ['b_hall_n'] },
    { id: 'b_lab', floor: 'basement', roomId: 'secret_laboratory', x: 6.4, y: -H, z: 8.0, neighbors: ['b_hall_s'] },

    // Attic (5 rooms)
    { id: 'a_main_n', floor: 'attic', roomId: 'main_attic', x: 0, y: atticY, z: -6.2, neighbors: ['a_stair_mid', 'a_main_mid'] },
    { id: 'a_main_mid', floor: 'attic', roomId: 'main_attic', x: 0, y: atticY, z: -3.0, neighbors: ['a_main_n', 'a_storage', 'a_obs', 'a_main_s'] },
    { id: 'a_main_s', floor: 'attic', roomId: 'main_attic', x: 0, y: atticY, z: 5.0, neighbors: ['a_main_mid', 'a_rooftop', 'a_hidden'] },
    { id: 'a_storage', floor: 'attic', roomId: 'attic_storage', x: -8.5, y: atticY, z: -3.0, neighbors: ['a_main_mid'] },
    { id: 'a_rooftop', floor: 'attic', roomId: 'rooftop_access', x: -8.5, y: atticY, z: 5.0, neighbors: ['a_main_s'] },
    { id: 'a_obs', floor: 'attic', roomId: 'secret_observation_room', x: 8.5, y: atticY, z: -3.0, neighbors: ['a_main_mid'] },
    { id: 'a_hidden', floor: 'attic', roomId: 'hidden_attic_room', x: 8.2, y: atticY, z: 5.0, neighbors: ['a_main_s'] },

    // Outdoor (4 zones, routing cleanly around porch columns & courtyard fountain)
    { id: 'o_courtyard', floor: 'outdoor', roomId: 'courtyard', x: 0, y: 0, z: 16.5, neighbors: ['g_hall_s', 'o_courtyard_nw', 'o_east_path'] },
    { id: 'o_courtyard_nw', floor: 'outdoor', roomId: 'courtyard', x: -4.2, y: 0, z: 16.5, neighbors: ['o_courtyard', 'o_courtyard_w'] },
    { id: 'o_courtyard_w', floor: 'outdoor', roomId: 'courtyard', x: -4.2, y: 0, z: 19.5, neighbors: ['o_courtyard_nw', 'o_garden', 'o_courtyard_sw'] },
    { id: 'o_courtyard_sw', floor: 'outdoor', roomId: 'courtyard', x: -4.2, y: 0, z: 23.2, neighbors: ['o_courtyard_w', 'o_courtyard_s'] },
    { id: 'o_courtyard_s', floor: 'outdoor', roomId: 'courtyard', x: 0, y: 0, z: 23.2, neighbors: ['o_courtyard_sw', 'o_gate'] },
    { id: 'o_east_path', floor: 'outdoor', roomId: 'courtyard', x: 19.5, y: 0, z: 16.5, neighbors: ['o_courtyard', 'o_garage'] },
    { id: 'o_garden', floor: 'outdoor', roomId: 'garden', x: -21.0, y: 0, z: 14.2, neighbors: ['o_courtyard_w'] },
    { id: 'o_garage', floor: 'outdoor', roomId: 'garage_exterior', x: 19.5, y: 0, z: -12.0, neighbors: ['g_garage_in', 'o_east_path'] },
    { id: 'o_gate', floor: 'outdoor', roomId: 'forest_pathway', x: 0, y: 0, z: 29.0, neighbors: ['o_courtyard_s'] },
  ];

  // =========================================================================
  // SCONCE / LAMP POSITIONS FOR DYNAMIC POOLED LIGHTING
  // =========================================================================
  const sconcePositions: MansionBlueprint['sconcePositions'] = [
    // Ground floor warm amber sconces
    { pos: { x: -12.4, y: 1.5, z: 6.2 }, floor: 'ground', color: 0xffb366 }, // Guest bedroom bedside lamp
    { pos: { x: 0, y: 3.3, z: 8.5 }, floor: 'ground', color: 0xffc078 }, // Entrance chandelier
    { pos: { x: 0, y: 3.3, z: -1.5 }, floor: 'ground', color: 0xffb86c }, // Grand staircase sconce
    { pos: { x: -10.5, y: 2.9, z: 1.0 }, floor: 'ground', color: 0xff9a4d }, // Living fireplace glow
    { pos: { x: 0, y: 3.1, z: -10.0 }, floor: 'ground', color: 0xffb566 }, // Dining candelabra
    { pos: { x: -10.0, y: 3.0, z: -5.5 }, floor: 'ground', color: 0xd8e0cc }, // Kitchen lamp
    { pos: { x: 10.5, y: 3.0, z: 0.5 }, floor: 'ground', color: 0xffae5c }, // Library reading lamp
    { pos: { x: 10.5, y: 3.0, z: -7.0 }, floor: 'ground', color: 0xffaa55 }, // Study lamp
    { pos: { x: 8.0, y: 3.0, z: 7.0 }, floor: 'ground', color: 0xffe0a8 }, // Storage bare bulb
    { pos: { x: 10.0, y: 3.0, z: 12.0 }, floor: 'ground', color: 0x8db8c7 }, // Conservatory moonlit lantern
    // Upper floor
    { pos: { x: 0, y: H + 3.2, z: 0.0 }, floor: 'upper', color: 0xffb76e },
    { pos: { x: 0, y: H + 3.2, z: -8.0 }, floor: 'upper', color: 0xffad5c },
    { pos: { x: 10.0, y: H + 3.0, z: -8.0 }, floor: 'upper', color: 0xff9c5a },
    { pos: { x: -12.0, y: H + 3.0, z: -8.0 }, floor: 'upper', color: 0xffb874 },
    { pos: { x: 10.0, y: H + 3.0, z: 7.0 }, floor: 'upper', color: 0xbcd4e6 },
    // Basement emergency red & industrial tungsten
    { pos: { x: 0, y: -H + 3.1, z: 0.0 }, floor: 'basement', color: 0xd9453a, emergency: true },
    { pos: { x: -10.0, y: -H + 3.0, z: 0.0 }, floor: 'basement', color: 0xffa44a },
    { pos: { x: 10.0, y: -H + 3.0, z: 0.0 }, floor: 'basement', color: 0x5ea6b8 },
    { pos: { x: 9.0, y: -H + 3.1, z: 8.0 }, floor: 'basement', color: 0x86c8be },
    { pos: { x: -18.5, y: -H + 2.8, z: -8.0 }, floor: 'basement', color: 0xd9453a, emergency: true },
    // Attic
    { pos: { x: 0, y: atticY + 2.8, z: -1.0 }, floor: 'attic', color: 0xffb360 },
    { pos: { x: -9.0, y: atticY + 2.6, z: -2.0 }, floor: 'attic', color: 0xffa652 },
    { pos: { x: 9.0, y: atticY + 2.6, z: 4.0 }, floor: 'attic', color: 0xffb05c },
    // Outdoor moonlight lanterns
    { pos: { x: -2.6, y: 2.8, z: 14.8 }, floor: 'outdoor', color: 0xffb057 },
    { pos: { x: 2.6, y: 2.8, z: 14.8 }, floor: 'outdoor', color: 0xffb057 },
    { pos: { x: -2.9, y: 3.1, z: 30.8 }, floor: 'outdoor', color: 0x8db4d9 },
    { pos: { x: 22.0, y: 3.1, z: -8.5 }, floor: 'outdoor', color: 0xd9e4c8 }, // Garage carport shop light
    { pos: { x: -21.5, y: 2.6, z: 15.0 }, floor: 'outdoor', color: 0x9bb8d6 }, // Garden path lantern
  ];

  return {
    rooms,
    doors,
    walls,
    slabCutouts,
    windows,
    props,
    colliders,
    stairs,
    hidingSpots,
    puzzleStations,
    navNodes,
    sconcePositions,
    // Spawn in Guest Bedroom clear of guest bed & tables, facing directly toward the lit bedside lamp, flashlight, note, wardrobe & door
    playerSpawn: {
      position: { x: -11.9, y: 0, z: 9.4 },
      yaw: 0.08,
    },
    // Keeper starts cleanly beside the Dining Room banquet table (collision-free!)
    keeperSpawn: { x: 2.1, y: 0, z: -9.8 },
  };
}

export function findRoomAt(pos: Vec3, rooms: readonly RoomDef[]): RoomDef | null {
  for (let i = 0; i < rooms.length; i++) {
    const r = rooms[i];
    if (
      Math.abs(pos.y - r.y) < 2.2 &&
      pos.x >= r.minX &&
      pos.x <= r.maxX &&
      pos.z >= r.minZ &&
      pos.z <= r.maxZ
    ) {
      return r;
    }
  }
  return null;
}
