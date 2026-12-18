import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { ITEM_CATALOG } from '../core/constants';
import { buildDetailedItemModel } from '../engine/itemModels';
import { applyProportionalBoxUVs, computeProportionalBoxUVParams } from '../engine/uvUtils';

test('Every collectible item in ITEM_CATALOG builds a multi-part 3D model for both world and viewmodel', () => {
  assert.equal(ITEM_CATALOG.length, 25, 'Expected 25 collectible items in ITEM_CATALOG');

  for (const forViewmodel of [false, true]) {
    for (const def of ITEM_CATALOG) {
      const tracked: { dispose: () => void }[] = [];
      const group = buildDetailedItemModel(def.id, {
        color: def.color,
        forViewmodel,
        track: <T extends { dispose: () => void }>(res: T) => {
          tracked.push(res);
          return res;
        },
      });

      let meshCount = 0;
      group.traverse((child) => {
        if (child instanceof THREE.Mesh) meshCount++;
      });

      assert.ok(
        meshCount >= 3,
        `${def.id} (forViewmodel=${forViewmodel}) should have >= 3 distinct 3D mesh parts, got ${meshCount}`
      );
      assert.ok(tracked.length > 0, `${def.id} should register tracked disposable resources`);
      for (const res of tracked) res.dispose();
    }
  }
});

test('Proportional BoxGeometry UV scaling prevents wall stretching and preserves wainscoting band', () => {
  const shortWall = computeProportionalBoxUVParams(3.0, 4.2, 0.25, {
    tileWidthMeters: 6.0,
    tileHeightMeters: 4.2,
    preserveVerticalBand: true,
    vMin: 0,
    vMax: 1,
  });
  const longWall = computeProportionalBoxUVParams(24.0, 4.2, 0.25, {
    tileWidthMeters: 6.0,
    tileHeightMeters: 4.2,
    preserveVerticalBand: true,
    vMin: 0,
    vMax: 1,
  });

  assert.equal(longWall.zFace.uScale / shortWall.zFace.uScale, 8);
  assert.equal(shortWall.zFace.vScale, 1);
  assert.equal(longWall.zFace.vScale, 1);

  const doorHeader = computeProportionalBoxUVParams(2.0, 1.8, 0.25, {
    tileWidthMeters: 6.0,
    tileHeightMeters: 4.2,
    preserveVerticalBand: true,
    vMin: 0.58,
    vMax: 1,
  });
  assert.equal(doorHeader.zFace.vOffset, 0.58);
  assert.ok(Math.abs(doorHeader.zFace.vScale - 0.42) < 1e-6);

  const geo = new THREE.BoxGeometry(12, 4.2, 0.3);
  applyProportionalBoxUVs(geo, 12, 4.2, 0.3, {
    tileWidthMeters: 6.0,
    tileHeightMeters: 4.2,
  });
  const uv = geo.getAttribute('uv');
  // Face 4 (+Z) spans vertices 16..19; max U should scale to 12/6 = 2.0
  let maxU = 0;
  for (let i = 16; i < 20; i++) {
    maxU = Math.max(maxU, uv.getX(i));
  }
  assert.equal(maxU, 2);
  geo.dispose();
});
