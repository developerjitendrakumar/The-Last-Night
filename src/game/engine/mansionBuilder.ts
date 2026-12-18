import * as THREE from 'three';
import { FLOOR_HEIGHT, ITEM_CATALOG } from '../core/constants';
import type { DoorDef, HidingSpotDef, ItemDef, PuzzleStationDef, Vec3 } from '../core/types';
import { CHECKPOINT_DEFS } from '../mechanics/gameplaySystems';
import { buildDetailedItemModel } from './itemModels';
import type { MansionBlueprint, PropDef, SlabCutoutDef, WallSegmentDef } from './mansionData';
import type { ProceduralTextureSet } from './textures';
import { applyProportionalBoxUVs } from './uvUtils';

export interface DoorRuntime {
  def: DoorDef;
  pivot: THREE.Group;
  colliderMesh: THREE.Mesh;
  barrierGroup?: THREE.Group;
  currentAngle: number;
  targetAngle: number;
}

export interface ItemRuntime {
  def: ItemDef;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  collected: boolean;
  consumed: boolean;
}

export interface StationRuntime {
  def: PuzzleStationDef;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  indicatorLight?: THREE.MeshStandardMaterial;
}

export interface HidingSpotRuntime {
  def: HidingSpotDef;
  group: THREE.Group;
  leftDoorPivot?: THREE.Group;
  rightDoorPivot?: THREE.Group;
  currentOpenAmount: number;
  targetOpenAmount: number;
  autoCloseTimer: number;
  hitMesh: THREE.Mesh;
}

export interface MansionSceneAssets {
  root: THREE.Group;
  doors: Map<string, DoorRuntime>;
  items: Map<string, ItemRuntime>;
  stations: Map<string, StationRuntime>;
  hidingSpots: Map<string, HidingSpotRuntime>;
  hidingMeshes: THREE.Mesh[];
  interactableMeshes: THREE.Object3D[];
  sconceBulbs: {
    mesh: THREE.Mesh;
    mat: THREE.MeshStandardMaterial;
    baseEmissive: number;
    emergency?: boolean;
    floor: string;
  }[];
  sconceHalos: {
    sprite: THREE.Sprite;
    mat: THREE.SpriteMaterial;
    baseOpacity: number;
    emergency?: boolean;
    floor: string;
  }[];
  volumetricShafts: {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    baseOpacity: number;
    isMoon: boolean;
  }[];
  swayingFixtures: {
    group: THREE.Group;
    phase: number;
    amp: number;
  }[];
  fogPlanes: {
    mesh: THREE.Mesh;
    baseX: number;
    baseZ: number;
    phase: number;
    speed: number;
  }[];
  ceilingFan: THREE.Group;
  mainGateLeft: THREE.Group;
  mainGateRight: THREE.Group;
  escapeCarGroup: THREE.Group;
  escapeCarHeadlightCones: THREE.Group;
  waterPlane: THREE.Mesh;
  rainPoints: THREE.Points;
  dustPoints: THREE.Points;
  dripPoints: THREE.Points;
  lods: THREE.LOD[];
  dispose: () => void;
}

interface Rect2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function subtractRect(rect: Rect2D, cut: Rect2D): Rect2D[] {
  const ix0 = Math.max(rect.minX, cut.minX);
  const ix1 = Math.min(rect.maxX, cut.maxX);
  const iz0 = Math.max(rect.minZ, cut.minZ);
  const iz1 = Math.min(rect.maxZ, cut.maxZ);
  if (ix0 >= ix1 || iz0 >= iz1) return [rect];

  const out: Rect2D[] = [];
  if (rect.minZ < iz0) out.push({ minX: rect.minX, maxX: rect.maxX, minZ: rect.minZ, maxZ: iz0 });
  if (iz1 < rect.maxZ) out.push({ minX: rect.minX, maxX: rect.maxX, minZ: iz1, maxZ: rect.maxZ });
  if (rect.minX < ix0) out.push({ minX: rect.minX, maxX: ix0, minZ: iz0, maxZ: iz1 });
  if (ix1 < rect.maxX) out.push({ minX: ix1, maxX: rect.maxX, minZ: iz0, maxZ: iz1 });
  return out;
}

