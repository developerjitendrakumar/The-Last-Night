import * as THREE from 'three';
import type { KeeperAnimAction, KeeperState } from '../core/types';
import type { ProceduralTextureSet } from './textures';

/**
 * Procedurally sculpts an anatomically contoured, gaunt elderly human cranium & upper face
 * from a subdivided sphere — sunken eye orbits, prominent brow arch, hollowed cheeks,
 * nasal bridge, and tapered jaw — avoiding blocky box primitives on the face.
 */
function createSculptedHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.155, 28, 22);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Normalize onto unit sphere for anatomical sculpting
    const len = v.length() || 1;
    const nx = v.x / len;
    const ny = v.y / len;
    const nz = v.z / len;

    // Base elongated gaunt adult cranium proportions
    let x = v.x * 0.84;
    let y = v.y * 1.16;
    let z = v.z * 0.96;

    // Narrow the lower face toward the jaw/chin
    if (ny < 0) {
      const taper = 1 - Math.min(0.36, -ny * 0.42);
      x *= taper;
    }

    // Front face anatomical sculpting (nz > 0)
    if (nz > 0.15) {
      const frontMask = THREE.MathUtils.smoothstep(nz, 0.15, 0.72);

      // Furrowed brow arch (above eye level, ny ~ 0.18..0.38)
      const browBand = Math.exp(-Math.pow((ny - 0.27) / 0.11, 2)) * Math.exp(-Math.pow(nx / 0.65, 2));
      z += browBand * frontMask * 0.022;

      // Deeply sunken orbital eye sockets (left & right at |nx| ~ 0.34, ny ~ 0.08)
      const socketL = Math.exp(-Math.pow((nx + 0.34) / 0.19, 2) - Math.pow((ny - 0.08) / 0.14, 2));
      const socketR = Math.exp(-Math.pow((nx - 0.34) / 0.19, 2) - Math.pow((ny - 0.08) / 0.14, 2));
      z -= (socketL + socketR) * frontMask * 0.042;

      // Prominent sharp zygomatic cheekbones (below outer orbits)
      const cheekBoneL = Math.exp(-Math.pow((nx + 0.44) / 0.18, 2) - Math.pow((ny + 0.11) / 0.12, 2));
      const cheekBoneR = Math.exp(-Math.pow((nx - 0.44) / 0.18, 2) - Math.pow((ny + 0.11) / 0.12, 2));
      z += (cheekBoneL + cheekBoneR) * frontMask * 0.018;
      x += (cheekBoneR - cheekBoneL) * frontMask * 0.012;

      // Gaunt hollowed sunken cheeks below cheekbones
      const hollowL = Math.exp(-Math.pow((nx + 0.42) / 0.18, 2) - Math.pow((ny + 0.34) / 0.18, 2));
      const hollowR = Math.exp(-Math.pow((nx - 0.42) / 0.18, 2) - Math.pow((ny + 0.34) / 0.18, 2));
      x -= (hollowR - hollowL) * frontMask * 0.022;
      z -= (hollowL + hollowR) * frontMask * 0.016;

      // Sculpted sharp aquiline nasal bridge (centerline nx ~ 0, ny ~ -0.14..0.18)
      const noseRidge =
        Math.exp(-Math.pow(nx / 0.11, 2)) *
        Math.exp(-Math.pow((ny + 0.01) / 0.17, 2)) *
        THREE.MathUtils.smoothstep(nz, 0.55, 0.92);
      z += noseRidge * 0.036;
      y -= noseRidge * 0.008;

      // Recessed upper mouth shelf
      const mouthHollow = Math.exp(-Math.pow(nx / 0.28, 2) - Math.pow((ny + 0.42) / 0.12, 2));
      z -= mouthHollow * frontMask * 0.022;
    }

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Original realistic articulated 3D humanoid horror character for THE KEEPER.
 * Tall (~2.14m), gaunt, hunched elderly estate warden in a rain-stained dark charcoal
 * wool greatcoat with draped shoulder capelet, upturned collar, tarnished brass buttons,
 * hanging iron skeleton keys, and a battered wide-brim warden's slouch hat casting shadows
 * over a vertex-sculpted gaunt face with sunken hooded eyes and articulated jaw.
 */
export class KeeperModel {
  public readonly group = new THREE.Group();
  public readonly lanternLight: THREE.PointLight;

  // Articulated rig hierarchy
  private readonly pelvisPivot = new THREE.Group();
  private readonly spinePivot = new THREE.Group();
  private readonly chestPivot = new THREE.Group();
  private readonly neckPivot = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly jawPivot = new THREE.Group();

  private readonly leftShoulder = new THREE.Group();
  private readonly leftElbow = new THREE.Group();
  private readonly rightShoulder = new THREE.Group();
  private readonly rightElbow = new THREE.Group();

  private readonly leftHip = new THREE.Group();
  private readonly leftKnee = new THREE.Group();
  private readonly rightHip = new THREE.Group();
  private readonly rightKnee = new THREE.Group();

  private readonly coatFlapFL = new THREE.Group();
  private readonly coatFlapFR = new THREE.Group();
  private readonly coatFlapBack = new THREE.Group();
  private readonly keyRingPivot = new THREE.Group();
  private readonly lanternPivot = new THREE.Group();

  private readonly eyeMat: THREE.MeshStandardMaterial;
  private readonly lanternFlameMat: THREE.MeshStandardMaterial;
  private readonly lanternHaloMat: THREE.SpriteMaterial;
  private readonly lanternHaloSprite: THREE.Sprite;
  private readonly microDetailObjects: THREE.Object3D[] = [];
  private highDetailEnabled = true;
  private readonly disposables: { dispose: () => void }[] = [];

  private stridePhase = 0;
  private breathPhase = 0;
  private smoothSpeed = 0;

