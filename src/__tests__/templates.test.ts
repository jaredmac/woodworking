import test from 'node:test';
import assert from 'node:assert/strict';

import { BUILTIN_SPECS, SPEC_LIST } from '../specs/index';
import { FurnitureSpec } from '../types/furniture';
import { generateFurnitureGeometry, createPerimeterChamferBoxGeometry } from '../engine/generator';
import { generateCutList } from '../engine/cutlist';
import { validateAndSanitizeSpec } from '../agent/specSanitizer';

test('templates: all built-in specs generate valid 3D geometry and cut lists', () => {
  assert.ok(SPEC_LIST.length >= 6);

  for (const item of SPEC_LIST) {
    const spec = BUILTIN_SPECS[item.id];
    assert.ok(spec, `Missing built-in spec for ${item.id}`);

    const { parts, bounds } = generateFurnitureGeometry(spec, 'white_oak');
    assert.ok(parts.length > 0, `${item.id} must produce at least 1 mesh`);
    assert.ok(bounds.width > 0 && isFinite(bounds.width), `${item.id} width must be finite > 0`);
    assert.ok(bounds.height > 0 && isFinite(bounds.height), `${item.id} height must be finite > 0`);
    assert.ok(bounds.depth > 0 && isFinite(bounds.depth), `${item.id} depth must be finite > 0`);

    for (const part of parts) {
      const pos = part.geometry.attributes.position;
      assert.ok(pos && pos.count > 0, `${item.id}/${part.id} must have vertices`);
      assert.ok(!Number.isNaN(pos.getX(0)), `${item.id}/${part.id} has NaN vertex`);
    }

    const cutlist = generateCutList(spec, 'white_oak');
    assert.ok(cutlist.totalPartsCount > 0, `${item.id} cut list should include parts`);
  }
});

test('geometry: covers vertical chamfered posts, rect/arch cutouts, arch rails, and hardware materials', () => {
  // Vertical leg with corner chamfers and downward taper
  const legGeom = createPerimeterChamferBoxGeometry(3, 28, 3, 0.375, 0.65, undefined, 'bottom');
  legGeom.computeBoundingBox();
  assert.ok(legGeom.boundingBox!.max.y - legGeom.boundingBox!.min.y > 27.9);

  const customSpec: FurnitureSpec = {
    name: 'Cabinet with Arches & Hardware',
    units: 'in',
    material: [
      { name: 'acrylic', kind: 'hardware' },
      { name: 'brass', kind: 'hardware' },
      { name: 'steel', kind: 'hardware', color: [0.5, 0.5, 0.5] }
    ],
    parts: [
      {
        id: 'front_panel',
        role: 'front',
        origin: [0, 0, 0],
        size: [24, 0.75, 18],
        holes: [
          { shape: 'rect', center: [6, 9], size: [4, 6] },
          { shape: 'arch', center: [18, 9], size: [4, 8] }
        ]
      },
      { id: 'arched_apron', role: 'apron', origin: [0, 10, 14], size: [24, 0.75, 4], shape: 'arch' },
      { id: 'window', role: 'glazing', origin: [4, 0.25, 6], size: [4, 0.25, 6], material: 'acrylic' },
      { id: 'glass_shelf', origin: [4, 2, 12], size: [16, 10, 0.375], material: 'glass' },
      { id: 'hinge', role: 'hardware', origin: [0, 0, 10], size: [1, 0.25, 2], material: 'brass' },
      { id: 'bracket', role: 'hardware', origin: [23, 0, 10], size: [1, 0.25, 2], material: 'steel' }
    ]
  };

  const { parts } = generateFurnitureGeometry(customSpec, 'cherry');
  assert.equal(parts.length, 6);
  assert.equal(parts.find(p => p.id === 'window')!.transparent, true);
  const glassShelf = parts.find(p => p.id === 'glass_shelf')!;
  assert.equal(glassShelf.transparent, true);
  assert.ok((glassShelf.opacity ?? 1) < 0.6);
  assert.ok(glassShelf.edgesGeometry, 'Glass panes should retain subtle edge outlines');
  assert.equal(parts.find(p => p.id === 'hinge')!.hardwareColor, '#d4af37');
  assert.ok(parts.find(p => p.id === 'bracket')!.hardwareColor?.startsWith('rgb('));
});

test('geometry: rounded hollow loop renders curved corners open front/back and sanitizer preserves rounded props', () => {
  const rawSpec: any = {
    name: 'Curved Waterfall Side Table',
    parts: [
      {
        id: 'body_loop',
        role: 'top',
        origin: [0, 0, 0],
        size: [20, 18, 22],
        shape: 'rounded',
        fillet: 3.5,
        wallThickness: 1.25,
        extrudeAxis: 'y'
      }
    ]
  };

  validateAndSanitizeSpec(rawSpec);
  const part = rawSpec.parts[0];
  assert.equal(part.shape, 'rounded');
  assert.equal(part.cornerRadius, 3.5);
  assert.equal(part.wallThickness, 1.25);
  assert.equal(part.extrudeAxis, 'y');

  const { parts, bounds } = generateFurnitureGeometry(rawSpec as FurnitureSpec, 'walnut');
  assert.equal(parts.length, 1);
  assert.ok(Math.abs(bounds.width - 20) < 0.05);
  assert.ok(Math.abs(bounds.height - 22) < 0.05);
  assert.ok(Math.abs(bounds.depth - 18) < 0.05);

  // Verify the 4 outer corners are smoothly curved (no vertex at the sharp 90° corner [±10, ±11])
  const pos = parts[0].geometry.attributes.position;
  let hasSharpCorner = false;
  let hasInteriorHoleVert = false;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    if (Math.abs(x) > 9.9 && Math.abs(y) > 10.9) {
      hasSharpCorner = true;
    }
    if (Math.abs(x) < 8.8 && Math.abs(y) > 9.5 && Math.abs(y) < 10.0) {
      hasInteriorHoleVert = true;
    }
  }
  assert.equal(hasSharpCorner, false, 'Outer corners must be curved, not sharp 90-degree corners');
  assert.equal(hasInteriorHoleVert, true, 'Hollow loop must include inner wall vertices open front and back');
});
