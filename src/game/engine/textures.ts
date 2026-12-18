import * as THREE from 'three';

export interface ProceduralTextureSet {
  woodFloor: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  woodNormal: THREE.CanvasTexture;
  woodRoughness: THREE.CanvasTexture;
  furnitureWoodNormal: THREE.CanvasTexture;
  plasterWall: THREE.CanvasTexture;
  plasterBump: THREE.CanvasTexture;
  plasterNormal: THREE.CanvasTexture;
  plasterRoughness: THREE.CanvasTexture;
  brickWall: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
  brickNormal: THREE.CanvasTexture;
  brickRoughness: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  concreteNormal: THREE.CanvasTexture;
  concreteRoughness: THREE.CanvasTexture;
  carpet: THREE.CanvasTexture;
  carpetBump: THREE.CanvasTexture;
  carpetNormal: THREE.CanvasTexture;
  tile: THREE.CanvasTexture;
  tileBump: THREE.CanvasTexture;
  tileNormal: THREE.CanvasTexture;
  tileRoughness: THREE.CanvasTexture;
  cobblestone: THREE.CanvasTexture;
  cobblestoneBump: THREE.CanvasTexture;
  cobblestoneNormal: THREE.CanvasTexture;
  cobblestoneRoughness: THREE.CanvasTexture;
  grassSoil: THREE.CanvasTexture;
  rustedMetal: THREE.CanvasTexture;
  rustedMetalBump: THREE.CanvasTexture;
  rustedMetalNormal: THREE.CanvasTexture;
  rustedMetalRoughness: THREE.CanvasTexture;
  paintingCanvas: THREE.CanvasTexture;
  keeperCoat: THREE.CanvasTexture;
  keeperCoatBump: THREE.CanvasTexture;
  keeperCoatNormal: THREE.CanvasTexture;
  keeperSkin: THREE.CanvasTexture;
  keeperSkinBump: THREE.CanvasTexture;
  keeperSkinNormal: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dustMote: THREE.CanvasTexture;
  rainStreak: THREE.CanvasTexture;
  volumetricBeam: THREE.CanvasTexture;
  puddleMask: THREE.CanvasTexture;
  cobweb: THREE.CanvasTexture;
  fogBank: THREE.CanvasTexture;
  lanternHalo: THREE.CanvasTexture;
  docPaper: THREE.CanvasTexture;
  sheetMusic: THREE.CanvasTexture;
  dossierCover: THREE.CanvasTexture;
  medkitLid: THREE.CanvasTexture;
  battery12V: THREE.CanvasTexture;
  alkalineCell: THREE.CanvasTexture;
  securityBadge: THREE.CanvasTexture;
  fuelJerrycan: THREE.CanvasTexture;
  fuelJerrycanNormal: THREE.CanvasTexture;
  bookSpines: THREE.CanvasTexture;
  roofSlate: THREE.CanvasTexture;
  roofSlateNormal: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function configureTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
  anisotropy: number,
  clamp = false
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(8, Math.max(1, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

function drawBlotches(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  count: number,
  rand: () => number,
  colorFn: (alpha: number) => string,
  minR: number,
  maxR: number,
  maxAlpha: number
): void {
  for (let i = 0; i < count; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = minR + rand() * (maxR - minR);
    const a = (0.25 + rand() * 0.75) * maxAlpha;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, colorFn(a));
    g.addColorStop(0.55, colorFn(a * 0.45));
    g.addColorStop(1, colorFn(0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

function drawHairlineCracks(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  count: number,
  rand: () => number,
  strokeStyle: string,
  lineWidth = 1.2
): void {
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  for (let c = 0; c < count; c++) {
    let x = rand() * w;
    let y = rand() * h;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const segs = 5 + Math.floor(rand() * 8);
    let ang = rand() * Math.PI * 2;
    for (let s = 0; s < segs; s++) {
      ang += (rand() - 0.5) * 1.15;
      const len = 10 + rand() * 24;
      x += Math.cos(ang) * len;
      y += Math.sin(ang) * len;
      ctx.lineTo(x, y);
      // Occasional micro-branch
      if (rand() > 0.68) {
        const bx = x + Math.cos(ang + (rand() > 0.5 ? 0.7 : -0.7)) * (8 + rand() * 14);
        const by = y + Math.sin(ang + (rand() > 0.5 ? 0.7 : -0.7)) * (8 + rand() * 14);
        ctx.moveTo(x, y);
        ctx.lineTo(bx, by);
        ctx.moveTo(x, y);
      }
    }
    ctx.stroke();
  }
}

/**
 * Converts a tileable grayscale height/bump canvas into a true tangent-space RGB normal map
 * using a seamless 3x3 Sobel filter so grazing flashlight & sconce light catches micro-bevels.
 */
function heightCanvasToNormalCanvas(srcCanvas: HTMLCanvasElement, strength = 2.4): HTMLCanvasElement {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const srcCtx = srcCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const [outCanvas, outCtx] = makeCanvas(w, h);
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;
  const scale = strength / 255;

  for (let y = 0; y < h; y++) {
    const ym = (y === 0 ? h - 1 : y - 1) * w;
    const y0 = y * w;
    const yp = (y === h - 1 ? 0 : y + 1) * w;

    for (let x = 0; x < w; x++) {
      const xm = x === 0 ? w - 1 : x - 1;
      const xp = x === w - 1 ? 0 : x + 1;

      const tl = src[(ym + xm) * 4];
      const t = src[(ym + x) * 4];
      const tr = src[(ym + xp) * 4];
      const l = src[(y0 + xm) * 4];
      const r = src[(y0 + xp) * 4];
      const bl = src[(yp + xm) * 4];
      const b = src[(yp + x) * 4];
      const br = src[(yp + xp) * 4];

      const gx = (tr + 2 * r + br - (tl + 2 * l + bl)) * scale;
      const gy = (bl + 2 * b + br - (tl + 2 * t + tr)) * scale;

      const nx = -gx;
      const ny = gy;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);

      const idx = (y0 + x) * 4;
      dst[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

export function createProceduralTextureSet(
  maxAnisotropy = 4,
  baseSize: 256 | 512 | 1024 = 512
): ProceduralTextureSet {
  const all: THREE.CanvasTexture[] = [];
  const reg = (t: THREE.CanvasTexture): THREE.CanvasTexture => {
    all.push(t);
    return t;
  };
  const S = baseSize;

  // =========================================================================
  // 1. AGED DARK OAK FLOORBOARDS (Albedo + Bump + Roughness)
  // =========================================================================
  const [woodC, wCtx] = makeCanvas(S, S);
  const [woodBC, wbCtx] = makeCanvas(S, S);
  const [woodRC, wrCtx] = makeCanvas(S, S);
  {
    const rand = seededRand(101);
    wCtx.fillStyle = '#332318';
    wCtx.fillRect(0, 0, S, S);
    wbCtx.fillStyle = '#848484';
    wbCtx.fillRect(0, 0, S, S);
    wrCtx.fillStyle = '#a8a8a8';
    wrCtx.fillRect(0, 0, S, S);

    const planks = 8;
    const plankH = S / planks;
    for (let i = 0; i < planks; i++) {
      const y0 = i * plankH;
      const shade = Math.floor((rand() - 0.5) * 26);
      const r = 68 + shade;
      const g = 46 + Math.floor(shade * 0.72);
      const b = 30 + Math.floor(shade * 0.52);

      // Subtle lengthwise plank tone gradient
      const pGrad = wCtx.createLinearGradient(0, y0, S, y0);
      pGrad.addColorStop(0, `rgb(${r - 6},${g - 5},${b - 4})`);
      pGrad.addColorStop(0.5, `rgb(${r + 5},${g + 3},${b + 2})`);
      pGrad.addColorStop(1, `rgb(${r - 8},${g - 6},${b - 5})`);
      wCtx.fillStyle = pGrad;
      wCtx.fillRect(0, y0 + 2, S, plankH - 3);

      // Per-plank specular varnish wear (some boards slicker/polished, some dry & scuffed)
      const baseRough = 128 + Math.floor(rand() * 82);
      wrCtx.fillStyle = `rgb(${baseRough},${baseRough},${baseRough})`;
      wrCtx.fillRect(0, y0 + 2, S, plankH - 3);

      // Plank bevel height in bump map
      const bGrad = wbCtx.createLinearGradient(0, y0, 0, y0 + plankH);
      bGrad.addColorStop(0, '#303030');
      bGrad.addColorStop(0.08, '#969696');
      bGrad.addColorStop(0.92, '#8c8c8c');
      bGrad.addColorStop(1, '#262626');
      wbCtx.fillStyle = bGrad;
      wbCtx.fillRect(0, y0, S, plankH);

      // Fine wood grain fibers & warped cathedral arches
      for (let gLine = 0; gLine < 34; gLine++) {
        const gy = y0 + 3 + rand() * (plankH - 6);
        const darkGrain = rand() > 0.3;
        wCtx.strokeStyle = darkGrain
          ? `rgba(18, 10, 6, ${0.14 + rand() * 0.28})`
          : `rgba(128, 92, 60, ${0.08 + rand() * 0.14})`;
        wCtx.lineWidth = 0.7 + rand() * 1.6;
        wCtx.beginPath();
        wCtx.moveTo(0, gy);
        const wave = (rand() - 0.5) * 6;
        wCtx.bezierCurveTo(S * 0.33, gy + wave, S * 0.66, gy - wave, S, gy);
        wCtx.stroke();

        wbCtx.strokeStyle = darkGrain ? 'rgba(65,65,65,0.28)' : 'rgba(175,175,175,0.22)';
        wbCtx.lineWidth = 1;
        wbCtx.beginPath();
        wbCtx.moveTo(0, gy);
        wbCtx.bezierCurveTo(S * 0.33, gy + wave, S * 0.66, gy - wave, S, gy);
        wbCtx.stroke();
      }

      // Subtle small wood knots
      if (rand() > 0.55) {
        const kx = 40 + rand() * (S - 80);
        const ky = y0 + 12 + rand() * (plankH - 24);
        const kr = 2.5 + rand() * 3.8;
        wCtx.fillStyle = 'rgba(20, 12, 7, 0.6)';
        wCtx.beginPath();
        wCtx.ellipse(kx, ky, kr * 1.8, kr * 0.72, 0, 0, Math.PI * 2);
        wCtx.fill();
        wbCtx.fillStyle = '#5c5c5c';
        wbCtx.beginPath();
        wbCtx.ellipse(kx, ky, kr * 1.4, kr * 0.55, 0, 0, Math.PI * 2);
        wbCtx.fill();
      }

      // Deep dark seam between planks
      wCtx.fillStyle = '#120b07';
      wCtx.fillRect(0, y0, S, 2.5);
      wrCtx.fillStyle = '#f4f4f4';
      wrCtx.fillRect(0, y0, S, 3);

      // Vertical butt joint (clean woodworking seam without distracting oversized nail craters)
      const jointX = Math.floor(((i * 157 + 74) % (S - 64)) + 32);
      wCtx.fillStyle = '#140c08';
      wCtx.fillRect(jointX, y0, 2, plankH);
      wbCtx.fillStyle = '#3c3c3c';
      wbCtx.fillRect(jointX, y0, 2, plankH);
    }

    // Aged grime, water-damage stains & foot-traffic specular shine streaks
    drawBlotches(wCtx, S, S, 26, rand, (a) => `rgba(14, 11, 9, ${a})`, 24, 95, 0.34);
    drawBlotches(wrCtx, S, S, 18, rand, (a) => `rgba(42, 42, 42, ${a})`, 32, 110, 0.45);
  }

  // =========================================================================
  // 2. VICTORIAN PEELING DAMASK WALLPAPER + WAINSCOTING PANELING
  // =========================================================================
  const [plasterC, pCtx] = makeCanvas(S, S);
  const [plasterBC, pbCtx] = makeCanvas(S, S);
  const [plasterRC, prCtx] = makeCanvas(S, S);
  {
    const rand = seededRand(202);
    // Upper wallpaper: aged dusty olive-taupe/parchment base
    pCtx.fillStyle = '#756b5e';
    pCtx.fillRect(0, 0, S, S);
    pbCtx.fillStyle = '#808080';
    pbCtx.fillRect(0, 0, S, S);
    prCtx.fillStyle = '#d4d4d4';
    prCtx.fillRect(0, 0, S, S);

    const wainsY = Math.floor(S * 0.64);

    // Subtle vertical Victorian damask stripes & medallion motif on upper wall
    for (let x = 0; x < S; x += 32) {
      pCtx.fillStyle = 'rgba(46, 38, 32, 0.24)';
      pCtx.fillRect(x, 0, 12, wainsY);
      pCtx.fillStyle = 'rgba(135, 122, 102, 0.12)';
      pCtx.fillRect(x + 12, 0, 4, wainsY);
      pbCtx.fillStyle = 'rgba(155, 155, 155, 0.18)';
      pbCtx.fillRect(x, 0, 12, wainsY);
    }
    // Ornate diamond damask florets
    for (let y = 26; y < wainsY - 20; y += 52) {
      for (let x = 16; x < S; x += 32) {
        const ox = (Math.floor(y / 52) % 2) * 16;
        const cx = (x + ox) % S;
        pCtx.fillStyle = 'rgba(54, 43, 35, 0.22)';
        pCtx.beginPath();
        pCtx.moveTo(cx, y - 12);
        pCtx.lineTo(cx + 8, y);
        pCtx.lineTo(cx, y + 12);
        pCtx.lineTo(cx - 8, y);
        pCtx.closePath();
        pCtx.fill();
      }
    }

    // Organic damp-stained & faded plaster patches where wallpaper decayed (soft multi-layer, no hard rings)
    drawBlotches(pCtx, S, wainsY, 16, rand, (a) => `rgba(88, 82, 74, ${a * 0.85})`, 26, 78, 0.42);
    drawBlotches(pbCtx, S, wainsY, 16, rand, (a) => `rgba(74, 74, 74, ${a})`, 22, 68, 0.35);
    drawBlotches(prCtx, S, wainsY, 18, rand, (a) => `rgba(225, 225, 225, ${a})`, 24, 72, 0.4);

    // Water seepage drips & dark mildew near ceiling molding
    const ceilGrad = pCtx.createLinearGradient(0, 0, 0, 96);
    ceilGrad.addColorStop(0, 'rgba(18, 16, 14, 0.72)');
    ceilGrad.addColorStop(0.5, 'rgba(28, 25, 20, 0.25)');
    ceilGrad.addColorStop(1, 'rgba(28, 25, 20, 0)');
    pCtx.fillStyle = ceilGrad;
    pCtx.fillRect(0, 0, S, 96);

    for (let d = 0; d < 28; d++) {
      const dx = rand() * S;
      const dh = 40 + rand() * 140;
      const dw = 2 + rand() * 6;
      const dg = pCtx.createLinearGradient(0, 0, 0, dh);
      dg.addColorStop(0, `rgba(22, 20, 15, ${0.28 + rand() * 0.25})`);
      dg.addColorStop(1, 'rgba(22, 20, 15, 0)');
      pCtx.fillStyle = dg;
      pCtx.fillRect(dx, 0, dw, dh);
      // Damp streak lowers roughness slightly
      prCtx.fillStyle = 'rgba(105, 105, 105, 0.3)';
      prCtx.fillRect(dx, 0, dw, dh);
    }

    drawBlotches(pCtx, S, wainsY, 34, rand, (a) => `rgba(24, 26, 20, ${a})`, 22, 85, 0.38);
    drawHairlineCracks(pCtx, S, wainsY, 12, rand, 'rgba(22, 18, 15, 0.52)', 1.2);
    drawHairlineCracks(pbCtx, S, wainsY, 12, rand, '#252525', 1.6);

    // Upper crown molding strip
    pCtx.fillStyle = '#2d1e15';
    pCtx.fillRect(0, 0, S, 16);
    pCtx.fillStyle = '#473122';
    pCtx.fillRect(0, 16, S, 6);
    pbCtx.fillStyle = '#c8c8c8';
    pbCtx.fillRect(0, 0, S, 22);

    // Lower Dark Oak Wainscoting & Recessed Panels (reset bump cleanly so wallpaper cracks never bleed onto oak!)
    pCtx.fillStyle = '#332217';
    pCtx.fillRect(0, wainsY, S, S - wainsY);
    pbCtx.fillStyle = '#808080';
    pbCtx.fillRect(0, wainsY - 8, S, S - wainsY + 8);
    prCtx.fillStyle = '#969696';
    prCtx.fillRect(0, wainsY, S, S - wainsY);

    // Chair rail molding
    pCtx.fillStyle = '#4a3222';
    pCtx.fillRect(0, wainsY - 8, S, 12);
    pCtx.fillStyle = '#1b110b';
    pCtx.fillRect(0, wainsY + 4, S, 4);
    pbCtx.fillStyle = '#c4c4c4';
    pbCtx.fillRect(0, wainsY - 8, S, 12);

    // Recessed molded wood panels
    const panelCols = 4;
    const colW = S / panelCols;
    for (let i = 0; i < panelCols; i++) {
      const px = i * colW + 14;
      const py = wainsY + 20;
      const pw = colW - 28;
      const ph = S - wainsY - 46;
      pCtx.fillStyle = '#241710';
      pCtx.fillRect(px, py, pw, ph);
      pCtx.strokeStyle = '#4c3424';
      pCtx.lineWidth = 4;
      pCtx.strokeRect(px + 3, py + 3, pw - 6, ph - 6);
      pCtx.strokeStyle = '#160d08';
      pCtx.lineWidth = 2;
      pCtx.strokeRect(px + 8, py + 8, pw - 16, ph - 16);

      pbCtx.fillStyle = '#525252';
      pbCtx.fillRect(px, py, pw, ph);
      pbCtx.strokeStyle = '#b8b8b8';
      pbCtx.lineWidth = 5;
      pbCtx.strokeRect(px + 2, py + 2, pw - 4, ph - 4);
    }

    // Dark floor baseboard with AO gradient
    pCtx.fillStyle = '#1d130d';
    pCtx.fillRect(0, S - 22, S, 22);
    const aoGrad = pCtx.createLinearGradient(0, S - 56, 0, S);
    aoGrad.addColorStop(0, 'rgba(0,0,0,0)');
    aoGrad.addColorStop(1, 'rgba(0,0,0,0.45)');
    pCtx.fillStyle = aoGrad;
    pCtx.fillRect(0, S - 56, S, 56);
  }

  // =========================================================================
  // 3. WEATHERED VICTORIAN MASONRY BRICK (Albedo + Bump + Roughness)
  // =========================================================================
  const [brickC, brCtx] = makeCanvas(S, S);
  const [brickBC, brbCtx] = makeCanvas(S, S);
  const [brickRC, brrCtx] = makeCanvas(S, S);
  {
    const rand = seededRand(303);
    brCtx.fillStyle = '#252322';
    brCtx.fillRect(0, 0, S, S);
    brbCtx.fillStyle = '#242424';
    brbCtx.fillRect(0, 0, S, S);
    brrCtx.fillStyle = '#e8e8e8';
    brrCtx.fillRect(0, 0, S, S);

    const rows = 16;
    const cols = 8;
    const bw = S / cols;
    const bh = S / rows;

    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (bw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const bx = c * bw + offset;
        const by = r * bh;
        const v = Math.floor((rand() - 0.5) * 32);
        const rr = 96 + v;
        const gg = 76 + Math.floor(v * 0.8);
        const bb = 68 + Math.floor(v * 0.72);
        brCtx.fillStyle = `rgb(${rr},${gg},${bb})`;
        brCtx.fillRect(bx + 2.5, by + 2.5, bw - 5, bh - 5);

        // Micro-spalling highlight/shadow on brick face
        brCtx.fillStyle = `rgba(255, 240, 220, ${0.04 + rand() * 0.06})`;
        brCtx.fillRect(bx + 3, by + 3, bw - 6, 3);
        brCtx.fillStyle = `rgba(10, 8, 8, ${0.15 + rand() * 0.14})`;
        brCtx.fillRect(bx + 3, by + bh - 6, bw - 6, 3);

        const bumpVal = 158 + Math.floor(rand() * 58);
        brbCtx.fillStyle = `rgb(${bumpVal},${bumpVal},${bumpVal})`;
        brbCtx.fillRect(bx + 3, by + 3, bw - 6, bh - 6);

        const rVal = 175 + Math.floor(rand() * 55);
        brrCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
        brrCtx.fillRect(bx + 3, by + 3, bw - 6, bh - 6);
      }
    }
    // Mossy damp stains & rainwater streaks
    drawBlotches(brCtx, S, S, 36, rand, (a) => `rgba(22, 34, 24, ${a})`, 20, 74, 0.44);
    drawBlotches(brCtx, S, S, 24, rand, (a) => `rgba(14, 14, 16, ${a})`, 28, 92, 0.36);
    drawBlotches(brrCtx, S, S, 20, rand, (a) => `rgba(75, 75, 75, ${a})`, 30, 95, 0.42);
  }

  // =========================================================================
  // 4. DAMP CRACKED BASEMENT CONCRETE (Albedo + Bump + Roughness)
  // =========================================================================
  const [concC, cCtx] = makeCanvas(S, S);
  const [concBC, cbCtx] = makeCanvas(S, S);
  const [concRC, crCtx] = makeCanvas(S, S);
  {
    const rand = seededRand(404);
    cCtx.fillStyle = '#363b3d';
    cCtx.fillRect(0, 0, S, S);
    cbCtx.fillStyle = '#808080';
    cbCtx.fillRect(0, 0, S, S);
    crCtx.fillStyle = '#c4c4c4';
    crCtx.fillRect(0, 0, S, S);

    // Subtle horizontal cast concrete formwork seams
    for (let y = 0; y < S; y += 170) {
      cCtx.fillStyle = 'rgba(14, 16, 18, 0.48)';
      cCtx.fillRect(0, y, S, 2.5);
      cbCtx.fillStyle = '#363636';
      cbCtx.fillRect(0, y, S, 3);
    }

    // Fine pitted concrete aggregate noise
    for (let i = 0; i < 3600; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const sz = 1 + rand() * 3.0;
      const v = 34 + Math.floor(rand() * 44);
      cCtx.fillStyle = `rgba(${v},${v + 2},${v + 3},0.38)`;
      cCtx.fillRect(x, y, sz, sz);
      const bv = 86 + Math.floor(rand() * 94);
      cbCtx.fillStyle = `rgba(${bv},${bv},${bv},0.38)`;
      cbCtx.fillRect(x, y, sz, sz);
    }

    // Vertical damp mineral seepage & rust stains running down concrete
    for (let d = 0; d < 24; d++) {
      const dx = rand() * S;
      const dh = 80 + rand() * 240;
      const dw = 4 + rand() * 14;
      const dg = cCtx.createLinearGradient(0, 0, 0, dh);
      dg.addColorStop(0, `rgba(16, 20, 18, ${0.32 + rand() * 0.25})`);
      dg.addColorStop(1, 'rgba(16, 20, 18, 0)');
      cCtx.fillStyle = dg;
      cCtx.fillRect(dx, 0, dw, dh);
      crCtx.fillStyle = 'rgba(65, 65, 65, 0.35)';
      crCtx.fillRect(dx, 0, dw, dh);
    }

    // Damp seepage patches (darkened albedo + low glossy roughness for wet reflection!)
    drawBlotches(cCtx, S, S, 24, rand, (a) => `rgba(16, 22, 20, ${a})`, 34, 120, 0.52);
    drawBlotches(crCtx, S, S, 22, rand, (a) => `rgba(38, 38, 38, ${a})`, 38, 120, 0.65);
    // Mineral efflorescence streaks
    drawBlotches(cCtx, S, S, 16, rand, (a) => `rgba(148, 152, 146, ${a})`, 16, 56, 0.24);
    drawHairlineCracks(cCtx, S, S, 14, rand, 'rgba(18, 20, 21, 0.65)', 1.3);
    drawHairlineCracks(cbCtx, S, S, 14, rand, '#1e1e1e', 1.8);
  }

  // =========================================================================
  // 5. AGED CRIMSON VICTORIAN HALL CARPET (Albedo + Bump)
  // =========================================================================
  const [carpC, cpCtx] = makeCanvas(S, S);
  const [carpBC, cpbCtx] = makeCanvas(S, S);
  {
    const rand = seededRand(505);
    cpCtx.fillStyle = '#471a1c';
    cpCtx.fillRect(0, 0, S, S);
    cpbCtx.fillStyle = '#787878';
    cpbCtx.fillRect(0, 0, S, S);

    // Woven textile threads
    for (let y = 0; y < S; y += 3) {
      cpCtx.fillStyle = y % 6 === 0 ? 'rgba(92, 34, 34, 0.28)' : 'rgba(26, 9, 10, 0.24)';
      cpCtx.fillRect(0, y, S, 1.5);
      cpbCtx.fillStyle = y % 6 === 0 ? '#969696' : '#646464';
      cpbCtx.fillRect(0, y, S, 1.5);
    }

    // Ornate tarnished gold Victorian border & diamond filigree
    cpCtx.strokeStyle = 'rgba(186, 146, 78, 0.5)';
    cpCtx.lineWidth = 6;
    cpCtx.strokeRect(18, 18, S - 36, S - 36);
    cpCtx.lineWidth = 2;
    cpCtx.strokeRect(32, 32, S - 64, S - 64);

    for (let y = 64; y < S - 40; y += 64) {
      for (let x = 64; x < S - 40; x += 64) {
        cpCtx.strokeStyle = 'rgba(176, 134, 68, 0.34)';
        cpCtx.lineWidth = 2;
        cpCtx.beginPath();
        cpCtx.moveTo(x, y - 18);
        cpCtx.lineTo(x + 18, y);
        cpCtx.lineTo(x, y + 18);
        cpCtx.lineTo(x - 18, y);
        cpCtx.closePath();
        cpCtx.stroke();
      }
    }

    // Dirt wear & faded foot tracks down center
    drawBlotches(cpCtx, S, S, 36, rand, (a) => `rgba(18, 13, 12, ${a})`, 28, 95, 0.42);
  }

  // =========================================================================
  // 6. GRIMY CHECKERED MARBLE / CORRIDOR TILE (Albedo + Bump + Roughness)
  // =========================================================================
  const [tileC, tCtx] = makeCanvas(S, S);
  const [tileBC, tbCtx] = makeCanvas(S, S);
  const [tileRC, trCtx] = makeCanvas(S, S);
  {
    const rand = seededRand(606);
    tCtx.fillStyle = '#201e1c';
    tCtx.fillRect(0, 0, S, S);
    tbCtx.fillStyle = '#2a2a2a';
    tbCtx.fillRect(0, 0, S, S);
    trCtx.fillStyle = '#d8d8d8';
    trCtx.fillRect(0, 0, S, S);

    const n = 4;
    const step = S / n;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const light = (x + y) % 2 === 0;
        const base = light ? 158 : 42;
        const jitter = Math.floor((rand() - 0.5) * 14);
        tCtx.fillStyle = `rgb(${base + jitter + 4},${base + jitter + 1},${base + jitter - 5})`;
        tCtx.fillRect(x * step + 3, y * step + 3, step - 6, step - 6);

        // Marble veins
        tCtx.strokeStyle = light ? 'rgba(92, 86, 76, 0.25)' : 'rgba(95, 98, 102, 0.2)';
        tCtx.lineWidth = 1.4;
        tCtx.beginPath();
        const vx = x * step + 8 + rand() * (step - 16);
        const vy = y * step + 6;
        tCtx.moveTo(vx, vy);
        tCtx.bezierCurveTo(
          x * step + rand() * step,
          y * step + step * 0.35,
          x * step + rand() * step,
          y * step + step * 0.7,
          x * step + rand() * step,
          y * step + step - 6
        );
        tCtx.stroke();

        // Tile height in bump map
        tbCtx.fillStyle = '#c8c8c8';
        tbCtx.fillRect(x * step + 3, y * step + 3, step - 6, step - 6);

        // Glossy polished marble center vs rougher scuffed edges
        const tileR = light ? 64 + Math.floor(rand() * 34) : 48 + Math.floor(rand() * 30);
        trCtx.fillStyle = `rgb(${tileR},${tileR},${tileR})`;
        trCtx.fillRect(x * step + 4, y * step + 4, step - 8, step - 8);
      }
    }
    // Dirt grime & cracked tiles
    drawBlotches(tCtx, S, S, 30, rand, (a) => `rgba(26, 22, 18, ${a})`, 22, 88, 0.44);
    drawBlotches(trCtx, S, S, 20, rand, (a) => `rgba(185, 185, 185, ${a})`, 26, 86, 0.55);
    drawHairlineCracks(tCtx, S, S, 8, rand, 'rgba(20, 18, 16, 0.58)', 1.2);
    drawHairlineCracks(tbCtx, S, S, 8, rand, '#242424', 1.6);
  }

  // =========================================================================
  // 7. RAIN-SLICK OUTDOOR COBBLESTONE (Albedo + Bump + Roughness)
  // =========================================================================
  const [cobC, cb2Ctx] = makeCanvas(S, S);
  const [cobBC, cbbCtx] = makeCanvas(S, S);
  const [cobRC, cbrCtx] = makeCanvas(S, S);
  {
    const rand = seededRand(707);
    cb2Ctx.fillStyle = '#1b1e22';
    cb2Ctx.fillRect(0, 0, S, S);
    cbbCtx.fillStyle = '#1d1d1d';
    cbbCtx.fillRect(0, 0, S, S);
    cbrCtx.fillStyle = '#5a5a5a'; // wet puddles in joints
    cbrCtx.fillRect(0, 0, S, S);

    const rows = 14;
    const cols = 9;
    const cw = S / cols;
    const ch = S / rows;

    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw * 0.48);
      for (let c = -1; c <= cols; c++) {
        const x = c * cw + off + 3;
        const y = r * ch + 3;
        const v = 50 + Math.floor(rand() * 32);
        cb2Ctx.fillStyle = `rgb(${v},${v + 4},${v + 8})`;
        cb2Ctx.beginPath();
        cb2Ctx.roundRect(x, y, cw - 6, ch - 6, 3);
        cb2Ctx.fill();

        const bv = 142 + Math.floor(rand() * 44);
        cbbCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
        cbbCtx.beginPath();
        cbbCtx.roundRect(x + 1, y + 1, cw - 8, ch - 8, 3);
        cbbCtx.fill();

        // Rain-slick natural granite roughness
        const rv = 72 + Math.floor(rand() * 68);
        cbrCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
        cbrCtx.beginPath();
        cbrCtx.roundRect(x + 2, y + 2, cw - 10, ch - 10, 3);
        cbrCtx.fill();
      }
    }
    drawBlotches(cb2Ctx, S, S, 24, rand, (a) => `rgba(18, 28, 22, ${a})`, 18, 64, 0.35);
  }

  // =========================================================================
  // 8. WET NIGHT GRASS & MUDDY ESTATE SOIL
  // =========================================================================
  const [grassC, gCtx] = makeCanvas(S, S);
  {
    const rand = seededRand(808);
    gCtx.fillStyle = '#1b261d';
    gCtx.fillRect(0, 0, S, S);
    drawBlotches(gCtx, S, S, 28, rand, (a) => `rgba(14, 18, 12, ${a})`, 32, 110, 0.45);
    for (let i = 0; i < 3600; i++) {
      const x = rand() * S;
      const y = rand() * S;
      gCtx.fillStyle = rand() > 0.38 ? 'rgba(34, 52, 34, 0.52)' : 'rgba(36, 30, 22, 0.45)';
      gCtx.fillRect(x, y, 2, 4 + rand() * 5);
    }
  }

  // =========================================================================
  // 9. RUSTED INDUSTRIAL METAL (Albedo + Bump + Roughness)
  // =========================================================================
  const [rustC, rCtx] = makeCanvas(S, S);
  const [rustBC, rbCtx] = makeCanvas(S, S);
  const [rustRC, rrCtx] = makeCanvas(S, S);
  {
    const rand = seededRand(909);
    rCtx.fillStyle = '#2d3135';
    rCtx.fillRect(0, 0, S, S);
    rbCtx.fillStyle = '#808080';
    rbCtx.fillRect(0, 0, S, S);
    rrCtx.fillStyle = '#7a7a7a';
    rrCtx.fillRect(0, 0, S, S);

    // Panel weld seams & rivets
    rCtx.strokeStyle = 'rgba(14, 15, 17, 0.72)';
    rCtx.lineWidth = 4;
    rCtx.strokeRect(4, 4, S - 8, S - 8);
    rCtx.beginPath();
    rCtx.moveTo(0, S * 0.5);
    rCtx.lineTo(S, S * 0.5);
    rCtx.stroke();
    rbCtx.strokeStyle = '#303030';
    rbCtx.lineWidth = 5;
    rbCtx.strokeRect(4, 4, S - 8, S - 8);

    for (let x = 24; x < S; x += 48) {
      for (const ry of [18, S * 0.5 - 14, S * 0.5 + 14, S - 18]) {
        rCtx.fillStyle = '#484c50';
        rCtx.beginPath();
        rCtx.arc(x, ry, 4.5, 0, Math.PI * 2);
        rCtx.fill();
        rbCtx.fillStyle = '#dcdcdc';
        rbCtx.beginPath();
        rbCtx.arc(x, ry, 5, 0, Math.PI * 2);
        rbCtx.fill();
      }
    }

    // Oxide rust corrosion blotches (high roughness matte rust vs shiny dark iron!)
    drawBlotches(rCtx, S, S, 42, rand, (a) => `rgba(126, 54, 24, ${a})`, 16, 78, 0.58);
    drawBlotches(rCtx, S, S, 24, rand, (a) => `rgba(74, 32, 16, ${a})`, 22, 85, 0.48);
    drawBlotches(rrCtx, S, S, 40, rand, (a) => `rgba(225, 225, 225, ${a})`, 18, 76, 0.75);
    drawBlotches(rbCtx, S, S, 36, rand, (a) => `rgba(160, 160, 160, ${a})`, 10, 42, 0.42);
  }

  // =========================================================================
  // 10. GOTHIC OIL LANDSCAPE & MISTY ESTATE PAINTING (Painterly, Craquelure Varnish)
  // =========================================================================
  const [paintC, ptCtx] = makeCanvas(S, S);
  {
    const rand = seededRand(1010);
    // Stormy brooding twilight oil sky
    const sky = ptCtx.createLinearGradient(0, 0, 0, S * 0.68);
    sky.addColorStop(0, '#10141b');
    sky.addColorStop(0.55, '#252b30');
    sky.addColorStop(1, '#4a4337');
    ptCtx.fillStyle = sky;
    ptCtx.fillRect(0, 0, S, S);

    // Pale veiled oil-painted moon behind storm clouds
    const moonG = ptCtx.createRadialGradient(S * 0.68, S * 0.28, 8, S * 0.68, S * 0.28, 120);
    moonG.addColorStop(0, 'rgba(218, 206, 178, 0.72)');
    moonG.addColorStop(0.3, 'rgba(146, 138, 120, 0.34)');
    moonG.addColorStop(1, 'rgba(30, 32, 34, 0)');
    ptCtx.fillStyle = moonG;
    ptCtx.fillRect(0, 0, S, S);

    // Painterly storm cloud brushstrokes
    for (let i = 0; i < 320; i++) {
      const bx = rand() * S;
      const by = rand() * S * 0.62;
      const bw = 20 + rand() * 64;
      const bh = 5 + rand() * 14;
      ptCtx.fillStyle = `rgba(${22 + Math.floor(rand() * 38)}, ${20 + Math.floor(rand() * 34)}, ${18 + Math.floor(rand() * 28)}, 0.18)`;
      ptCtx.fillRect(bx, by, bw, bh);
    }

    // Distant gothic moor hill & gnarled silhouette trees
    ptCtx.fillStyle = '#12110f';
    ptCtx.beginPath();
    ptCtx.moveTo(0, S);
    ptCtx.lineTo(0, S * 0.64);
    ptCtx.quadraticCurveTo(S * 0.32, S * 0.56, S * 0.54, S * 0.62);
    ptCtx.quadraticCurveTo(S * 0.78, S * 0.67, S, S * 0.58);
    ptCtx.lineTo(S, S);
    ptCtx.closePath();
    ptCtx.fill();

    // Distant shadowy manor silhouette on the ridge with one faint amber window
    ptCtx.fillStyle = '#0c0b0a';
    ptCtx.fillRect(S * 0.34, S * 0.44, S * 0.24, S * 0.18);
    ptCtx.beginPath();
    ptCtx.moveTo(S * 0.31, S * 0.44);
    ptCtx.lineTo(S * 0.46, S * 0.33);
    ptCtx.lineTo(S * 0.61, S * 0.44);
    ptCtx.closePath();
    ptCtx.fill();
    ptCtx.fillRect(S * 0.37, S * 0.34, 14, 48);
    ptCtx.fillRect(S * 0.53, S * 0.35, 14, 46);
    ptCtx.fillStyle = 'rgba(214, 146, 62, 0.75)';
    ptCtx.fillRect(S * 0.44, S * 0.49, 12, 16);

    // Gnarled foreground oak branches framing the left side
    ptCtx.strokeStyle = '#090807';
    ptCtx.lineWidth = 10;
    ptCtx.beginPath();
    ptCtx.moveTo(S * 0.12, S);
    ptCtx.quadraticCurveTo(S * 0.16, S * 0.6, S * 0.08, S * 0.26);
    ptCtx.stroke();
    ptCtx.lineWidth = 4;
    ptCtx.beginPath();
    ptCtx.moveTo(S * 0.13, S * 0.46);
    ptCtx.lineTo(S * 0.28, S * 0.32);
    ptCtx.moveTo(S * 0.12, S * 0.54);
    ptCtx.lineTo(S * 0.24, S * 0.5);
    ptCtx.stroke();

    // Aged oil-varnish craquelure cracks & deep museum vignette
    drawHairlineCracks(ptCtx, S, S, 26, rand, 'rgba(14, 10, 7, 0.48)', 0.9);
    const vig = ptCtx.createRadialGradient(S * 0.5, S * 0.48, S * 0.22, S * 0.5, S * 0.5, S * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(6,5,4,0.82)');
    ptCtx.fillStyle = vig;
    ptCtx.fillRect(0, 0, S, S);
  }

  // =========================================================================
  // 11. THE KEEPER'S WEATHERED COAT & GAUNT SKIN (Albedo + Bump)
  // =========================================================================
  const [coatC, ctCtx] = makeCanvas(S, S);
  const [coatBC, ctbCtx] = makeCanvas(S, S);
  {
    const rand = seededRand(1111);
    ctCtx.fillStyle = '#201e1c';
    ctCtx.fillRect(0, 0, S, S);
    ctbCtx.fillStyle = '#7e7e7e';
    ctbCtx.fillRect(0, 0, S, S);

    // Heavy wool twill diagonal weave
    for (let y = 0; y < S; y += 3) {
      ctCtx.fillStyle = y % 6 === 0 ? 'rgba(56, 50, 44, 0.24)' : 'rgba(12, 11, 10, 0.26)';
      ctCtx.fillRect(0, y, S, 1.5);
      ctbCtx.fillStyle = y % 6 === 0 ? '#989898' : '#646464';
      ctbCtx.fillRect(0, y, S, 1.5);
    }
    // Vertical seam lines & worn creases
    ctCtx.strokeStyle = 'rgba(14, 12, 10, 0.55)';
    ctCtx.lineWidth = 2;
    for (let x = 64; x < S; x += 128) {
      ctCtx.beginPath();
      ctCtx.moveTo(x, 0);
      ctCtx.lineTo(x, S);
      ctCtx.stroke();
      ctbCtx.strokeStyle = '#404040';
      ctbCtx.lineWidth = 3;
      ctbCtx.beginPath();
      ctbCtx.moveTo(x, 0);
      ctbCtx.lineTo(x, S);
      ctbCtx.stroke();
    }
    // Dried mud, damp soot, and faded rust grime near lower hem
    drawBlotches(ctCtx, S, S, 36, rand, (a) => `rgba(38, 28, 20, ${a})`, 20, 74, 0.42);
    const mudGrad = ctCtx.createLinearGradient(0, S * 0.65, 0, S);
    mudGrad.addColorStop(0, 'rgba(34, 24, 16, 0)');
    mudGrad.addColorStop(1, 'rgba(34, 24, 16, 0.68)');
    ctCtx.fillStyle = mudGrad;
    ctCtx.fillRect(0, S * 0.65, S, S * 0.35);
  }

  const [skinC, skCtx] = makeCanvas(S, S);
  const [skinBC, skbCtx] = makeCanvas(S, S);
  {
    const rand = seededRand(1212);
    skCtx.fillStyle = '#978c7e';
    skCtx.fillRect(0, 0, S, S);
    skbCtx.fillStyle = '#808080';
    skbCtx.fillRect(0, 0, S, S);

    // Mottled pale pallor, subtle blueish veins & aged creases
    drawBlotches(skCtx, S, S, 42, rand, (a) => `rgba(74, 68, 62, ${a})`, 14, 52, 0.32);
    drawBlotches(skCtx, S, S, 24, rand, (a) => `rgba(68, 76, 82, ${a})`, 16, 48, 0.22);
    drawHairlineCracks(skCtx, S, S, 18, rand, 'rgba(62, 54, 48, 0.26)', 1.0);
    drawHairlineCracks(skbCtx, S, S, 24, rand, '#545454', 1.2);
  }

  // =========================================================================
  // 12. ATMOSPHERIC & DECAL ALPHA TEXTURES (256x256)
  // =========================================================================
  // Contact shadow disc
  const [shadC, shCtx] = makeCanvas(128, 128);
  {
    const g = shCtx.createRadialGradient(64, 64, 8, 64, 64, 64);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
    g.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    shCtx.fillStyle = g;
    shCtx.fillRect(0, 0, 128, 128);
  }

  // Soft circular radial dust mote sprite
  const [dustC, duCtx] = makeCanvas(64, 64);
  {
    const g = duCtx.createRadialGradient(32, 32, 1, 32, 32, 30);
    g.addColorStop(0, 'rgba(255, 246, 224, 1.0)');
    g.addColorStop(0.35, 'rgba(240, 226, 198, 0.62)');
    g.addColorStop(0.72, 'rgba(210, 196, 174, 0.16)');
    g.addColorStop(1, 'rgba(200, 190, 170, 0)');
    duCtx.fillStyle = g;
    duCtx.fillRect(0, 0, 64, 64);
  }

  // Elongated razor-thin slanted raindrop streak sprite (square 128x128 for PointsMaterial!)
  const [rainC, rnCtx] = makeCanvas(128, 128);
  {
    const g = rnCtx.createLinearGradient(58, 6, 70, 122);
    g.addColorStop(0, 'rgba(175, 205, 236, 0)');
    g.addColorStop(0.28, 'rgba(202, 224, 246, 0.72)');
    g.addColorStop(0.78, 'rgba(225, 238, 252, 0.95)');
    g.addColorStop(1, 'rgba(200, 220, 245, 0)');
    rnCtx.strokeStyle = g;
    rnCtx.lineWidth = 2.6;
    rnCtx.lineCap = 'round';
    rnCtx.beginPath();
    rnCtx.moveTo(60, 8);
    rnCtx.lineTo(68, 120);
    rnCtx.stroke();
  }

  // Soft tapered volumetric light shaft texture (ultra-smooth bell fade on all 4 borders!)
  const [beamC, bmCtx] = makeCanvas(256, 256);
  {
    const vGrad = bmCtx.createLinearGradient(0, 0, 0, 256);
    vGrad.addColorStop(0, 'rgba(255, 255, 255, 0.0)');
    vGrad.addColorStop(0.16, 'rgba(255, 255, 255, 0.48)');
    vGrad.addColorStop(0.52, 'rgba(255, 255, 255, 0.22)');
    vGrad.addColorStop(0.86, 'rgba(255, 255, 255, 0.04)');
    vGrad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
    bmCtx.fillStyle = vGrad;
    bmCtx.fillRect(0, 0, 256, 256);

    bmCtx.globalCompositeOperation = 'destination-in';
    const hGrad = bmCtx.createLinearGradient(0, 0, 256, 0);
    hGrad.addColorStop(0, 'rgba(0,0,0,0)');
    hGrad.addColorStop(0.32, 'rgba(0,0,0,0.65)');
    hGrad.addColorStop(0.5, 'rgba(0,0,0,1)');
    hGrad.addColorStop(0.68, 'rgba(0,0,0,0.65)');
    hGrad.addColorStop(1, 'rgba(0,0,0,0)');
    bmCtx.fillStyle = hGrad;
    bmCtx.fillRect(0, 0, 256, 256);
    bmCtx.globalCompositeOperation = 'source-over';
  }

  // Organic damp reflective floor puddle alpha mask
  const [pudC, pudCtx] = makeCanvas(256, 256);
  {
    const rand = seededRand(1515);
    pudCtx.fillStyle = '#000000';
    pudCtx.fillRect(0, 0, 256, 256);
    const drawBlob = (cx: number, cy: number, rx: number, ry: number) => {
      const g = pudCtx.createRadialGradient(cx, cy, Math.min(rx, ry) * 0.2, cx, cy, Math.max(rx, ry));
      g.addColorStop(0, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.68, 'rgba(255,255,255,0.72)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      pudCtx.fillStyle = g;
      pudCtx.beginPath();
      pudCtx.ellipse(cx, cy, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
      pudCtx.fill();
    };
    drawBlob(128, 128, 86, 62);
    drawBlob(92, 114, 58, 44);
    drawBlob(166, 142, 54, 40);
    drawBlob(124, 162, 46, 36);
  }

  // Delicate gothic corner cobweb texture
  const [webC, webCtx] = makeCanvas(256, 256);
  {
    webCtx.clearRect(0, 0, 256, 256);
    webCtx.strokeStyle = 'rgba(214, 210, 202, 0.52)';
    webCtx.lineWidth = 1.1;
    const cx = 14;
    const cy = 14;
    const spokes = 8;
    for (let i = 0; i <= spokes; i++) {
      const ang = (i / spokes) * (Math.PI * 0.5);
      webCtx.beginPath();
      webCtx.moveTo(cx, cy);
      webCtx.lineTo(cx + Math.cos(ang) * 238, cy + Math.sin(ang) * 238);
      webCtx.stroke();
    }
    for (let ring = 26; ring <= 210; ring += 24) {
      webCtx.beginPath();
      for (let i = 0; i <= spokes; i++) {
        const ang = (i / spokes) * (Math.PI * 0.5);
        const sag = i > 0 && i < spokes ? 0.92 : 1.0;
        const px = cx + Math.cos(ang) * ring * sag;
        const py = cy + Math.sin(ang) * ring * sag;
        if (i === 0) webCtx.moveTo(px, py);
        else webCtx.lineTo(px, py);
      }
      webCtx.stroke();
    }
  }

  // Soft wide-feathered hallway / outdoor ground mist card
  const [fogC, fgCtx] = makeCanvas(256, 128);
  {
    const g = fgCtx.createRadialGradient(128, 72, 10, 128, 72, 118);
    g.addColorStop(0, 'rgba(210, 224, 238, 0.52)');
    g.addColorStop(0.45, 'rgba(182, 200, 220, 0.24)');
    g.addColorStop(0.8, 'rgba(150, 170, 194, 0.06)');
    g.addColorStop(1, 'rgba(140, 160, 185, 0)');
    fgCtx.fillStyle = g;
    fgCtx.fillRect(0, 0, 256, 128);
  }

  // Warm radial lantern / sconce halo glow sprite
  const [haloC, hlCtx] = makeCanvas(128, 128);
  {
    const g = hlCtx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255, 240, 198, 0.95)');
    g.addColorStop(0.24, 'rgba(255, 196, 112, 0.55)');
    g.addColorStop(0.6, 'rgba(218, 134, 56, 0.16)');
    g.addColorStop(1, 'rgba(180, 96, 30, 0)');
    hlCtx.fillStyle = g;
    hlCtx.fillRect(0, 0, 128, 128);
  }

  // =========================================================================
  // 13. BESPOKE PICKUP PROP & ARCHITECTURAL DETAIL TEXTURES (256px - 512px)
  // =========================================================================
  const PS = Math.min(512, S);

  // 13a. Aged Handwritten Parchment Document
  const [docC, dCtx] = makeCanvas(PS, PS);
  {
    const rand = seededRand(1301);
    dCtx.fillStyle = '#d9ccb2';
    dCtx.fillRect(0, 0, PS, PS);
    drawBlotches(dCtx, PS, PS, 18, rand, (a) => `rgba(116, 86, 52, ${a})`, 16, 56, 0.28);
    // Warm aged margin border
    const mGrad = dCtx.createRadialGradient(PS * 0.5, PS * 0.5, PS * 0.22, PS * 0.5, PS * 0.5, PS * 0.68);
    mGrad.addColorStop(0, 'rgba(0,0,0,0)');
    mGrad.addColorStop(1, 'rgba(54, 36, 20, 0.42)');
    dCtx.fillStyle = mGrad;
    dCtx.fillRect(0, 0, PS, PS);
    // Ruled ledger border & header line
    dCtx.strokeStyle = 'rgba(78, 52, 32, 0.55)';
    dCtx.lineWidth = Math.max(1.5, PS / 170);
    dCtx.strokeRect(PS * 0.08, PS * 0.08, PS * 0.84, PS * 0.84);
    dCtx.beginPath();
    dCtx.moveTo(PS * 0.12, PS * 0.2);
    dCtx.lineTo(PS * 0.88, PS * 0.2);
    dCtx.stroke();
    // Cursive ink handwriting lines
    dCtx.strokeStyle = 'rgba(28, 22, 18, 0.78)';
    dCtx.lineWidth = Math.max(1.1, PS / 220);
    for (let row = 0; row < 10; row++) {
      const y = PS * (0.26 + row * 0.062);
      const endX = PS * (0.55 + rand() * 0.3);
      dCtx.beginPath();
      dCtx.moveTo(PS * 0.13, y);
      for (let x = PS * 0.15; x < endX; x += PS * 0.045) {
        dCtx.lineTo(x, y + (rand() - 0.5) * (PS * 0.018));
      }
      dCtx.stroke();
    }
    // Red ink smudge / estate seal
    dCtx.strokeStyle = 'rgba(138, 28, 28, 0.72)';
    dCtx.lineWidth = Math.max(1.5, PS / 160);
    dCtx.beginPath();
    dCtx.arc(PS * 0.76, PS * 0.78, PS * 0.075, 0, Math.PI * 2);
    dCtx.stroke();
  }

  // 13b. Torn Piano Sheet Music Manuscript
  const [musicC, mCtx] = makeCanvas(PS, PS);
  {
    const rand = seededRand(1302);
    mCtx.fillStyle = '#ddd2ba';
    mCtx.fillRect(0, 0, PS, PS);
    drawBlotches(mCtx, PS, PS, 14, rand, (a) => `rgba(98, 76, 52, ${a})`, 14, 48, 0.26);
    mCtx.strokeStyle = 'rgba(34, 28, 22, 0.68)';
    mCtx.lineWidth = Math.max(1, PS / 260);
    for (let staff = 0; staff < 4; staff++) {
      const topY = PS * (0.14 + staff * 0.21);
      for (let l = 0; l < 5; l++) {
        const ly = topY + l * (PS * 0.022);
        mCtx.beginPath();
        mCtx.moveTo(PS * 0.1, ly);
        mCtx.lineTo(PS * 0.9, ly);
        mCtx.stroke();
      }
      // Musical notes & stems
      mCtx.fillStyle = 'rgba(22, 18, 16, 0.85)';
      for (let n = 0; n < 7; n++) {
        const nx = PS * (0.16 + n * 0.105);
        const ny = topY + Math.floor(rand() * 5) * (PS * 0.022);
        mCtx.beginPath();
        mCtx.ellipse(nx, ny, PS * 0.014, PS * 0.01, -0.35, 0, Math.PI * 2);
        mCtx.fill();
        mCtx.fillRect(nx + PS * 0.011, ny - PS * 0.065, Math.max(1.2, PS / 200), PS * 0.065);
      }
    }
    // Red Roman numeral clue scratched across corner
    mCtx.strokeStyle = 'rgba(148, 28, 28, 0.78)';
    mCtx.lineWidth = Math.max(2, PS / 120);
    mCtx.beginPath();
    mCtx.moveTo(PS * 0.64, PS * 0.84);
    mCtx.lineTo(PS * 0.72, PS * 0.93);
    mCtx.moveTo(PS * 0.72, PS * 0.84);
    mCtx.lineTo(PS * 0.64, PS * 0.93);
    mCtx.stroke();
  }

  // 13c. Leather Dossier Cover
  const [dosC, dsCtx] = makeCanvas(PS, PS);
  {
    const rand = seededRand(1303);
    dsCtx.fillStyle = '#3b1c1a';
    dsCtx.fillRect(0, 0, PS, PS);
    drawBlotches(dsCtx, PS, PS, 24, rand, (a) => `rgba(22, 10, 9, ${a})`, 14, 52, 0.38);
    // Embossed gold border
    dsCtx.strokeStyle = 'rgba(196, 152, 74, 0.75)';
    dsCtx.lineWidth = Math.max(2, PS / 120);
    dsCtx.strokeRect(PS * 0.08, PS * 0.07, PS * 0.84, PS * 0.86);
    dsCtx.strokeStyle = 'rgba(196, 152, 74, 0.35)';
    dsCtx.lineWidth = Math.max(1, PS / 240);
    dsCtx.strokeRect(PS * 0.11, PS * 0.1, PS * 0.78, PS * 0.8);
    // Gold foil title bars & seal crest
    dsCtx.fillStyle = 'rgba(202, 162, 82, 0.72)';
    dsCtx.fillRect(PS * 0.24, PS * 0.24, PS * 0.52, PS * 0.045);
    dsCtx.fillRect(PS * 0.3, PS * 0.32, PS * 0.4, PS * 0.028);
    dsCtx.beginPath();
    dsCtx.arc(PS * 0.5, PS * 0.56, PS * 0.11, 0, Math.PI * 2);
    dsCtx.strokeStyle = 'rgba(202, 162, 82, 0.78)';
    dsCtx.lineWidth = Math.max(2, PS / 120);
    dsCtx.stroke();
  }

  // 13d. Emergency Medkit Enamel Lid
  const [medC, mdCtx] = makeCanvas(PS, PS);
  {
    const rand = seededRand(1304);
    mdCtx.fillStyle = '#ddd7ca';
    mdCtx.fillRect(0, 0, PS, PS);
    drawBlotches(mdCtx, PS, PS, 16, rand, (a) => `rgba(92, 84, 72, ${a})`, 14, 48, 0.2);
    // Recessed border groove
    mdCtx.strokeStyle = 'rgba(98, 92, 82, 0.55)';
    mdCtx.lineWidth = Math.max(2, PS / 100);
    mdCtx.strokeRect(PS * 0.06, PS * 0.06, PS * 0.88, PS * 0.88);
    // Bold crimson First Aid cross
    mdCtx.fillStyle = '#9f2526';
    mdCtx.fillRect(PS * 0.42, PS * 0.22, PS * 0.16, PS * 0.5);
    mdCtx.fillRect(PS * 0.25, PS * 0.39, PS * 0.5, PS * 0.16);
    // Crisp dark stencil stripe
    mdCtx.fillStyle = '#2a2c30';
    mdCtx.fillRect(PS * 0.24, PS * 0.8, PS * 0.52, PS * 0.045);
  }

  // 13e. 12V Automotive Battery Label
  const [batC, btCtx] = makeCanvas(PS, PS);
  {
    btCtx.fillStyle = '#22262e';
    btCtx.fillRect(0, 0, PS, PS);
    // Molded ribbed vertical fins at sides
    btCtx.fillStyle = '#171a20';
    for (let x = PS * 0.06; x < PS * 0.94; x += PS * 0.08) {
      btCtx.fillRect(x, 0, PS * 0.025, PS);
    }
    // Center warning sticker
    btCtx.fillStyle = '#d4a63e';
    btCtx.fillRect(PS * 0.14, PS * 0.2, PS * 0.72, PS * 0.56);
    btCtx.fillStyle = '#191b1f';
    btCtx.fillRect(PS * 0.18, PS * 0.24, PS * 0.64, PS * 0.16);
    // Bold "12V" indicator & lightning bolt
    btCtx.fillStyle = '#d4a63e';
    btCtx.font = `bold ${Math.round(PS * 0.12)}px monospace`;
    btCtx.textAlign = 'center';
    btCtx.textBaseline = 'middle';
    btCtx.fillText('12V · HEAVY', PS * 0.5, PS * 0.32);
    btCtx.fillStyle = '#9e2626';
    btCtx.fillRect(PS * 0.18, PS * 0.44, PS * 0.64, PS * 0.08);
    // Lightning bolt silhouette
    btCtx.fillStyle = '#191b1f';
    btCtx.beginPath();
    btCtx.moveTo(PS * 0.53, PS * 0.54);
    btCtx.lineTo(PS * 0.43, PS * 0.65);
    btCtx.lineTo(PS * 0.5, PS * 0.65);
    btCtx.lineTo(PS * 0.46, PS * 0.74);
    btCtx.lineTo(PS * 0.58, PS * 0.62);
    btCtx.lineTo(PS * 0.5, PS * 0.62);
    btCtx.closePath();
    btCtx.fill();
  }

  // 13f. Alkaline Lantern Battery Wrapper
  const [alkC, alCtx] = makeCanvas(PS, PS);
  {
    alCtx.fillStyle = '#1e4a35';
    alCtx.fillRect(0, 0, PS, PS);
    // Burnished brass/copper upper sleeve band
    const capGrad = alCtx.createLinearGradient(0, 0, 0, PS * 0.3);
    capGrad.addColorStop(0, '#c6923f');
    capGrad.addColorStop(1, '#82561c');
    alCtx.fillStyle = capGrad;
    alCtx.fillRect(0, 0, PS, PS * 0.28);
    // Horizontal accent stripe
    alCtx.fillStyle = '#e2be6e';
    alCtx.fillRect(0, PS * 0.28, PS, PS * 0.045);
    // Lightning bolt badge
    alCtx.fillStyle = '#e9c770';
    alCtx.beginPath();
    alCtx.moveTo(PS * 0.56, PS * 0.4);
    alCtx.lineTo(PS * 0.4, PS * 0.58);
    alCtx.lineTo(PS * 0.5, PS * 0.58);
    alCtx.lineTo(PS * 0.44, PS * 0.78);
    alCtx.lineTo(PS * 0.62, PS * 0.55);
    alCtx.lineTo(PS * 0.52, PS * 0.55);
    alCtx.closePath();
    alCtx.fill();
  }

  // 13g. Security Access Card Face
  const [secC, scCtx] = makeCanvas(PS, PS);
  {
    const cardGrad = scCtx.createLinearGradient(0, 0, PS, PS);
    cardGrad.addColorStop(0, '#182b44');
    cardGrad.addColorStop(0.5, '#25446b');
    cardGrad.addColorStop(1, '#122033');
    scCtx.fillStyle = cardGrad;
    scCtx.fillRect(0, 0, PS, PS);
    // Gloss magnetic stripe along top
    scCtx.fillStyle = '#0c1018';
    scCtx.fillRect(0, PS * 0.14, PS, PS * 0.14);
    // Gold EMV chip contacts
    scCtx.fillStyle = '#d9b15c';
    scCtx.fillRect(PS * 0.12, PS * 0.42, PS * 0.18, PS * 0.18);
    scCtx.strokeStyle = '#6c5018';
    scCtx.lineWidth = Math.max(1.2, PS / 180);
    scCtx.strokeRect(PS * 0.15, PS * 0.45, PS * 0.12, PS * 0.12);
    // Crisp clearance bars & keycard photo box
    scCtx.fillStyle = '#89b7df';
    scCtx.fillRect(PS * 0.36, PS * 0.44, PS * 0.52, PS * 0.045);
    scCtx.fillStyle = 'rgba(214, 232, 248, 0.58)';
    scCtx.fillRect(PS * 0.36, PS * 0.53, PS * 0.38, PS * 0.032);
    scCtx.fillRect(PS * 0.36, PS * 0.6, PS * 0.28, PS * 0.028);
    // Subtle red security strip at bottom
    scCtx.fillStyle = '#9e2a2b';
    scCtx.fillRect(0, PS * 0.84, PS, PS * 0.07);
  }

  // 13h. Stamped Crimson Steel Fuel Jerrycan (+ Sobel Normal Map for Embossed X-Rib)
  const [fuelC, flCtx] = makeCanvas(PS, PS);
  const [fuelBC, flbCtx] = makeCanvas(PS, PS);
  {
    const rand = seededRand(1308);
    flCtx.fillStyle = '#912223';
    flCtx.fillRect(0, 0, PS, PS);
    flbCtx.fillStyle = '#808080';
    flbCtx.fillRect(0, 0, PS, PS);

    // Chipped paint edge wear & oil smudges
    drawBlotches(flCtx, PS, PS, 22, rand, (a) => `rgba(34, 14, 12, ${a})`, 14, 54, 0.36);

    // Embossed X strengthening crease inside recessed oval
    flCtx.strokeStyle = 'rgba(54, 10, 10, 0.65)';
    flCtx.lineWidth = PS * 0.055;
    flCtx.lineCap = 'round';
    flCtx.beginPath();
    flCtx.moveTo(PS * 0.2, PS * 0.24);
    flCtx.lineTo(PS * 0.8, PS * 0.76);
    flCtx.moveTo(PS * 0.8, PS * 0.24);
    flCtx.lineTo(PS * 0.2, PS * 0.76);
    flCtx.stroke();

    flbCtx.strokeStyle = '#dcdcdc';
    flbCtx.lineWidth = PS * 0.06;
    flbCtx.lineCap = 'round';
    flbCtx.beginPath();
    flbCtx.moveTo(PS * 0.2, PS * 0.24);
    flbCtx.lineTo(PS * 0.8, PS * 0.76);
    flbCtx.moveTo(PS * 0.8, PS * 0.24);
    flbCtx.lineTo(PS * 0.2, PS * 0.76);
    flbCtx.stroke();

    // Yellow hazard band
    flCtx.fillStyle = 'rgba(218, 174, 58, 0.88)';
    flCtx.fillRect(PS * 0.14, PS * 0.8, PS * 0.72, PS * 0.08);
  }

  // 13i. Multi-Volume Antique Book Spines Row
  const [booksC, bkCtx] = makeCanvas(PS, PS);
  {
    const rand = seededRand(1309);
    bkCtx.fillStyle = '#140e0a';
    bkCtx.fillRect(0, 0, PS, PS);
    const palette = ['#4d1d1c', '#20362a', '#242b3c', '#583b22', '#3c2531', '#2c221b', '#694b28'];
    let bx = 0;
    let idx = 0;
    while (bx < PS - 4) {
      const bw = Math.max(10, Math.floor(PS * (0.065 + rand() * 0.055)));
      const bh = Math.floor(PS * (0.76 + rand() * 0.22));
      const topY = PS - bh;
      const col = palette[(idx + Math.floor(rand() * 3)) % palette.length];
      bkCtx.fillStyle = col;
      bkCtx.fillRect(bx + 1, topY, bw - 2, bh);
      // Spine highlight edge + recessed crack
      bkCtx.fillStyle = 'rgba(255, 240, 210, 0.12)';
      bkCtx.fillRect(bx + 2, topY + 2, Math.max(2, bw * 0.2), bh - 4);
      bkCtx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      bkCtx.fillRect(bx + bw - 2, topY, 2, bh);
      // Gold-leaf spine bands
      bkCtx.fillStyle = 'rgba(198, 158, 76, 0.65)';
      bkCtx.fillRect(bx + 2, topY + bh * 0.16, bw - 4, Math.max(2, PS * 0.016));
      bkCtx.fillRect(bx + 2, topY + bh * 0.78, bw - 4, Math.max(2, PS * 0.016));
      bx += bw;
      idx++;
    }
  }

  // 13j. Wet Gothic Slate Roof Shingles (+ Sobel Normal Map)
  const [slateC, slCtx] = makeCanvas(PS, PS);
  const [slateBC, slbCtx] = makeCanvas(PS, PS);
  {
    const rand = seededRand(1310);
    slCtx.fillStyle = '#141820';
    slCtx.fillRect(0, 0, PS, PS);
    slbCtx.fillStyle = '#2c2c2c';
    slbCtx.fillRect(0, 0, PS, PS);
    const rows = 10;
    const cols = 10;
    const sw = PS / cols;
    const sh = PS / rows;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (sw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const sx = c * sw + off;
        const sy = r * sh;
        const v = 26 + Math.floor(rand() * 20);
        slCtx.fillStyle = `rgb(${v},${v + 4},${v + 10})`;
        slCtx.fillRect(sx + 1.5, sy + 1.5, sw - 3, sh - 3);
        slCtx.fillStyle = 'rgba(160, 185, 215, 0.08)';
        slCtx.fillRect(sx + 2, sy + sh - 5, sw - 4, 2.5);
        const bv = 135 + Math.floor(rand() * 75);
        slbCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
        slbCtx.fillRect(sx + 1.5, sy + 1.5, sw - 3, sh - 3);
      }
    }
  }

  // 13k. Fine Seam-Free Furniture Hardwood Grain Heightmap -> Normal Map
  const [furnWoodBC, fwCtx] = makeCanvas(PS, PS);
  {
    const rand = seededRand(1311);
    fwCtx.fillStyle = '#808080';
    fwCtx.fillRect(0, 0, PS, PS);
    for (let i = 0; i < 120; i++) {
      const y = rand() * PS;
      const dark = rand() > 0.4;
      fwCtx.strokeStyle = dark ? 'rgba(92,92,92,0.34)' : 'rgba(164,164,164,0.28)';
      fwCtx.lineWidth = 0.8 + rand() * 1.4;
      fwCtx.beginPath();
      fwCtx.moveTo(0, y);
      const wave = (rand() - 0.5) * 8;
      fwCtx.bezierCurveTo(PS * 0.33, y + wave, PS * 0.66, y - wave, PS, y);
      fwCtx.stroke();
    }
  }

  return {
    woodFloor: reg(configureTexture(woodC, 3, 3, true, maxAnisotropy)),
    woodBump: reg(configureTexture(woodBC, 3, 3, false, maxAnisotropy)),
    woodNormal: reg(configureTexture(heightCanvasToNormalCanvas(woodBC, 1.9), 3, 3, false, maxAnisotropy)),
    woodRoughness: reg(configureTexture(woodRC, 3, 3, false, maxAnisotropy)),
    furnitureWoodNormal: reg(configureTexture(heightCanvasToNormalCanvas(fwCtx.canvas, 1.5), 2, 2, false, maxAnisotropy)),
    plasterWall: reg(configureTexture(plasterC, 2, 1, true, maxAnisotropy)),
    plasterBump: reg(configureTexture(plasterBC, 2, 1, false, maxAnisotropy)),
    plasterNormal: reg(configureTexture(heightCanvasToNormalCanvas(plasterBC, 1.35), 2, 1, false, maxAnisotropy)),
    plasterRoughness: reg(configureTexture(plasterRC, 2, 1, false, maxAnisotropy)),
    brickWall: reg(configureTexture(brickC, 3, 2, true, maxAnisotropy)),
    brickBump: reg(configureTexture(brickBC, 3, 2, false, maxAnisotropy)),
    brickNormal: reg(configureTexture(heightCanvasToNormalCanvas(brickBC, 2.4), 3, 2, false, maxAnisotropy)),
    brickRoughness: reg(configureTexture(brickRC, 3, 2, false, maxAnisotropy)),
    concrete: reg(configureTexture(concC, 3, 3, true, maxAnisotropy)),
    concreteBump: reg(configureTexture(concBC, 3, 3, false, maxAnisotropy)),
    concreteNormal: reg(configureTexture(heightCanvasToNormalCanvas(concBC, 2.0), 3, 3, false, maxAnisotropy)),
    concreteRoughness: reg(configureTexture(concRC, 3, 3, false, maxAnisotropy)),
    carpet: reg(configureTexture(carpC, 2, 2, true, maxAnisotropy)),
    carpetBump: reg(configureTexture(carpBC, 2, 2, false, maxAnisotropy)),
    carpetNormal: reg(configureTexture(heightCanvasToNormalCanvas(carpBC, 1.5), 2, 2, false, maxAnisotropy)),
    tile: reg(configureTexture(tileC, 3, 3, true, maxAnisotropy)),
    tileBump: reg(configureTexture(tileBC, 3, 3, false, maxAnisotropy)),
    tileNormal: reg(configureTexture(heightCanvasToNormalCanvas(tileBC, 2.0), 3, 3, false, maxAnisotropy)),
    tileRoughness: reg(configureTexture(tileRC, 3, 3, false, maxAnisotropy)),
    cobblestone: reg(configureTexture(cobC, 6, 6, true, maxAnisotropy)),
    cobblestoneBump: reg(configureTexture(cobBC, 6, 6, false, maxAnisotropy)),
    cobblestoneNormal: reg(configureTexture(heightCanvasToNormalCanvas(cobBC, 1.65), 6, 6, false, maxAnisotropy)),
    cobblestoneRoughness: reg(configureTexture(cobRC, 6, 6, false, maxAnisotropy)),
    grassSoil: reg(configureTexture(grassC, 14, 14, true, maxAnisotropy)),
    rustedMetal: reg(configureTexture(rustC, 2, 2, true, maxAnisotropy)),
    rustedMetalBump: reg(configureTexture(rustBC, 2, 2, false, maxAnisotropy)),
    rustedMetalNormal: reg(configureTexture(heightCanvasToNormalCanvas(rustBC, 2.4), 2, 2, false, maxAnisotropy)),
    rustedMetalRoughness: reg(configureTexture(rustRC, 2, 2, false, maxAnisotropy)),
    paintingCanvas: reg(configureTexture(paintC, 1, 1, true, maxAnisotropy, true)),
    keeperCoat: reg(configureTexture(coatC, 2, 2, true, maxAnisotropy)),
    keeperCoatBump: reg(configureTexture(coatBC, 2, 2, false, maxAnisotropy)),
    keeperCoatNormal: reg(configureTexture(heightCanvasToNormalCanvas(coatBC, 2.0), 2, 2, false, maxAnisotropy)),
    keeperSkin: reg(configureTexture(skinC, 1, 1, true, maxAnisotropy)),
    keeperSkinBump: reg(configureTexture(skinBC, 1, 1, false, maxAnisotropy)),
    keeperSkinNormal: reg(configureTexture(heightCanvasToNormalCanvas(skinBC, 1.8), 1, 1, false, maxAnisotropy)),
    contactShadow: reg(configureTexture(shadC, 1, 1, false, 1, true)),
    dustMote: reg(configureTexture(dustC, 1, 1, true, 1, true)),
    rainStreak: reg(configureTexture(rainC, 1, 1, true, 1, true)),
    volumetricBeam: reg(configureTexture(beamC, 1, 1, true, 1, true)),
    puddleMask: reg(configureTexture(pudC, 1, 1, false, 1, true)),
    cobweb: reg(configureTexture(webC, 1, 1, true, 1, true)),
    fogBank: reg(configureTexture(fogC, 1, 1, true, 1, true)),
    lanternHalo: reg(configureTexture(haloC, 1, 1, true, 1, true)),
    docPaper: reg(configureTexture(docC, 1, 1, true, maxAnisotropy, true)),
    sheetMusic: reg(configureTexture(musicC, 1, 1, true, maxAnisotropy, true)),
    dossierCover: reg(configureTexture(dosC, 1, 1, true, maxAnisotropy, true)),
    medkitLid: reg(configureTexture(medC, 1, 1, true, maxAnisotropy, true)),
    battery12V: reg(configureTexture(batC, 1, 1, true, maxAnisotropy, true)),
    alkalineCell: reg(configureTexture(alkC, 1, 1, true, maxAnisotropy, true)),
    securityBadge: reg(configureTexture(secC, 1, 1, true, maxAnisotropy, true)),
    fuelJerrycan: reg(configureTexture(fuelC, 1, 1, true, maxAnisotropy, true)),
    fuelJerrycanNormal: reg(configureTexture(heightCanvasToNormalCanvas(fuelBC, 2.6), 1, 1, false, maxAnisotropy, true)),
    bookSpines: reg(configureTexture(booksC, 1, 1, true, maxAnisotropy)),
    roofSlate: reg(configureTexture(slateC, 10, 6, true, maxAnisotropy)),
    roofSlateNormal: reg(configureTexture(heightCanvasToNormalCanvas(slateBC, 2.5), 10, 6, false, maxAnisotropy)),
    dispose: () => {
      for (const t of all) t.dispose();
    },
  };
}