  constructor(textures: ProceduralTextureSet) {
    const track = <T extends { dispose: () => void }>(res: T): T => {
      this.disposables.push(res);
      return res;
    };

    // Calibrated dark-gritty PBR materials with physical sheen, Sobel normal maps & roughness detail
    const coatMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0x766e66,
        map: textures.keeperCoat,
        normalMap: textures.keeperCoatNormal,
        normalScale: new THREE.Vector2(0.8, 0.8),
        roughness: 0.94,
        metalness: 0.04,
        sheen: 0.72,
        sheenRoughness: 0.76,
        sheenColor: new THREE.Color(0x524c46),
        envMapIntensity: 0.85,
      })
    );
    const coatDoubleMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0x625b54,
        map: textures.keeperCoat,
        normalMap: textures.keeperCoatNormal,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughness: 0.95,
        metalness: 0.04,
        sheen: 0.65,
        sheenRoughness: 0.78,
        sheenColor: new THREE.Color(0x4a443f),
        side: THREE.DoubleSide,
      })
    );
    const coatInnerMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x161210,
        normalMap: textures.keeperCoatNormal,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.96,
        metalness: 0.02,
        side: THREE.DoubleSide,
      })
    );
    const hatMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0x1e1a18,
        map: textures.keeperCoat,
        normalMap: textures.keeperCoatNormal,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.94,
        metalness: 0.03,
        sheen: 0.48,
        sheenRoughness: 0.8,
        side: THREE.DoubleSide,
      })
    );
    const vestMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x201a17,
        roughness: 0.9,
        metalness: 0.06,
      })
    );
    const leatherMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x18120f,
        roughness: 0.42,
        metalness: 0.24,
        envMapIntensity: 1.28,
      })
    );
    const skinMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x8a7d70,
        map: textures.keeperSkin,
        normalMap: textures.keeperSkinNormal,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughness: 0.76,
        metalness: 0.02,
      })
    );
    const skinShadowMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x4b423b,
        map: textures.keeperSkin,
        normalMap: textures.keeperSkinNormal,
        normalScale: new THREE.Vector2(0.5, 0.5),
        roughness: 0.88,
        metalness: 0.02,
      })
    );
    const hairMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x4b4844,
        roughness: 0.96,
        metalness: 0.02,
      })
    );
    const darkCavityMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x070505,
        roughness: 0.98,
      })
    );
    const teethMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xa69878,
        roughness: 0.44,
        metalness: 0.06,
      })
    );
    const ironMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xd8cfc6,
        map: textures.rustedMetal,
        normalMap: textures.rustedMetalNormal,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: textures.rustedMetalRoughness,
        roughness: 0.86,
        metalness: 0.84,
        envMapIntensity: 1.55,
      })
    );
    const brassMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xa87e3c,
        roughness: 0.32,
        metalness: 0.86,
        envMapIntensity: 1.5,
      })
    );
    const lanternGlassMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xffd28a,
        emissive: 0xd97d26,
        emissiveIntensity: 1.65,
        roughness: 0.18,
        metalness: 0.08,
        transparent: true,
        opacity: 0.88,
      })
    );
    this.lanternFlameMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xfff0b8,
        emissive: 0xff9b2f,
        emissiveIntensity: 3.4,
        roughness: 0.1,
      })
    );
    // Sunken, eerie dimly glinting cataract irises (never bright cartoon white!)
    this.eyeMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x8f8268,
        emissive: 0xb8661d,
        emissiveIntensity: 1.15,
        roughness: 0.15,
        metalness: 0.12,
      })
    );

    // 1. Contact shadow disc firmly grounding the character at y = 0.016
    const shadowDisc = new THREE.Mesh(
      track(new THREE.CircleGeometry(0.78, 18)),
      track(
        new THREE.MeshBasicMaterial({
          map: textures.contactShadow,
          transparent: true,
          opacity: 0.68,
          depthWrite: false,
        })
      )
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.016;
    this.group.add(shadowDisc);

    // 2. Root Pelvis Pivot (y = 1.00m)
    this.pelvisPivot.position.set(0, 1.0, 0);
    this.group.add(this.pelvisPivot);

    const pelvisMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.23, 0.22, 14)), coatMat);
    pelvisMesh.scale.set(1.12, 1, 0.84);
    this.pelvisPivot.add(pelvisMesh);

    // Leather waist belt + weathered brass buckle + hanging iron warden keyring
    const beltMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(0.244, 0.242, 0.072, 16)), leatherMat);
    beltMesh.scale.set(1.12, 1, 0.85);
    beltMesh.position.y = 0.08;
    const buckleFrame = new THREE.Mesh(track(new THREE.BoxGeometry(0.082, 0.086, 0.026)), brassMat);
    buckleFrame.position.set(0, 0.08, 0.205);
    const buckleCenter = new THREE.Mesh(track(new THREE.BoxGeometry(0.044, 0.048, 0.03)), leatherMat);
    buckleCenter.position.set(0, 0.08, 0.207);
    this.pelvisPivot.add(beltMesh, buckleFrame, buckleCenter);

    this.keyRingPivot.position.set(0.24, 0.05, 0.09);
    const ringMesh = new THREE.Mesh(track(new THREE.TorusGeometry(0.042, 0.008, 6, 12)), ironMat);
    ringMesh.rotation.y = Math.PI / 2;
    this.keyRingPivot.add(ringMesh);
    for (let k = 0; k < 3; k++) {
      const keyShaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.007, 0.006, 0.14 + k * 0.02, 6)), ironMat);
      keyShaft.position.set(0, -0.09 - k * 0.01, (k - 1) * 0.025);
      keyShaft.rotation.z = (k - 1) * 0.16;
      const keyBit = new THREE.Mesh(track(new THREE.BoxGeometry(0.026, 0.022, 0.008)), ironMat);
      keyBit.position.set(0.014, -0.14 - k * 0.015, (k - 1) * 0.025);
      this.keyRingPivot.add(keyShaft, keyBit);
    }
    this.pelvisPivot.add(this.keyRingPivot);

    // 3. Articulated Legs (Hip -> Thigh -> Knee -> Shin -> Leather Gaiter -> Heavy Boot)
    const thighGeo = track(new THREE.CylinderGeometry(0.094, 0.074, 0.48, 10));
    const kneeCapGeo = track(new THREE.SphereGeometry(0.074, 8, 8));
    const shinGeo = track(new THREE.CylinderGeometry(0.072, 0.058, 0.44, 10));
    const gaiterGeo = track(new THREE.CylinderGeometry(0.074, 0.066, 0.24, 10));
    const bootUpperGeo = track(new THREE.CylinderGeometry(0.064, 0.075, 0.12, 10));
    const bootToeGeo = track(new THREE.SphereGeometry(0.072, 10, 8));
    const bootSoleGeo = track(new THREE.BoxGeometry(0.14, 0.036, 0.28));

    const buildLeg = (hip: THREE.Group, knee: THREE.Group, sideX: number) => {
      hip.position.set(sideX, -0.04, 0);
      const thigh = new THREE.Mesh(thighGeo, vestMat);
      thigh.position.y = -0.24;
      hip.add(thigh);

      knee.position.set(0, -0.48, 0);
      const kneeCap = new THREE.Mesh(kneeCapGeo, vestMat);
      const shin = new THREE.Mesh(shinGeo, vestMat);
      shin.position.y = -0.22;
      const gaiter = new THREE.Mesh(gaiterGeo, leatherMat);
      gaiter.position.y = -0.32;
      const bootUpper = new THREE.Mesh(bootUpperGeo, leatherMat);
      bootUpper.position.set(0, -0.42, 0.01);
      const bootToe = new THREE.Mesh(bootToeGeo, leatherMat);
      bootToe.scale.set(0.95, 0.65, 1.55);
      bootToe.position.set(0, -0.44, 0.095);
      const bootSole = new THREE.Mesh(bootSoleGeo, ironMat);
      bootSole.position.set(0, -0.472, 0.055);

      knee.add(kneeCap, shin, gaiter, bootUpper, bootToe, bootSole);
      hip.add(knee);
      this.pelvisPivot.add(hip);
    };
    buildLeg(this.leftHip, this.leftKnee, -0.155);
    buildLeg(this.rightHip, this.rightKnee, 0.155);

    // 4. Curved, Draped Greatcoat Tail Panels (cylindrical flared skirt arcs instead of flat boxes!)
    const frontArcGeoL = track(
      new THREE.CylinderGeometry(0.24, 0.34, 0.72, 10, 1, true, -Math.PI * 0.48, Math.PI * 0.44)
    );
    const frontArcGeoR = track(
      new THREE.CylinderGeometry(0.24, 0.34, 0.72, 10, 1, true, Math.PI * 0.04, Math.PI * 0.44)
    );
    const backArcGeo = track(
      new THREE.CylinderGeometry(0.24, 0.35, 0.78, 12, 1, true, Math.PI * 0.52, Math.PI * 0.96)
    );

    this.coatFlapFL.position.set(0, 0.05, 0);
    const flapFLMesh = new THREE.Mesh(frontArcGeoL, coatDoubleMat);
    flapFLMesh.scale.set(1.12, 1, 0.85);
    flapFLMesh.position.y = -0.36;
    this.coatFlapFL.add(flapFLMesh);

    this.coatFlapFR.position.set(0, 0.05, 0);
    const flapFRMesh = new THREE.Mesh(frontArcGeoR, coatDoubleMat);
    flapFRMesh.scale.set(1.12, 1, 0.85);
    flapFRMesh.position.y = -0.36;
    this.coatFlapFR.add(flapFRMesh);

    this.coatFlapBack.position.set(0, 0.05, 0);
    const flapBackMesh = new THREE.Mesh(backArcGeo, coatDoubleMat);
    flapBackMesh.scale.set(1.12, 1, 0.85);
    flapBackMesh.position.y = -0.39;
    this.coatFlapBack.add(flapBackMesh);

    this.pelvisPivot.add(this.coatFlapFL, this.coatFlapFR, this.coatFlapBack);

    // 5. Lower Spine -> Upper Chest (Tailored tapered wool greatcoat + draped shoulder capelet)
    this.spinePivot.position.set(0, 0.1, 0);
    this.pelvisPivot.add(this.spinePivot);

    const abdomen = new THREE.Mesh(track(new THREE.CylinderGeometry(0.225, 0.23, 0.3, 14)), coatMat);
    abdomen.scale.set(1.12, 1, 0.84);
    abdomen.position.y = 0.14;
    this.spinePivot.add(abdomen);

    this.chestPivot.position.set(0, 0.28, 0.01);
    this.spinePivot.add(this.chestPivot);

    // Tailored tapered double-breasted coat torso (smooth elliptical cone, no boxy blocks)
    const chestCoat = new THREE.Mesh(track(new THREE.CylinderGeometry(0.285, 0.225, 0.46, 16)), coatMat);
    chestCoat.scale.set(1.18, 1, 0.8);
    chestCoat.position.y = 0.22;
    this.chestPivot.add(chestCoat);

    // Inner dark waistcoat V-opening + double-breasted tarnished brass buttons
    const vestInsert = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.04, 0.24, 8)), vestMat);
    vestInsert.scale.set(1, 1, 0.55);
    vestInsert.position.set(0, 0.34, 0.18);
    this.chestPivot.add(vestInsert);

    const buttonGeo = track(new THREE.CylinderGeometry(0.016, 0.016, 0.012, 8));
    for (const side of [-1, 1]) {
      for (let b = 0; b < 3; b++) {
        const btn = new THREE.Mesh(buttonGeo, brassMat);
        btn.rotation.x = Math.PI / 2;
        btn.position.set(side * 0.075, 0.05 + b * 0.1, 0.2);
        this.chestPivot.add(btn);
        this.microDetailObjects.push(btn);
      }
    }

    // Hunched back + draped double-layered Victorian rain capelet + high upturned storm collar
    const hunchBack = new THREE.Mesh(track(new THREE.SphereGeometry(0.26, 14, 10)), coatMat);
    hunchBack.scale.set(1.18, 0.84, 0.85);
    hunchBack.position.set(0, 0.35, -0.09);

    const shoulderMantle = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.24, 0.44, 0.26, 18, 1, true)),
      coatDoubleMat
    );
    shoulderMantle.scale.set(1.08, 1, 0.76);
    shoulderMantle.position.set(0, 0.33, 0.0);

    const collar = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.195, 0.185, 0.16, 16, 1, true, Math.PI * 0.22, Math.PI * 1.56)),
      coatDoubleMat
    );
    collar.position.set(0, 0.48, -0.01);

    const scarf = new THREE.Mesh(track(new THREE.TorusGeometry(0.145, 0.042, 8, 16)), coatInnerMat);
    scarf.rotation.x = Math.PI / 2 + 0.16;
    scarf.position.set(0, 0.44, 0.03);
    this.chestPivot.add(hunchBack, shoulderMantle, collar, scarf);

    // 6. Neck -> Vertex-Sculpted Gaunt Horror Face + Articulated Jaw + Battered Warden's Hat
    this.neckPivot.position.set(0, 0.46, 0.05);
    this.chestPivot.add(this.neckPivot);

    const neckMesh = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.074, 0.15, 10)), skinShadowMat);
    neckMesh.position.y = 0.06;
    neckMesh.rotation.x = 0.2;
    this.neckPivot.add(neckMesh);

    this.headGroup.position.set(0, 0.125, 0.02);
    this.neckPivot.add(this.headGroup);

    // Sculpted anatomical cranium & upper face (zero rectangular face blocks!)
    const sculptedHead = new THREE.Mesh(track(createSculptedHeadGeometry()), skinMat);
    sculptedHead.position.set(0, 0.145, 0);
    this.headGroup.add(sculptedHead);

    // Deeply shadowed orbital cavities + heavy hooded eyelids + murky glinting cataract eyes
    const socketGeo = track(new THREE.SphereGeometry(0.031, 10, 8));
    const eyeballGeo = track(new THREE.SphereGeometry(0.0155, 10, 8));
    const pupilGeo = track(new THREE.SphereGeometry(0.0068, 8, 8));
    const lidGeo = track(new THREE.SphereGeometry(0.0185, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.56));

    for (const ex of [-0.046, 0.046]) {
      const socket = new THREE.Mesh(socketGeo, darkCavityMat);
      socket.scale.set(1.18, 0.78, 0.65);
      socket.position.set(ex, 0.154, 0.118);

      const eye = new THREE.Mesh(eyeballGeo, this.eyeMat);
      eye.position.set(ex, 0.153, 0.128);

      const pupil = new THREE.Mesh(pupilGeo, darkCavityMat);
      pupil.position.set(ex, 0.153, 0.141);

      // Heavy drooping upper eyelid creates a menacing narrow predatory glare
      const upperLid = new THREE.Mesh(lidGeo, skinShadowMat);
      upperLid.position.set(ex, 0.157, 0.129);
      upperLid.rotation.x = 0.28;
      upperLid.rotation.z = ex < 0 ? -0.14 : 0.14;

      this.headGroup.add(socket, eye, pupil, upperLid);
    }

    // Recessed dark mouth & battered tattered wool storm-muffler wrapping the lower jaw (sinister, realistic!)
    const mouthCavity = new THREE.Mesh(track(new THREE.SphereGeometry(0.038, 10, 8)), darkCavityMat);
    mouthCavity.scale.set(1.0, 0.48, 0.65);
    mouthCavity.position.set(0, 0.056, 0.095);

    const upperTeeth = new THREE.Mesh(track(new THREE.CylinderGeometry(0.034, 0.032, 0.011, 10, 1, true, -0.7, 1.4)), teethMat);
    upperTeeth.position.set(0, 0.062, 0.088);

    // Articulated lower jaw shrouded in weathered dark cloth storm-wrap & upturned scarf folds
    this.jawPivot.position.set(0, 0.058, 0.028);
    const faceWrap = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.118, 0.132, 0.125, 16)),
      coatInnerMat
    );
    faceWrap.scale.set(0.95, 1, 1.04);
    faceWrap.position.set(0, -0.028, 0.016);

    const wrapFold = new THREE.Mesh(track(new THREE.TorusGeometry(0.114, 0.026, 8, 16)), coatDoubleMat);
    wrapFold.rotation.x = Math.PI / 2 + 0.18;
    wrapFold.position.set(0, 0.016, 0.014);

    const lowerTeeth = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.03, 0.01, 8, 1, true, -0.6, 1.2)), teethMat);
    lowerTeeth.position.set(0, -0.012, 0.052);
    this.jawPivot.add(faceWrap, wrapFold, lowerTeeth);

    // Straggling iron-grey temple & nape hair locks hanging out from under the hat brim
    const strandGeo = track(new THREE.ConeGeometry(0.022, 0.22, 6));
    for (let s = -3; s <= 3; s++) {
      const angle = (s / 3.1) * 1.45 + Math.PI;
      const strand = new THREE.Mesh(strandGeo, hairMat);
      strand.position.set(Math.sin(angle) * 0.122, 0.095, Math.cos(angle) * 0.122);
      strand.rotation.x = Math.PI;
      strand.rotation.z = s * 0.07;
      this.headGroup.add(strand);
      this.microDetailObjects.push(strand);
    }

    // Weathered Victorian Estate Warden's wide-brim slouch hat pulled menacingly low over brow
    const hatGroup = new THREE.Group();
    hatGroup.position.set(0, 0.215, 0.004);
    hatGroup.rotation.x = 0.22; // pulled lower over brow so only sunken eyes glint beneath the brim
    hatGroup.rotation.z = -0.04;

    const hatBrim = new THREE.Mesh(track(new THREE.CylinderGeometry(0.285, 0.305, 0.024, 20)), hatMat);
    hatBrim.scale.set(0.96, 1, 1.08);
    hatBrim.position.y = 0.0;

    const hatCrown = new THREE.Mesh(track(new THREE.CylinderGeometry(0.125, 0.155, 0.145, 16)), hatMat);
    hatCrown.scale.set(0.92, 1, 1.04);
    hatCrown.position.y = 0.075;

    const hatBand = new THREE.Mesh(track(new THREE.CylinderGeometry(0.154, 0.157, 0.032, 16)), leatherMat);
    hatBand.scale.set(0.92, 1, 1.04);
    hatBand.position.y = 0.024;

    hatGroup.add(hatBrim, hatCrown, hatBand);

    this.headGroup.add(mouthCavity, upperTeeth, this.jawPivot, hatGroup);

    // 7. Articulated Arms (Fuller Victorian Greatcoat Sleeves + Flared Cuffs + Bony Hands)
    const shoulderCapGeo = track(new THREE.SphereGeometry(0.105, 10, 8));
    const upperArmGeo = track(new THREE.CylinderGeometry(0.088, 0.074, 0.4, 12));
    const elbowGeo = track(new THREE.SphereGeometry(0.072, 10, 8));
    const forearmGeo = track(new THREE.CylinderGeometry(0.072, 0.06, 0.38, 12));
    const cuffGeo = track(new THREE.CylinderGeometry(0.072, 0.066, 0.095, 12));
    const palmGeo = track(new THREE.SphereGeometry(0.042, 8, 8));
    const fingerGeo = track(new THREE.CylinderGeometry(0.0085, 0.006, 0.085, 6));

    const buildArm = (shoulder: THREE.Group, elbow: THREE.Group, sideX: number) => {
      shoulder.position.set(sideX, 0.39, 0.02);
      const cap = new THREE.Mesh(shoulderCapGeo, coatMat);
      const upper = new THREE.Mesh(upperArmGeo, coatMat);
      upper.position.y = -0.2;
      shoulder.add(cap, upper);

      elbow.position.set(0, -0.4, 0);
      const elbowCap = new THREE.Mesh(elbowGeo, coatMat);
      const forearm = new THREE.Mesh(forearmGeo, coatMat);
      forearm.position.y = -0.19;
      const cuff = new THREE.Mesh(cuffGeo, coatInnerMat);
      cuff.position.y = -0.35;
      const palm = new THREE.Mesh(palmGeo, skinMat);
      palm.scale.set(0.85, 1.25, 0.58);
      palm.position.set(0, -0.42, 0.01);
      elbow.add(elbowCap, forearm, cuff, palm);

      for (let f = 0; f < 4; f++) {
        const finger = new THREE.Mesh(fingerGeo, skinMat);
        finger.position.set((f - 1.5) * 0.016, -0.49, 0.022);
        finger.rotation.x = 0.48;
        elbow.add(finger);
      }

      shoulder.add(elbow);
      this.chestPivot.add(shoulder);
    };

    buildArm(this.leftShoulder, this.leftElbow, -0.33);
    buildArm(this.rightShoulder, this.rightElbow, 0.33);

    // 8. Left Hand Attachment: Antique Rusted Iron Storm Lantern (Composite 9-part prop)
    this.lanternPivot.position.set(0, -0.5, 0.05);
    const lBail = new THREE.Mesh(track(new THREE.TorusGeometry(0.07, 0.009, 6, 12, Math.PI)), ironMat);
    lBail.position.y = 0.01;
    const lHood = new THREE.Mesh(track(new THREE.ConeGeometry(0.115, 0.11, 8)), ironMat);
    lHood.position.y = -0.05;
    const lGlass = new THREE.Mesh(track(new THREE.CylinderGeometry(0.072, 0.066, 0.22, 10)), lanternGlassMat);
    lGlass.position.y = -0.21;
    const lFlame = new THREE.Mesh(track(new THREE.ConeGeometry(0.028, 0.085, 6)), this.lanternFlameMat);
    lFlame.position.y = -0.22;
    const lBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.095, 0.112, 0.075, 10)), ironMat);
    lBase.position.y = -0.35;
    this.lanternPivot.add(lBail, lHood, lGlass, lFlame, lBase);

    const ribGeo = track(new THREE.CylinderGeometry(0.007, 0.007, 0.25, 5));
    for (let r = 0; r < 4; r++) {
      const a = (r * Math.PI) / 2 + Math.PI / 4;
      const rib = new THREE.Mesh(ribGeo, ironMat);
      rib.position.set(Math.cos(a) * 0.086, -0.21, Math.sin(a) * 0.086);
      this.lanternPivot.add(rib);
      this.microDetailObjects.push(rib);
    }

    // Eerie warm amber storm lantern PointLight + volumetric mist halo sprite
    this.lanternLight = new THREE.PointLight(0xeb8a34, 3.8, 13.5, 1.65);
    this.lanternLight.position.set(0, -0.21, 0);
    this.lanternHaloMat = track(
      new THREE.SpriteMaterial({
        map: textures.lanternHalo,
        color: 0xffb258,
        transparent: true,
        opacity: 0.54,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.lanternHaloSprite = new THREE.Sprite(this.lanternHaloMat);
    this.lanternHaloSprite.position.set(0, -0.21, 0);
    this.lanternHaloSprite.scale.set(1.15, 1.15, 1);
    this.lanternPivot.add(this.lanternLight, this.lanternHaloSprite);
    this.leftElbow.add(this.lanternPivot);

    // 9. Right Hand Attachment: Heavy Rusted Wrought-Iron Furnace Hook / Estate Poker
    // Angled naturally forward-down so silhouette reads clearly in idle, run, and slashing attacks
    const weaponGroup = new THREE.Group();
    weaponGroup.position.set(0.02, -0.48, 0.05);
    weaponGroup.rotation.set(Math.PI * 0.58, 0.08, -0.14);
    const shaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.017, 0.014, 1.06, 8)), ironMat);
    shaft.position.y = 0.28;
    const grip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.023, 0.22, 8)), leatherMat);
    grip.position.y = -0.1;
    const pommel = new THREE.Mesh(track(new THREE.TorusGeometry(0.036, 0.009, 6, 10)), ironMat);
    pommel.position.y = -0.24;
    const tip = new THREE.Mesh(track(new THREE.ConeGeometry(0.025, 0.16, 6)), ironMat);
    tip.position.y = 0.87;
    const hookArm = new THREE.Mesh(track(new THREE.BoxGeometry(0.022, 0.032, 0.18)), ironMat);
    hookArm.position.set(0, 0.72, 0.085);
    hookArm.rotation.x = 0.32;
    const hookBarb = new THREE.Mesh(track(new THREE.ConeGeometry(0.02, 0.11, 5)), ironMat);
    hookBarb.position.set(0, 0.66, 0.165);
    hookBarb.rotation.x = Math.PI * 0.8;
    weaponGroup.add(shaft, grip, pommel, tip, hookArm, hookBarb);
    this.rightElbow.add(weaponGroup);
    this.microDetailObjects.push(upperTeeth, lowerTeeth, this.keyRingPivot);

    // Enable crisp character shadow casting under flashlight & moonlight
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj !== shadowDisc && obj.material !== this.eyeMat && obj.material !== this.lanternFlameMat) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
  }

  public setDetailLevel(highDetail: boolean): void {
    if (this.highDetailEnabled === highDetail) return;
    this.highDetailEnabled = highDetail;
    for (let i = 0; i < this.microDetailObjects.length; i++) {
      this.microDetailObjects[i].visible = highDetail;
    }
  }

  public updateAnimation(
    dt: number,
    state: KeeperState,
    speed: number,
    time: number,
    action: KeeperAnimAction = 'idle',
    actionProgress = 0
  ): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    this.smoothSpeed = THREE.MathUtils.damp(this.smoothSpeed, speed, 10, safeDt);
    this.breathPhase += safeDt * (state === 'CHASE' || state === 'ATTACK' ? 4.2 : 1.75);

    if (this.smoothSpeed > 0.08) {
      const strideFactor = action === 'run' ? 2.15 : 2.35;
      this.stridePhase += this.smoothSpeed * safeDt * strideFactor;
    }

    const moveBlend = Math.min(1, this.smoothSpeed / 1.4);
    const isRun = action === 'run' || state === 'CHASE' || (state === 'LOST' && this.smoothSpeed > 2.8);
    const isAttack =
      action === 'attack_windup' ||
      action === 'attack_strike' ||
      action === 'attack_recover' ||
      state === 'ATTACK';

    let pelvisY = 1.0;
    let pelvisRoll = 0;
    let spinePitch = 0.14;
    let chestPitch = 0.1;
    let chestYaw = 0;
    let headYaw = 0;
    let headPitch = -0.05;
    let headRoll = 0;
    let jawOpen = 0.03;

    let lHipX = 0;
    let lKneeX = 0;
    let rHipX = 0;
    let rKneeX = 0;

    let lShX = -0.58;
    let lShZ = -0.08;
    let lElbX = -0.58;

    let rShX = -0.14;
    let rShZ = 0.12;
    let rElbX = -0.28;

    const breath = Math.sin(this.breathPhase);
    chestPitch += breath * 0.025;

    // 1. Locomotion (Idle / Walk Limp / Predatory Run)
    if (
      moveBlend > 0.04 &&
      !isAttack &&
      action !== 'angry' &&
      action !== 'open_door' &&
      action !== 'inspect_hiding' &&
      action !== 'inspect_under_bed'
    ) {
      const s = Math.sin(this.stridePhase);
      const c = Math.cos(this.stridePhase);
      const hipAmp = (isRun ? 0.72 : 0.44) * moveBlend;
      const kneeAmp = (isRun ? 1.05 : 0.62) * moveBlend;

      lHipX = s * hipAmp * 0.92;
      rHipX = -s * hipAmp * 1.06;
      lKneeX = Math.max(0.05, Math.sin(this.stridePhase - 0.55) * kneeAmp * 0.85);
      rKneeX = Math.max(0.05, Math.sin(this.stridePhase + Math.PI - 0.55) * kneeAmp);

      const bounce = Math.abs(c) * (isRun ? 0.085 : 0.048) * moveBlend;
      const limpDip = Math.max(0, s) * 0.028 * moveBlend;
      pelvisY = 1.0 - (isRun ? 0.07 : 0.02) + bounce - limpDip;
      pelvisRoll = s * (isRun ? 0.075 : 0.05) * moveBlend;
      chestYaw = -s * (isRun ? 0.2 : 0.11) * moveBlend;

      if (isRun) {
        spinePitch = 0.28;
        chestPitch = 0.22;
        headPitch = -0.34;
        headYaw = Math.sin(time * 8.5) * 0.06;
        jawOpen = 0.22 + Math.sin(time * 11) * 0.05;

        // Left arm thrusts lantern forward; right arm holds furnace hook cocked wide & menacing
        lShX = -0.95 + s * 0.22;
        lElbX = -0.45;
        rShX = -0.35 - s * 0.42;
        rShZ = 0.32;
        rElbX = -0.42;
      } else {
        spinePitch = 0.16;
        chestPitch = 0.12;
        headYaw = Math.sin(time * 0.85) * 0.18;
        headRoll = Math.sin(time * 0.55) * 0.06;
        lShX = -0.68 + s * 0.08;
        lElbX = -0.62;
        rShX = -s * 0.4 * moveBlend - 0.1;
        rShZ = 0.14;
        rElbX = -0.24 - Math.max(0, -s) * 0.22;
      }
    } else {
      pelvisY = 0.995 + breath * 0.01;
      pelvisRoll = Math.sin(time * 0.65) * 0.022;
      spinePitch = 0.15 + breath * 0.015;
      chestPitch = 0.12 + breath * 0.02;
      lHipX = -0.04;
      rHipX = 0.05;
      lKneeX = 0.08;
      rKneeX = 0.12;
      headYaw = Math.sin(time * 0.85) * 0.2 + (Math.sin(time * 7.3) > 0.96 ? 0.14 : 0);
      headRoll = Math.sin(time * 0.5) * 0.07;
      lShX = -0.62 + breath * 0.03;
      lElbX = -0.65;
      rShX = -0.08;
      rShZ = 0.14;
      rElbX = -0.22;
    }

    // 2. Specialized Horror Behavior Overrides
    if (action === 'open_door') {
      spinePitch = 0.22;
      chestYaw = -0.22;
      headPitch = -0.1;
      lShX = -0.88;
      lElbX = -0.52;
      const reach = Math.sin(Math.min(1, actionProgress) * Math.PI);
      rShX = -0.95 - reach * 0.35;
      rElbX = -0.35 + reach * 0.2;
      rShZ = -0.12;
    } else if (action === 'inspect_under_bed') {
      // Drop onto bent knees with shins grounded, bow head & shoulders below bed rail, and peer straight under the bed
      const p = Math.max(0, Math.min(1, actionProgress));
      const kneel = Math.min(1, p * 2.2);
      const spotReveal = Math.max(0, (p - 0.45) / 0.55);
      pelvisY = THREE.MathUtils.lerp(0.96, 0.36, kneel);
      pelvisRoll = 0.03;
      spinePitch = 0.22 + kneel * 0.96;
      chestPitch = 0.14 + kneel * 0.3;
      chestYaw = Math.sin(time * 2.1) * 0.1 * (1 - spotReveal);
      headPitch = -1.16;
      headYaw = Math.sin(time * 3.1) * 0.14 * (1 - spotReveal);
      headRoll = 0.1;
      jawOpen = 0.14 + spotReveal * 0.36;
      lHipX = -1.25 * kneel;
      rHipX = -1.18 * kneel;
      lKneeX = 1.72 * kneel;
      rKneeX = 1.65 * kneel;
      // Left arm extends lantern forward under the bed frame (~0.23m floor clearance)
      lShX = -3.02;
      lShZ = -0.14;
      lElbX = -0.35;
      // Right arm braces near floor with hook poised low
      rShX = -1.35 - spotReveal * 0.38;
      rShZ = 0.28;
      rElbX = -0.45;
    } else if (action === 'inspect_hiding' || state === 'INSPECT_HIDING') {
      // Grab wardrobe/closet doors and yank them wide open, leaning face & lantern inside
      const p = Math.max(0, Math.min(1, actionProgress));
      const pull = Math.max(0, Math.min(1, (p - 0.12) / 0.52));
      const pullSmooth = pull * pull * (3 - 2 * pull);
      const leanIn = Math.max(0, Math.min(1, (p - 0.35) / 0.5));
      pelvisY = 0.91 - leanIn * 0.04;
      spinePitch = 0.26 + leanIn * 0.26;
      chestPitch = 0.16 + leanIn * 0.14;
      headPitch = -0.24;
      headYaw = Math.sin(time * 2.8) * 0.18 * (1 - leanIn);
      headRoll = 0.12;
      jawOpen = 0.14 + leanIn * 0.28;
      // Both arms reach forward to grip handles (-1.28), then yank wide apart (lShZ-, rShZ+)
      lShX = -1.28 + pullSmooth * 0.16;
      lShZ = -0.06 - pullSmooth * 0.56;
      lElbX = -0.38 - pullSmooth * 0.22;
      rShX = -1.24 + pullSmooth * 0.18;
      rShZ = 0.08 + pullSmooth * 0.62;
      rElbX = -0.4 - pullSmooth * 0.2;
      lKneeX = 0.32;
      rKneeX = 0.28;
      lHipX = -0.24;
      rHipX = -0.18;
    } else if (action === 'search' || state === 'SEARCH' || state === 'SUSPICIOUS') {
      const sweep = Math.sin(time * 1.9);
      spinePitch = 0.18;
      chestYaw += sweep * 0.34;
      headYaw = sweep * 0.52;
      headPitch = -0.12 + Math.cos(time * 1.3) * 0.08;
      headRoll = sweep * 0.1;
      lShX = -1.08;
      lShZ = -0.16 + sweep * 0.12;
      lElbX = -0.48;
      rShX = -0.34;
      rShZ = 0.18;
      rElbX = -0.42;
    } else if (action === 'angry') {
      // Furious clenched stance glaring after an escaped guest: rapid chest heave, chin tilted to show blazing eyes, raised trembling hook
      const heave = Math.sin(time * 5.6);
      const tremor = Math.sin(time * 24.0);
      pelvisY = 0.945 + heave * 0.022;
      pelvisRoll = Math.sin(time * 2.1) * 0.028;
      spinePitch = 0.08 + heave * 0.035;
      chestPitch = 0.04 + heave * 0.04;
      chestYaw = Math.sin(time * 1.45) * 0.11 + tremor * 0.028;
      headYaw = Math.sin(time * 1.15) * 0.12;
      headPitch = -0.24;
      headRoll = Math.sin(time * 17.0) * 0.022;
      jawOpen = 0.36 + Math.abs(Math.sin(time * 4.4)) * 0.12;

      lHipX = -0.14;
      rHipX = 0.16;
      lKneeX = 0.2;
      rKneeX = 0.2;

      // Left arm thrusts storm lantern forward-up lighting his scowling face; right arm raises & shakes clenched hook in fury
      lShX = -0.94 + heave * 0.04;
      lShZ = -0.24;
      lElbX = -0.68;

      rShX = -1.16 + tremor * 0.05;
      rShZ = 0.22 + Math.cos(time * 19.0) * 0.03;
      rElbX = -0.82 + heave * 0.04;
    } else if (action === 'stunned' || state === 'STUNNED') {
      spinePitch = -0.16;
      chestPitch = -0.1;
      headRoll = Math.sin(time * 9.5) * 0.28;
      headPitch = 0.22;
      jawOpen = 0.32;
      lShX = -0.25;
      lShZ = -0.35;
      rShX = -0.3;
      rShZ = 0.38;
      lElbX = -0.4;
      rElbX = -0.4;
    } else if (isAttack) {
      // Crisp 3-phase readable melee attack curve: Overhead Windup -> Diagonal Chest-Level Slash -> Recovery
      const p = Math.max(0, Math.min(1, actionProgress));
      if (action === 'attack_windup') {
        pelvisY = 0.98;
        spinePitch = -0.05 - p * 0.1;
        chestYaw = -0.38 * p;
        headPitch = 0.05;
        jawOpen = 0.3 + p * 0.18;
        lShX = -0.98;
        lElbX = -0.52;
        // Raise furnace hook high overhead & cocked back
        rShX = -1.1 - p * 1.55;
        rShZ = 0.38;
        rElbX = -0.85 + p * 0.2;
      } else if (action === 'attack_strike') {
        const snap = 1 - Math.pow(1 - p, 2.6);
        pelvisY = 0.93;
        spinePitch = 0.14 + snap * 0.3;
        chestPitch = 0.18;
        chestYaw = -0.38 + snap * 0.78;
        headPitch = -0.32;
        jawOpen = 0.44;
        lShX = -0.82;
        lShZ = -0.22;
        lElbX = -0.58;
        // Diagonal slashing arc keeping iron furnace hook visible at chest/face height toward viewer
        rShX = -2.55 + snap * 1.55;
        rShZ = 0.38 - snap * 0.62;
        rElbX = -0.65 + snap * 0.42;
      } else {
        const rec = p;
        pelvisY = 0.94 + rec * 0.06;
        spinePitch = 0.4 - rec * 0.24;
        chestYaw = 0.4 * (1 - rec);
        headPitch = -0.22 + rec * 0.14;
        jawOpen = 0.28 * (1 - rec);
        lShX = -0.72;
        lElbX = -0.58;
        rShX = -0.9 + rec * 0.72;
        rShZ = -0.2 + rec * 0.34;
        rElbX = -0.25;
      }
    }

    const dampK = isAttack ? 22 : 12;
    this.pelvisPivot.position.y = THREE.MathUtils.damp(this.pelvisPivot.position.y, pelvisY, dampK, safeDt);
    this.pelvisPivot.rotation.z = THREE.MathUtils.damp(this.pelvisPivot.rotation.z, pelvisRoll, dampK, safeDt);
    this.spinePivot.rotation.x = THREE.MathUtils.damp(this.spinePivot.rotation.x, spinePitch, dampK, safeDt);
    this.chestPivot.rotation.x = THREE.MathUtils.damp(this.chestPivot.rotation.x, chestPitch, dampK, safeDt);
    this.chestPivot.rotation.y = THREE.MathUtils.damp(this.chestPivot.rotation.y, chestYaw, dampK, safeDt);

    this.headGroup.rotation.y = THREE.MathUtils.damp(this.headGroup.rotation.y, headYaw, dampK, safeDt);
    this.headGroup.rotation.x = THREE.MathUtils.damp(this.headGroup.rotation.x, headPitch, dampK, safeDt);
    this.headGroup.rotation.z = THREE.MathUtils.damp(this.headGroup.rotation.z, headRoll, dampK, safeDt);
    this.jawPivot.rotation.x = THREE.MathUtils.damp(this.jawPivot.rotation.x, jawOpen, dampK, safeDt);

    this.leftHip.rotation.x = THREE.MathUtils.damp(this.leftHip.rotation.x, lHipX, dampK, safeDt);
    this.leftKnee.rotation.x = THREE.MathUtils.damp(this.leftKnee.rotation.x, lKneeX, dampK, safeDt);
    this.rightHip.rotation.x = THREE.MathUtils.damp(this.rightHip.rotation.x, rHipX, dampK, safeDt);
    this.rightKnee.rotation.x = THREE.MathUtils.damp(this.rightKnee.rotation.x, rKneeX, dampK, safeDt);

    this.leftShoulder.rotation.x = THREE.MathUtils.damp(this.leftShoulder.rotation.x, lShX, dampK, safeDt);
    this.leftShoulder.rotation.z = THREE.MathUtils.damp(this.leftShoulder.rotation.z, lShZ, dampK, safeDt);
    this.leftElbow.rotation.x = THREE.MathUtils.damp(this.leftElbow.rotation.x, lElbX, dampK, safeDt);

    this.rightShoulder.rotation.x = THREE.MathUtils.damp(this.rightShoulder.rotation.x, rShX, dampK, safeDt);
    this.rightShoulder.rotation.z = THREE.MathUtils.damp(this.rightShoulder.rotation.z, rShZ, dampK, safeDt);
    this.rightElbow.rotation.x = THREE.MathUtils.damp(this.rightElbow.rotation.x, rElbX, dampK, safeDt);

    // Coat skirt & keyring secondary motion
    this.coatFlapFL.rotation.x = THREE.MathUtils.damp(
      this.coatFlapFL.rotation.x,
      Math.min(-0.02, lHipX * 0.55 - 0.03),
      10,
      safeDt
    );
    this.coatFlapFR.rotation.x = THREE.MathUtils.damp(
      this.coatFlapFR.rotation.x,
      Math.min(-0.02, rHipX * 0.55 - 0.03),
      10,
      safeDt
    );
    this.coatFlapBack.rotation.x = THREE.MathUtils.damp(
      this.coatFlapBack.rotation.x,
      0.06 + moveBlend * (isRun ? 0.26 : 0.12) + Math.abs(lHipX) * 0.2,
      10,
      safeDt
    );
    this.keyRingPivot.rotation.x = Math.sin(this.stridePhase + 0.4) * 0.22 * moveBlend;
    this.keyRingPivot.rotation.z = Math.cos(time * 2.5) * 0.08 + moveBlend * 0.1;

    // Lantern counter-gravity hang + organic flame flicker
    const armPitchSum =
      this.spinePivot.rotation.x +
      this.chestPivot.rotation.x +
      this.leftShoulder.rotation.x +
      this.leftElbow.rotation.x;
    this.lanternPivot.rotation.x = -armPitchSum + Math.sin(this.stridePhase) * 0.12 * moveBlend;
    this.lanternPivot.rotation.z = Math.sin(time * 3.1) * (0.07 + moveBlend * 0.09);

    const flicker = 1 + Math.sin(time * 13.7) * 0.09 + Math.sin(time * 27.3) * 0.05;
    const isAngry = action === 'angry';
    const chaseGlow = isRun || isAttack || isAngry ? 1.32 : 1.0;
    this.lanternLight.intensity = (isRun || isAttack || isAngry ? 4.8 : 3.5) * flicker;
    this.lanternFlameMat.emissiveIntensity = 3.4 * flicker * chaseGlow;
    this.lanternHaloMat.opacity = Math.min(0.88, (isRun || isAttack || isAngry ? 0.72 : 0.48) * flicker);
    const haloScale = (isRun || isAttack || isAngry ? 1.4 : 1.12) * (0.96 + flicker * 0.04);
    this.lanternHaloSprite.scale.set(haloScale, haloScale, 1);
    this.lanternHaloMat.color.setHex(isAngry || isAttack ? 0xff6b2c : isRun ? 0xff9a44 : 0xffb65e);

    // Subtle sinister eye glint from beneath the brim reflects AI alertness
    if (isAngry) {
      this.eyeMat.emissive.setHex(0xff2212);
      this.eyeMat.emissiveIntensity = 3.2;
    } else if (isAttack) {
      this.eyeMat.emissive.setHex(0xe82818);
      this.eyeMat.emissiveIntensity = 2.6;
    } else if (state === 'CHASE' || state === 'LOST') {
      this.eyeMat.emissive.setHex(0xd64824);
      this.eyeMat.emissiveIntensity = 2.0;
    } else if (state === 'SEARCH' || state === 'SUSPICIOUS' || state === 'INSPECT_HIDING' || state === 'INVESTIGATE') {
      this.eyeMat.emissive.setHex(0xd48528);
      this.eyeMat.emissiveIntensity = 1.5;
    } else {
      this.eyeMat.emissive.setHex(0x9a6224);
      this.eyeMat.emissiveIntensity = 0.95;
    }
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