export function buildMansionScene(
  blueprint: MansionBlueprint,
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean
): MansionSceneAssets {
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  // =========================================================================
  // SHARED PBR MATERIALS (Physical clearcoat/sheen + Sobel normal maps + roughness)
  // =========================================================================
  const matWoodFloor = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: textures.woodFloor,
      normalMap: textures.woodNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: textures.woodRoughness,
      roughness: 0.92,
      metalness: 0.05,
      clearcoat: 0.28,
      clearcoatRoughness: 0.34,
      envMapIntensity: 1.05,
    })
  );
  const matCarpet = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: textures.carpet,
      normalMap: textures.carpetNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.95,
      metalness: 0.0,
      sheen: 0.65,
      sheenRoughness: 0.78,
      sheenColor: new THREE.Color(0x78282a),
    })
  );
  const matTile = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: textures.tile,
      normalMap: textures.tileNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: textures.tileRoughness,
      roughness: 0.88,
      metalness: 0.08,
      clearcoat: 0.48,
      clearcoatRoughness: 0.2,
      envMapIntensity: 1.25,
    })
  );
  const matConcrete = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.concrete,
      normalMap: textures.concreteNormal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: textures.concreteRoughness,
      roughness: 0.98,
      metalness: 0.04,
      envMapIntensity: 0.75,
    })
  );
  const matCobblestone = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xd4dae2,
      map: textures.cobblestone,
      normalMap: textures.cobblestoneNormal,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: textures.cobblestoneRoughness,
      roughness: 0.88,
      metalness: 0.06,
      clearcoat: 0.24,
      clearcoatRoughness: 0.32,
      envMapIntensity: 0.9,
    })
  );
  const matPlaster = track(
    new THREE.MeshStandardMaterial({
      color: 0xe2dad0,
      map: textures.plasterWall,
      normalMap: textures.plasterNormal,
      normalScale: new THREE.Vector2(0.48, 0.48),
      roughnessMap: textures.plasterRoughness,
      roughness: 0.98,
      metalness: 0.02,
      envMapIntensity: 0.55,
    })
  );
  const matBrick = track(
    new THREE.MeshStandardMaterial({
      color: 0xd0c9c0,
      map: textures.brickWall,
      normalMap: textures.brickNormal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: textures.brickRoughness,
      roughness: 0.98,
      metalness: 0.02,
      envMapIntensity: 0.52,
    })
  );
  const matDarkWood = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x3b2618,
      normalMap: textures.furnitureWoodNormal,
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughness: 0.58,
      metalness: 0.05,
      clearcoat: 0.16,
      clearcoatRoughness: 0.4,
      envMapIntensity: 0.75,
    })
  );
  const matAgedWood = track(
    new THREE.MeshStandardMaterial({
      color: 0x573d29,
      normalMap: textures.furnitureWoodNormal,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.68,
      metalness: 0.05,
      envMapIntensity: 0.95,
    })
  );
  const matFountainStone = track(
    new THREE.MeshStandardMaterial({
      color: 0x5a6068,
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: 0.65,
    })
  );
  const matIron = track(
    new THREE.MeshStandardMaterial({
      color: 0x24282e,
      roughness: 0.4,
      metalness: 0.84,
      envMapIntensity: 1.45,
    })
  );
  const matRust = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.rustedMetal,
      normalMap: textures.rustedMetalNormal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: textures.rustedMetalRoughness,
      roughness: 0.94,
      metalness: 0.58,
      envMapIntensity: 1.32,
    })
  );
  const matBrass = track(
    new THREE.MeshStandardMaterial({
      color: 0xc99c4c,
      roughness: 0.22,
      metalness: 0.9,
      envMapIntensity: 1.65,
    })
  );
  const matFabric = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x5e2b2b,
      roughness: 0.92,
      metalness: 0.0,
      sheen: 0.72,
      sheenRoughness: 0.68,
      sheenColor: new THREE.Color(0x964444),
    })
  );
  const matVelvet = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x2a3d38,
      roughness: 0.88,
      metalness: 0.02,
      sheen: 0.82,
      sheenRoughness: 0.62,
      sheenColor: new THREE.Color(0x4f786e),
    })
  );
  const matCeramic = track(
    new THREE.MeshStandardMaterial({
      color: 0xc8c5bc,
      roughness: 0.24,
      metalness: 0.06,
    })
  );
  const matPillow = track(
    new THREE.MeshStandardMaterial({
      color: 0xbcb2a2,
      roughness: 0.9,
    })
  );
  const matCeiling = track(
    new THREE.MeshStandardMaterial({
      color: 0x272320,
      roughness: 0.92,
      metalness: 0.0,
    })
  );
  const matGrass = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.grassSoil,
      roughness: 0.94,
      metalness: 0.0,
    })
  );
  const matFoliage = track(
    new THREE.MeshStandardMaterial({
      color: 0x1d3122,
      roughness: 0.88,
      metalness: 0.0,
    })
  );
  const matEmber = track(
    new THREE.MeshStandardMaterial({
      color: 0xff7028,
      emissive: 0xe64c12,
      emissiveIntensity: 1.4,
      roughness: 0.7,
    })
  );
  const matPainting = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.paintingCanvas,
      roughness: 0.65,
      metalness: 0.04,
    })
  );
  const matBookSpines = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: textures.bookSpines,
      roughness: 0.62,
      metalness: 0.08,
      clearcoat: 0.14,
      envMapIntensity: 0.9,
    })
  );
  const matSheetMusic = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.sheetMusic,
      roughness: 0.88,
      metalness: 0.02,
    })
  );
  const matGlass = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x6f8ca0,
      roughness: 0.16,
      metalness: 0.1,
      transparent: true,
      opacity: isSoftwareGl ? 0.34 : 0.44,
      depthWrite: false,
    })
  );
  const matWinGlow = track(
    new THREE.MeshStandardMaterial({
      color: 0xffd796,
      emissive: 0xd98932,
      emissiveIntensity: 1.35,
      roughness: 0.24,
      transparent: true,
      opacity: 0.76,
    })
  );
  const matWinNight = track(
    new THREE.MeshStandardMaterial({
      color: 0x2e455c,
      emissive: 0x3b5878,
      emissiveIntensity: 0.62,
      roughness: 0.18,
      transparent: true,
      opacity: 0.68,
    })
  );
  const matContactShadow = track(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    })
  );
  const matInvisibleHit = track(
    new THREE.MeshBasicMaterial({
      visible: false,
    })
  );

  const shadowDiscGeo = track(new THREE.CircleGeometry(1, 14));
  const addContactShadow = (x: number, y: number, z: number, radius: number) => {
    const disc = new THREE.Mesh(shadowDiscGeo, matContactShadow);
    disc.rotation.x = -Math.PI / 2;
    disc.scale.set(radius, radius, 1);
    disc.position.set(x, y + 0.015, z);
    root.add(disc);
  };

  // =========================================================================
  // 1. EXPANSIVE OUTDOOR GROUND, COBBLESTONE PATHS, GARAGE SHELTER & FOREST
  // =========================================================================
  const outdoorGround = new THREE.Mesh(track(new THREE.PlaneGeometry(180, 180)), matGrass);
  outdoorGround.rotation.x = -Math.PI / 2;
  outdoorGround.position.set(0, -0.02, 8);
  outdoorGround.receiveShadow = true;
  root.add(outdoorGround);

  // Courtyard & Forest Pathway wet cobblestone drive (offset +0.02 above grass)
  const courtyardWalk = new THREE.Mesh(track(new THREE.BoxGeometry(10.5, 0.04, 24)), matCobblestone);
  courtyardWalk.position.set(0, 0.0, 25);
  courtyardWalk.receiveShadow = true;
  root.add(courtyardWalk);

  // West Garden cobblestone walkway leading from Courtyard to the Stone Well
  const gardenPath = new THREE.Mesh(track(new THREE.BoxGeometry(18, 0.04, 2.8)), matCobblestone);
  gardenPath.position.set(-14, 0.0, 16.8);
  gardenPath.receiveShadow = true;
  root.add(gardenPath);

  // East Courtyard connector road leading to the Garage
  const eastDrive = new THREE.Mesh(track(new THREE.BoxGeometry(18, 0.04, 3.2)), matCobblestone);
  eastDrive.position.set(13.5, 0.0, 16.5);
  eastDrive.receiveShadow = true;
  root.add(eastDrive);

  const garageDriveConnector = new THREE.Mesh(track(new THREE.BoxGeometry(4.2, 0.04, 22)), matCobblestone);
  garageDriveConnector.position.set(21.5, 0.0, 6.5);
  garageDriveConnector.receiveShadow = true;
  root.add(garageDriveConnector);

  // Garage Concrete Apron + Open-Bay Brick & Timber Garage Shelter Roof
  const garageApron = new THREE.Mesh(track(new THREE.BoxGeometry(12.2, 0.05, 13.0)), matConcrete);
  garageApron.position.set(22, 0.0, -8.2);
  garageApron.receiveShadow = true;
  root.add(garageApron);

  // Garage Carport Timber Roof & Overhead Beams (gives the Garage real 3D architectural enclosure)
  const garageRoof = new THREE.Mesh(track(new THREE.BoxGeometry(11.6, 0.24, 11.4)), matDarkWood);
  garageRoof.position.set(21.8, 3.72, -8.4);
  garageRoof.rotation.z = -0.06;
  const garageBackWall = new THREE.Mesh(track(new THREE.BoxGeometry(11.2, 3.6, 0.3)), matBrick);
  garageBackWall.position.set(21.8, 1.8, -14.0);
  const garageBeam1 = new THREE.Mesh(track(new THREE.BoxGeometry(11.0, 0.24, 0.24)), matAgedWood);
  garageBeam1.position.set(21.8, 3.45, -3.2);
  const garageBeam2 = new THREE.Mesh(track(new THREE.BoxGeometry(11.0, 0.24, 0.24)), matAgedWood);
  garageBeam2.position.set(21.8, 3.45, -8.4);
  root.add(garageRoof, garageBackWall, garageBeam1, garageBeam2);

  // Decorative Iron Garden Arbor framing the entrance to the Overgrown Garden
  {
    const arbor = new THREE.Group();
    arbor.position.set(-16.8, 0, 16.8);
    const aPostGeo = track(new THREE.CylinderGeometry(0.08, 0.1, 3.1, 6));
    const p1 = new THREE.Mesh(aPostGeo, matIron);
    p1.position.set(0, 1.55, -1.65);
    const p2 = new THREE.Mesh(aPostGeo, matIron);
    p2.position.set(0, 1.55, 1.65);
    const archTop = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.18, 3.55)), matIron);
    archTop.position.set(0, 3.15, 0);
    arbor.add(p1, p2, archTop);
    root.add(arbor);
  }

  // Instanced Pine Trees surrounding the estate (natural perimeter beyond iron fence)
  const trunkGeo = track(new THREE.CylinderGeometry(0.24, 0.38, 3.8, 7));
  const crownGeo1 = track(new THREE.ConeGeometry(2.1, 5.8, 7));
  const crownGeo2 = track(new THREE.ConeGeometry(1.5, 4.4, 7));
  const matTreeTrunk = track(new THREE.MeshStandardMaterial({ color: 0x2b1e16, roughness: 0.9 }));
  const matTreeNeedle = track(new THREE.MeshStandardMaterial({ color: 0x16241a, roughness: 0.88 }));

  const treeCoords: { x: number; z: number; s: number }[] = [];
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < 68; i++) {
    const angle = (i / 68) * Math.PI * 2 + (rand() - 0.5) * 0.14;
    const dist = 34 + rand() * 24;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist + 6;
    if (z > 28 && Math.abs(x) < 5.4) continue;
    treeCoords.push({ x, z, s: 0.85 + rand() * 0.45 });
  }
  // Garden ornamental dark cypresses along outer west lawn (clear of garden paths & well)
  for (let i = 0; i < 5; i++) {
    treeCoords.push({ x: -26.2, z: -6 + i * 7.2, s: 0.72 + (i % 3) * 0.12 });
  }

  const trunkInst = new THREE.InstancedMesh(trunkGeo, matTreeTrunk, treeCoords.length);
  const crown1Inst = new THREE.InstancedMesh(crownGeo1, matTreeNeedle, treeCoords.length);
  const crown2Inst = new THREE.InstancedMesh(crownGeo2, matTreeNeedle, treeCoords.length);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  treeCoords.forEach((t, idx) => {
    dummy.position.set(t.x, 1.9 * t.s, t.z);
    dummy.scale.set(t.s, t.s, t.s);
    dummy.rotation.y = idx * 1.1;
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(t.x, 5.2 * t.s, t.z);
    dummy.updateMatrix();
    crown1Inst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(t.x, 7.8 * t.s, t.z);
    dummy.updateMatrix();
    crown2Inst.setMatrixAt(idx, dummy.matrix);

    tint.setRGB(0.85 + (idx % 4) * 0.06, 0.92 + (idx % 3) * 0.05, 0.86);
    crown1Inst.setColorAt(idx, tint);
    crown2Inst.setColorAt(idx, tint);
  });
  trunkInst.castShadow = true;
  trunkInst.receiveShadow = true;
  crown1Inst.castShadow = true;
  crown1Inst.receiveShadow = true;
  crown2Inst.castShadow = true;
  crown2Inst.receiveShadow = true;
  trunkInst.computeBoundingSphere();
  crown1Inst.computeBoundingSphere();
  crown2Inst.computeBoundingSphere();
  root.add(trunkInst, crown1Inst, crown2Inst);

  // =========================================================================
  // 2. FLOORS & CEILINGS WITH REAL STAIRWELL CUTOUTS + ROOF / FACADE
  // =========================================================================
  const floorMatMap = {
    wood: matWoodFloor,
    carpet: matCarpet,
    tile: matTile,
    concrete: matConcrete,
    stone: matConcrete,
    grass: matGrass,
  };

  const addSlabWithCutouts = (
    baseRect: Rect2D,
    yCenter: number,
    thickness: number,
    mat: THREE.Material,
    cutouts: SlabCutoutDef[],
    receiveShadow: boolean
  ) => {
    let rects: Rect2D[] = [baseRect];
    for (const c of cutouts) {
      const next: Rect2D[] = [];
      for (const r of rects) {
        next.push(...subtractRect(r, c));
      }
      rects = next;
    }
    for (const r of rects) {
      const rw = r.maxX - r.minX;
      const rd = r.maxZ - r.minZ;
      if (rw < 0.05 || rd < 0.05) continue;
      const slabGeo = track(new THREE.BoxGeometry(rw, thickness, rd));
      applyProportionalBoxUVs(slabGeo, rw, thickness, rd, {
        tileWidthMeters: 3.6,
        tileHeightMeters: 3.6,
      });
      const mesh = new THREE.Mesh(slabGeo, mat);
      mesh.position.set((r.minX + r.maxX) * 0.5, yCenter, (r.minZ + r.maxZ) * 0.5);
      mesh.receiveShadow = receiveShadow;
      root.add(mesh);
    }
  };

  for (const room of blueprint.rooms) {
    if (room.floor === 'outdoor') continue;
    const baseRect: Rect2D = {
      minX: room.minX,
      maxX: room.maxX,
      minZ: room.minZ,
      maxZ: room.maxZ,
    };

    const floorCutouts = blueprint.slabCutouts.filter(
      (c) => c.floor === room.floor && c.kind === 'floor'
    );
    // Floor slab spans [room.y - 0.10, room.y]; ceiling slab below spans [room.y - 0.20, room.y - 0.12] -> guaranteed 2cm clearance, zero Z-fighting
    addSlabWithCutouts(baseRect, room.y - 0.05, 0.10, floorMatMap[room.floorMaterial], floorCutouts, true);

    if (room.id !== 'balcony') {
      const ceilCutouts = blueprint.slabCutouts.filter(
        (c) => c.floor === room.floor && c.kind === 'ceiling'
      );
      addSlabWithCutouts(baseRect, room.y + FLOOR_HEIGHT - 0.16, 0.08, matCeiling, ceilCutouts, false);
    }
  }

  // Exposed wooden attic roof rafters & overhead beams across Attic
  {
    const atticTopY = FLOOR_HEIGHT * 3 - 0.25;
    const rafterGeo = track(new THREE.BoxGeometry(27.6, 0.24, 0.26));
    for (let z = -7; z <= 7; z += 3.5) {
      const beam = new THREE.Mesh(rafterGeo, matDarkWood);
      beam.position.set(0, atticTopY, z);
      root.add(beam);
    }
  }

  // Overhead industrial steam/water pipes, concrete ceiling joists & dangling wires in Basement
  {
    const pipeY = -0.34;
    const longPipeGeo = track(new THREE.CylinderGeometry(0.11, 0.11, 23, 8));
    const smallPipeGeo = track(new THREE.CylinderGeometry(0.055, 0.055, 22, 6));
    for (const px of [-2.9, 2.9]) {
      const pipe = new THREE.Mesh(longPipeGeo, matRust);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(px, pipeY, 0);
      root.add(pipe);

      const pipe2 = new THREE.Mesh(smallPipeGeo, matIron);
      pipe2.rotation.x = Math.PI / 2;
      pipe2.position.set(px + (px < 0 ? 0.24 : -0.24), pipeY - 0.14, 0);
      root.add(pipe2);
    }
    // Cross-corridor basement ceiling joists batched as a single InstancedMesh
    const joistGeo = track(new THREE.BoxGeometry(6.8, 0.22, 0.26));
    const joistZ = [-10, -6, -2, 2, 6, 10];
    const joistInst = new THREE.InstancedMesh(joistGeo, matConcrete, joistZ.length);
    const jDummy = new THREE.Object3D();
    for (let i = 0; i < joistZ.length; i++) {
      jDummy.position.set(0, -0.26, joistZ[i]);
      jDummy.rotation.set(0, 0, 0);
      jDummy.scale.set(1, 1, 1);
      jDummy.updateMatrix();
      joistInst.setMatrixAt(i, jDummy.matrix);
    }
    joistInst.computeBoundingSphere();
    root.add(joistInst);

    // Exposed dark oak corridor ceiling beams on Ground & Upper hallways batched as a single InstancedMesh
    const hallBeamGeo = track(new THREE.BoxGeometry(7.2, 0.18, 0.24));
    const beamFloors = [FLOOR_HEIGHT - 0.24, FLOOR_HEIGHT * 2 - 0.24];
    const beamZs = [-8.5, -4.5, 4.2, 8.2, 11.4];
    const hallBeamInst = new THREE.InstancedMesh(hallBeamGeo, matDarkWood, beamFloors.length * beamZs.length);
    let bIdx = 0;
    for (const fy of beamFloors) {
      for (const bz of beamZs) {
        jDummy.position.set(0, fy, bz);
        jDummy.rotation.set(0, 0, 0);
        jDummy.scale.set(1, 1, 1);
        jDummy.updateMatrix();
        hallBeamInst.setMatrixAt(bIdx++, jDummy.matrix);
      }
    }
    hallBeamInst.computeBoundingSphere();
    root.add(hallBeamInst);
  }

  // Underground Tunnel Arched Concrete Ribs & Chained Storm Culvert Exit (storage_tunnels)
  {
    const tunnelBaseY = -FLOOR_HEIGHT;
    const ribSideGeo = track(new THREE.BoxGeometry(0.36, FLOOR_HEIGHT - 0.2, 0.45));
    const ribTopGeo = track(new THREE.BoxGeometry(0.36, 0.45, 7.8));
    for (const rx of [-17.5, -19.8, -22.1]) {
      const ribN = new THREE.Mesh(ribSideGeo, matBrick);
      ribN.position.set(rx, tunnelBaseY + FLOOR_HEIGHT * 0.5, -11.65);
      const ribS = new THREE.Mesh(ribSideGeo, matBrick);
      ribS.position.set(rx, tunnelBaseY + FLOOR_HEIGHT * 0.5, -4.35);
      const ribTop = new THREE.Mesh(ribTopGeo, matBrick);
      ribTop.position.set(rx, tunnelBaseY + FLOOR_HEIGHT - 0.35, -8.0);
      root.add(ribN, ribS, ribTop);
    }
    // Moonlit escape culvert grate bars on far west tunnel bulkhead (x = -23.72)
    const grateGlow = new THREE.Mesh(
      track(new THREE.PlaneGeometry(2.6, 2.5)),
      track(new THREE.MeshBasicMaterial({ color: 0x3f5e7d, transparent: true, opacity: 0.42 }))
    );
    grateGlow.rotation.y = Math.PI / 2;
    grateGlow.position.set(-23.78, tunnelBaseY + 1.4, -8.0);
    root.add(grateGlow);
    const barGeo = track(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 6));
    for (let i = 0; i < 7; i++) {
      const bar = new THREE.Mesh(barGeo, matIron);
      bar.position.set(-23.62, tunnelBaseY + 1.4, -9.2 + i * 0.4);
      root.add(bar);
    }
  }

  // Pitched Gothic Slate Roof over Mansion (cleanly fitted over the 28x28m footprint + cornice trim)
  const roofGroup = new THREE.Group();
  const roofMainGeo = track(new THREE.ConeGeometry(20.4, 5.8, 4));
  const roofMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: textures.roofSlate,
      normalMap: textures.roofSlateNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.62,
      metalness: 0.14,
      clearcoat: 0.34,
      clearcoatRoughness: 0.28,
      envMapIntensity: 1.05,
    })
  );
  const roofMesh = new THREE.Mesh(roofMainGeo, roofMat);
  roofMesh.rotation.y = Math.PI / 4;
  roofMesh.position.set(0, FLOOR_HEIGHT * 3 + 2.85, 0);
  const cornice = new THREE.Mesh(track(new THREE.BoxGeometry(28.8, 0.38, 28.8)), matDarkWood);
  cornice.position.set(0, FLOOR_HEIGHT * 3 + 0.08, 0);
  roofGroup.add(roofMesh, cornice);

  const chimneyGeo = track(new THREE.BoxGeometry(1.6, 5.2, 1.6));
  applyProportionalBoxUVs(chimneyGeo, 1.6, 5.2, 1.6, {
    tileWidthMeters: 3.4,
    tileHeightMeters: 3.4,
  });
  const chim1 = new THREE.Mesh(chimneyGeo, matBrick);
  chim1.position.set(-10.5, FLOOR_HEIGHT * 3 + 2.4, -3);
  const chim2 = new THREE.Mesh(chimneyGeo, matBrick);
  chim2.position.set(10.5, FLOOR_HEIGHT * 3 + 2.4, -4);
  roofGroup.add(chim1, chim2);

  // Front Porch Columns, Coach Lanterns & Pediment
  const colGeo = track(new THREE.CylinderGeometry(0.28, 0.34, 4.1, 12));
  for (const px of [-3.6, -1.8, 1.8, 3.6]) {
    const col = new THREE.Mesh(colGeo, matConcrete);
    col.position.set(px, 2.05, 15.6);
    col.castShadow = true;
    roofGroup.add(col);
  }
  const lanternBulbMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffe2a8,
      emissive: 0xffa43c,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    })
  );
  const lanternCageGeo = track(new THREE.CylinderGeometry(0.14, 0.11, 0.28, 6));
  const lanternCapGeo = track(new THREE.ConeGeometry(0.18, 0.14, 6));
  for (const lx of [-1.8, 1.8]) {
    const bracket = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.08, 0.34)), matIron);
    bracket.position.set(lx, 2.75, 15.88);
    const glass = new THREE.Mesh(lanternCageGeo, lanternBulbMat);
    glass.position.set(lx, 2.6, 16.0);
    const cap = new THREE.Mesh(lanternCapGeo, matIron);
    cap.position.set(lx, 2.8, 16.0);
    roofGroup.add(bracket, glass, cap);
  }
  const porchSlab = new THREE.Mesh(track(new THREE.BoxGeometry(8.6, 0.25, 2.4)), matConcrete);
  porchSlab.position.set(0, 0.08, 15.1);
  roofGroup.add(porchSlab);

  // Pale harvest moon high behind the mansion silhouette
  const moonMesh = new THREE.Mesh(
    track(new THREE.CircleGeometry(4.2, 24)),
    track(new THREE.MeshBasicMaterial({ color: 0xdbe6f5, fog: false }))
  );
  moonMesh.position.set(14, 24, -22);
  roofGroup.add(moonMesh);

  root.add(roofGroup);

  // =========================================================================
  // 3. ARCHITECTURAL WINDOWS (Framed + Mullioned + Visible Inside & Outside)
  // =========================================================================
  for (const win of blueprint.windows) {
    const wg = new THREE.Group();
    wg.position.set(win.x, win.y, win.z);
    if (win.orientation === 'ew') {
      wg.rotation.y = Math.PI / 2;
    }

    const frameMat = win.greenhouse ? matIron : matDarkWood;
    const paneMat = win.glowing ? matWinGlow : matWinNight;
    // Pane sits slightly thicker than exterior brick wall (0.34) so BOTH interior and exterior faces render cleanly without Z-fighting
    const pane = new THREE.Mesh(
      track(new THREE.BoxGeometry(win.width - 0.16, win.height - 0.16, 0.42)),
      paneMat
    );
    wg.add(pane);

    // Outer frame rails + protruding sill
    const topRail = new THREE.Mesh(track(new THREE.BoxGeometry(win.width + 0.1, 0.12, 0.5)), frameMat);
    topRail.position.y = win.height * 0.5;
    const botSill = new THREE.Mesh(track(new THREE.BoxGeometry(win.width + 0.22, 0.14, 0.58)), frameMat);
    botSill.position.y = -win.height * 0.5;
    const leftStile = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, win.height, 0.48)), frameMat);
    leftStile.position.x = -win.width * 0.5;
    const rightStile = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, win.height, 0.48)), frameMat);
    rightStile.position.x = win.width * 0.5;
    // Cross mullions
    const mullionV = new THREE.Mesh(track(new THREE.BoxGeometry(0.07, win.height - 0.1, 0.46)), frameMat);
    const mullionH = new THREE.Mesh(track(new THREE.BoxGeometry(win.width - 0.1, 0.07, 0.46)), frameMat);
    wg.add(topRail, botSill, leftStile, rightStile, mullionV, mullionH);

    root.add(wg);
  }

  // =========================================================================
  // 3b. VOLUMETRIC LIGHT SHAFTS (Moonlit God-Rays, Stairwell Cascade & Tunnel Glow)
  // =========================================================================
  const volumetricShafts: MansionSceneAssets['volumetricShafts'] = [];
  const addVolumetricShaft = (
    x: number,
    y: number,
    z: number,
    width: number,
    length: number,
    rotX: number,
    rotY: number,
    rotZ: number,
    colorHex: number,
    baseOpacity: number,
    isMoon = true
  ) => {
    const shaftMat = track(
      new THREE.MeshBasicMaterial({
        color: colorHex,
        map: textures.volumetricBeam,
        transparent: true,
        opacity: baseOpacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const geo = track(new THREE.PlaneGeometry(width, length));
    const mesh = new THREE.Mesh(geo, shaftMat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rotX, rotY, rotZ);
    root.add(mesh);
    volumetricShafts.push({ mesh, mat: shaftMat, baseOpacity, isMoon });
  };

  // Dramatic moonlit god-rays pouring down through the Grand Staircase Atrium (Ref 3 & Ref 10)
  addVolumetricShaft(-0.55, 3.8, -1.6, 2.4, 7.6, 0.36, 0.14, 0.12, 0x9ec0e8, 0.17, true);
  addVolumetricShaft(0.55, 3.8, -1.9, 2.1, 7.4, 0.36, -0.18, -0.08, 0x92b6e2, 0.15, true);
  // Diagonal window moonbeams inside Guest Bedroom, Entrance Hall, Living Room, Kitchen, Upper Hall, Attic
  addVolumetricShaft(-10.8, 1.85, 11.8, 2.1, 4.4, -0.52, 0.12, 0.25, 0x8fb2dc, 0.13, true);
  addVolumetricShaft(0.0, 2.0, 12.6, 2.8, 4.5, -0.56, 0, 0, 0x9bbce4, 0.13, true);
  addVolumetricShaft(9.5, 1.9, 11.8, 2.2, 4.3, -0.54, -0.15, -0.2, 0x8fb2dc, 0.13, true);
  addVolumetricShaft(-11.2, 1.85, -8.5, 2.2, 4.4, 0.52, 0.32, -0.22, 0xa8c6ea, 0.14, true);
  addVolumetricShaft(0.0, FLOOR_HEIGHT + 2.0, 11.5, 2.5, 4.2, -0.54, 0, 0, 0x9ec0e8, 0.14, true);
  addVolumetricShaft(0.0, FLOOR_HEIGHT * 2 + 1.8, 7.6, 2.2, 4.0, -0.52, 0, 0, 0x9bbce4, 0.13, true);
  // Cold moonlit shaft slicing horizontally through Underground Tunnel culvert bars
  addVolumetricShaft(-21.6, -FLOOR_HEIGHT + 1.45, -8.0, 2.2, 4.8, 0, 0, Math.PI * 0.44, 0x7ba8d8, 0.18, true);

  // =========================================================================
  // 3c. REFLECTIVE WET PUDDLES, CORNER COBWEBS & ABANDONED DEBRIS
  // =========================================================================
  const matPuddle = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x26323c,
      alphaMap: textures.puddleMask,
      transparent: true,
      opacity: 0.74,
      roughness: 0.04,
      metalness: 0.58,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      ior: 1.333,
      reflectivity: 0.95,
      envMapIntensity: 2.8,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  const puddleGeo = track(new THREE.PlaneGeometry(1, 1));
  const puddleDefs: [number, number, number, number, number, number][] = [
    // Outdoor courtyard & driveway rain puddles
    [-2.4, 0.025, 22.8, 3.6, 2.5, 0.4],
    [2.8, 0.025, 26.2, 3.2, 2.2, -0.3],
    [13.2, 0.025, 16.5, 2.8, 2.0, 0.8],
    [21.4, 0.032, -2.5, 3.4, 2.6, 0.2],
    // Damp basement & tunnel puddles catching flashlight & pipe highlights
    [0.2, -FLOOR_HEIGHT + 0.014, 3.4, 2.8, 2.1, 0.5],
    [-0.6, -FLOOR_HEIGHT + 0.014, -4.8, 3.1, 2.2, -0.7],
    [-10.2, -FLOOR_HEIGHT + 0.014, -8.2, 2.6, 1.9, 0.2],
    [-19.5, -FLOOR_HEIGHT + 0.014, -7.8, 3.2, 2.3, 0.9],
    // Subtle damp leak in Kitchen & Entrance Hall
    [-9.2, 0.014, -7.4, 2.1, 1.6, 0.3],
    [0.8, 0.014, 12.2, 2.0, 1.5, -0.5],
  ];
  for (const [px, py, pz, sx, sz, ry] of puddleDefs) {
    const pMesh = new THREE.Mesh(puddleGeo, matPuddle);
    pMesh.rotation.x = -Math.PI / 2;
    pMesh.rotation.z = ry;
    pMesh.scale.set(sx, sz, 1);
    pMesh.position.set(px, py, pz);
    root.add(pMesh);
  }

  // Corner cobwebs in upper room corners & attic rafters
  const matCobweb = track(
    new THREE.MeshBasicMaterial({
      map: textures.cobweb,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const webGeo = track(new THREE.PlaneGeometry(1.45, 1.45));
  const webDefs: [number, number, number, number][] = [
    [-13.4, 3.05, 13.4, Math.PI * 0.25],
    [-7.1, 3.05, 6.2, -Math.PI * 0.75],
    [3.1, 3.1, 12.9, -Math.PI * 0.25],
    [-3.1, -0.65, 9.2, Math.PI * 0.25],
    [3.1, -0.65, -9.2, -Math.PI * 0.75],
    [-12.2, FLOOR_HEIGHT * 2 + 2.95, 6.5, Math.PI * 0.25],
    [12.2, FLOOR_HEIGHT * 2 + 2.95, -6.5, -Math.PI * 0.75],
  ];
  const webInst = new THREE.InstancedMesh(webGeo, matCobweb, webDefs.length);
  const decorDummy = new THREE.Object3D();
  for (let i = 0; i < webDefs.length; i++) {
    const [wx, wy, wz, ry] = webDefs[i];
    decorDummy.position.set(wx, wy, wz);
    decorDummy.rotation.set(0, ry, 0);
    decorDummy.scale.set(1, 1, 1);
    decorDummy.updateMatrix();
    webInst.setMatrixAt(i, decorDummy.matrix);
  }
  webInst.computeBoundingSphere();
  root.add(webInst);

  // Abandoned loose floorboard debris near baseboards batched as a single InstancedMesh
  const debrisGeo = track(new THREE.BoxGeometry(0.85, 0.035, 0.16));
  const debrisDefs: [number, number, number, number][] = [
    [-12.8, 0.02, 7.6, 0.42],
    [-2.7, 0.02, 9.4, -0.35],
    [2.6, 0.02, 6.2, 0.88],
    [-2.4, FLOOR_HEIGHT + 0.02, 6.5, 0.25],
    [2.4, FLOOR_HEIGHT + 0.02, -4.2, -0.64],
    [-4.5, FLOOR_HEIGHT * 2 + 0.02, 3.2, 0.5],
    [2.1, -FLOOR_HEIGHT + 0.02, 1.8, -0.45],
  ];
  const debrisInst = new THREE.InstancedMesh(debrisGeo, matAgedWood, debrisDefs.length);
  for (let i = 0; i < debrisDefs.length; i++) {
    const [dx, dy, dz, ry] = debrisDefs[i];
    decorDummy.position.set(dx, dy, dz);
    decorDummy.rotation.set(0, ry, 0);
    decorDummy.scale.set(1, 1, 1);
    decorDummy.updateMatrix();
    debrisInst.setMatrixAt(i, decorDummy.matrix);
  }
  debrisInst.computeBoundingSphere();
  root.add(debrisInst);

  // =========================================================================
  // 4. WALL SEGMENTS WITH FRAMED DOORWAYS, ARCHWAYS & WROUGHT-IRON PICKETS
  // =========================================================================
  const wallMatFor = (matType: WallSegmentDef['material']) => {
    switch (matType) {
      case 'brick':
        return matBrick;
      case 'concrete':
        return matConcrete;
      case 'wood':
        return matDarkWood;
      case 'iron_fence':
        return matIron;
      default:
        return matPlaster;
    }
  };

  const addWallBox = (
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    yBottom: number,
    height: number,
    thickness: number,
    mat: THREE.Material,
    isDoorHeader = false
  ) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.05 || height < 0.05) return;
    const geo = track(new THREE.BoxGeometry(len, height, thickness));
    if (mat === matPlaster) {
      applyProportionalBoxUVs(geo, len, height, thickness, {
        tileWidthMeters: 6.2,
        tileHeightMeters: FLOOR_HEIGHT,
        preserveVerticalBand: true,
        vMin: isDoorHeader ? 0.58 : 0,
        vMax: 1,
      });
    } else if (mat === matBrick || mat === matConcrete) {
      applyProportionalBoxUVs(geo, len, height, thickness, {
        tileWidthMeters: 8.5,
        tileHeightMeters: 5.5,
      });
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set((x1 + x2) * 0.5, yBottom + height * 0.5, (z1 + z2) * 0.5);
    mesh.rotation.y = -Math.atan2(dz, dx);
    mesh.receiveShadow = true;
    root.add(mesh);
  };

  const fencePicketMatrices: THREE.Matrix4[] = [];
  const picketDummy = new THREE.Object3D();

  for (const w of blueprint.walls) {
    if (w.material === 'iron_fence') {
      const dx = w.x2 - w.x1;
      const dz = w.z2 - w.z1;
      const len = Math.hypot(dx, dz);
      const angle = -Math.atan2(dz, dx);
      const fenceGroup = new THREE.Group();
      fenceGroup.position.set((w.x1 + w.x2) * 0.5, w.y, (w.z1 + w.z2) * 0.5);
      fenceGroup.rotation.y = angle;
      const curb = new THREE.Mesh(track(new THREE.BoxGeometry(len, 0.45, 0.34)), matBrick);
      curb.position.y = 0.225;
      fenceGroup.add(curb);
      const rail = track(new THREE.BoxGeometry(len, 0.08, 0.08));
      const topR = new THREE.Mesh(rail, matIron);
      topR.position.y = w.height - 0.15;
      const midR = new THREE.Mesh(rail, matIron);
      midR.position.y = 0.7;
      fenceGroup.add(topR, midR);

      const pillarCount = Math.max(2, Math.floor(len / 6) + 1);
      const pillarGeo = track(new THREE.BoxGeometry(0.45, w.height + 0.2, 0.45));
      for (let i = 0; i < pillarCount; i++) {
        const px = -len * 0.5 + (i / (pillarCount - 1)) * len;
        const p = new THREE.Mesh(pillarGeo, matBrick);
        p.position.set(px, (w.height + 0.2) * 0.5, 0);
        fenceGroup.add(p);
      }

      // Collect wrought-iron pickets for a single InstancedMesh
      const ux = dx / len;
      const uz = dz / len;
      const spacing = 0.75;
      for (let d = 0.6; d < len - 0.5; d += spacing) {
        picketDummy.position.set(w.x1 + ux * d, w.y + 1.65, w.z1 + uz * d);
        picketDummy.rotation.set(0, 0, 0);
        picketDummy.scale.set(1, 1, 1);
        picketDummy.updateMatrix();
        fencePicketMatrices.push(picketDummy.matrix.clone());
      }

      root.add(fenceGroup);
      continue;
    }

    const mat = wallMatFor(w.material);
    const opening = w.doorOpening ?? w.openArchway;
    if (!opening) {
      addWallBox(w.x1, w.z1, w.x2, w.z2, w.y, w.height, w.thickness, mat);
    } else {
      const dx = w.x2 - w.x1;
      const dz = w.z2 - w.z1;
      const len = Math.hypot(dx, dz);
      const ux = dx / len;
      const uz = dz / len;
      const startGap = Math.max(0, opening.centerOffset - opening.width * 0.5);
      const endGap = Math.min(len, opening.centerOffset + opening.width * 0.5);

      if (startGap > 0.08) {
        addWallBox(w.x1, w.z1, w.x1 + ux * startGap, w.z1 + uz * startGap, w.y, w.height, w.thickness, mat);
      }
      if (len - endGap > 0.08) {
        addWallBox(w.x1 + ux * endGap, w.z1 + uz * endGap, w.x2, w.z2, w.y, w.height, w.thickness, mat);
      }
      const topH = w.height - opening.height;
      if (topH > 0.05) {
        addWallBox(
          w.x1 + ux * startGap,
          w.z1 + uz * startGap,
          w.x1 + ux * endGap,
          w.z1 + uz * endGap,
          w.y + opening.height,
          topH,
          w.thickness,
          mat,
          true
        );
      }
      const jambGeo = track(new THREE.BoxGeometry(0.14, opening.height, w.thickness + 0.06));
      const j1 = new THREE.Mesh(jambGeo, matDarkWood);
      j1.position.set(w.x1 + ux * startGap, w.y + opening.height * 0.5, w.z1 + uz * startGap);
      j1.rotation.y = -Math.atan2(dz, dx);
      const j2 = new THREE.Mesh(jambGeo, matDarkWood);
      j2.position.set(w.x1 + ux * endGap, w.y + opening.height * 0.5, w.z1 + uz * endGap);
      j2.rotation.y = -Math.atan2(dz, dx);
      root.add(j1, j2);
    }
  }

  if (fencePicketMatrices.length > 0) {
    const picketGeo = track(new THREE.CylinderGeometry(0.028, 0.032, 2.55, 5));
    const picketInst = new THREE.InstancedMesh(picketGeo, matIron, fencePicketMatrices.length);
    picketInst.castShadow = true;
    for (let i = 0; i < fencePicketMatrices.length; i++) {
      picketInst.setMatrixAt(i, fencePicketMatrices[i]);
    }
    picketInst.computeBoundingSphere();
    root.add(picketInst);
  }

  // =========================================================================
  // 5. WALKABLE STAIRCASES WITH STEPS, HANDRAILS & STAIRWELL GUARDRAILS
  // =========================================================================
  for (const s of blueprint.stairs) {
    const stairGroup = new THREE.Group();
    const steps = 15;
    const width = s.maxX - s.minX;
    const depth = Math.abs(s.endCoord - s.startCoord);
    const stepD = depth / steps;
    const stepH = Math.abs(s.endY - s.startY) / steps;
    const stepGeo = track(new THREE.BoxGeometry(width - 0.1, stepH + 0.14, stepD + 0.05));
    const stepMat = s.id === 'stair_basement' ? matConcrete : matDarkWood;

    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const z = s.startCoord + (s.endCoord - s.startCoord) * t;
      const y = s.startY + (s.endY - s.startY) * t;
      const step = new THREE.Mesh(stepGeo, stepMat);
      step.position.set((s.minX + s.maxX) * 0.5, y - stepH * 0.5, z);
      step.receiveShadow = true;
      stairGroup.add(step);

      // Crimson carpet runner down the Grand Staircase
      if (s.id === 'stair_grand') {
        const runner = new THREE.Mesh(
          track(new THREE.BoxGeometry(width * 0.52, 0.03, stepD + 0.04)),
          matCarpet
        );
        runner.position.set((s.minX + s.maxX) * 0.5, y + 0.075, z);
        stairGroup.add(runner);
      }
    }

    // Sloped handrails & solid carpentry soffit underside
    const railLen = Math.hypot(s.endCoord - s.startCoord, s.endY - s.startY);
    const railPitch = Math.atan2(s.endY - s.startY, s.endCoord - s.startCoord);
    const soffit = new THREE.Mesh(track(new THREE.BoxGeometry(width - 0.06, 0.18, railLen)), stepMat);
    soffit.position.set(
      (s.minX + s.maxX) * 0.5,
      (s.startY + s.endY) * 0.5 - 0.24,
      (s.startCoord + s.endCoord) * 0.5
    );
    soffit.rotation.x = -railPitch;
    stairGroup.add(soffit);

    const railGeo = track(new THREE.BoxGeometry(0.1, 0.1, railLen));
    const railMat = s.id === 'stair_basement' ? matIron : matDarkWood;
    for (const rx of [s.minX + 0.08, s.maxX - 0.08]) {
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(rx, (s.startY + s.endY) * 0.5 + 0.92, (s.startCoord + s.endCoord) * 0.5);
      rail.rotation.x = -railPitch;
      stairGroup.add(rail);
    }
    root.add(stairGroup);
  }

  // Stairwell Upper & Attic Rim Balustrades (rails + InstancedMesh balustrade posts)
  const balustradePostMatrices: THREE.Matrix4[] = [];
  const postDummy = new THREE.Object3D();
  const addBalustrade = (x1: number, z1: number, x2: number, z2: number, y: number) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const g = new THREE.Group();
    g.position.set((x1 + x2) * 0.5, y, (z1 + z2) * 0.5);
    g.rotation.y = -Math.atan2(dz, dx);
    const topBar = new THREE.Mesh(track(new THREE.BoxGeometry(len, 0.09, 0.12)), matDarkWood);
    topBar.position.y = 1.02;
    const botBar = new THREE.Mesh(track(new THREE.BoxGeometry(len, 0.08, 0.1)), matDarkWood);
    botBar.position.y = 0.08;
    g.add(topBar, botBar);
    root.add(g);

    const postCount = Math.max(2, Math.floor(len / 0.65) + 1);
    for (let i = 0; i < postCount; i++) {
      const t = i / (postCount - 1);
      postDummy.position.set(x1 + dx * t, y + 0.55, z1 + dz * t);
      postDummy.rotation.set(0, 0, 0);
      postDummy.scale.set(1, 1, 1);
      postDummy.updateMatrix();
      balustradePostMatrices.push(postDummy.matrix.clone());
    }
  };
  // Grand Staircase Upper Hallway Rim
  addBalustrade(-2.12, -5.5, -2.12, 0.88, FLOOR_HEIGHT);
  addBalustrade(2.12, -5.5, 2.12, 0.88, FLOOR_HEIGHT);
  addBalustrade(-2.12, 0.88, 2.12, 0.88, FLOOR_HEIGHT);
  // Attic Stairwell Rim
  addBalustrade(-1.28, -12.72, -1.28, -7.1, FLOOR_HEIGHT * 2);
  addBalustrade(1.28, -12.72, 1.28, -7.1, FLOOR_HEIGHT * 2);
  addBalustrade(-1.28, -12.72, 1.28, -12.72, FLOOR_HEIGHT * 2);

  if (balustradePostMatrices.length > 0) {
    const postGeo = track(new THREE.CylinderGeometry(0.03, 0.035, 0.94, 6));
    const postInst = new THREE.InstancedMesh(postGeo, matAgedWood, balustradePostMatrices.length);
    postInst.castShadow = true;
    for (let i = 0; i < balustradePostMatrices.length; i++) {
      postInst.setMatrixAt(i, balustradePostMatrices[i]);
    }
    postInst.computeBoundingSphere();
    root.add(postInst);
  }

  // =========================================================================
  // 6. FUNCTIONAL SWINGING DOORS (Composite panel + recessed trim + brass handle + lock plate)
  // =========================================================================
  const doors = new Map<string, DoorRuntime>();
  const interactableMeshes: THREE.Object3D[] = [];

  for (const def of blueprint.doors) {
    const pivot = new THREE.Group();
    const isNS = def.orientation === 'ns';
    const hingeX = isNS ? def.x - def.width * 0.5 : def.x;
    const hingeZ = isNS ? def.z : def.z - def.width * 0.5;
    pivot.position.set(hingeX, def.y, hingeZ);
    if (!isNS) {
      pivot.rotation.y = -Math.PI / 2;
    }
    const baseRotY = pivot.rotation.y;

    const leafMat = def.floor === 'basement' || def.isGarage ? matRust : def.isSecret ? matDarkWood : matAgedWood;
    const panel = new THREE.Mesh(track(new THREE.BoxGeometry(def.width - 0.08, def.height - 0.04, 0.1)), leafMat);
    panel.position.set(def.width * 0.5, def.height * 0.5, 0);
    panel.castShadow = true;
    panel.receiveShadow = true;
    pivot.add(panel);

    const trimUpper = new THREE.Mesh(
      track(new THREE.BoxGeometry(def.width * 0.68, def.height * 0.34, 0.13)),
      matDarkWood
    );
    trimUpper.position.set(def.width * 0.5, def.height * 0.72, 0);
    const trimLower = new THREE.Mesh(
      track(new THREE.BoxGeometry(def.width * 0.68, def.height * 0.28, 0.13)),
      matDarkWood
    );
    trimLower.position.set(def.width * 0.5, def.height * 0.25, 0);
    pivot.add(trimUpper, trimLower);

    // Brass doorknob & lock escutcheon on both faces (subtle flush latch for secret panels)
    if (!def.isSecret) {
      const knobGeo = track(new THREE.SphereGeometry(0.065, 8, 8));
      const plateGeo = track(new THREE.BoxGeometry(0.07, 0.24, 0.14));
      const plate = new THREE.Mesh(plateGeo, def.locked ? matIron : matBrass);
      plate.position.set(def.width - 0.24, 1.04, 0);
      const k1 = new THREE.Mesh(knobGeo, matBrass);
      k1.position.set(def.width - 0.24, 1.08, 0.09);
      const k2 = new THREE.Mesh(knobGeo, matBrass);
      k2.position.set(def.width - 0.24, 1.08, -0.09);
      pivot.add(plate, k1, k2);
    } else {
      const latch = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.16, 0.14)), matBrass);
      latch.position.set(def.width - 0.24, 1.12, 0);
      pivot.add(latch);
    }

    // Physical removable barriers (nailed timber planks for Claw Hammer / bolted plate for Screwdriver)
    let barrierGroup: THREE.Group | undefined;
    if (def.barrierType === 'boards') {
      barrierGroup = new THREE.Group();
      const plankGeo = track(new THREE.BoxGeometry(def.width * 0.96, 0.18, 0.06));
      const nailGeo = track(new THREE.CylinderGeometry(0.014, 0.014, 0.09, 6));
      for (const cfg of [
        { y: 1.65, rotZ: 0.16 },
        { y: 1.05, rotZ: -0.14 },
      ]) {
        for (const sideZ of [-0.09, 0.09]) {
          const plank = new THREE.Mesh(plankGeo, matAgedWood);
          plank.position.set(def.width * 0.5, cfg.y, sideZ);
          plank.rotation.z = cfg.rotZ;
          barrierGroup.add(plank);
          for (const nx of [0.24, def.width - 0.24]) {
            const nail = new THREE.Mesh(nailGeo, matIron);
            nail.rotation.x = Math.PI / 2;
            nail.position.set(nx, cfg.y, sideZ * 1.15);
            barrierGroup.add(nail);
          }
        }
      }
      pivot.add(barrierGroup);
    } else if (def.barrierType === 'bolted_panel') {
      barrierGroup = new THREE.Group();
      const plateGeo = track(new THREE.BoxGeometry(def.width * 0.72, 1.45, 0.16));
      const cover = new THREE.Mesh(plateGeo, matIron);
      cover.position.set(def.width * 0.5, 1.28, 0);
      barrierGroup.add(cover);
      const screwGeo = track(new THREE.CylinderGeometry(0.028, 0.028, 0.2, 8));
      for (const sx of [def.width * 0.22, def.width * 0.78]) {
        for (const sy of [0.72, 1.82]) {
          const screw = new THREE.Mesh(screwGeo, matBrass);
          screw.rotation.x = Math.PI / 2;
          screw.position.set(sx, sy, 0);
          barrierGroup.add(screw);
        }
      }
      pivot.add(barrierGroup);
    }

    const hitMesh = new THREE.Mesh(
      track(new THREE.BoxGeometry(def.width, def.height, 0.45)),
      matInvisibleHit
    );
    hitMesh.position.set(def.width * 0.5, def.height * 0.5, 0);
    hitMesh.userData = { interactKind: 'door', id: def.id };
    pivot.add(hitMesh);
    interactableMeshes.push(hitMesh);

    root.add(pivot);
    doors.set(def.id, {
      def: { ...def },
      pivot,
      colliderMesh: hitMesh,
      barrierGroup,
      currentAngle: baseRotY,
      targetAngle: baseRotY,
    });
  }

  // =========================================================================
  // 7. HIDING SPOTS (Composite Wardrobes, Closets, Under-Beds, Lockers)
  // =========================================================================
  const hidingMeshes: THREE.Mesh[] = [];
  const hidingSpots = new Map<string, HidingSpotRuntime>();

  const buildWardrobe = (spot: HidingSpotDef) => {
    const g = new THREE.Group();
    g.position.set(spot.position.x, spot.position.y, spot.position.z);
    // Orient local +Z (front double doors) directly toward exitPosition into the room
    const frontYaw = Math.atan2(
      spot.exitPosition.x - spot.position.x,
      spot.exitPosition.z - spot.position.z
    );
    g.rotation.y = frontYaw;
    const isSteel = spot.type === 'cabinet';
    const bodyMat = isSteel ? matRust : matDarkWood;
    const doorMat = isSteel ? matIron : matAgedWood;

    // Hollow 3D cabinet shell so opening doors reveals a real interior & player sees doors swing open
    const backPanel = new THREE.Mesh(track(new THREE.BoxGeometry(1.45, 2.35, 0.06)), bodyMat);
    backPanel.position.set(0, 1.18, -0.43);
    const leftSide = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 2.35, 0.92)), bodyMat);
    leftSide.position.set(-0.7, 1.18, 0);
    const rightSide = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 2.35, 0.92)), bodyMat);
    rightSide.position.set(0.7, 1.18, 0);
    const basePanel = new THREE.Mesh(track(new THREE.BoxGeometry(1.45, 0.1, 0.92)), bodyMat);
    basePanel.position.set(0, 0.05, 0);
    const crown = new THREE.Mesh(track(new THREE.BoxGeometry(1.58, 0.16, 1.04)), doorMat);
    crown.position.y = 2.36;

    const hGeo = track(new THREE.CylinderGeometry(0.02, 0.02, 0.18, 6));
    const doorLeafGeo = track(new THREE.BoxGeometry(0.66, 2.08, 0.06));

    const leftDoorPivot = new THREE.Group();
    leftDoorPivot.position.set(-0.67, 1.16, 0.46);
    const dL = new THREE.Mesh(doorLeafGeo, doorMat);
    dL.position.set(0.33, 0, 0);
    const hL = new THREE.Mesh(hGeo, matBrass);
    hL.position.set(0.58, 0, 0.05);
    leftDoorPivot.add(dL, hL);

    const rightDoorPivot = new THREE.Group();
    rightDoorPivot.position.set(0.67, 1.16, 0.46);
    const dR = new THREE.Mesh(doorLeafGeo, doorMat);
    dR.position.set(-0.33, 0, 0);
    const hR = new THREE.Mesh(hGeo, matBrass);
    hR.position.set(-0.58, 0, 0.05);
    rightDoorPivot.add(dR, hR);

    g.add(backPanel, leftSide, rightSide, basePanel, crown, leftDoorPivot, rightDoorPivot);
    g.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    const hit = new THREE.Mesh(track(new THREE.BoxGeometry(1.6, 2.4, 1.2)), matInvisibleHit);
    hit.position.y = 1.2;
    hit.userData = { interactKind: 'hide', id: spot.id };
    g.add(hit);
    hidingMeshes.push(hit);
    interactableMeshes.push(hit);
    root.add(g);
    addContactShadow(spot.position.x, spot.position.y, spot.position.z, 1.0);

    hidingSpots.set(spot.id, {
      def: spot,
      group: g,
      leftDoorPivot,
      rightDoorPivot,
      currentOpenAmount: 0,
      targetOpenAmount: 0,
      autoCloseTimer: 0,
      hitMesh: hit,
    });
  };

  const buildHideBed = (spot: HidingSpotDef) => {
    const g = new THREE.Group();
    g.position.set(spot.position.x, spot.position.y, spot.position.z);
    // Orient headboard against -Z wall and open under-bed foot toward exitPosition (+Z)
    g.rotation.y = Math.atan2(
      spot.exitPosition.x - spot.position.x,
      spot.exitPosition.z - spot.position.z
    );
    const postGeo = track(new THREE.CylinderGeometry(0.06, 0.07, 1.85, 8));
    for (const [px, pz] of [[-0.95, -1.1], [0.95, -1.1], [-0.95, 1.1], [0.95, 1.1]]) {
      const p = new THREE.Mesh(postGeo, matDarkWood);
      p.position.set(px, 0.92, pz);
      g.add(p);
    }
    const frame = new THREE.Mesh(track(new THREE.BoxGeometry(1.96, 0.18, 2.24)), matDarkWood);
    frame.position.y = 0.74;
    const mattress = new THREE.Mesh(track(new THREE.BoxGeometry(1.86, 0.24, 2.12)), matFabric);
    mattress.position.y = 0.94;
    const headboard = new THREE.Mesh(track(new THREE.BoxGeometry(1.98, 1.35, 0.12)), matAgedWood);
    headboard.position.set(0, 1.1, -1.1);
    const pillow = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 0.16, 0.42)), matPillow);
    pillow.position.set(0, 1.12, -0.78);
    g.add(frame, mattress, headboard, pillow);
    g.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    const hit = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 1.85, 2.3)), matInvisibleHit);
    hit.position.y = 0.925;
    hit.userData = { interactKind: 'hide', id: spot.id };
    g.add(hit);
    hidingMeshes.push(hit);
    interactableMeshes.push(hit);
    root.add(g);
    addContactShadow(spot.position.x, spot.position.y, spot.position.z, 1.5);

    hidingSpots.set(spot.id, {
      def: spot,
      group: g,
      currentOpenAmount: 0,
      targetOpenAmount: 0,
      autoCloseTimer: 0,
      hitMesh: hit,
    });
  };

  for (const spot of blueprint.hidingSpots) {
    if (spot.type === 'under_bed') buildHideBed(spot);
    else buildWardrobe(spot);
  }

  // =========================================================================
  // 8. COMPOSITE FURNITURE & ENVIRONMENTAL DECORATIONS FROM UNIFIED REGISTRY
  // =========================================================================
  const buildProp = (p: PropDef) => {
    const g = new THREE.Group();
    g.position.set(p.x, p.y, p.z);
    if (p.yaw) g.rotation.y = p.yaw;

    const rot90 = Boolean(p.yaw && Math.abs(Math.sin(p.yaw)) > 0.7);
    const w = rot90 ? p.depth : p.width;
    const d = rot90 ? p.width : p.depth;
    const h = p.height;

    switch (p.kind) {
      case 'table': {
        const isIndustrial = p.floor === 'basement' || p.floor === 'outdoor';
        const topMat = isIndustrial ? matConcrete : matAgedWood;
        const legMat = isIndustrial ? matIron : matDarkWood;
        const top = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.08, d)), topMat);
        top.position.y = h - 0.04;
        const apron = new THREE.Mesh(track(new THREE.BoxGeometry(w - 0.14, 0.12, d - 0.14)), legMat);
        apron.position.y = h - 0.14;
        const legGeo = track(new THREE.CylinderGeometry(0.045, 0.032, h - 0.08, 8));
        for (const [lx, lz] of [
          [-w * 0.43, -d * 0.42],
          [w * 0.43, -d * 0.42],
          [-w * 0.43, d * 0.42],
          [w * 0.43, d * 0.42],
        ]) {
          const leg = new THREE.Mesh(legGeo, legMat);
          leg.position.set(lx, (h - 0.08) * 0.5, lz);
          g.add(leg);
        }
        g.add(top, apron);
        addContactShadow(p.x, p.y, p.z, Math.max(p.width, p.depth) * 0.62);
        break;
      }
      case 'bed': {
        const frame = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.22, d)), matDarkWood);
        frame.position.y = 0.36;
        const mattress = new THREE.Mesh(track(new THREE.BoxGeometry(w - 0.12, 0.24, d - 0.12)), matFabric);
        mattress.position.y = 0.58;
        const head = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, 0.12)), matIron);
        head.position.set(0, h * 0.5, d * 0.5 - 0.06);
        const foot = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.72, 0.1)), matIron);
        foot.position.set(0, 0.36, -d * 0.5 + 0.05);
        const pillow = new THREE.Mesh(track(new THREE.BoxGeometry(w * 0.58, 0.15, 0.38)), matPillow);
        pillow.position.set(0, 0.76, d * 0.5 - 0.36);
        g.add(frame, mattress, head, foot, pillow);
        addContactShadow(p.x, p.y, p.z, Math.max(p.width, p.depth) * 0.65);
        break;
      }
      case 'bookshelf': {
        const frame = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), matDarkWood);
        frame.position.y = h * 0.5;
        const crown = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.1, 0.1, d + 0.08)), matDarkWood);
        crown.position.y = h + 0.04;
        g.add(frame, crown);
        const shelfCount = 4;
        for (let s = 0; s < shelfCount; s++) {
          const sy = 0.45 + s * ((h - 0.72) / shelfCount);
          const plank = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.04, 0.05, d - 0.06)), matAgedWood);
          plank.position.set(0, sy - 0.16, 0);
          const books = new THREE.Mesh(
            track(new THREE.BoxGeometry(w + 0.04, 0.28, d - 0.24)),
            matBookSpines
          );
          books.position.set(0, sy, 0);
          g.add(plank, books);
        }
        break;
      }
      case 'cabinet': {
        const isMetal = p.floor === 'basement' || p.id.includes('archive');
        const body = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), isMetal ? matIron : matDarkWood);
        body.position.y = h * 0.5;
        const top = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.06, 0.08, d + 0.06)), isMetal ? matRust : matAgedWood);
        top.position.y = h + 0.02;
        const handle = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.08, 0.08, 0.22)), matBrass);
        handle.position.set(0, h * 0.65, 0);
        g.add(body, top, handle);
        addContactShadow(p.x, p.y, p.z, Math.max(p.width, p.depth) * 0.6);
        break;
      }
      case 'sofa': {
        const seat = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.34, d)), matVelvet);
        seat.position.y = 0.32;
        const back = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.62, d)), matVelvet);
        back.position.set(-w * 0.38, 0.64, 0);
        const arm1 = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.44, 0.2)), matDarkWood);
        arm1.position.set(0, 0.48, -d * 0.44);
        const arm2 = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.44, 0.2)), matDarkWood);
        arm2.position.set(0, 0.48, d * 0.44);
        g.add(seat, back, arm1, arm2);
        addContactShadow(p.x, p.y, p.z, Math.max(p.width, p.depth) * 0.6);
        break;
      }
      case 'chair': {
        const seat = new THREE.Mesh(track(new THREE.BoxGeometry(w * 0.85, 0.16, d * 0.85)), matFabric);
        seat.position.y = 0.42;
        const back = new THREE.Mesh(track(new THREE.BoxGeometry(w * 0.85, 0.55, 0.14)), matFabric);
        back.position.set(0, 0.72, -d * 0.35);
        const base = new THREE.Mesh(track(new THREE.BoxGeometry(w * 0.76, 0.34, d * 0.76)), matDarkWood);
        base.position.y = 0.17;
        g.add(seat, back, base);
        addContactShadow(p.x, p.y, p.z, 0.6);
        break;
      }
      case 'fireplace': {
        const hearth = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.22, 0.18, d + 0.32)), matConcrete);
        hearth.position.y = 0.09;
        const surround = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), matBrick);
        surround.position.y = h * 0.5;
        const mantel = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.3, 0.16, d + 0.24)), matDarkWood);
        mantel.position.y = h + 0.04;
        const firebox = new THREE.Mesh(track(new THREE.BoxGeometry(w * 0.58, 0.96, 0.28)), matIron);
        firebox.position.set(0, 0.62, -d * 0.42);
        const embers = new THREE.Mesh(track(new THREE.BoxGeometry(w * 0.46, 0.14, 0.22)), matEmber);
        embers.position.set(0, 0.24, -d * 0.46);
        const logGeo = track(new THREE.CylinderGeometry(0.065, 0.075, w * 0.42, 8));
        const log1 = new THREE.Mesh(logGeo, matDarkWood);
        log1.rotation.z = Math.PI * 0.5;
        log1.rotation.y = 0.14;
        log1.position.set(0, 0.32, -d * 0.46);
        const log2 = new THREE.Mesh(logGeo, matDarkWood);
        log2.rotation.z = Math.PI * 0.5;
        log2.rotation.y = -0.22;
        log2.position.set(0, 0.4, -d * 0.46);
        const andironGeo = track(new THREE.BoxGeometry(0.06, 0.26, 0.22));
        for (const ax of [-w * 0.22, w * 0.22]) {
          const iron = new THREE.Mesh(andironGeo, matIron);
          iron.position.set(ax, 0.28, -d * 0.52);
          g.add(iron);
        }
        g.add(hearth, surround, mantel, firebox, embers, log1, log2);
        break;
      }
      case 'bathtub': {
        const outer = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.58, d)), matCeramic);
        outer.position.y = 0.42;
        const rim = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.08, 0.08, d + 0.08)), matCeramic);
        rim.position.y = 0.72;
        const faucet = new THREE.Mesh(track(new THREE.CylinderGeometry(0.04, 0.05, 0.28, 8)), matBrass);
        faucet.position.set(0, 0.84, -d * 0.44);
        const feet = new THREE.Mesh(track(new THREE.BoxGeometry(w * 0.82, 0.14, d * 0.82)), matBrass);
        feet.position.y = 0.07;
        g.add(outer, rim, faucet, feet);
        break;
      }
      case 'piano': {
        const body = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 0.42, 1.5)), matIron);
        body.position.y = 0.84;
        const lid = new THREE.Mesh(track(new THREE.BoxGeometry(2.05, 0.06, 1.4)), matIron);
        lid.position.set(0, 1.25, -0.15);
        lid.rotation.x = -0.25;
        const propStick = new THREE.Mesh(track(new THREE.CylinderGeometry(0.015, 0.015, 0.52, 6)), matBrass);
        propStick.position.set(0.75, 1.12, 0.25);
        propStick.rotation.x = 0.18;
        const keys = new THREE.Mesh(track(new THREE.BoxGeometry(1.75, 0.06, 0.28)), matCeramic);
        keys.position.set(0, 0.78, 0.74);
        const sharps = new THREE.Mesh(track(new THREE.BoxGeometry(1.68, 0.03, 0.14)), matIron);
        sharps.position.set(0, 0.82, 0.67);
        const musicStand = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 0.32, 0.02)), matDarkWood);
        musicStand.position.set(0, 1.16, 0.48);
        musicStand.rotation.x = -0.18;
        const sheet = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.26, 0.015)), matSheetMusic);
        sheet.position.set(0, 1.17, 0.495);
        sheet.rotation.x = -0.18;
        const pLeg = track(new THREE.CylinderGeometry(0.06, 0.04, 0.74, 8));
        for (const [lx, lz] of [[-0.85, -0.6], [0.85, -0.6], [0, 0.6]]) {
          const l = new THREE.Mesh(pLeg, matIron);
          l.position.set(lx, 0.37, lz);
          g.add(l);
        }
        const pedalBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.05, 0.12)), matBrass);
        pedalBar.position.set(0, 0.08, 0.62);
        g.add(body, lid, propStick, keys, sharps, musicStand, sheet, pedalBar);
        addContactShadow(p.x, p.y, p.z, 1.45);
        break;
      }
      case 'stove': {
        const body = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.92, d)), matIron);
        body.position.y = 0.46;
        const pipe = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.14, 2.8, 8)), matRust);
        pipe.position.set(-0.2, 2.3, 0);
        const burner = new THREE.Mesh(track(new THREE.BoxGeometry(w * 0.75, 0.06, d * 0.75)), matRust);
        burner.position.y = 0.95;
        g.add(body, pipe, burner);
        break;
      }
      case 'boiler': {
        const drum = new THREE.Mesh(track(new THREE.CylinderGeometry(0.75, 0.82, 2.2, 12)), matRust);
        drum.position.y = 1.15;
        const chimney = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.22, 2.0, 8)), matIron);
        chimney.position.set(0, 2.9, 0);
        const gauge = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 10)), matBrass);
        gauge.rotation.x = Math.PI / 2;
        gauge.position.set(0, 1.55, 0.8);
        const grate = new THREE.Mesh(track(new THREE.BoxGeometry(0.65, 0.42, 0.12)), matEmber);
        grate.position.set(0, 0.55, 0.78);
        g.add(drum, chimney, gauge, grate);
        break;
      }
      case 'crib': {
        const base = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.12, d)), matAgedWood);
        base.position.y = 0.38;
        const mat = new THREE.Mesh(track(new THREE.BoxGeometry(w - 0.12, 0.12, d - 0.12)), matPillow);
        mat.position.y = 0.48;
        const railGeo = track(new THREE.BoxGeometry(w, 0.08, 0.08));
        const r1 = new THREE.Mesh(railGeo, matAgedWood);
        r1.position.set(0, 1.05, d * 0.46);
        const r2 = new THREE.Mesh(railGeo, matAgedWood);
        r2.position.set(0, 1.05, -d * 0.46);
        const slatGeo = track(new THREE.CylinderGeometry(0.025, 0.025, 0.98, 6));
        for (let i = -3; i <= 3; i++) {
          const s1 = new THREE.Mesh(slatGeo, matDarkWood);
          s1.position.set(i * 0.2, 0.56, d * 0.46);
          const s2 = new THREE.Mesh(slatGeo, matDarkWood);
          s2.position.set(i * 0.2, 0.56, -d * 0.46);
          g.add(s1, s2);
        }
        g.add(base, mat, r1, r2);
        break;
      }
      case 'clock': {
        const base = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.5, d)), matDarkWood);
        base.position.y = 0.25;
        const trunk = new THREE.Mesh(track(new THREE.BoxGeometry(w * 0.8, 1.4, d * 0.8)), matAgedWood);
        trunk.position.y = 1.2;
        const head = new THREE.Mesh(track(new THREE.BoxGeometry(w * 0.96, 0.62, d * 0.96)), matDarkWood);
        head.position.y = 2.18;
        const dial = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 12)), matBrass);
        dial.rotation.z = Math.PI / 2;
        dial.position.set(-w * 0.48, 2.18, 0);
        g.add(base, trunk, head, dial);
        break;
      }
      case 'crate_stack': {
        const c1 = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), matAgedWood);
        c1.position.y = h * 0.5;
        const band = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.04, 0.08, d + 0.04)), matDarkWood);
        band.position.y = h * 0.82;
        g.add(c1, band);
        addContactShadow(p.x, p.y, p.z, Math.max(w, d) * 0.65);
        break;
      }
      case 'barrel': {
        const bGeo = track(new THREE.CylinderGeometry(0.32, 0.34, h, 10));
        const b1 = new THREE.Mesh(bGeo, matRust);
        b1.position.set(-w * 0.22, h * 0.5, 0);
        const b2 = new THREE.Mesh(bGeo, matIron);
        b2.position.set(w * 0.22, h * 0.5, 0.08);
        g.add(b1, b2);
        addContactShadow(p.x, p.y, p.z, 0.8);
        break;
      }
      case 'planter': {
        const box = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.62, d)), matBrick);
        box.position.y = 0.31;
        const bush1 = new THREE.Mesh(track(new THREE.DodecahedronGeometry(0.56, 0)), matFoliage);
        bush1.position.set(-w * 0.2, 0.92, 0);
        const bush2 = new THREE.Mesh(track(new THREE.DodecahedronGeometry(0.48, 0)), matFoliage);
        bush2.position.set(w * 0.22, 0.86, 0.08);
        g.add(box, bush1, bush2);
        break;
      }
      case 'cell_bars': {
        const top = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.14, 0.16)), matIron);
        top.position.y = h - 0.1;
        const bot = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.14, 0.16)), matIron);
        bot.position.y = 0.07;
        g.add(top, bot);
        const barGeo = track(new THREE.CylinderGeometry(0.035, 0.035, h, 6));
        const count = Math.max(4, Math.floor(w / 0.36));
        for (let i = 0; i <= count; i++) {
          const b = new THREE.Mesh(barGeo, matRust);
          b.position.set(-w * 0.5 + (i / count) * w, h * 0.5, 0);
          g.add(b);
        }
        break;
      }
      case 'garden_bench': {
        const seat = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.14, d)), matConcrete);
        seat.position.y = 0.52;
        const leg1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.48, d * 0.82)), matBrick);
        leg1.position.set(-w * 0.36, 0.24, 0);
        const leg2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.48, d * 0.82)), matBrick);
        leg2.position.set(w * 0.36, 0.24, 0);
        g.add(seat, leg1, leg2);
        addContactShadow(p.x, p.y, p.z, Math.max(w, d) * 0.55);
        break;
      }
      case 'hedge': {
        const body = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), matFoliage);
        body.position.y = h * 0.5;
        const cap = new THREE.Mesh(track(new THREE.BoxGeometry(w - 0.16, 0.22, d - 0.16)), matFoliage);
        cap.position.y = h + 0.08;
        g.add(body, cap);
        break;
      }
      case 'garage_pillar': {
        const col = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), matBrick);
        col.position.y = h * 0.5;
        const cap = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.14, 0.18, d + 0.14)), matConcrete);
        cap.position.y = h - 0.05;
        g.add(col, cap);
        break;
      }
      case 'painting': {
        const frame = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), matDarkWood);
        const art = new THREE.Mesh(
          track(new THREE.BoxGeometry(w > d ? w - 0.14 : w + 0.02, h - 0.14, d > w ? d - 0.14 : d + 0.02)),
          matPainting
        );
        // Subtle unsettling tilt on abandoned mansion oil portraits (Ref 4 & Ref 9)
        const tilt = ((Math.round(p.x * 3 + p.z * 5) % 3) - 1) * 0.055;
        g.rotation.z = tilt;
        g.add(frame, art);
        break;
      }
    }

    if (p.kind !== 'painting') {
      g.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
    }
    root.add(g);
  };

  for (const prop of blueprint.props) {
    buildProp(prop);
  }

  // Animated swaying fixtures list + Entrance Hall Grand Chandelier & Victorian Ceiling Fan (Ref 1 & Ref 3)
  const swayingFixtures: MansionSceneAssets['swayingFixtures'] = [];
  {
    const chandPivot = new THREE.Group();
    chandPivot.position.set(0, FLOOR_HEIGHT - 0.18, 8.5);
    const chain = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.022, 0.65, 6)), matIron);
    chain.position.y = -0.32;
    const chand = new THREE.Group();
    chand.position.y = -0.68;
    const ring = new THREE.Mesh(track(new THREE.TorusGeometry(0.88, 0.055, 8, 18)), matBrass);
    ring.rotation.x = Math.PI / 2;
    const hub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.1, 0.45, 8)), matBrass);
    chand.add(ring, hub);
    const candleGeo = track(new THREE.CylinderGeometry(0.032, 0.036, 0.18, 8));
    const flameGeo = track(new THREE.SphereGeometry(0.042, 8, 8));
    const candleMat = track(new THREE.MeshStandardMaterial({ color: 0xe6dcc8, roughness: 0.75 }));
    const flameMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xffe49c,
        emissive: 0xffa73b,
        emissiveIntensity: 2.3,
        roughness: 0.15,
      })
    );
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const cx = Math.cos(a) * 0.86;
      const cz = Math.sin(a) * 0.86;
      const arm = new THREE.Mesh(candleGeo, candleMat);
      arm.position.set(cx, 0.11, cz);
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(cx, 0.24, cz);
      chand.add(arm, flame);
    }
    chandPivot.add(chain, chand);
    root.add(chandPivot);
    swayingFixtures.push({ group: chandPivot, phase: 0.2, amp: 0.022 });

    // Ornate fluted dark-oak Entrance Hall columns flanking the Grand Staircase opening
    const pilGeo = track(new THREE.CylinderGeometry(0.18, 0.22, FLOOR_HEIGHT - 0.18, 10));
    const capGeo = track(new THREE.BoxGeometry(0.52, 0.22, 0.52));
    for (const px of [-2.45, 2.45]) {
      const pil = new THREE.Mesh(pilGeo, matDarkWood);
      pil.position.set(px, (FLOOR_HEIGHT - 0.18) * 0.5, 1.4);
      pil.castShadow = true;
      pil.receiveShadow = true;
      const base = new THREE.Mesh(capGeo, matDarkWood);
      base.position.set(px, 0.11, 1.4);
      const cap = new THREE.Mesh(capGeo, matDarkWood);
      cap.position.set(px, FLOOR_HEIGHT - 0.26, 1.4);
      root.add(pil, base, cap);
    }
  }

  // Slow-turning Victorian Ceiling Fan above the two-story Grand Staircase Atrium (Ref 3)
  const ceilingFan = new THREE.Group();
  {
    ceilingFan.position.set(0, FLOOR_HEIGHT * 2 - 0.65, -2.0);
    const rod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.035, 0.035, 0.58, 8)), matIron);
    rod.position.y = 0.29;
    const motor = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.24, 0.2, 12)), matBrass);
    const bladeGeo = track(new THREE.BoxGeometry(1.25, 0.028, 0.22));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const blade = new THREE.Mesh(bladeGeo, matDarkWood);
      blade.position.set(Math.cos(a) * 0.72, -0.02, Math.sin(a) * 0.72);
      blade.rotation.y = -a;
      blade.rotation.x = 0.14;
      blade.castShadow = true;
      ceilingFan.add(blade);
    }
    ceilingFan.add(rod, motor);
    root.add(ceilingFan);
  }

  // Level-of-Detail (THREE.LOD) outdoor estate landmarks
  const lods: THREE.LOD[] = [];

  // Broken Stone Fountain in Courtyard (LOD0 high-detail 5-part < 26m, LOD1 low-poly silhouette >= 26m)
  {
    const lod = new THREE.LOD();
    lod.position.set(0, 0, 19.5);
    const hi = new THREE.Group();
    const basin = new THREE.Mesh(track(new THREE.CylinderGeometry(2.1, 2.3, 0.65, 18)), matFountainStone);
    basin.position.y = 0.325;
    const water = new THREE.Mesh(track(new THREE.CylinderGeometry(1.85, 1.85, 0.08, 16)), matGlass);
    water.position.y = 0.56;
    const ped = new THREE.Mesh(track(new THREE.CylinderGeometry(0.45, 0.62, 1.5, 14)), matFountainStone);
    ped.position.y = 1.1;
    const bowl = new THREE.Mesh(track(new THREE.CylinderGeometry(1.05, 0.35, 0.35, 16)), matFountainStone);
    bowl.position.y = 1.85;
    bowl.rotation.z = 0.12;
    hi.add(basin, water, ped, bowl);

    const lo = new THREE.Mesh(track(new THREE.CylinderGeometry(1.8, 2.2, 1.5, 8)), matFountainStone);
    lo.position.y = 0.75;

    lod.addLevel(hi, 0);
    lod.addLevel(lo, 26);
    root.add(lod);
    lods.push(lod);
  }

  // Stone Well in West Garden (LOD0 detailed 6-part < 24m, LOD1 simplified 2-part >= 24m)
  {
    const lod = new THREE.LOD();
    lod.position.set(-21.5, 0, 17.5);
    const hi = new THREE.Group();
    const rim = new THREE.Mesh(track(new THREE.CylinderGeometry(1.15, 1.22, 0.95, 12)), matBrick);
    rim.position.y = 0.48;
    const postGeo = track(new THREE.BoxGeometry(0.14, 1.9, 0.14));
    const p1 = new THREE.Mesh(postGeo, matDarkWood);
    p1.position.set(-1.0, 1.5, 0);
    const p2 = new THREE.Mesh(postGeo, matDarkWood);
    p2.position.set(1.0, 1.5, 0);
    const roof = new THREE.Mesh(track(new THREE.ConeGeometry(1.6, 1.1, 4)), matAgedWood);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 2.85;
    const crank = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.08, 2.0, 8)), matRust);
    crank.rotation.z = Math.PI / 2;
    crank.position.y = 1.55;
    hi.add(rim, p1, p2, roof, crank);

    const lo = new THREE.Group();
    const loRim = new THREE.Mesh(track(new THREE.CylinderGeometry(1.15, 1.22, 0.95, 6)), matBrick);
    loRim.position.y = 0.48;
    const loRoof = new THREE.Mesh(track(new THREE.ConeGeometry(1.6, 1.1, 4)), matAgedWood);
    loRoof.rotation.y = Math.PI / 4;
    loRoof.position.y = 2.85;
    lo.add(loRim, loRoof);

    lod.addLevel(hi, 0);
    lod.addLevel(lo, 24);
    root.add(lod);
    lods.push(lod);
  }

  // Flooded Water Plane in Basement Water Pump Room (drains when Puzzle 6 is solved!)
  const waterPlane = new THREE.Mesh(
    track(new THREE.PlaneGeometry(11.6, 7.6)),
    track(
      new THREE.MeshPhysicalMaterial({
        color: 0x16383d,
        normalMap: textures.concreteNormal,
        normalScale: new THREE.Vector2(0.14, 0.14),
        roughness: 0.08,
        metalness: 0.25,
        clearcoat: 0.96,
        clearcoatRoughness: 0.05,
        ior: 1.333,
        envMapIntensity: 2.3,
        transparent: true,
        opacity: 0.8,
      })
    )
  );
  waterPlane.rotation.x = -Math.PI / 2;
  waterPlane.position.set(10, -FLOOR_HEIGHT + 0.34, 0);
  waterPlane.receiveShadow = true;
  root.add(waterPlane);

  // =========================================================================
  // 9. MAIN IRON GATE (ENDING A) & VINTAGE ESCAPE SEDAN (ENDING B)
  // =========================================================================
  const buildGateLeaf = (isRight: boolean) => {
    const g = new THREE.Group();
    const dir = isRight ? -1 : 1;
    const top = new THREE.Mesh(track(new THREE.BoxGeometry(3.0, 0.12, 0.12)), matIron);
    top.position.set(dir * 1.5, 3.1, 0);
    const bot = new THREE.Mesh(track(new THREE.BoxGeometry(3.0, 0.14, 0.14)), matIron);
    bot.position.set(dir * 1.5, 0.35, 0);
    g.add(top, bot);
    const picketGeo = track(new THREE.CylinderGeometry(0.035, 0.04, 3.15, 6));
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Mesh(picketGeo, matIron);
      p.position.set(dir * (0.2 + i * 0.38), 1.72, 0);
      p.castShadow = true;
      g.add(p);
    }
    return g;
  };
  const mainGateLeft = buildGateLeaf(false);
  mainGateLeft.position.set(-3.1, 0, 32.0);
  const mainGateRight = buildGateLeaf(true);
  mainGateRight.position.set(3.1, 0, 32.0);
  root.add(mainGateLeft, mainGateRight);

  const gatePillarGeo = track(new THREE.BoxGeometry(0.85, 3.8, 0.85));
  for (const gx of [-3.55, 3.55]) {
    const gp = new THREE.Mesh(gatePillarGeo, matBrick);
    gp.position.set(gx, 1.9, 32.0);
    gp.castShadow = true;
    gp.receiveShadow = true;
    const cap = new THREE.Mesh(track(new THREE.BoxGeometry(1.05, 0.25, 1.05)), matConcrete);
    cap.position.set(gx, 3.9, 32.0);
    root.add(gp, cap);
  }

  // Vintage Escape Sedan inside the Garage Shelter
  const escapeCarGroup = new THREE.Group();
  escapeCarGroup.position.set(22.0, 0, -8.5);
  {
    const carBodyMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0x3b4846,
        roughness: 0.32,
        metalness: 0.68,
        clearcoat: 0.92,
        clearcoatRoughness: 0.12,
        envMapIntensity: 1.85,
      })
    );
    const tireMat = track(new THREE.MeshStandardMaterial({ color: 0x161719, roughness: 0.9 }));
    const headLightMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xfff0c4,
        emissive: 0xffd27a,
        emissiveIntensity: 0.55,
        roughness: 0.2,
      })
    );
    const tailLightMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xb82424,
        emissive: 0x991b1b,
        emissiveIntensity: 0.85,
        roughness: 0.22,
      })
    );
    const chassis = new THREE.Mesh(track(new THREE.BoxGeometry(2.05, 0.68, 4.4)), carBodyMat);
    chassis.position.y = 0.68;
    const cabin = new THREE.Mesh(track(new THREE.BoxGeometry(1.78, 0.64, 2.2)), carBodyMat);
    cabin.position.set(0, 1.3, -0.2);
    const roofCap = new THREE.Mesh(track(new THREE.BoxGeometry(1.66, 0.08, 1.92)), carBodyMat);
    roofCap.position.set(0, 1.65, -0.2);
    const windshield = new THREE.Mesh(track(new THREE.BoxGeometry(1.72, 0.52, 2.26)), matGlass);
    windshield.position.set(0, 1.28, -0.2);
    const sideGlass = new THREE.Mesh(track(new THREE.BoxGeometry(1.84, 0.46, 1.72)), matGlass);
    sideGlass.position.set(0, 1.28, -0.2);
    const bumperF = new THREE.Mesh(track(new THREE.BoxGeometry(2.14, 0.18, 0.22)), matBrass);
    bumperF.position.set(0, 0.42, 2.25);
    const bumperR = new THREE.Mesh(track(new THREE.BoxGeometry(2.14, 0.18, 0.22)), matBrass);
    bumperR.position.set(0, 0.42, -2.25);
    const plate = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.18, 0.05)), matCeramic);
    plate.position.set(0, 0.64, -2.22);
    const hlGeo = track(new THREE.CylinderGeometry(0.14, 0.14, 0.12, 10));
    const tlGeo = track(new THREE.BoxGeometry(0.32, 0.14, 0.08));
    for (const hx of [-0.68, 0.68]) {
      const hl = new THREE.Mesh(hlGeo, headLightMat);
      hl.rotation.x = Math.PI / 2;
      hl.position.set(hx, 0.76, 2.22);
      const tl = new THREE.Mesh(tlGeo, tailLightMat);
      tl.position.set(hx, 0.76, -2.22);
      escapeCarGroup.add(hl, tl);
    }
    const wheelGeo = track(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 12));
    const hubGeo = track(new THREE.CylinderGeometry(0.17, 0.17, 0.27, 10));
    for (const [wx, wz] of [[-1.04, 1.35], [1.04, 1.35], [-1.04, -1.35], [1.04, -1.35]]) {
      const w = new THREE.Mesh(wheelGeo, tireMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.36, wz);
      const hub = new THREE.Mesh(hubGeo, matBrass);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(wx, 0.36, wz);
      escapeCarGroup.add(w, hub);
    }
    escapeCarGroup.add(chassis, cabin, roofCap, windshield, sideGlass, bumperF, bumperR, plate);
    root.add(escapeCarGroup);
    addContactShadow(22.0, 0, -8.5, 2.6);
  }

  // Volumetric headlight cones attached to the Garage Escape Sedan (blaze bright in Ending B!)
  const escapeCarHeadlightCones = new THREE.Group();
  {
    const beamConeGeo = track(new THREE.ConeGeometry(1.35, 9.5, 16, 1, true));
    const beamConeMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xffe8b2,
        map: textures.volumetricBeam,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    for (const hx of [-0.68, 0.68]) {
      const cone = new THREE.Mesh(beamConeGeo, beamConeMat);
      cone.rotation.x = -Math.PI * 0.5;
      cone.position.set(hx, 0.72, 6.95);
      escapeCarHeadlightCones.add(cone);
    }
    escapeCarHeadlightCones.visible = false;
    escapeCarGroup.add(escapeCarHeadlightCones);
  }

  // =========================================================================
  // 10. PUZZLE & ESCAPE INTERACTABLE STATIONS
  // =========================================================================
  const stations = new Map<string, StationRuntime>();
  for (const def of blueprint.puzzleStations) {
    const g = new THREE.Group();
    g.position.set(def.position.x, def.position.y, def.position.z);
    const statusMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xaa2e2e,
        emissive: 0xcc2b2b,
        emissiveIntensity: 1.4,
        roughness: 0.3,
      })
    );

    if (def.id === 'electrical_power' || def.id === 'security_system' || def.id === 'archive_code') {
      const box = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.72, 0.56)), matRust);
      const face = new THREE.Mesh(track(new THREE.BoxGeometry(0.21, 0.54, 0.42)), matIron);
      const led = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.08, 0.08)), statusMat);
      led.position.set(0, 0.22, 0.12);
      g.add(box, face, led);
    } else if (def.id === 'generator') {
      const base = new THREE.Mesh(track(new THREE.BoxGeometry(2.2, 1.15, 1.25)), matRust);
      const tank = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.32, 1.6, 10)), matIron);
      tank.rotation.z = Math.PI / 2;
      tank.position.set(0, 0.72, 0);
      const exhaust = new THREE.Mesh(track(new THREE.CylinderGeometry(0.1, 0.1, 1.4, 8)), matRust);
      exhaust.position.set(-0.7, 0.9, -0.3);
      const led = new THREE.Mesh(track(new THREE.SphereGeometry(0.09, 8, 8)), statusMat);
      led.position.set(1.12, 0.2, 0);
      g.add(base, tank, exhaust, led);
    } else if (def.id === 'water_system') {
      const pipe = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.22, 2.4, 10)), matRust);
      const wheel = new THREE.Mesh(track(new THREE.TorusGeometry(0.32, 0.05, 8, 14)), statusMat);
      wheel.position.set(0, 0.2, 0.28);
      g.add(pipe, wheel);
    } else if (def.id === 'escape_tunnel_gate') {
      // Open chained iron lock crossbar + heavy padlock + valve spindle leaving moonlit culvert bars visible behind
      const crossbar = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.18, 2.55)), matIron);
      crossbar.position.set(0, 0.1, 0);
      const padlock = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.28, 0.22)), matBrass);
      padlock.position.set(0.08, -0.02, 0);
      const spindle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.09, 0.09, 0.24, 8)), matRust);
      spindle.rotation.z = Math.PI / 2;
      spindle.position.set(0.05, 0.35, 1.05);
      const led = new THREE.Mesh(track(new THREE.SphereGeometry(0.08, 8, 8)), statusMat);
      led.position.set(0.1, 0.62, 1.05);
      g.add(crossbar, padlock, spindle, led);
    } else if (def.id === 'secret_laboratory') {
      const consoleBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.95, 0.72, 0.24)), matIron);
      const screen = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.68, 0.42, 0.27)),
        track(new THREE.MeshStandardMaterial({ color: 0x162b26, emissive: 0x1a4d3e, emissiveIntensity: 0.75, roughness: 0.2 }))
      );
      screen.position.set(0, 0.06, -0.02);
      const led = new THREE.Mesh(track(new THREE.SphereGeometry(0.065, 8, 8)), statusMat);
      led.position.set(0.32, -0.22, -0.14);
      g.add(consoleBody, screen, led);
    } else {
      const led = new THREE.Mesh(track(new THREE.SphereGeometry(0.055, 8, 8)), statusMat);
      if (def.id === 'escape_main_gate') {
        const plate = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.28, 0.18)), matIron);
        plate.position.set(3.11, 0.05, 0.8);
        led.position.set(3.08, 0.08, 0.8);
        g.add(plate);
      } else {
        led.position.set(0, 0.35, 0);
      }
      g.add(led);
    }

    const hitGeo =
      def.id === 'secret_laboratory'
        ? track(new THREE.BoxGeometry(1.25, 1.35, 0.95))
        : def.id === 'electrical_power' || def.id === 'security_system' || def.id === 'archive_code'
        ? track(new THREE.BoxGeometry(0.56, 1.45, 1.25))
        : track(new THREE.BoxGeometry(1.8, 1.8, 1.8));
    const hitMesh = new THREE.Mesh(hitGeo, matInvisibleHit);
    hitMesh.userData = { interactKind: def.id.startsWith('escape_') ? 'escape' : 'puzzle', id: def.id };
    g.add(hitMesh);
    interactableMeshes.push(hitMesh);

    root.add(g);
    stations.set(def.id, { def, group: g, hitMesh, indicatorLight: statusMat });
  }

  // 10b. INTERACTIVE CHECKPOINT LEDGER LANTERNS (Manual + Auto Safe Respawn Hubs)
  const cpFlameMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffdf9a,
      emissive: 0xe39b38,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    })
  );
  for (const cp of CHECKPOINT_DEFS) {
    if (!cp.deskPos) continue;
    const cg = new THREE.Group();
    cg.position.set(cp.deskPos.x, cp.deskPos.y, cp.deskPos.z);
    const stand = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.24, 0.92, 10)), matDarkWood);
    stand.position.y = 0.46;
    const top = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 0.06, 0.44)), matAgedWood);
    top.position.y = 0.94;
    const ledger = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.04, 0.22)), matBrass);
    ledger.position.set(0, 0.99, 0.03);
    const lampBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.055, 0.07, 0.08, 8)), matBrass);
    lampBase.position.set(-0.15, 1.01, -0.08);
    const lampFlame = new THREE.Mesh(track(new THREE.SphereGeometry(0.048, 8, 8)), cpFlameMat);
    lampFlame.position.set(-0.15, 1.1, -0.08);
    const hit = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 1.5, 1.1)), matInvisibleHit);
    hit.position.y = 0.85;
    hit.userData = { interactKind: 'checkpoint', id: cp.id };
    cg.add(stand, top, ledger, lampBase, lampFlame, hit);
    interactableMeshes.push(hit);
    root.add(cg);
  }

  // =========================================================================
  // 11. COLLECTIBLE ITEMS (High-detail bespoke 3D PBR props)
  // =========================================================================
  const items = new Map<string, ItemRuntime>();

  const buildItemGroup = (def: ItemDef): THREE.Group => {
    const g = buildDetailedItemModel(def.id, {
      textures,
      color: def.color,
      forViewmodel: false,
      track,
    });
    g.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    return g;
  };

  for (const def of ITEM_CATALOG) {
    const g = buildItemGroup(def);
    g.position.set(def.initialPosition.x, def.initialPosition.y, def.initialPosition.z);
    const hitMesh = new THREE.Mesh(track(new THREE.SphereGeometry(0.6, 8, 8)), matInvisibleHit);
    hitMesh.userData = { interactKind: 'item', id: def.id };
    g.add(hitMesh);
    interactableMeshes.push(hitMesh);
    root.add(g);
    items.set(def.id, { def, group: g, hitMesh, collected: false, consumed: false });
  }

  // =========================================================================
  // 12. WALL SCONCES, GROUNDED LAMPS & ATMOSPHERIC HALO GLOWS
  // =========================================================================
  const sconceBulbs: MansionSceneAssets['sconceBulbs'] = [];
  const sconceHalos: MansionSceneAssets['sconceHalos'] = [];
  const sconceGeo = track(new THREE.SphereGeometry(0.13, 8, 8));
  const holderGeo = track(new THREE.CylinderGeometry(0.06, 0.1, 0.2, 8));
  const lampBaseGeo = track(new THREE.CylinderGeometry(0.14, 0.18, 0.06, 10));
  const lampStemGeo = track(new THREE.CylinderGeometry(0.028, 0.035, 0.56, 8));
  const lampShadeGeo = track(new THREE.CylinderGeometry(0.12, 0.22, 0.22, 10, 1, true));
  const lampShadeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdcc49a,
      emissive: 0xffae52,
      emissiveIntensity: 0.9,
      roughness: 0.7,
      side: THREE.DoubleSide,
    })
  );

  const addSconceHalo = (
    x: number,
    y: number,
    z: number,
    colorHex: number,
    scale: number,
    baseOpacity: number,
    emergency: boolean | undefined,
    floor: string
  ) => {
    const hMat = track(
      new THREE.SpriteMaterial({
        map: textures.lanternHalo,
        color: colorHex,
        transparent: true,
        opacity: baseOpacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const sprite = new THREE.Sprite(hMat);
    sprite.position.set(x, y, z);
    sprite.scale.set(scale, scale, 1);
    root.add(sprite);
    sconceHalos.push({ sprite, mat: hMat, baseOpacity, emergency, floor });
  };

  for (let i = 0; i < blueprint.sconcePositions.length; i++) {
    const s = blueprint.sconcePositions[i];
    const bulbMat = track(
      new THREE.MeshStandardMaterial({
        color: s.color,
        emissive: s.color,
        emissiveIntensity: s.emergency ? 1.55 : 1.25,
        roughness: 0.25,
      })
    );

    if (i === 0) {
      // Grounded brass bedside table lamp sitting flush on Guest Bedroom table (y = 0.78)
      const lamp = new THREE.Group();
      lamp.position.set(-12.6, 0.78, 5.75);
      const base = new THREE.Mesh(lampBaseGeo, matBrass);
      base.position.y = 0.03;
      const stem = new THREE.Mesh(lampStemGeo, matBrass);
      stem.position.y = 0.31;
      const bulb = new THREE.Mesh(sconceGeo, bulbMat);
      bulb.scale.setScalar(0.75);
      bulb.position.y = 0.61;
      const shade = new THREE.Mesh(lampShadeGeo, lampShadeMat);
      shade.position.y = 0.62;
      lamp.add(base, stem, bulb, shade);
      root.add(lamp);
      addSconceHalo(-12.6, 1.4, 5.75, 0xffc070, 1.25, 0.38, false, s.floor);
      sconceBulbs.push({
        mesh: bulb,
        mat: bulbMat,
        baseEmissive: 1.4,
        emergency: false,
        floor: s.floor,
      });
    } else {
      const isGarageHangingLight = s.floor === 'outdoor' && s.pos.x > 16;
      const isOutdoorPost = s.floor === 'outdoor' && !isGarageHangingLight;

      if (isOutdoorPost) {
        const holder = new THREE.Mesh(holderGeo, matBrass);
        holder.position.set(s.pos.x, s.pos.y + 0.14, s.pos.z);
        const bulb = new THREE.Mesh(sconceGeo, bulbMat);
        bulb.position.set(s.pos.x, s.pos.y, s.pos.z);
        const postH = Math.max(0.5, s.pos.y);
        const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.055, 0.08, postH, 8)), matIron);
        post.position.set(s.pos.x, postH * 0.5, s.pos.z);
        root.add(holder, bulb, post);
        addSconceHalo(s.pos.x, s.pos.y, s.pos.z, s.color, 1.8, 0.44, s.emergency, s.floor);
        sconceBulbs.push({
          mesh: bulb,
          mat: bulbMat,
          baseEmissive: 1.35,
          emergency: s.emergency,
          floor: s.floor,
        });
      } else {
        // Hanging ceiling fixture with subtle realistic sway (basement & corridor pendants)
        const floorBase =
          s.floor === 'basement'
            ? -FLOOR_HEIGHT
            : s.floor === 'upper'
            ? FLOOR_HEIGHT
            : s.floor === 'attic'
            ? FLOOR_HEIGHT * 2
            : 0;
        const ceilY = isGarageHangingLight ? 3.62 : floorBase + FLOOR_HEIGHT;
        const rodLen = Math.max(0.2, ceilY - (s.pos.y + 0.18));

        const pivot = new THREE.Group();
        pivot.position.set(s.pos.x, ceilY - 0.08, s.pos.z);
        const dropY = -(ceilY - 0.08 - s.pos.y);

        const rod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.022, rodLen, 6)), matIron);
        rod.position.y = dropY + 0.18 + rodLen * 0.5;
        const holder = new THREE.Mesh(holderGeo, matBrass);
        holder.position.y = dropY + 0.14;
        const bulb = new THREE.Mesh(sconceGeo, bulbMat);
        bulb.position.y = dropY;
        pivot.add(rod, holder, bulb);
        root.add(pivot);

        if (s.floor === 'basement' || s.floor === 'attic' || isGarageHangingLight) {
          swayingFixtures.push({ group: pivot, phase: i * 1.7, amp: 0.032 });
        }
        addSconceHalo(
          s.pos.x,
          s.pos.y,
          s.pos.z,
          s.color,
          s.emergency ? 1.5 : 1.35,
          s.emergency ? 0.42 : 0.34,
          s.emergency,
          s.floor
        );
        sconceBulbs.push({
          mesh: bulb,
          mat: bulbMat,
          baseEmissive: s.emergency ? 1.55 : 1.25,
          emergency: s.emergency,
          floor: s.floor,
        });
      }
    }
  }

  // =========================================================================
  // 13. ENVIRONMENTAL PARTICLES (Rain Streaks, Soft Dust Motes, Drips & Ground Mist)
  // =========================================================================
  const rainCount = isSoftwareGl ? 320 : 540;
  const rainPositions = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    rainPositions[i * 3] = (rand() - 0.5) * 68;
    rainPositions[i * 3 + 1] = rand() * 19;
    rainPositions[i * 3 + 2] = 13 + rand() * 26;
  }
  const rainGeo = track(new THREE.BufferGeometry());
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  rainGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 9.5, 26), 42);
  const rainMat = track(
    new THREE.PointsMaterial({
      color: 0xacc8e6,
      map: textures.rainStreak,
      size: 0.78,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const rainPoints = new THREE.Points(rainGeo, rainMat);
  rainPoints.frustumCulled = true;
  root.add(rainPoints);

  const dustCount = isSoftwareGl ? 220 : 380;
  const dustPositions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3] = (rand() - 0.5) * 30;
    dustPositions[i * 3 + 1] = -3.8 + rand() * 14.5;
    dustPositions[i * 3 + 2] = (rand() - 0.5) * 26;
  }
  const dustGeo = track(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  dustGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3.5, 0), 25);
  const dustMat = track(
    new THREE.PointsMaterial({
      color: 0xf0e0c4,
      map: textures.dustMote,
      size: 0.14,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = true;
  root.add(dustPoints);

  // Basement & Underground Tunnel dripping water droplets falling from pipes into puddles
  const dripCount = 36;
  const dripPositions = new Float32Array(dripCount * 3);
  const dripSpots: [number, number][] = [
    [-2.8, 3.4],
    [2.8, -4.6],
    [-2.8, -8.0],
    [2.8, 7.2],
    [-10.2, -8.2],
    [-19.5, -7.8],
  ];
  for (let i = 0; i < dripCount; i++) {
    const spot = dripSpots[i % dripSpots.length];
    dripPositions[i * 3] = spot[0] + (rand() - 0.5) * 0.28;
    dripPositions[i * 3 + 1] = -FLOOR_HEIGHT + rand() * 3.4;
    dripPositions[i * 3 + 2] = spot[1] + (rand() - 0.5) * 0.28;
  }
  const dripGeo = track(new THREE.BufferGeometry());
  dripGeo.setAttribute('position', new THREE.BufferAttribute(dripPositions, 3));
  dripGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(-8.5, -2.2, -1), 16);
  const dripMat = track(
    new THREE.PointsMaterial({
      color: 0x9ec4d8,
      map: textures.rainStreak,
      size: 0.22,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    })
  );
  const dripPoints = new THREE.Points(dripGeo, dripMat);
  dripPoints.frustumCulled = true;
  root.add(dripPoints);

  // Low-lying drifting ground mist cards in corridors, basement, and outdoor courtyard
  const fogPlanes: MansionSceneAssets['fogPlanes'] = [];
  const fogGeo = track(new THREE.PlaneGeometry(7.8, 3.2));
  const fogDefs: [number, number, number, number, number][] = [
    [0, 0.9, 5.2, 0x9ab0c6, 0.08],
    [0, 0.9, -4.2, 0x9ab0c6, 0.08],
    [0, -FLOOR_HEIGHT + 0.85, 2.2, 0x7e9ca6, 0.11],
    [0, -FLOOR_HEIGHT + 0.85, -6.4, 0x7e9ca6, 0.11],
    [-18.8, -FLOOR_HEIGHT + 0.85, -8.0, 0x86aac4, 0.13],
    [0, 1.25, 24.0, 0x8eaac8, 0.14],
    [-12.0, 1.25, 18.0, 0x8eaac8, 0.13],
    [14.0, 1.25, 16.5, 0x8eaac8, 0.13],
  ];
  for (let i = 0; i < fogDefs.length; i++) {
    const [fx, fy, fz, col, op] = fogDefs[i];
    const fMat = track(
      new THREE.MeshBasicMaterial({
        color: col,
        map: textures.fogBank,
        transparent: true,
        opacity: op,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const mesh = new THREE.Mesh(fogGeo, fMat);
    mesh.position.set(fx, fy, fz);
    mesh.rotation.y = (i % 3) * 0.45 - 0.45;
    root.add(mesh);
    fogPlanes.push({
      mesh,
      baseX: fx,
      baseZ: fz,
      phase: i * 1.35,
      speed: 0.22 + (i % 3) * 0.08,
    });
  }

  return {
    root,
    doors,
    items,
    stations,
    hidingSpots,
    hidingMeshes,
    interactableMeshes,
    sconceBulbs,
    sconceHalos,
    volumetricShafts,
    swayingFixtures,
    fogPlanes,
    ceilingFan,
    mainGateLeft,
    mainGateRight,
    escapeCarGroup,
    escapeCarHeadlightCones,
    waterPlane,
    rainPoints,
    dustPoints,
    dripPoints,
    lods,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export function placeItemAt(runtime: ItemRuntime, pos: Vec3): void {
  runtime.group.position.set(pos.x, pos.y, pos.z);
  runtime.group.visible = !runtime.collected && !runtime.consumed;
}
