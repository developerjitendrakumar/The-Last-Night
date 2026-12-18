import * as THREE from 'three';
import { ITEM_CATALOG } from '../core/constants';
import { buildDetailedItemModel } from './itemModels';
import type { ProceduralTextureSet } from './textures';

/**
 * First-person 3D held-item & flashlight viewmodel attached directly to the player camera.
 * Left hand holds the Heavy Brass Flashlight with a soft volumetric dust-beam cone & glowing lens;
 * Right hand holds a recognizable 3D model of the currently equipped key, tool, or quest part.
 * Includes organic idle breathing, walk/sprint bob, turn-inertia sway lag, crouch drop, and use kick.
 */
export class PlayerViewmodel {
  public readonly root = new THREE.Group();

  private readonly flashlightGroup = new THREE.Group();
  private readonly flashlightLensMat: THREE.MeshStandardMaterial;
  private readonly beamConeMat: THREE.MeshBasicMaterial;
  private readonly beamConeMesh: THREE.Mesh;
  private readonly itemHandGroup = new THREE.Group();
  private readonly itemMount = new THREE.Group();

  private readonly disposables: { dispose: () => void }[] = [];
  private readonly itemMeshes = new Map<string, THREE.Group>();
  private currentItemId: string | null = null;

  private bobPhase = 0;
  private breathPhase = 0;
  private equipAnim = 1;
  private useKick = 0;
  private swayYaw = 0;
  private swayPitch = 0;
  private sprintBlend = 0;

