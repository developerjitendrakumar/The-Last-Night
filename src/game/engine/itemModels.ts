import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures';

export interface BuildItemModelOptions {
  textures?: ProceduralTextureSet;
  color: number;
  forViewmodel: boolean;
  track: <T extends { dispose: () => void }>(res: T) => T;
}

/**
 * Shared high-detail 3D prop builder for ALL 25 collectible items in THE LAST NIGHT.
 * Used identically by both in-world mansion pickups and the first-person right-hand viewmodel
 * so every item's silhouette, material finish, and graphics remain 1:1 cohesive.
 */
export function buildDetailedItemModel(
  itemId: string,
  opts: BuildItemModelOptions
): THREE.Group {
  const { textures, color, forViewmodel, track } = opts;
  const g = new THREE.Group();

  // Calibrated PBR material palette with real roughness/metalness/clearcoat contrast
  const mBrass = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xd4a450,
      roughness: 0.24,
      metalness: 0.9,
      clearcoat: 0.2,
      clearcoatRoughness: 0.25,
      envMapIntensity: 1.65,
    })
  );
  const mAgedBrass = track(
    new THREE.MeshStandardMaterial({
      color: 0xa67e3c,
      roughness: 0.36,
      metalness: 0.84,
      envMapIntensity: 1.4,
    })
  );
  const mCopper = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xc26e38,
      roughness: 0.28,
      metalness: 0.88,
      clearcoat: 0.16,
      envMapIntensity: 1.5,
    })
  );
  const mChrome = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xcad3dc,
      roughness: 0.18,
      metalness: 0.92,
      clearcoat: 0.28,
      envMapIntensity: 1.7,
    })
  );
  const mSteel = track(
    new THREE.MeshStandardMaterial({
      color: 0x76808c,
      roughness: 0.34,
      metalness: 0.84,
      envMapIntensity: 1.4,
    })
  );
  const mDarkIron = track(
    new THREE.MeshStandardMaterial({
      color: 0x2a2e34,
      roughness: 0.46,
      metalness: 0.78,
      envMapIntensity: 1.2,
    })
  );
  const mGunmetal = track(
    new THREE.MeshStandardMaterial({
      color: 0x22262d,
      roughness: 0.38,
      metalness: 0.82,
      envMapIntensity: 1.35,
    })
  );
  const mWood = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x624026,
      normalMap: textures?.woodNormal ?? null,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.68,
      metalness: 0.04,
      clearcoat: 0.18,
      clearcoatRoughness: 0.45,
    })
  );
  const mRubber = track(
    new THREE.MeshStandardMaterial({
      color: 0x16181c,
      roughness: 0.82,
      metalness: 0.06,
    })
  );
  const mCrimsonPaint = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x992425,
      roughness: 0.38,
      metalness: 0.32,
      clearcoat: 0.45,
      clearcoatRoughness: 0.28,
      envMapIntensity: 1.2,
    })
  );
  const mPorcelain = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xe6dfd2,
      roughness: 0.16,
      metalness: 0.04,
      clearcoat: 0.85,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.35,
    })
  );
  const mClearGlass = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xd9e8f2,
      roughness: 0.08,
      metalness: 0.08,
      transparent: true,
      opacity: 0.56,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      ior: 1.5,
      envMapIntensity: 1.8,
    })
  );
  const mAmberGrip = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xd18a28,
      roughness: 0.2,
      metalness: 0.05,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
      transparent: true,
      opacity: 0.92,
    })
  );
  const mCrimsonAccent = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xa62a2c,
      roughness: 0.34,
      metalness: 0.2,
      clearcoat: 0.4,
    })
  );

  // Subtle ambient catchlight on world pickups so small tabletop parts stay legible in dark rooms
  const addAccentRim = (mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial, tint: number, strength = 0.12) => {
    if (!forViewmodel) {
      mat.emissive = new THREE.Color(tint);
      mat.emissiveIntensity = strength;
    }
  };

  // =========================================================================
  // 1. KEYS (All 6 distinct keys)
  // =========================================================================
  if (
    itemId === 'guest_room_key' ||
    itemId === 'basement_key' ||
    itemId === 'garage_key' ||
    itemId === 'archive_key' ||
    itemId === 'main_gate_key'
  ) {
    const keyColorMap: Record<string, number> = {
      guest_room_key: 0xd8ab52,
      basement_key: 0x8b95a2,
      garage_key: 0xc98246,
      archive_key: 0xb64242,
      main_gate_key: 0xe6be62,
    };
    const keyMat = track(
      new THREE.MeshPhysicalMaterial({
        color: keyColorMap[itemId] ?? color,
        roughness: itemId === 'basement_key' ? 0.36 : 0.22,
        metalness: 0.9,
        clearcoat: 0.28,
        clearcoatRoughness: 0.2,
        envMapIntensity: 1.75,
      })
    );
    addAccentRim(keyMat, keyColorMap[itemId] ?? color, 0.16);

    const kGroup = new THREE.Group();
    // Bow / ring (distinct shape per key!)
    const ringSegments = itemId === 'garage_key' ? 6 : 16;
    const bowR = itemId === 'main_gate_key' ? 0.044 : 0.036;
    const bow = new THREE.Mesh(track(new THREE.TorusGeometry(bowR, 0.0085, 8, ringSegments)), keyMat);
    bow.position.set(0, 0, 0.014);
    kGroup.add(bow);

    if (itemId === 'guest_room_key' || itemId === 'main_gate_key') {
      // Ornate trefoil / filigree inner loops
      const subRingGeo = track(new THREE.TorusGeometry(0.016, 0.0048, 6, 12));
      for (const ox of [-0.016, 0.016]) {
        const sr = new THREE.Mesh(subRingGeo, keyMat);
        sr.position.set(ox, 0.012, 0.014);
        kGroup.add(sr);
      }
    } else if (itemId === 'archive_key') {
      // Ruby-lacquered crest medallion in key bow
      const gem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.02, 0.01, 12)), mCrimsonAccent);
      gem.rotation.x = Math.PI * 0.5;
      gem.position.set(0, 0, 0.014);
      kGroup.add(gem);
    }

    // Key shoulder collar & fluted shaft
    const collar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.013, 0.011, 0.018, 10)), mAgedBrass);
    collar.rotation.x = Math.PI * 0.5;
    collar.position.set(0, 0, -0.028);
    const shaftLen = itemId === 'main_gate_key' ? 0.165 : 0.14;
    const shaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0072, 0.0068, shaftLen, 10)), keyMat);
    shaft.rotation.x = Math.PI * 0.5;
    shaft.position.set(0, 0, -0.028 - shaftLen * 0.5);
    const tipBall = new THREE.Mesh(track(new THREE.SphereGeometry(0.0085, 8, 8)), keyMat);
    tipBall.position.set(0, 0, -0.028 - shaftLen);
    kGroup.add(collar, shaft, tipBall);

    // Warded teeth variations
    const tooth1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.007, 0.026, 0.022)), keyMat);
    tooth1.position.set(0, -0.015, -0.028 - shaftLen + 0.022);
    const tooth2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.007, 0.018, 0.014)), keyMat);
    tooth2.position.set(0, -0.011, -0.028 - shaftLen + 0.048);
    kGroup.add(tooth1, tooth2);

    if (itemId === 'main_gate_key') {
      // Brass & parchment estate tag on split ring
      const tag = new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.005, 0.056)), mWood);
      tag.position.set(0.034, -0.004, 0.048);
      tag.rotation.y = 0.42;
      kGroup.add(tag);
    }

    if (forViewmodel) {
      kGroup.rotation.set(0.08, -0.05, 0.1);
      kGroup.position.set(0, 0.02, 0);
      kGroup.scale.setScalar(1.08);
    } else {
      // Lie naturally flat on desk/table with slight tilt for 3D silhouette clarity
      kGroup.rotation.set(0, 0.42, 0.12);
      kGroup.position.set(0, 0.026, 0.04);
      kGroup.scale.setScalar(1.48);
    }
    g.add(kGroup);
    return g;
  }

  if (itemId === 'car_ignition_key') {
    const kGroup = new THREE.Group();
    const fob = new THREE.Mesh(track(new THREE.BoxGeometry(0.052, 0.018, 0.064)), mRubber);
    fob.position.set(0, 0, 0.022);
    const bezel = new THREE.Mesh(track(new THREE.TorusGeometry(0.012, 0.0032, 6, 12)), mChrome);
    bezel.rotation.x = Math.PI * 0.5;
    bezel.position.set(0, 0.004, 0.044);
    const blade = new THREE.Mesh(track(new THREE.BoxGeometry(0.016, 0.005, 0.115)), mChrome);
    blade.position.set(0, 0, -0.066);
    const ridge = new THREE.Mesh(track(new THREE.BoxGeometry(0.005, 0.008, 0.092)), mDarkIron);
    ridge.position.set(0.004, 0, -0.068);
    const keyRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.018, 0.0028, 6, 12)), mChrome);
    keyRing.rotation.x = Math.PI * 0.5;
    keyRing.position.set(0, 0, 0.066);
    addAccentRim(mChrome, 0xd0d8e0, 0.12);
    kGroup.add(fob, bezel, blade, ridge, keyRing);

    if (forViewmodel) {
      kGroup.position.set(0, 0.018, -0.01);
      kGroup.scale.setScalar(1.1);
    } else {
      kGroup.position.set(0, 0.016, 0);
      kGroup.rotation.y = 0.5;
      kGroup.scale.setScalar(1.55);
    }
    g.add(kGroup);
    return g;
  }

  // =========================================================================
  // 2. HEAVY BRASS FLASHLIGHT (World Pickup & Inspect)
  // =========================================================================
  if (itemId === 'flashlight') {
    addAccentRim(mBrass, 0xffd284, 0.15);
    const barrel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.024, 0.22, 14)), mGunmetal);
    barrel.rotation.z = Math.PI * 0.5;
    const gripBand = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0265, 0.0265, 0.11, 14)), mRubber);
    gripBand.rotation.z = Math.PI * 0.5;
    const tailCap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.026, 0.024, 0.026, 14)), mBrass);
    tailCap.rotation.z = Math.PI * 0.5;
    tailCap.position.x = -0.118;
    const collar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.026, 0.022, 14)), mBrass);
    collar.rotation.z = Math.PI * 0.5;
    collar.position.x = 0.114;
    const head = new THREE.Mesh(track(new THREE.CylinderGeometry(0.044, 0.032, 0.064, 16)), mGunmetal);
    head.rotation.z = Math.PI * 0.5;
    head.position.x = 0.156;
    const bezel = new THREE.Mesh(track(new THREE.TorusGeometry(0.042, 0.005, 8, 16)), mBrass);
    bezel.rotation.y = Math.PI * 0.5;
    bezel.position.x = 0.188;
    const reflector = new THREE.Mesh(track(new THREE.ConeGeometry(0.036, 0.03, 14, 1, true)), mChrome);
    reflector.rotation.z = Math.PI * 0.5;
    reflector.position.x = 0.172;
    const lensMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xfff2cc,
        emissive: 0xffd178,
        emissiveIntensity: 1.35,
        roughness: 0.12,
      })
    );
    const lens = new THREE.Mesh(track(new THREE.CircleGeometry(0.036, 14)), lensMat);
    lens.rotation.y = Math.PI * 0.5;
    lens.position.x = 0.185;
    const switchSlider = new THREE.Mesh(track(new THREE.BoxGeometry(0.024, 0.01, 0.014)), mBrass);
    switchSlider.position.set(0.055, 0.027, 0);

    const fGroup = new THREE.Group();
    fGroup.add(barrel, gripBand, tailCap, collar, head, bezel, reflector, lens, switchSlider);
    fGroup.position.y = 0.045;
    fGroup.rotation.y = -0.35;
    fGroup.scale.setScalar(1.22);
    g.add(fGroup);
    return g;
  }

  // =========================================================================
  // 3. TOOLS (Hammer, Pipe Wrench, Bolt Cutters, Screwdriver, Spark Plug)
  // =========================================================================
  if (itemId === 'hammer') {
    addAccentRim(mChrome, 0x9aa4b0, 0.1);
    const hGroup = new THREE.Group();
    const shaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.013, 0.016, 0.28, 10)), mWood);
    shaft.rotation.x = Math.PI * 0.5;
    shaft.position.set(0, 0, -0.055);
    const grip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0168, 0.0175, 0.115, 10)), mRubber);
    grip.rotation.x = Math.PI * 0.5;
    grip.position.set(0, 0, 0.025);
    const headBase = new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.044, 0.044)), mDarkIron);
    headBase.position.set(0, 0.004, -0.18);
    const neck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.013, 0.016, 0.032, 10)), mChrome);
    neck.rotation.z = Math.PI * 0.5;
    neck.position.set(0.032, 0.004, -0.18);
    const poll = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.017, 0.018, 10)), mChrome);
    poll.rotation.z = Math.PI * 0.5;
    poll.position.set(0.052, 0.004, -0.18);
    // Split curved dual claw prongs
    const clawGeo = track(new THREE.BoxGeometry(0.048, 0.009, 0.014));
    for (const cz of [-0.17, -0.19]) {
      const prong = new THREE.Mesh(clawGeo, mSteel);
      prong.position.set(-0.038, 0.002, cz);
      prong.rotation.z = -0.34;
      hGroup.add(prong);
    }
    hGroup.add(shaft, grip, headBase, neck, poll);

    if (forViewmodel) {
      hGroup.position.set(0, 0.01, -0.01);
      hGroup.rotation.set(0.08, -0.08, 0.15);
    } else {
      hGroup.rotation.set(0, 0.55, Math.PI * 0.5);
      hGroup.position.set(0, 0.022, 0.06);
      hGroup.scale.setScalar(1.3);
    }
    g.add(hGroup);
    return g;
  }

  if (itemId === 'wrench') {
    addAccentRim(mSteel, 0x9aa4b0, 0.1);
    const wGroup = new THREE.Group();
    const beam = new THREE.Mesh(track(new THREE.BoxGeometry(0.024, 0.014, 0.25)), mCrimsonPaint);
    beam.position.set(0, 0, -0.05);
    const fixedJaw = new THREE.Mesh(track(new THREE.BoxGeometry(0.056, 0.022, 0.046)), mSteel);
    fixedJaw.position.set(-0.012, 0.004, -0.18);
    const housing = new THREE.Mesh(track(new THREE.BoxGeometry(0.034, 0.026, 0.048)), mCrimsonPaint);
    housing.position.set(0.006, 0.004, -0.145);
    const knurlNut = new THREE.Mesh(track(new THREE.CylinderGeometry(0.016, 0.016, 0.026, 12)), mBrass);
    knurlNut.rotation.x = Math.PI * 0.5;
    knurlNut.position.set(0.008, 0.004, -0.118);
    const hookJaw = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.02, 0.026)), mChrome);
    hookJaw.position.set(0.014, 0.004, -0.205);
    const jawTip = new THREE.Mesh(track(new THREE.BoxGeometry(0.018, 0.02, 0.028)), mChrome);
    jawTip.position.set(-0.012, 0.004, -0.214);
    wGroup.add(beam, fixedJaw, housing, knurlNut, hookJaw, jawTip);

    if (forViewmodel) {
      wGroup.position.set(0, 0.012, -0.01);
      wGroup.rotation.set(0.1, -0.12, 0.14);
    } else {
      wGroup.rotation.set(0, -0.45, 0);
      wGroup.position.set(0, 0.016, 0.05);
      wGroup.scale.setScalar(1.3);
    }
    g.add(wGroup);
    return g;
  }

  if (itemId === 'bolt_cutters') {
    addAccentRim(mChrome, 0x9aa4b0, 0.1);
    const bc = new THREE.Group();
    const hGeo = track(new THREE.CylinderGeometry(0.01, 0.011, 0.21, 10));
    const h1 = new THREE.Mesh(hGeo, mCrimsonPaint);
    h1.rotation.set(Math.PI * 0.5, 0, 0.14);
    h1.position.set(-0.022, 0, -0.015);
    const h2 = new THREE.Mesh(hGeo, mCrimsonPaint);
    h2.rotation.set(Math.PI * 0.5, 0, -0.14);
    h2.position.set(0.022, 0, -0.015);
    const g1 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0125, 0.0125, 0.11, 10)), mRubber);
    g1.rotation.set(Math.PI * 0.5, 0, 0.14);
    g1.position.set(-0.03, 0, 0.036);
    const g2 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0125, 0.0125, 0.11, 10)), mRubber);
    g2.rotation.set(Math.PI * 0.5, 0, -0.14);
    g2.position.set(0.03, 0, 0.036);
    const plate = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.022, 0.038)), mDarkIron);
    plate.position.set(0, 0, -0.13);
    const jawGeo = track(new THREE.BoxGeometry(0.018, 0.014, 0.068));
    const j1 = new THREE.Mesh(jawGeo, mChrome);
    j1.rotation.y = -0.22;
    j1.position.set(-0.01, 0, -0.175);
    const j2 = new THREE.Mesh(jawGeo, mChrome);
    j2.rotation.y = 0.22;
    j2.position.set(0.01, 0, -0.175);
    const boltGeo = track(new THREE.CylinderGeometry(0.0065, 0.0065, 0.028, 8));
    const b1 = new THREE.Mesh(boltGeo, mBrass);
    b1.position.set(-0.013, 0, -0.125);
    const b2 = new THREE.Mesh(boltGeo, mBrass);
    b2.position.set(0.013, 0, -0.125);
    bc.add(h1, h2, g1, g2, plate, j1, j2, b1, b2);

    if (forViewmodel) {
      bc.position.set(0, 0.01, -0.01);
      bc.rotation.set(0.06, 0.04, 0.1);
    } else {
      bc.position.set(0, 0.016, 0.05);
      bc.rotation.y = 0.35;
      bc.scale.setScalar(1.3);
    }
    g.add(bc);
    return g;
  }

  if (itemId === 'screwdriver') {
    addAccentRim(mAmberGrip, 0xe8a238, 0.12);
    const sd = new THREE.Group();
    const handle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.016, 0.015, 0.115, 12)), mAmberGrip);
    handle.rotation.x = Math.PI * 0.5;
    handle.position.set(0, 0, 0.01);
    const bolster = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0185, 0.0185, 0.016, 12)), mRubber);
    bolster.rotation.x = Math.PI * 0.5;
    bolster.position.set(0, 0, -0.042);
    const ferrule = new THREE.Mesh(track(new THREE.CylinderGeometry(0.011, 0.013, 0.018, 12)), mBrass);
    ferrule.rotation.x = Math.PI * 0.5;
    ferrule.position.set(0, 0, -0.056);
    const shank = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0045, 0.0045, 0.135, 8)), mChrome);
    shank.rotation.x = Math.PI * 0.5;
    shank.position.set(0, 0, -0.132);
    const tip = new THREE.Mesh(track(new THREE.BoxGeometry(0.012, 0.0032, 0.016)), mDarkIron);
    tip.position.set(0, 0, -0.205);
    sd.add(handle, bolster, ferrule, shank, tip);

    if (forViewmodel) {
      sd.position.set(0, 0.015, 0);
      sd.rotation.set(0.05, -0.08, 0.1);
    } else {
      sd.position.set(0, 0.018, 0.06);
      sd.rotation.y = -0.6;
      sd.scale.setScalar(1.38);
    }
    g.add(sd);
    return g;
  }

  if (itemId === 'spark_plug') {
    addAccentRim(mPorcelain, 0xdbe6f2, 0.12);
    const sp = new THREE.Group();
    const terminal = new THREE.Mesh(track(new THREE.CylinderGeometry(0.006, 0.007, 0.016, 10)), mBrass);
    terminal.position.y = 0.095;
    const ceramic = new THREE.Mesh(track(new THREE.CylinderGeometry(0.014, 0.016, 0.055, 14)), mPorcelain);
    ceramic.position.y = 0.062;
    for (const ry of [0.054, 0.066, 0.078]) {
      const rib = new THREE.Mesh(track(new THREE.TorusGeometry(0.0155, 0.0032, 6, 14)), mPorcelain);
      rib.rotation.x = Math.PI * 0.5;
      rib.position.y = ry;
      sp.add(rib);
    }
    const hex = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.022, 0.024, 6)), mChrome);
    hex.position.y = 0.024;
    const threadBody = new THREE.Mesh(track(new THREE.CylinderGeometry(0.015, 0.015, 0.028, 12)), mSteel);
    threadBody.position.y = 0.0;
    const electrode = new THREE.Mesh(track(new THREE.BoxGeometry(0.005, 0.014, 0.012)), mChrome);
    electrode.position.set(0.004, -0.018, 0);
    sp.add(terminal, ceramic, hex, threadBody, electrode);

    if (forViewmodel) {
      sp.rotation.set(0.24, 0, -0.15);
      sp.position.set(0, 0.015, -0.02);
      sp.scale.setScalar(1.15);
    } else {
      // Lay cleanly on its side on the workshop vise/table
      sp.rotation.set(Math.PI * 0.5, 0.45, 0.3);
      sp.position.set(0, 0.026, 0);
      sp.scale.setScalar(1.45);
    }
    g.add(sp);
    return g;
  }

  // =========================================================================
  // 4. EQUIPMENT & QUEST PARTS
  // =========================================================================
  if (itemId === 'fuse_cartridge') {
    addAccentRim(mBrass, 0xd4a450, 0.14);
    const fc = new THREE.Group();
    const capGeo = track(new THREE.CylinderGeometry(0.019, 0.019, 0.024, 14));
    const capTop = new THREE.Mesh(capGeo, mBrass);
    capTop.position.y = 0.046;
    const capBot = new THREE.Mesh(capGeo, mBrass);
    capBot.position.y = -0.046;
    const glassBody = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0165, 0.0165, 0.068, 14)), mClearGlass);
    const core = new THREE.Mesh(track(new THREE.CylinderGeometry(0.009, 0.009, 0.066, 10)), mPorcelain);
    const filament = new THREE.Mesh(track(new THREE.BoxGeometry(0.004, 0.066, 0.024)), mCopper);
    fc.add(capTop, capBot, glassBody, core, filament);

    if (forViewmodel) {
      fc.rotation.set(0.2, 0.15, -0.12);
      fc.position.set(0, 0.022, -0.02);
      fc.scale.setScalar(1.15);
    } else {
      fc.rotation.set(Math.PI * 0.5, 0, 0.65);
      fc.position.set(0, 0.024, 0);
      fc.scale.setScalar(1.45);
    }
    g.add(fc);
    return g;
  }

  if (itemId === 'copper_wire') {
    addAccentRim(mCopper, 0xc26e38, 0.16);
    const cw = new THREE.Group();
    const strandGeo = track(new THREE.TorusGeometry(0.046, 0.0085, 8, 20));
    for (let i = -2; i <= 2; i++) {
      const coil = new THREE.Mesh(strandGeo, mCopper);
      coil.position.y = i * 0.012;
      coil.rotation.x = Math.PI * 0.5;
      cw.add(coil);
    }
    // Dark binding strap + splayed copper lead ends
    const strap = new THREE.Mesh(track(new THREE.BoxGeometry(0.024, 0.062, 0.028)), mRubber);
    strap.position.set(0.046, 0, 0);
    const leadGeo = track(new THREE.CylinderGeometry(0.004, 0.004, 0.065, 6));
    const l1 = new THREE.Mesh(leadGeo, mCopper);
    l1.rotation.z = Math.PI * 0.38;
    l1.position.set(0.068, 0.022, 0.024);
    const l2 = new THREE.Mesh(leadGeo, mCopper);
    l2.rotation.z = -Math.PI * 0.35;
    l2.position.set(-0.066, -0.018, 0.022);
    cw.add(strap, l1, l2);

    if (forViewmodel) {
      cw.rotation.set(0.55, 0.2, 0.1);
      cw.position.set(0, 0.02, -0.02);
    } else {
      cw.position.set(0, 0.038, 0);
      cw.scale.setScalar(1.45);
    }
    g.add(cw);
    return g;
  }

  if (itemId === 'fuel_canister') {
    const canMat = track(
      new THREE.MeshPhysicalMaterial({
        color: textures?.fuelJerrycan ? 0xffffff : 0x9c2222,
        map: textures?.fuelJerrycan ?? null,
        normalMap: textures?.fuelJerrycanNormal ?? null,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughness: 0.42,
        metalness: 0.45,
        clearcoat: 0.32,
        clearcoatRoughness: 0.35,
        envMapIntensity: 1.25,
      })
    );
    addAccentRim(canMat, 0x9c2222, 0.12);

    const jc = new THREE.Group();
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.3, 0.14)), canMat);
    body.position.y = 0.15;
    const shoulder = new THREE.Mesh(track(new THREE.BoxGeometry(0.21, 0.035, 0.12)), mCrimsonPaint);
    shoulder.position.y = 0.312;
    // Triple-bar stamped top carry handle
    for (const hz of [-0.036, 0, 0.036]) {
      const bar = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.018, 0.016)), mCrimsonPaint);
      bar.position.set(-0.02, 0.352, hz);
      jc.add(bar);
    }
    const post1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.022, 0.038, 0.092)), mCrimsonPaint);
    post1.position.set(-0.08, 0.338, 0);
    const post2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.022, 0.038, 0.092)), mCrimsonPaint);
    post2.position.set(0.04, 0.338, 0);
    // Brass filler cap & angled spout nozzle
    const cap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.024, 0.024, 0.032, 10)), mBrass);
    cap.position.set(0.085, 0.332, 0);
    const spout = new THREE.Mesh(track(new THREE.CylinderGeometry(0.012, 0.018, 0.11, 8)), mAgedBrass);
    spout.position.set(0.115, 0.365, 0);
    spout.rotation.z = -0.58;
    jc.add(body, shoulder, post1, post2, cap, spout);

    if (forViewmodel) {
      jc.scale.setScalar(0.55);
      jc.position.set(0.02, -0.1, -0.02);
      jc.rotation.y = -0.45;
    } else {
      jc.rotation.y = -0.4;
      jc.scale.setScalar(1.22);
    }
    g.add(jc);
    return g;
  }

  if (itemId === 'car_battery') {
    const batFaceMat = track(
      new THREE.MeshPhysicalMaterial({
        color: textures?.battery12V ? 0xffffff : 0x2b313a,
        map: textures?.battery12V ?? null,
        roughness: 0.48,
        metalness: 0.14,
        clearcoat: 0.25,
      })
    );
    addAccentRim(batFaceMat, 0x3b485a, 0.1);

    const cb = new THREE.Group();
    const casing = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.2, 0.19)), batFaceMat);
    casing.position.y = 0.1;
    const lid = new THREE.Mesh(track(new THREE.BoxGeometry(0.29, 0.026, 0.2)), mDarkIron);
    lid.position.y = 0.21;
    // Positive & Negative lead posts + color terminal caps
    const posPost = new THREE.Mesh(track(new THREE.CylinderGeometry(0.014, 0.016, 0.036, 10)), mChrome);
    posPost.position.set(-0.085, 0.238, 0.055);
    const posCollar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 10)), mCrimsonAccent);
    posCollar.position.set(-0.085, 0.226, 0.055);
    const negPost = new THREE.Mesh(track(new THREE.CylinderGeometry(0.014, 0.016, 0.036, 10)), mChrome);
    negPost.position.set(0.085, 0.238, 0.055);
    const negCollar = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 10)),
      track(new THREE.MeshStandardMaterial({ color: 0x28568a, roughness: 0.45 }))
    );
    negCollar.position.set(0.085, 0.226, 0.055);
    // 6 battery filler caps + arched carry strap
    const capGeo = track(new THREE.CylinderGeometry(0.012, 0.012, 0.01, 8));
    for (let i = -2.5; i <= 2.5; i += 1) {
      const vent = new THREE.Mesh(capGeo, mRubber);
      vent.position.set(i * 0.042, 0.225, -0.03);
      cb.add(vent);
    }
    const handleBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.016, 0.022)), mRubber);
    handleBar.position.set(0, 0.265, -0.055);
    cb.add(casing, lid, posPost, posCollar, negPost, negCollar, handleBar);

    if (forViewmodel) {
      cb.scale.setScalar(0.54);
      cb.position.set(0.02, -0.07, -0.03);
      cb.rotation.y = -0.35;
    } else {
      cb.rotation.y = 0.28;
      cb.scale.setScalar(1.22);
    }
    g.add(cb);
    return g;
  }

  if (itemId === 'battery_pack_1' || itemId === 'battery_pack_2') {
    const cellMat = track(
      new THREE.MeshPhysicalMaterial({
        color: textures?.alkalineCell ? 0xffffff : 0x286646,
        map: textures?.alkalineCell ?? null,
        roughness: 0.3,
        metalness: 0.35,
        clearcoat: 0.55,
      })
    );
    addAccentRim(cellMat, 0x3b8a64, 0.14);

    const bp = new THREE.Group();
    const cellGeo = track(new THREE.CylinderGeometry(0.022, 0.022, 0.082, 14));
    const nubGeo = track(new THREE.CylinderGeometry(0.009, 0.009, 0.01, 10));
    const baseGeo = track(new THREE.CylinderGeometry(0.0225, 0.0225, 0.008, 14));
    for (const ox of [-0.025, 0.025]) {
      const c = new THREE.Mesh(cellGeo, cellMat);
      c.position.set(ox, 0.044, 0);
      const nub = new THREE.Mesh(nubGeo, mChrome);
      nub.position.set(ox, 0.088, 0);
      const base = new THREE.Mesh(baseGeo, mBrass);
      base.position.set(ox, 0.004, 0);
      bp.add(c, nub, base);
    }

    if (forViewmodel) {
      bp.position.set(0, -0.015, -0.015);
      bp.rotation.set(0.18, -0.25, -0.1);
      bp.scale.setScalar(1.0);
    } else {
      bp.rotation.y = 0.45;
      bp.scale.setScalar(1.38);
    }
    g.add(bp);
    return g;
  }

  if (itemId === 'security_card') {
    const cardMat = track(
      new THREE.MeshPhysicalMaterial({
        color: textures?.securityBadge ? 0xffffff : 0x2b7cb3,
        map: textures?.securityBadge ?? null,
        roughness: 0.2,
        metalness: 0.18,
        clearcoat: 0.85,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.5,
      })
    );
    addAccentRim(cardMat, 0x3b86c4, 0.14);

    const sc = new THREE.Group();
    const card = new THREE.Mesh(track(new THREE.BoxGeometry(0.115, 0.006, 0.074)), cardMat);
    const chip = new THREE.Mesh(track(new THREE.BoxGeometry(0.018, 0.0075, 0.015)), mBrass);
    chip.position.set(-0.032, 0.0005, 0.004);
    const magStripe = new THREE.Mesh(track(new THREE.BoxGeometry(0.116, 0.007, 0.014)), mRubber);
    magStripe.position.set(0, 0, -0.02);
    sc.add(card, chip, magStripe);

    if (forViewmodel) {
      sc.rotation.set(Math.PI * 0.45, -0.12, -0.1);
      sc.position.set(0, 0.02, -0.02);
      sc.scale.setScalar(1.1);
    } else {
      sc.position.set(0, 0.005, 0);
      sc.rotation.y = -0.35;
      sc.scale.setScalar(1.65);
    }
    g.add(sc);
    return g;
  }

  if (itemId === 'tunnel_valve_wheel') {
    addAccentRim(mCrimsonPaint, 0xa6342c, 0.14);
    const vw = new THREE.Group();
    const rim = new THREE.Mesh(track(new THREE.TorusGeometry(0.095, 0.015, 10, 22)), mCrimsonPaint);
    rim.rotation.x = Math.PI * 0.5;
    const hub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.026, 0.03, 0.036, 12)), mSteel);
    const nut = new THREE.Mesh(track(new THREE.CylinderGeometry(0.015, 0.015, 0.044, 6)), mBrass);
    const spokeGeo = track(new THREE.CylinderGeometry(0.0085, 0.01, 0.18, 8));
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Mesh(spokeGeo, mCrimsonPaint);
      sp.rotation.z = Math.PI * 0.5;
      sp.rotation.y = (i / 4) * Math.PI;
      vw.add(sp);
    }
    vw.add(rim, hub, nut);

    if (forViewmodel) {
      vw.rotation.set(Math.PI * 0.36, 0.15, -0.12);
      vw.position.set(0, 0.015, -0.02);
      vw.scale.setScalar(0.95);
    } else {
      vw.position.set(0, 0.02, 0);
      vw.scale.setScalar(1.38);
    }
    g.add(vw);
    return g;
  }

  if (itemId === 'medkit') {
    const lidMat = track(
      new THREE.MeshPhysicalMaterial({
        color: textures?.medkitLid ? 0xffffff : 0xd8d2c6,
        map: textures?.medkitLid ?? null,
        roughness: 0.34,
        metalness: 0.22,
        clearcoat: 0.45,
        clearcoatRoughness: 0.25,
      })
    );
    addAccentRim(lidMat, 0xd8d2c6, 0.1);

    const mk = new THREE.Group();
    const baseBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.082, 0.16)), mPorcelain);
    baseBox.position.y = 0.042;
    const topLid = new THREE.Mesh(track(new THREE.BoxGeometry(0.226, 0.022, 0.166)), lidMat);
    topLid.position.y = 0.088;
    // Raised 3D red cross emblem on top lid
    const c1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.026, 0.008, 0.075)), mCrimsonAccent);
    c1.position.y = 0.102;
    const c2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.075, 0.008, 0.026)), mCrimsonAccent);
    c2.position.y = 0.102;
    // Twin front brass clasps + top chrome handle
    for (const lx of [-0.068, 0.068]) {
      const latch = new THREE.Mesh(track(new THREE.BoxGeometry(0.02, 0.028, 0.012)), mBrass);
      latch.position.set(lx, 0.072, 0.084);
      mk.add(latch);
    }
    const handle = new THREE.Mesh(track(new THREE.TorusGeometry(0.036, 0.006, 6, 12, Math.PI)), mChrome);
    handle.position.set(0, 0.056, 0.086);
    handle.rotation.x = Math.PI * 0.45;
    mk.add(baseBox, topLid, c1, c2, handle);

    if (forViewmodel) {
      mk.scale.setScalar(0.68);
      mk.position.set(0.015, -0.02, -0.02);
      mk.rotation.set(0.32, -0.22, -0.08);
    } else {
      mk.rotation.y = 0.35;
      mk.scale.setScalar(1.28);
    }
    g.add(mk);
    return g;
  }

  // =========================================================================
  // 5. DOCUMENTS & DOSSIERS (`doc_awakening`, `doc_music_clue`, `doc_nursery_clue`, `doc_lab_dossier`)
  // =========================================================================
  if (itemId === 'doc_lab_dossier') {
    const coverMat = track(
      new THREE.MeshPhysicalMaterial({
        color: textures?.dossierCover ? 0xffffff : 0x3b1c1a,
        map: textures?.dossierCover ?? null,
        roughness: 0.62,
        metalness: 0.08,
        clearcoat: 0.22,
      })
    );
    addAccentRim(coverMat, 0x8f5d38, 0.12);

    const dos = new THREE.Group();
    const pages = new THREE.Mesh(track(new THREE.BoxGeometry(0.21, 0.022, 0.27)), mPorcelain);
    pages.position.set(0.008, 0.014, 0);
    const frontCover = new THREE.Mesh(track(new THREE.BoxGeometry(0.225, 0.008, 0.285)), coverMat);
    frontCover.position.y = 0.028;
    const backCover = new THREE.Mesh(track(new THREE.BoxGeometry(0.225, 0.008, 0.285)), mWood);
    backCover.position.y = 0.004;
    const spine = new THREE.Mesh(track(new THREE.BoxGeometry(0.018, 0.032, 0.286)), mWood);
    spine.position.set(-0.108, 0.016, 0);
    // Brass corner protectors
    const cornerGeo = track(new THREE.BoxGeometry(0.028, 0.012, 0.028));
    for (const cz of [-0.132, 0.132]) {
      const c = new THREE.Mesh(cornerGeo, mBrass);
      c.position.set(0.102, 0.028, cz);
      dos.add(c);
    }
    dos.add(pages, frontCover, backCover, spine);

    if (forViewmodel) {
      dos.rotation.set(Math.PI * 0.38, -0.15, -0.06);
      dos.position.set(0, 0.02, -0.01);
      dos.scale.setScalar(0.68);
    } else {
      dos.rotation.y = 0.24;
      dos.scale.setScalar(1.28);
    }
    g.add(dos);
    return g;
  }

  // Sheet music, Awakening letter, or Nursery Diary
  const isMusic = itemId === 'doc_music_clue';
  const isDiary = itemId === 'doc_nursery_clue';
  const pageTex = isMusic ? textures?.sheetMusic : textures?.docPaper;
  const pageMat = track(
    new THREE.MeshStandardMaterial({
      color: pageTex ? 0xffffff : color,
      map: pageTex ?? null,
      roughness: 0.88,
      metalness: 0.02,
    })
  );
  addAccentRim(pageMat, 0xd9cbb1, 0.12);

  const dg = new THREE.Group();
  const basePage = new THREE.Mesh(track(new THREE.BoxGeometry(0.21, 0.005, 0.27)), pageMat);
  basePage.position.y = 0.005;
  const secondPage = new THREE.Mesh(track(new THREE.BoxGeometry(0.2, 0.004, 0.26)), pageMat);
  secondPage.position.set(0.008, 0.002, 0.006);
  secondPage.rotation.y = 0.08;
  dg.add(secondPage, basePage);

  if (isDiary) {
    // Open leather book jacket underneath + crimson silk ribbon bookmark
    const cover = new THREE.Mesh(track(new THREE.BoxGeometry(0.23, 0.01, 0.29)), mWood);
    cover.position.y = 0.001;
    const ribbon = new THREE.Mesh(track(new THREE.BoxGeometry(0.018, 0.008, 0.32)), mCrimsonAccent);
    ribbon.position.set(0.03, 0.007, 0.02);
    ribbon.rotation.y = 0.12;
    dg.add(cover, ribbon);
  } else {
    // Crimson wax estate seal + brass pen weight on awakening letter
    const seal = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.02, 0.006, 12)), mCrimsonAccent);
    seal.position.set(0.056, 0.009, 0.075);
    dg.add(seal);
    if (!isMusic) {
      const pen = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0045, 0.003, 0.14, 8)), mBrass);
      pen.rotation.set(Math.PI * 0.5, 0, 0.42);
      pen.position.set(-0.07, 0.012, 0.02);
      dg.add(pen);
    }
  }

  if (forViewmodel) {
    dg.rotation.set(Math.PI * 0.4, -0.15, -0.05);
    dg.position.set(0, 0.018, -0.01);
    dg.scale.setScalar(0.7);
  } else {
    dg.rotation.y = -0.22;
    dg.scale.setScalar(1.36);
  }
  g.add(dg);
  return g;
}
