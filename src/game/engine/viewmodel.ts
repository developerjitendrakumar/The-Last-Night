import * as THREE from 'three';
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
    const steelMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x76808a,
        roughness: 0.38,
        metalness: 0.84,
        envMapIntensity: 1.35,
      })
    );
    const darkIronMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x2f3237,
        roughness: 0.5,
        metalness: 0.78,
      })
    );
    const woodMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x563922,
        normalMap: textures?.woodNormal ?? null,
        normalScale: new THREE.Vector2(0.5, 0.5),
        roughness: 0.78,
        metalness: 0.04,
      })
    );
    const redMat = track(
      new THREE.MeshStandardMaterial({ color: 0x7a2324, roughness: 0.52, metalness: 0.18 })
    );
    const copperMat = track(
      new THREE.MeshStandardMaterial({ color: 0x9c5e2c, roughness: 0.34, metalness: 0.82 })
    );
    const blueCardMat = track(
      new THREE.MeshStandardMaterial({ color: 0x2b7cb3, roughness: 0.26, metalness: 0.3 })
    );
    const greenMat = track(
      new THREE.MeshStandardMaterial({ color: 0x357252, roughness: 0.48, metalness: 0.24 })
    );
    const paperMat = track(
      new THREE.MeshStandardMaterial({ color: 0xcfc2a4, roughness: 0.92, metalness: 0.02 })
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

    const lens = new THREE.Mesh(track(new THREE.CircleGeometry(0.03, 14)), this.flashlightLensMat);
    lens.rotation.y = Math.PI;
    lens.position.set(0, 0, -0.17);

    const switchBtn = new THREE.Mesh(track(new THREE.BoxGeometry(0.009, 0.005, 0.016)), darkIronMat);
    switchBtn.position.set(0, 0.022, -0.048);

    this.flashlightGroup.add(handL, body, knurlRing1, brassRing, head, bezel, lens, switchBtn, this.beamConeMesh);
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

    const makeKey = (mat: THREE.Material) => {
      const g = new THREE.Group();
      const bow = new THREE.Mesh(track(new THREE.TorusGeometry(0.032, 0.007, 8, 14)), mat);
      bow.position.set(0, 0.02, 0.01);
      const shaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.006, 0.006, 0.14, 8)), mat);
      shaft.rotation.x = Math.PI * 0.5;
      shaft.position.set(0, 0.02, -0.08);
      const teeth1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.008, 0.026, 0.014)), mat);
      teeth1.position.set(0, 0.004, -0.13);
      const teeth2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.008, 0.018, 0.012)), mat);
      teeth2.position.set(0, 0.008, -0.11);
      g.add(bow, shaft, teeth1, teeth2);
      return g;
    };

    const makeHammer = () => {
      const g = new THREE.Group();
      const handle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.013, 0.015, 0.28, 8)), woodMat);
      handle.position.set(0, 0.09, -0.02);
      handle.rotation.x = -0.35;
      const headM = new THREE.Mesh(track(new THREE.BoxGeometry(0.034, 0.038, 0.13)), darkIronMat);
      headM.position.set(0, 0.21, -0.07);
      headM.rotation.x = -0.35;
      const claw = new THREE.Mesh(track(new THREE.BoxGeometry(0.028, 0.018, 0.055)), steelMat);
      claw.position.set(0, 0.2, -0.005);
      claw.rotation.x = 0.2;
      g.add(handle, headM, claw);
      return g;
    };

    const makeWrench = () => {
      const g = new THREE.Group();
      const shaft = new THREE.Mesh(track(new THREE.BoxGeometry(0.018, 0.26, 0.028)), redMat);
      shaft.position.set(0, 0.08, -0.02);
      shaft.rotation.x = -0.32;
      const jaw = new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 0.07, 0.068)), steelMat);
      jaw.position.set(0, 0.2, -0.065);
      jaw.rotation.x = -0.32;
      g.add(shaft, jaw);
      return g;
    };

    const makeBoltCutters = () => {
      const g = new THREE.Group();
      for (const s of [-1, 1]) {
        const arm = new THREE.Mesh(track(new THREE.CylinderGeometry(0.01, 0.01, 0.24, 8)), darkIronMat);
        arm.position.set(s * 0.024, 0.07, -0.02);
        arm.rotation.z = s * 0.14;
        arm.rotation.x = -0.35;
        g.add(arm);
      }
      const headM = new THREE.Mesh(track(new THREE.BoxGeometry(0.052, 0.075, 0.026)), steelMat);
      headM.position.set(0, 0.2, -0.07);
      headM.rotation.x = -0.35;
      g.add(headM);
      return g;
    };

    const makeScrewdriver = () => {
      const g = new THREE.Group();
      const handle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.016, 0.014, 0.11, 10)), copperMat);
      handle.rotation.x = Math.PI * 0.44;
      handle.position.set(0, 0.01, -0.01);
      const rod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.004, 0.003, 0.16, 8)), steelMat);
      rod.rotation.x = Math.PI * 0.44;
      rod.position.set(0, 0.032, -0.13);
      g.add(handle, rod);
      return g;
    };

    const makeBoxProp = (w: number, h: number, d: number, mat: THREE.Material) => {
      const g = new THREE.Group();
      const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat);
      mesh.position.set(0, h * 0.45, -0.05);
      g.add(mesh);
      return g;
    };

    const makeValveWheel = () => {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(track(new THREE.TorusGeometry(0.085, 0.014, 8, 16)), redMat);
      ring.position.set(0, 0.06, -0.05);
      const spoke1 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6)), redMat);
      spoke1.position.set(0, 0.06, -0.05);
      const spoke2 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6)), redMat);
      spoke2.rotation.z = Math.PI / 2;
      spoke2.position.set(0, 0.06, -0.05);
      g.add(ring, spoke1, spoke2);
      return g;
    };

    const makeNote = () => {
      const g = new THREE.Group();
      const sheet = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.14, 0.006)), paperMat);
      sheet.position.set(0, 0.06, -0.05);
      sheet.rotation.x = -0.25;
      g.add(sheet);
      return g;
    };

    this.itemMeshes.set('guest_room_key', makeKey(brassMat));
    this.itemMeshes.set('basement_key', makeKey(steelMat));
    this.itemMeshes.set('garage_key', makeKey(brassMat));
    this.itemMeshes.set('main_gate_key', makeKey(brassMat));
    this.itemMeshes.set('archive_key', makeKey(copperMat));
    this.itemMeshes.set('car_ignition_key', makeKey(steelMat));

    this.itemMeshes.set('hammer', makeHammer());
    this.itemMeshes.set('wrench', makeWrench());
    this.itemMeshes.set('bolt_cutters', makeBoltCutters());
    this.itemMeshes.set('screwdriver', makeScrewdriver());

    this.itemMeshes.set('fuse_cartridge', makeBoxProp(0.036, 0.09, 0.036, copperMat));
    this.itemMeshes.set('copper_wire', makeBoxProp(0.08, 0.065, 0.08, copperMat));
    this.itemMeshes.set('fuel_canister', makeBoxProp(0.11, 0.15, 0.075, redMat));
    this.itemMeshes.set('spark_plug', makeBoxProp(0.028, 0.095, 0.028, steelMat));
    this.itemMeshes.set('security_card', makeBoxProp(0.095, 0.062, 0.008, blueCardMat));
    this.itemMeshes.set('car_battery', makeBoxProp(0.13, 0.11, 0.095, darkIronMat));
    this.itemMeshes.set('tunnel_valve_wheel', makeValveWheel());
    this.itemMeshes.set('battery_pack_1', makeBoxProp(0.055, 0.09, 0.055, greenMat));
    this.itemMeshes.set('battery_pack_2', makeBoxProp(0.055, 0.09, 0.055, greenMat));
    this.itemMeshes.set('medkit', makeBoxProp(0.11, 0.09, 0.045, paperMat));

    this.itemMeshes.set('doc_awakening', makeNote());
    this.itemMeshes.set('doc_music_clue', makeNote());
    this.itemMeshes.set('doc_nursery_clue', makeNote());
    this.itemMeshes.set('doc_lab_dossier', makeNote());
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