  constructor(textures?: ProceduralTextureSet) {
    const track = <T extends { dispose: () => void }>(r: T): T => {
      this.disposables.push(r);
      return r;
    };

    const brassMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x6e5938,
        roughness: 0.44,
        metalness: 0.82,
        envMapIntensity: 1.35,
      })
    );
    const darkGripMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x15171b,
        roughness: 0.64,
        metalness: 0.38,
        envMapIntensity: 1.25,
      })
    );
    const gunmetalMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x262a30,
        roughness: 0.36,
        metalness: 0.82,
        envMapIntensity: 1.45,
      })
    );
    const darkIronMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x2f3237,
        roughness: 0.5,
        metalness: 0.78,
      })
    );
    const chromeMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0xd0d8e0,
        roughness: 0.14,
        metalness: 0.92,
        clearcoat: 0.3,
        envMapIntensity: 1.75,
      })
    );
    const skinMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x7e6250,
        normalMap: textures?.keeperSkinNormal ?? null,
        normalScale: new THREE.Vector2(0.32, 0.32),
        roughness: 0.82,
        metalness: 0.02,
      })
    );
    const sleeveMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0x191c22,
        normalMap: textures?.keeperCoatNormal ?? null,
        normalScale: new THREE.Vector2(0.42, 0.42),
        roughness: 0.88,
        metalness: 0.04,
        sheen: 0.6,
        sheenRoughness: 0.75,
        sheenColor: new THREE.Color(0x3a404e),
      })
    );

    this.flashlightLensMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xfff4d0,
        emissive: 0xffd888,
        emissiveIntensity: 2.5,
        roughness: 0.1,
        metalness: 0.1,
      })
    );

    // Subtle atmospheric volumetric dust-beam cone projecting forward from flashlight bezel
    this.beamConeMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xffecc4,
        map: textures?.volumetricBeam ?? null,
        transparent: true,
        opacity: 0.055,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const beamConeGeo = track(new THREE.ConeGeometry(0.46, 3.2, 16, 1, true));
    this.beamConeMesh = new THREE.Mesh(beamConeGeo, this.beamConeMat);
    this.beamConeMesh.rotation.x = Math.PI * 0.5;
    this.beamConeMesh.position.set(0, 0, -1.78);
    this.beamConeMesh.visible = false;

    // Sculpted weathered jacket sleeve + naturally curled palm & gripping fingers
    const buildSculptedHand = (side: -1 | 1): THREE.Group => {
      const g = new THREE.Group();
      const cuff = new THREE.Mesh(track(new THREE.CylinderGeometry(0.036, 0.042, 0.048, 12)), darkGripMat);
      cuff.rotation.x = Math.PI * 0.48;
      cuff.position.set(side * 0.008, -0.024, 0.068);

      const sleeve = new THREE.Mesh(track(new THREE.CylinderGeometry(0.036, 0.047, 0.26, 12)), sleeveMat);
      sleeve.rotation.x = Math.PI * 0.48;
      sleeve.position.set(side * 0.018, -0.052, 0.198);

      const palm = new THREE.Mesh(track(new THREE.SphereGeometry(0.034, 12, 10)), skinMat);
      palm.scale.set(0.92, 0.8, 1.12);
      palm.position.set(side * 0.004, -0.016, 0.012);

      // Curled wrapping fingers around barrel/handle
      for (let f = 0; f < 4; f++) {
        const fingerWrap = new THREE.Mesh(
          track(new THREE.TorusGeometry(0.0225, 0.0068, 6, 12, Math.PI * 1.15)),
          skinMat
        );
        fingerWrap.position.set(0, -0.002, -0.002 - f * 0.0145);
        fingerWrap.rotation.z = side < 0 ? -Math.PI * 0.65 : Math.PI * 0.5;
        g.add(fingerWrap);
      }

      const thumb = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.0082, 0.028, 4, 8)), skinMat);
      thumb.rotation.x = Math.PI * 0.42;
      thumb.rotation.z = side * 0.48;
      thumb.position.set(-side * 0.018, 0.018, -0.012);

      g.add(cuff, sleeve, palm, thumb);
      return g;
    };

    // =========================================================================
    // LEFT HAND: TACTICAL GUNMETAL & WEATHERED BRASS FLASHLIGHT + VOLUMETRIC CONE
    // =========================================================================
    this.flashlightGroup.position.set(-0.22, -0.22, -0.46);
    this.flashlightGroup.rotation.set(0.06, -0.18, 0.06);

    const handL = buildSculptedHand(-1);
    const body = new THREE.Mesh(track(new THREE.CylinderGeometry(0.021, 0.02, 0.22, 14)), darkGripMat);
    body.rotation.x = Math.PI * 0.5;
    body.position.set(0, 0, -0.025);

    const knurlRing1 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0225, 0.0225, 0.016, 14)), gunmetalMat);
    knurlRing1.rotation.x = Math.PI * 0.5;
    knurlRing1.position.set(0, 0, 0.065);

    const brassRing = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0235, 0.0235, 0.02, 14)), brassMat);
    brassRing.rotation.x = Math.PI * 0.5;
    brassRing.position.set(0, 0, -0.105);

    const head = new THREE.Mesh(track(new THREE.CylinderGeometry(0.035, 0.0235, 0.056, 16)), gunmetalMat);
    head.rotation.x = Math.PI * 0.5;
    head.position.set(0, 0, -0.144);

    const bezel = new THREE.Mesh(track(new THREE.TorusGeometry(0.0335, 0.0042, 8, 16)), brassMat);
    bezel.position.set(0, 0, -0.171);

    const reflector = new THREE.Mesh(track(new THREE.ConeGeometry(0.03, 0.024, 14, 1, true)), chromeMat);
    reflector.rotation.x = Math.PI * 0.5;
    reflector.position.set(0, 0, -0.158);

    const lens = new THREE.Mesh(track(new THREE.CircleGeometry(0.03, 14)), this.flashlightLensMat);
    lens.rotation.y = Math.PI;
    lens.position.set(0, 0, -0.17);

    const switchBtn = new THREE.Mesh(track(new THREE.BoxGeometry(0.009, 0.005, 0.016)), darkIronMat);
    switchBtn.position.set(0, 0.022, -0.048);

    this.flashlightGroup.add(
      handL,
      body,
      knurlRing1,
      brassRing,
      head,
      bezel,
      reflector,
      lens,
      switchBtn,
      this.beamConeMesh
    );
    this.flashlightGroup.visible = false;
    this.root.add(this.flashlightGroup);

    // =========================================================================
    // RIGHT HAND: EQUIPPED ITEM MOUNT
    // =========================================================================
    this.itemHandGroup.position.set(0.24, -0.22, -0.47);
    this.itemHandGroup.rotation.set(0.08, 0.2, -0.08);

    const handR = buildSculptedHand(1);
    this.itemHandGroup.add(handR, this.itemMount);
    this.itemHandGroup.visible = false;
    this.root.add(this.itemHandGroup);

    // High-detail multi-part PBR prop models shared 1:1 with in-world pickups
    for (const def of ITEM_CATALOG) {
      if (def.id === 'flashlight') continue;
      this.itemMeshes.set(
        def.id,
        buildDetailedItemModel(def.id, {
          textures,
          color: def.color,
          forViewmodel: true,
          track,
        })
      );
    }
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public triggerUseMotion(): void {
    this.useKick = 1.0;
  }

  public addLookInertia(deltaYaw: number, deltaPitch: number): void {
    this.swayYaw = THREE.MathUtils.clamp(this.swayYaw + deltaYaw * 0.45, -0.055, 0.055);
    this.swayPitch = THREE.MathUtils.clamp(this.swayPitch + deltaPitch * 0.35, -0.04, 0.04);
  }

  public setEquippedItem(itemId: string | null): void {
    if (this.currentItemId === itemId) return;
    this.currentItemId = itemId;
    this.itemMount.clear();
    if (itemId) {
      const mesh = this.itemMeshes.get(itemId);
      if (mesh) {
        this.itemMount.add(mesh);
        this.equipAnim = 0;
      }
    }
  }

  public update(
    dt: number,
    opts: {
      visible: boolean;
      hasFlashlight: boolean;
      flashlightOn: boolean;
      flickerMultiplier?: number;
      equippedItemId: string | null;
      moveSpeed: number;
      sprinting: boolean;
      crouching: boolean;
      headBobEnabled: boolean;
    }
  ): void {
    this.root.visible = opts.visible;
    if (!opts.visible) return;

    this.setEquippedItem(opts.equippedItemId);
    this.flashlightGroup.visible = opts.hasFlashlight;
    this.itemHandGroup.visible = Boolean(opts.equippedItemId && this.itemMeshes.has(opts.equippedItemId));

    const flick = opts.flickerMultiplier ?? 1;
    // Update flashlight lens & volumetric beam cone
    this.flashlightLensMat.emissiveIntensity = opts.flashlightOn ? 2.5 * flick : 0.04;
    this.flashlightLensMat.color.setHex(opts.flashlightOn ? 0xfff4d0 : 0x3b3a36);
    this.beamConeMesh.visible = opts.hasFlashlight && opts.flashlightOn && flick > 0.12;
    this.beamConeMat.opacity = 0.052 * flick;

    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    this.equipAnim = Math.min(1, this.equipAnim + safeDt * 4.5);
    this.useKick = Math.max(0, this.useKick - safeDt * 5.2);
    this.breathPhase += safeDt * (opts.sprinting ? 4.4 : 1.85);
    this.sprintBlend = THREE.MathUtils.damp(this.sprintBlend, opts.sprinting ? 1 : 0, 8, safeDt);
    this.swayYaw = THREE.MathUtils.damp(this.swayYaw, 0, 10, safeDt);
    this.swayPitch = THREE.MathUtils.damp(this.swayPitch, 0, 10, safeDt);

    const moving = opts.moveSpeed > 0.25;
    if (moving && opts.headBobEnabled) {
      this.bobPhase += safeDt * (opts.sprinting ? 12.2 : 7.8);
    }

    const breathY = Math.sin(this.breathPhase) * 0.0038;
    const breathX = Math.cos(this.breathPhase * 0.5) * 0.0022;
    const bobScale = moving && opts.headBobEnabled ? (opts.sprinting ? 0.015 : 0.0085) : 0.0014;
    const bx = Math.cos(this.bobPhase) * bobScale + breathX;
    const by = Math.abs(Math.sin(this.bobPhase)) * bobScale * 1.3 + breathY;
    const crouchDrop = opts.crouching ? -0.026 : 0;
    const equipDrop = (1 - this.equipAnim) * -0.14;
    const kickFwd = Math.sin(this.useKick * Math.PI) * -0.09;
    const kickPitch = Math.sin(this.useKick * Math.PI) * -0.35;

    // Left hand (Flashlight with smooth inertia & subtle sprint tuck)
    this.flashlightGroup.position.set(
      -0.22 + bx * 0.8 + this.swayYaw * 0.35,
      -0.21 - by + crouchDrop - this.sprintBlend * 0.025 + this.swayPitch * 0.3,
      -0.46 + this.sprintBlend * 0.03
    );
    this.flashlightGroup.rotation.set(
      (opts.flashlightOn ? 0.06 : -0.22) + by * 2.0 - this.sprintBlend * 0.14 + this.swayPitch,
      -0.18 + bx * 1.4 + this.swayYaw,
      0.06 - this.sprintBlend * 0.12
    );

    // Right hand (Equipped Tool/Key)
    this.itemHandGroup.position.set(
      0.24 - bx * 0.85 + this.swayYaw * 0.4,
      -0.21 - by + crouchDrop + equipDrop - this.sprintBlend * 0.035 + this.swayPitch * 0.3,
      -0.47 + kickFwd + this.sprintBlend * 0.03
    );
    this.itemHandGroup.rotation.set(
      0.08 + kickPitch + by * 1.8 - this.sprintBlend * 0.24 + this.swayPitch,
      0.2 - bx * 1.4 + this.swayYaw,
      -0.08 + this.sprintBlend * 0.16
    );
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
