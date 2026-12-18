import * as THREE from 'three';

export interface BoxUVOptions {
  /** World meters per 1.0 UV unit horizontally */
  tileWidthMeters: number;
  /** World meters per 1.0 UV unit vertically */
  tileHeightMeters: number;
  /** Preserve full [0..1] vertical stretch on +/-Z & +/-X faces (ideal for wainscoting wallpaper walls) */
  preserveVerticalBand?: boolean;
  /** Optional vertical normalized crop [vMin, vMax] when sampling top header wall strips above doorways */
  vMin?: number;
  vMax?: number;
}

/**
 * Pure computation of UV multipliers per BoxGeometry face pair so long walls, short pillars,
 * and doorway headers never exhibit stretched textures.
 */
export function computeProportionalBoxUVParams(
  width: number,
  height: number,
  depth: number,
  opts: BoxUVOptions
): {
  xFace: { uScale: number; vScale: number; vOffset: number };
  yFace: { uScale: number; vScale: number };
  zFace: { uScale: number; vScale: number; vOffset: number };
} {
  const tw = Math.max(0.25, opts.tileWidthMeters);
  const th = Math.max(0.25, opts.tileHeightMeters);
  const vMin = opts.vMin ?? 0;
  const vMax = opts.vMax ?? 1;
  const vSpan = Math.max(0.05, vMax - vMin);

  return {
    // +X / -X faces span depth (U) x height (V)
    xFace: {
      uScale: Math.max(0.2, depth / tw),
      vScale: opts.preserveVerticalBand ? vSpan : Math.max(0.2, height / th),
      vOffset: opts.preserveVerticalBand ? vMin : 0,
    },
    // +Y / -Y faces span width (U) x depth (V)
    yFace: {
      uScale: Math.max(0.2, width / tw),
      vScale: Math.max(0.2, depth / tw),
    },
    // +Z / -Z faces span width (U) x height (V)
    zFace: {
      uScale: Math.max(0.2, width / tw),
      vScale: opts.preserveVerticalBand ? vSpan : Math.max(0.2, height / th),
      vOffset: opts.preserveVerticalBand ? vMin : 0,
    },
  };
}

/**
 * Mutates a Three.js BoxGeometry's UV attribute in-place using world-space proportional scaling.
 * BoxGeometry face groups order in Three.js: 0:+X, 1:-X (verts 0..7), 2:+Y, 3:-Y (8..15), 4:+Z, 5:-Z (16..23).
 */
export function applyProportionalBoxUVs(
  geo: THREE.BoxGeometry,
  width: number,
  height: number,
  depth: number,
  opts: BoxUVOptions
): THREE.BoxGeometry {
  const uv = geo.getAttribute('uv');
  if (!uv) return geo;
  const params = computeProportionalBoxUVParams(width, height, depth, opts);

  for (let i = 0; i < uv.count; i++) {
    const faceIdx = Math.floor(i / 4);
    const u = uv.getX(i);
    const v = uv.getY(i);
    if (faceIdx === 0 || faceIdx === 1) {
      uv.setXY(i, u * params.xFace.uScale, params.xFace.vOffset + v * params.xFace.vScale);
    } else if (faceIdx === 2 || faceIdx === 3) {
      uv.setXY(i, u * params.yFace.uScale, v * params.yFace.vScale);
    } else {
      uv.setXY(i, u * params.zFace.uScale, params.zFace.vOffset + v * params.zFace.vScale);
    }
  }
  uv.needsUpdate = true;
  return geo;
}
