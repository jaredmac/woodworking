import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateWoodworkingScript, specToScript } from '../engine/dsl';
import { parseScriptEnvelope } from '../agent/geminiAgent';
import { listSavedModels, saveModelToLibrary, deleteSavedModel, renameSavedModel, setSavedModelArchived } from '../utils/savedModels';
import { validateFurnitureSpec } from '../engine/validator';
import { generateCutList } from '../engine/cutlist';
import { generateFurnitureGeometry as generate3DModel } from '../engine/generator';
import { hasArticulatedParts, computePartArticulations } from '../utils/articulation';
import { computeExplodeOffsets } from '../utils/explode';
import { analyzePartDeletion } from '../utils/partDeletion';
import { parseImportedModelText } from '../utils/export';

test('evaluateWoodworkingScript executes reusable helper functions and group offsets without roles', () => {
  const script = `
    project("3 Foot Desk with Left Drawers", "in");

    function addDrawer(label, x, y, z, w, h, d) {
      group(label, [x, y, z], () => {
        board("Drawer Front", [w, 0.75, h], [0, 0, 0]);
        board("Drawer Side", [0.5, d - 0.75, h - 0.5], [0.25, 0.75, 0.25]);
        board("Drawer Side", [0.5, d - 0.75, h - 0.5], [w - 0.75, 0.75, 0.25]);
        board("Drawer Back", [w - 1.5, 0.5, h - 0.5], [0.75, d - 0.5, 0.25]);
        board("Drawer Bottom", [w - 1.5, d - 1.25, 0.25], [0.75, 0.75, 0.25]);
      });
    }

    board("Desktop", [36, 22, 1], [0, 0, 29]);
    group("Left Pedestal", () => {
      board("Side Panel", [0.75, 20, 29], [0, 1, 0]);
      board("Side Panel", [0.75, 20, 29], [13.25, 1, 0]);
      board("Face Frame Stile", [1.25, 0.75, 29], [0, 0.25, 0]);
      board("Face Frame Stile", [1.25, 0.75, 29], [12.75, 0.25, 0]);
      board("Face Frame Rail", [11.5, 0.75, 1], [1.25, 0.25, 28]);
      board("Face Frame Rail", [11.5, 0.75, 1], [1.25, 0.25, 0]);
    });
    board("Right Leg", [1.5, 1.5, 29], [34.5, 1, 0]);
    board("Right Leg", [1.5, 1.5, 29], [34.5, 19.5, 0]);
    board("Right Apron", [20.5, 0.75, 3], [14, 1, 26]);

    addDrawer("Top Drawer", 1.375, 0.375, 21, 11.25, 6.75, 18);
  `;

  const spec = evaluateWoodworkingScript(script);
  assert.equal(spec.name, '3 Foot Desk with Left Drawers');
  assert.equal(spec.parts.length, 15);
  assert.equal(spec.parts.every(p => p.role === undefined), true);

  // Verify group offset shifted Drawer Side origin properly
  const drawerSides = spec.parts.filter(p => p.name === 'Drawer Side');
  assert.equal(drawerSides.length, 2);
  assert.deepEqual(drawerSides[0].origin, [1.625, 1.125, 21.25]);
  assert.equal(drawerSides[0].subassembly, 'Top Drawer');

  // Verify cut list groups by part.name without needing role
  const cutlist = generateCutList(spec, 'walnut');
  const sideEntry = cutlist.hardwoodParts.find(p => p.name === 'Drawer Side');
  assert.ok(sideEntry);
  assert.equal(sideEntry.quantity, 2);
});

test('validateFurnitureSpec detects floating disconnected parts and passes connected assemblies', () => {
  const connected = evaluateWoodworkingScript(`
    project("Connected Box");
    board("Bottom", [12, 12, 1], [0, 0, 0]);
    board("Left Wall", [1, 12, 10], [0, 0, 1]);
  `);
  const resOk = validateFurnitureSpec(connected);
  assert.equal(resOk.valid, true);
  assert.equal(resOk.warnings.length, 0);

  const floating = evaluateWoodworkingScript(`
    project("Floating Test");
    board("Bottom", [12, 12, 1], [0, 0, 0]);
    board("Floating Shelf", [10, 10, 1], [0, 0, 20]);
  `);
  const resWarn = validateFurnitureSpec(floating);
  assert.equal(resWarn.valid, true);
  assert.equal(resWarn.warnings.length, 1);
  assert.match(resWarn.warnings[0], /Floating Shelf/);
});

test('specToScript round-trips a spec into a valid executable script', () => {
  const original = evaluateWoodworkingScript(`
    project("Simple Stool");
    board("Seat", [14, 14, 1.25], [0, 0, 18], { chamfer: 0.25, chamferEdge: "top" });
    board("Leg", [1.5, 1.5, 18], [1, 1, 0]);
  `);
  // Simulate legacy spec without sourceScript
  const withoutSource = { ...original, sourceScript: undefined };
  const script = specToScript(withoutSource);
  const reEvaluated = evaluateWoodworkingScript(script);
  assert.equal(reEvaluated.name, 'Simple Stool');
  assert.equal(reEvaluated.parts.length, 2);
  assert.equal(reEvaluated.parts[0].chamfer, 0.25);
});

test('validateFurnitureSpec catches protruding rotated corner braces and accepts tucked braces', () => {
  const protruding = evaluateWoodworkingScript(`
    project("Table with Protruding Brace");
    board("Top", [60, 36, 1], [0, 0, 29]);
    board("Front Apron", [54, 1, 4], [3, 2, 25]);
    board("Left Apron", [1, 30, 4], [2, 3, 25]);
    board("Corner Brace", [6, 1.5, 3], [-2, 0.5, 25.5], { rotate: { axis: "z", deg: 45, pivot: [1, 1.25, 27] } });
  `);
  const resBad = validateFurnitureSpec(protruding);
  assert.equal(resBad.warnings.some(w => /protrudes outside/i.test(w)), true);

  const tucked = evaluateWoodworkingScript(`
    project("Table with Tucked Brace");
    board("Top", [60, 36, 1], [0, 0, 29]);
    board("Front Apron", [54, 1, 4], [3, 2, 25]);
    board("Left Apron", [1, 30, 4], [2, 3, 25]);
    board("Corner Brace", [5, 1.25, 3], [2.5, 4.375, 25.5], { rotate: { axis: "z", deg: -45, pivot: [5, 5, 27] } });
  `);
  const resOk = validateFurnitureSpec(tucked);
  assert.equal(resOk.warnings.some(w => /protrudes outside/i.test(w)), false);
});

test('polygon supports trapezoidal corner braces with 3D geometry and script round-trip', () => {
  const spec = evaluateWoodworkingScript(`
    project("Dining Table with Trapezoid Braces");
    board("Top", [60, 36, 1], [0, 0, 29]);
    board("Front Apron", [54, 1, 4], [3, 2, 25]);
    board("Left Apron", [1, 30, 4], [2, 3, 25]);
    polygon("Corner Brace", [[3, 5.5], [5.5, 3], [7.5, 3], [3, 7.5]], 25.5, 3);
  `);

  const brace = spec.parts.find(p => p.name === 'Corner Brace');
  assert.ok(brace);
  assert.equal(brace.shape, 'profile');
  assert.deepEqual(brace.origin, [3, 3, 25.5]);
  assert.deepEqual(brace.size, [4.5, 4.5, 3]);
  assert.equal(brace.profile?.length, 4);

  const model3d = generate3DModel(spec, 'walnut');
  assert.equal(model3d.parts.length, 4);
  const braceMesh = model3d.parts.find(p => p.name === 'Corner Brace');
  assert.ok(braceMesh);
  assert.ok(braceMesh.geometry.attributes.position.count > 0);

  const roundTripped = evaluateWoodworkingScript(specToScript({ ...spec, sourceScript: undefined }));
  const brace2 = roundTripped.parts.find(p => p.name === 'Corner Brace');
  assert.ok(brace2);
  assert.deepEqual(brace2.origin, brace.origin);
  assert.deepEqual(brace2.size, brace.size);
  assert.deepEqual(brace2.profile, brace.profile);
});

test('validateFurnitureSpec catches lone horizontal support hanging solely from underside of tabletop', () => {
  const badTable = evaluateWoodworkingScript(`
    project("Table with Hanging Center Support");
    board("Top", [60, 36, 1], [0, 0, 29]);
    board("Leg FL", [2, 2, 29], [2, 2, 0]);
    board("Leg FR", [2, 2, 29], [56, 2, 0]);
    board("Leg RL", [2, 2, 29], [2, 32, 0]);
    board("Leg RR", [2, 2, 29], [56, 32, 0]);
    board("Front Apron", [52, 1, 4], [4, 2.5, 25]);
    board("Back Apron", [52, 1, 4], [4, 32.5, 25]);
    board("Left Apron", [1, 28, 4], [2.5, 4, 25]);
    board("Right Apron", [1, 28, 4], [56.5, 4, 25]);
    board("Center Support", [36, 1.5, 3], [12, 17.25, 26]);
  `);
  const resBad = validateFurnitureSpec(badTable);
  assert.equal(resBad.warnings.some(w => /Unsupported hanging structural part "Center Support"/i.test(w)), true);

  // Spanning all the way to Left/Right aprons passes with 0 warnings
  const goodTable = evaluateWoodworkingScript(`
    project("Table with Connected Center Support");
    board("Top", [60, 36, 1], [0, 0, 29]);
    board("Leg FL", [2, 2, 29], [2, 2, 0]);
    board("Leg FR", [2, 2, 29], [56, 2, 0]);
    board("Leg RL", [2, 2, 29], [2, 32, 0]);
    board("Leg RR", [2, 2, 29], [56, 32, 0]);
    board("Front Apron", [52, 1, 4], [4, 2.5, 25]);
    board("Back Apron", [52, 1, 4], [4, 32.5, 25]);
    board("Left Apron", [1, 28, 4], [2.5, 4, 25]);
    board("Right Apron", [1, 28, 4], [56.5, 4, 25]);
    board("Center Support", [53, 1.5, 3], [3.5, 17.25, 26]);
  `);
  const resGood = validateFurnitureSpec(goodTable);
  assert.equal(resGood.warnings.length, 0);
});

test('validateFurnitureSpec catches corner braces that do not bridge two aprons/frame members', () => {
  const shortTriangleBrace = evaluateWoodworkingScript(`
    project("Table with Short Triangle Brace");
    board("Top", [60, 36, 1], [0, 0, 29]);
    board("Leg FL", [2, 2, 29], [2, 2, 0]);
    board("Front Apron", [52, 1, 4], [4, 2.5, 25]);
    board("Left Apron", [1, 28, 4], [2.5, 4, 25]);
    polygon("Corner Brace", [[5, 5], [9, 5], [5, 9]], 26, 3);
  `);
  const resBad = validateFurnitureSpec(shortTriangleBrace);
  assert.equal(resBad.warnings.some(w => /only has a full flush edge against 0 apron\/rail member/i.test(w)), true);

  // Even if a brace touches 1 apron + 1 leg, its AABB or leg contact must NOT fool the check into skipping the 2nd apron
  const oneApronPlusLeg = evaluateWoodworkingScript(`
    project("Table with Skewed Brace Touching Only Front Apron and Leg");
    board("Top", [60, 36, 1], [0, 0, 29]);
    board("Leg FL", [2, 2, 29], [2, 2, 0]);
    board("Front Apron", [52, 1, 4], [4, 2.5, 25]);
    board("Left Apron", [1, 28, 4], [2.5, 4, 25]);
    polygon("Corner Brace", [[3.8, 3.8], [5.5, 3.5], [8.5, 3.5], [5.0, 8.5]], 26, 3);
  `);
  const resOneApron = validateFurnitureSpec(oneApronPlusLeg);
  assert.equal(resOneApron.warnings.some(w => /only has a full flush edge against 1 apron\/rail member/i.test(w)), true);

  const flushTrapezoidBrace = evaluateWoodworkingScript(`
    project("Table with Flush Trapezoid Brace");
    board("Top", [60, 36, 1], [0, 0, 29]);
    board("Leg FL", [2, 2, 29], [2, 2, 0]);
    board("Front Apron", [52, 1, 4], [4, 2.5, 25]);
    board("Left Apron", [1, 28, 4], [2.5, 4, 25]);
    polygon("Corner Brace", [[3.5, 5.5], [5.5, 3.5], [8.5, 3.5], [3.5, 8.5]], 26, 3);
  `);
  const resOk = validateFurnitureSpec(flushTrapezoidBrace);
  assert.equal(resOk.warnings.length, 0);
});

test('parseScriptEnvelope parses unescaped multi-line ===SCRIPT=== and ===META=== cleanly', () => {
  const raw = `===BLUEPRINT===
Simple 24" side table with 4 legs and top.
===SCRIPT===
\`\`\`js
project("Side Table", "in");
// Unescaped quotes "like this" and multi-line code won't break JSON!
board("Top", [24, 18, 1], [0, 0, 23]);
board("Leg 1", [1.5, 1.5, 23], [1, 1, 0]);
\`\`\`
===META===
{"species": "walnut", "craftsmanNote": "Built a walnut side table.", "suggestedFollowUps": ["Add a shelf"]}`;

  const parsed = parseScriptEnvelope(raw);
  assert.equal(parsed.species, 'walnut');
  assert.equal(parsed.craftsmanNote, 'Built a walnut side table.');
  const spec = evaluateWoodworkingScript(parsed.script);
  assert.equal(spec.name, 'Side Table');
  assert.equal(spec.parts.length, 2);
});

test('savedModels saves, updates, lists, and deletes custom models in localStorage', () => {
  const store = new Map<string, string>();
  (globalThis as any).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k)
    }
  };

  try {
    const spec = evaluateWoodworkingScript(`
      project("Custom Bench", "in");
      board("Seat", [48, 14, 1.5], [0, 0, 16.5]);
      board("Leg L", [1.5, 14, 16.5], [2, 0, 0]);
      board("Leg R", [1.5, 14, 16.5], [44.5, 0, 0]);
    `);

    const saved = saveModelToLibrary({
      name: 'Custom Bench',
      spec,
      species: 'walnut',
      craftsmanNote: 'Walnut entryway bench',
      sourceExampleId: 'credenza',
      openGroupKeys: ['Drawer_1'],
      isExploded: true
    });

    assert.equal(listSavedModels().length, 1);
    assert.equal(listSavedModels()[0].id, saved.id);
    assert.equal(listSavedModels()[0].sourceExampleId, 'credenza');
    assert.deepEqual(listSavedModels()[0].openGroupKeys, ['Drawer_1']);
    assert.equal(listSavedModels()[0].isExploded, true);
    assert.ok(listSavedModels()[0].spec.sourceScript?.includes('Custom Bench'));

    const updated = saveModelToLibrary({
      id: saved.id,
      name: 'Renamed Bench',
      spec,
      species: 'white_oak',
      craftsmanNote: 'Updated to white oak'
    });
    assert.equal(updated.id, saved.id);
    assert.equal(listSavedModels().length, 1);
    assert.equal(listSavedModels()[0].name, 'Renamed Bench');
    assert.equal(listSavedModels()[0].sourceExampleId, 'credenza');
    assert.deepEqual(listSavedModels()[0].openGroupKeys, ['Drawer_1']);
    assert.equal(listSavedModels()[0].isExploded, true);

    const renamedList = renameSavedModel(saved.id, 'Hallway Bench');
    assert.equal(renamedList[0].name, 'Hallway Bench');
    assert.equal(renamedList[0].spec.name, 'Hallway Bench');
    assert.equal(renamedList[0].sourceExampleId, 'credenza');

    const archivedList = setSavedModelArchived(saved.id, true);
    assert.equal(archivedList[0].archived, true);
    assert.equal(renameSavedModel(saved.id, 'Hallway Bench 2')[0].archived, true);
    const unarchivedList = setSavedModelArchived(saved.id, false);
    assert.equal(unarchivedList[0].archived, false);

    deleteSavedModel(saved.id);
    assert.equal(listSavedModels().length, 0);
  } finally {
    delete (globalThis as any).window;
  }
});

test('chamfered cylinder tabletop stays round with top, bottom, and both bevels', () => {
  const spec = evaluateWoodworkingScript(`
    project("Round Table with Chamfered Top");
    cylinder("Round Top", [42, 42, 1.25], [0, 0, 28.75], { chamfer: 0.375, chamferEdge: "bottom" });
    cylinder("Pedestal", [6, 6, 28.75], [18, 18, 0]);
  `);

  const topPart = spec.parts[0];
  assert.equal(topPart.shape, 'cylinder');
  assert.equal(topPart.chamfer, 0.375);
  assert.equal(topPart.chamferEdge, 'bottom');

  const model3d = generate3DModel(spec, 'cherry');
  const topMesh = model3d.parts[0];
  assert.ok(topMesh.geometry.attributes.position.count > 100);
  // Check bounding box remains circular (~42" x 42" in X/Z)
  topMesh.geometry.computeBoundingBox();
  const bb = topMesh.geometry.boundingBox!;
  assert.ok(Math.abs((bb.max.x - bb.min.x) - 42) < 0.25);
  assert.ok(Math.abs((bb.max.z - bb.min.z) - 42) < 0.25);
});

test('polygon supports vertical open triangles via extrudeAxis x/y and cutouts', () => {
  const spec = evaluateWoodworkingScript(`
    project("Breakfast Table with Intersecting Open Triangles");
    cylinder("Round Top", [42, 42, 1.25], [0, 0, 28.75]);
    polygon("Open Triangle X-Z", [[7, 0], [35, 0], [21, 28.75]], 20.25, 1.5, {
      extrudeAxis: "y",
      cutouts: [[[10.5, 2], [31.5, 2], [21, 24]]]
    });
    polygon("Open Triangle Y-Z", [[7, 0], [35, 0], [21, 28.75]], 20.25, 1.5, {
      extrudeAxis: "x",
      cutouts: [[[10.5, 2], [31.5, 2], [21, 24]]]
    });
  `);

  assert.equal(spec.parts.length, 3);
  const triY = spec.parts[1];
  const triX = spec.parts[2];
  assert.deepEqual(triY.size, [28, 1.5, 28.75]);
  assert.deepEqual(triX.size, [1.5, 28, 28.75]);
  assert.equal(triY.holes?.[0]?.shape, 'polygon');

  const model3d = generate3DModel(spec, 'cherry');
  assert.equal(model3d.parts.length, 3);
  assert.ok(model3d.parts[1].geometry.attributes.position.count > 20);
  assert.ok(model3d.parts[2].geometry.attributes.position.count > 20);

  const rt = evaluateWoodworkingScript(specToScript({ ...spec, sourceScript: undefined }));
  assert.deepEqual(rt.parts[1].size, triY.size);
  assert.deepEqual(rt.parts[2].size, triX.size);
  assert.equal(rt.parts[1].holes?.[0]?.shape, 'polygon');
});

test('per-part species overrides work in DSL, cut list, 3D geometry, and script round-trip', () => {
  const spec = evaluateWoodworkingScript(`
    project("Two-Tone Nightstand");
    board("Carcase Side", [0.75, 16, 24], [0, 0, 4], { kind: "sheet" });
    board("Drawer Front", [18, 0.75, 7], [1, 0, 18], { species: "maple" });
    board("Leg FL", [1.5, 1.5, 4], [0, 0, 0], { species: "maple" });
  `);

  assert.equal(spec.parts[0].species, undefined);
  assert.equal(spec.parts[1].species, 'maple');
  assert.equal(spec.parts[2].species, 'maple');

  const cutlist = generateCutList(spec, 'paint_white');
  const carcaseRow = cutlist.plywoodParts.find(p => p.name === 'Carcase Side');
  const drawerRow = cutlist.hardwoodParts.find(p => p.name === 'Drawer Front (Maple)');
  assert.ok(carcaseRow);
  assert.ok(drawerRow);
  assert.equal(carcaseRow.material, 'Painted Plywood (White)');
  assert.equal(drawerRow.material, 'Solid Maple');

  const model3d = generate3DModel(spec, 'paint_white');
  assert.equal(model3d.parts[0].species, 'paint_white');
  assert.equal(model3d.parts[1].species, 'maple');
  assert.equal(model3d.parts[1].hasCustomSpecies, true);

  const rt = evaluateWoodworkingScript(specToScript({ ...spec, sourceScript: undefined }));
  assert.equal(rt.parts[1].species, 'maple');
});

test('validateFurnitureSpec catches drawer front without drawer box and passes complete 5-part drawer', () => {
  const facadeOnly = evaluateWoodworkingScript(`
    project("Drawer Facade Desk");
    box("Left Side", [0.75, 20, 28], [0, 0, 0]);
    box("Right Side", [0.75, 20, 28], [16, 0, 0]);
    box("Top", [16.75, 20, 1], [0, 0, 28]);
    box("Drawer 1 Front", [15.25, 0.75, 7], [0.75, 0, 20]);
  `);
  const badRes = validateFurnitureSpec(facadeOnly);
  assert.ok(badRes.warnings.some(w => /5-part drawer box/i.test(w)));

  const fullDrawer = evaluateWoodworkingScript(`
    project("Real Drawer Desk");
    box("Left Side", [0.75, 20, 28], [0, 0, 0]);
    box("Right Side", [0.75, 20, 28], [16, 0, 0]);
    box("Top", [16.75, 20, 1], [0, 0, 28]);
    group("Drawer 1", [0.75, 0, 20], () => {
      box("Drawer 1 Front", [15.25, 0.75, 7], [0, 0, 0]);
      box("Drawer 1 Left Side", [0.5, 16, 6], [0.5, 0.75, 0.5]);
      box("Drawer 1 Right Side", [0.5, 16, 6], [14.25, 0.75, 0.5]);
      box("Drawer 1 Back", [13.25, 0.5, 6], [1, 16.25, 0.5]);
      box("Drawer 1 Bottom", [13.75, 15.5, 0.5], [0.75, 0.75, 0.75], { kind: "sheet" });
    });
  `);
  const goodRes = validateFurnitureSpec(fullDrawer);
  assert.equal(goodRes.warnings.length, 0);
});

test('generateFurnitureGeometry maps spec x=0 (left) to viewer-left (+X) and x=W (right) to viewer-right (-X)', () => {
  const spec = evaluateWoodworkingScript(`
    project("Asymmetric Desk");
    box("Top", [48, 24, 1], [0, 0, 29]);
    box("Left Drawer", [14, 20, 6], [0, 0, 23]);
    box("Right Leg", [2, 2, 29], [46, 0, 0]);
  `);
  const { parts } = generate3DModel(spec, 'walnut');
  const leftDrawer = parts.find(p => p.name === 'Left Drawer')!;
  const rightLeg = parts.find(p => p.name === 'Right Leg')!;
  assert.ok(leftDrawer.position[0] > 0, `Expected Left Drawer at +X (viewer left), got ${leftDrawer.position[0]}`);
  assert.ok(rightLeg.position[0] < 0, `Expected Right Leg at -X (viewer right), got ${rightLeg.position[0]}`);
});

test('ogee edge profile generates sculpted S-curve geometry on rectangular and round tops and round-trips DSL', () => {
  const spec = evaluateWoodworkingScript(`
    project("Ogee Table");
    board("Rect Top", [48, 30, 1.25], [0, 0, 29], { shape: "ogee", chamfer: 0.5, chamferEdge: "top" });
    cylinder("Round Top", [36, 36, 1.25], [0, 40, 29], { edgeProfile: "ogee", chamfer: 0.5, chamferEdge: "both" });
  `);

  assert.equal(spec.parts[0].shape, 'ogee');
  assert.equal(spec.parts[1].edgeProfile, 'ogee');

  const { parts } = generate3DModel(spec, 'walnut');
  const rectPosCount = parts[0].geometry.attributes.position.count;
  const roundPosCount = parts[1].geometry.attributes.position.count;
  // Ogee has 13 profile rings -> far more vertices than a plain box (24/36) or plain 45° chamfer (60)
  assert.ok(rectPosCount > 100, `Expected rich ogee vertex count for rect top, got ${rectPosCount}`);
  assert.ok(roundPosCount > 400, `Expected rich ogee LatheGeometry vertex count for round top, got ${roundPosCount}`);

  const rt = evaluateWoodworkingScript(specToScript({ ...spec, sourceScript: undefined }));
  assert.equal(rt.parts[0].shape, 'ogee');
  assert.equal(rt.parts[1].edgeProfile, 'ogee');
});

test('articulation detects drawers, attached pulls, and left/right hinged doors cleanly', () => {
  const spec = evaluateWoodworkingScript(`
    project("Cabinet");
    box("Carcase Left", [0.75, 18, 30], [0, 0, 0]);
    box("Carcase Right", [0.75, 18, 30], [35.25, 0, 0]);
    group("Drawer 1", [1, 0, 22], () => {
      box("Drawer 1 Front", [16, 0.75, 6], [0, 0, 0]);
      box("Drawer 1 Left Side", [0.5, 15, 5], [0.5, 0.75, 0.5]);
      box("Drawer 1 Right Side", [0.5, 15, 5], [15, 0.75, 0.5]);
      box("Drawer 1 Back", [14, 0.5, 5], [1, 15.25, 0.5]);
      box("Drawer 1 Bottom", [14.5, 14.5, 0.25], [0.75, 0.75, 0.75], { kind: "sheet" });
    });
    cylinder("Drawer Pull", [3, 0.5, 0.5], [7.5, -0.5, 25], { kind: "hardware", role: "pull" });
    box("Right Door", [16, 0.75, 20], [19, 0, 2]);
  `);

  assert.equal(hasArticulatedParts(spec.parts), true);
  const { parts } = generate3DModel(spec, 'walnut');
  const map = computePartArticulations(parts);

  const drawerFront = parts.find(p => p.name === 'Drawer 1 Front')!;
  const drawerPull = parts.find(p => p.name === 'Drawer Pull')!;
  const rightDoor = parts.find(p => p.name === 'Right Door')!;

  assert.equal(map.get(drawerFront.id)?.kind, 'drawer');
  assert.equal(map.get(drawerPull.id)?.kind, 'drawer');
  assert.equal(map.get(rightDoor.id)?.kind, 'door_hinged');
});

test('dovetail joinery builds interlocking 3D tails and pins on drawer boxes and round-trips DSL', () => {
  const spec = evaluateWoodworkingScript(`
    project("Dovetailed Drawer");
    group("Drawer 1", [0, 0, 0], () => {
      box("Drawer Left Side", [0.5, 16, 6], [0, 0, 0], { joinery: "dovetail_tails" });
      box("Drawer Right Side", [0.5, 16, 6], [15.5, 0, 0], { joinery: "dovetail_tails" });
      box("Drawer Back", [15, 0.5, 6], [0.5, 15.5, 0], { joinery: "dovetail_pins" });
      box("Drawer Front", [16, 0.75, 6], [0, 0, 0], { joinery: "dovetail_pins" });
      box("Drawer Bottom", [15, 15, 0.25], [0.5, 0.5, 0.25], { kind: "sheet" });
    });
  `);

  const { parts } = generate3DModel(spec, 'maple');
  const leftSide = parts.find(p => p.name === 'Drawer Left Side')!;
  const back = parts.find(p => p.name === 'Drawer Back')!;
  const front = parts.find(p => p.name === 'Drawer Front')!;
  assert.ok(leftSide.geometry.attributes.position.count > 100);
  assert.ok(back.geometry.attributes.position.count > 100);
  assert.ok(front.geometry.attributes.position.count > 100);
  // Butt-jointed back was extended to full outer width (16") so pins interlock with sides
  back.geometry.computeBoundingBox();
  const backWidth = back.geometry.boundingBox!.max.x - back.geometry.boundingBox!.min.x;
  assert.ok(Math.abs(backWidth - 16) < 0.05, `Expected back width 16", got ${backWidth}`);

  // Verify front pin orientation: outer face (z = -0.375) must have narrower pins than inner shoulder (z = +0.375)
  const fPos = front.geometry.attributes.position;
  let minYFront = Infinity, maxYFront = -Infinity;
  let minYShoulder = Infinity, maxYShoulder = -Infinity;
  for (let i = 0; i < fPos.count; i++) {
    const x = fPos.getX(i);
    if (x > -7.9 || x < -8.0) continue; // look at one outer corner pin near -X
    const z = fPos.getZ(i);
    const y = fPos.getY(i);
    if (y > -1.4 && y < -0.4) { // isolate inner pin 0
      if (z < -0.35) { minYFront = Math.min(minYFront, y); maxYFront = Math.max(maxYFront, y); }
      if (z > 0.35) { minYShoulder = Math.min(minYShoulder, y); maxYShoulder = Math.max(maxYShoulder, y); }
    }
  }
  assert.ok((maxYFront - minYFront) < (maxYShoulder - minYShoulder), 'Front pins should be narrower at outer front face than inner shoulder');

  const rt = evaluateWoodworkingScript(specToScript({ ...spec, sourceScript: undefined }));
  assert.equal(rt.parts[0].joinery, 'dovetail_tails');
  assert.equal(rt.parts[2].joinery, 'dovetail_pins');
});

test('box joint joinery builds 90-degree interlocking 3D fingers on drawer boxes and round-trips DSL', () => {
  const spec = evaluateWoodworkingScript(`
    project("Box-Jointed Drawer");
    group("Drawer", () => {
      box("Drawer Left Side", [0.5, 16, 6], [0, 0, 0], { joinery: "box_tails" });
      box("Drawer Right Side", [0.5, 16, 6], [15.5, 0, 0], { joinery: "box_tails" });
      box("Drawer Back", [15, 0.5, 6], [0.5, 15.5, 0], { joinery: "box_pins" });
      box("Drawer Subfront", [15, 0.5, 6], [0.5, 0, 0], { joinery: "box_pins" });
    });
  `);

  const { parts } = generate3DModel(spec, 'maple');
  const leftSide = parts.find(p => p.name === 'Drawer Left Side')!;
  const back = parts.find(p => p.name === 'Drawer Back')!;
  assert.ok(leftSide.geometry.attributes.position.count > 100, 'Box-joint tail side should have custom finger geometry');
  assert.ok(back.geometry.attributes.position.count > 100, 'Box-joint pin back should have custom finger geometry');

  // Verify butt-jointed back was auto-extended to span full 16" outer width
  back.geometry.computeBoundingBox();
  const backWidth = back.geometry.boundingBox!.max.x - back.geometry.boundingBox!.min.x;
  assert.ok(Math.abs(backWidth - 16) < 0.05, `Expected back to span full 16" width, got ${backWidth}`);

  const rt = evaluateWoodworkingScript(specToScript({ ...spec, sourceScript: undefined }));
  assert.equal(rt.parts[0].joinery, 'box_tails');
  assert.equal(rt.parts[2].joinery, 'box_pins');
});

test('computeExplodeOffsets separates top, legs, and drawer parts without pushing below floor', () => {
  const spec = evaluateWoodworkingScript(`
    project("Explode Test Table");
    box("Top", [48, 24, 1], [0, 0, 29], { role: "top" });
    box("Left Leg", [2, 2, 29], [1, 1, 0], { role: "leg" });
    box("Right Leg", [2, 2, 29], [45, 1, 0], { role: "leg" });
    box("Drawer Front", [20, 0.75, 5], [14, 0, 23], { role: "drawer_front" });
    box("Drawer Back", [18, 0.5, 4.5], [15, 15, 23.25], { role: "drawer_back" });
  `);
  const { parts } = generate3DModel(spec, 'walnut');
  const offsets = computeExplodeOffsets(parts);
  assert.equal(offsets.size, parts.length);

  const top = parts.find(p => p.name === 'Top')!;
  const leftLeg = parts.find(p => p.name === 'Left Leg')!;
  const drwFront = parts.find(p => p.name === 'Drawer Front')!;
  const drwBack = parts.find(p => p.name === 'Drawer Back')!;

  assert.ok(offsets.get(top.id)![1] >= 8, 'Top should explode upward');
  assert.equal(offsets.get(leftLeg.id)![1], 0, 'Leg should stay grounded at y=0');
  assert.ok(offsets.get(drwFront.id)![2] > offsets.get(drwBack.id)![2], 'Drawer front should pull farther forward than drawer back');
  for (const p of parts) {
    const [, dy] = offsets.get(p.id)!;
    assert.ok(p.position[1] + dy >= 0, `${p.name} must remain above floor`);
  }
});

test('analyzePartDeletion allows instant delete for optional parts and warns for structural parts', () => {
  const spec = evaluateWoodworkingScript(`
    project("Table With Braces");
    box("Top", [48, 24, 1], [0, 0, 29]);
    box("Front Left Leg", [2, 2, 29], [1, 1, 0]);
    box("Front Right Leg", [2, 2, 29], [45, 1, 0]);
    box("Back Left Leg", [2, 2, 29], [1, 21, 0]);
    box("Back Right Leg", [2, 2, 29], [45, 21, 0]);
    box("Front Apron", [42, 0.75, 4], [3, 1.25, 25]);
    box("Left Apron", [0.75, 18, 4], [1.25, 3, 25]);
    polygon("Front Left Corner Brace", [[4, 2], [6.5, 2], [2, 6.5], [2, 4]], 25, 3.5);
  `);

  const brace = spec.parts.find(p => p.name === 'Front Left Corner Brace')!;
  const braceDelete = analyzePartDeletion(spec, [brace.id])!;
  assert.equal(braceDelete.requiresConfirmation, false);
  assert.equal(braceDelete.nextSpec.parts.length, spec.parts.length - 1);

  const leg = spec.parts.find(p => p.name === 'Front Left Leg')!;
  const legDelete = analyzePartDeletion(spec, [leg.id])!;
  assert.equal(legDelete.requiresConfirmation, true);
  assert.ok(legDelete.reasons.length > 0);
});

test('partial taper (taperLength) and face-selective taper (taperFaces) build accurate 3D geometry and round-trip DSL', () => {
  const spec = evaluateWoodworkingScript(`
    project("Tapered Leg Table");
    box("Top", [48, 24, 1], [0, 0, 29]);
    box("Front Left Leg", [2, 2, 29], [1, 1, 0], {
      taper: 0.5,
      taperEnd: "bottom",
      taperLength: 22,
      taperFaces: ["+x", "+y"]
    });
    box("Back Right Leg", [2, 2, 29], [45, 21, 0], {
      taper: 0.5,
      taperEnd: "bottom",
      taperLength: 22,
      taperFaces: ["-x", "-y"]
    });
  `);

  const fl = spec.parts.find(p => p.name === 'Front Left Leg')!;
  assert.equal(fl.taperLength, 22);
  assert.deepEqual(fl.taperFaces, ['+x', '+y']);

  const rtScript = specToScript({ ...spec, sourceScript: undefined });
  assert.ok(rtScript.includes('taperLength'));
  assert.ok(rtScript.includes('taperFaces'));
  const rtSpec = evaluateWoodworkingScript(rtScript);
  assert.deepEqual(rtSpec.parts.find(p => p.name === 'Front Left Leg')!.taperFaces, ['+x', '+y']);

  const { parts } = generate3DModel(spec, 'walnut');
  const flMesh = parts.find(p => p.name === 'Front Left Leg')!;
  const pos = flMesh.geometry.attributes.position;

  // Check vertex spans at bottom (y = -14.5), transition (y = -14.5 + 22 = +7.5), and top (y = +14.5)
  const xsAt = (targetY: number) => {
    const vals: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getY(i) - targetY) < 0.05) vals.push(pos.getX(i));
    }
    return { min: Math.min(...vals), max: Math.max(...vals), span: Math.max(...vals) - Math.min(...vals) };
  };

  const botX = xsAt(-14.5);
  const transX = xsAt(7.5);
  const topX = xsAt(14.5);

  // Top and transition stay at full 2.0" width
  assert.ok(Math.abs(topX.span - 2.0) < 0.01);
  assert.ok(Math.abs(transX.span - 2.0) < 0.01);
  // Bottom narrows to 0.5 * 2.0 = 1.0"
  assert.ok(Math.abs(botX.span - 1.0) < 0.01);
  // Front-Left Leg tapers "+x" (inside face, mirrored to Three.js -X), so outer face (+1.0 in Three.js) stays vertical!
  assert.ok(Math.abs(botX.max - topX.max) < 0.01, `Outer face of Front Left Leg should stay flush: topMax=${topX.max}, botMax=${botX.max}`);

  // Re-running generate3DModel must not double-flip cached geometry or leave stale edgesGeometry
  const { parts: partsSecondRun } = generate3DModel(spec, 'walnut');
  const flMesh2 = partsSecondRun.find(p => p.name === 'Front Left Leg')!;
  const pos2 = flMesh2.geometry.attributes.position;
  const bot2Vals: number[] = [];
  for (let i = 0; i < pos2.count; i++) {
    if (Math.abs(pos2.getY(i) - (-14.5)) < 0.05) bot2Vals.push(pos2.getX(i));
  }
  assert.ok(Math.abs(Math.max(...bot2Vals) - topX.max) < 0.01, 'Second render must not flip cached tapered leg geometry');
  assert.ok(flMesh2.edgesGeometry, 'Tapered leg should have edgesGeometry');
  const edgePos = flMesh2.edgesGeometry!.attributes.position;
  const edgeBotVals: number[] = [];
  for (let i = 0; i < edgePos.count; i++) {
    if (Math.abs(edgePos.getY(i) - (-14.5)) < 0.05) edgeBotVals.push(edgePos.getX(i));
  }
  assert.ok(Math.abs(Math.max(...edgeBotVals) - topX.max) < 0.01, 'edgesGeometry outer face must align with tapered mesh');
  assert.ok(Math.abs((Math.max(...edgeBotVals) - Math.min(...edgeBotVals)) - 1.0) < 0.01, 'edgesGeometry bottom span must match 1.0" tapered foot');
});

test('sphere primitive creates spherical hardware knobs and round-trips DSL', () => {
  const spec = evaluateWoodworkingScript(`
    project("Cabinet With Knob");
    box("Cabinet Door", [18, 0.75, 24], [0, 0, 0]);
    sphere("Door Knob", [1.125, 1.125, 1.125], [15.5, -1.125, 12], { kind: "hardware", material: "brass" });
  `);
  const knob = spec.parts.find(p => p.name === 'Door Knob')!;
  assert.equal(knob.shape, 'sphere');

  const rtScript = specToScript({ ...spec, sourceScript: undefined });
  assert.ok(rtScript.includes('sphere("Door Knob"'));

  const { parts } = generate3DModel(spec, 'walnut');
  const knobMesh = parts.find(p => p.name === 'Door Knob')!;
  assert.equal(knobMesh.isHardware, true);
  assert.equal(knobMesh.edgesGeometry, undefined);
  knobMesh.geometry.computeBoundingBox();
  const bb = knobMesh.geometry.boundingBox!;
  assert.ok(Math.abs((bb.max.x - bb.min.x) - 1.125) < 0.02);
  assert.ok(Math.abs((bb.max.y - bb.min.y) - 1.125) < 0.02);
  assert.ok(Math.abs((bb.max.z - bb.min.z) - 1.125) < 0.02);
});

test('hinged door pivot stays at door leaf front face even when knob hardware shares its subassembly', () => {
  const spec = evaluateWoodworkingScript(`
    project("Vanity Cabinet");
    box("Face Frame Left Stile", [1.75, 0.75, 31], [0, -0.75, 3.5]);
    group("Door Leaf", [1.84, -0.75, 5.1], () => {
      board("Door Left Stile", [2, 0.75, 27.5], [0, 0, 0]);
      board("Door Right Stile", [2, 0.75, 27.5], [18.3, 0, 0]);
      cylinder("Door Knob Stem", [0.4, 0.35, 0.4], [19.1, -0.35, 13.5], { kind: "hardware" });
      sphere("Door Knob", [1.125, 1.125, 1.125], [18.7, -1.475, 13.1], { kind: "hardware" });
    });
  `);
  const { parts } = generate3DModel(spec, 'walnut');
  const map = computePartArticulations(parts);
  const doorStile = parts.find(p => p.name === 'Door Left Stile')!;
  const knob = parts.find(p => p.name === 'Door Knob')!;
  const doorArt = map.get(doorStile.id);
  const knobArt = map.get(knob.id);
  assert.ok(doorArt && doorArt.kind === 'door_hinged');
  assert.ok(knobArt && knobArt.kind === 'door_hinged');
  assert.equal(doorArt.groupKey, knobArt.groupKey, 'Knob should swing with the door leaf');

  const expectedFrontZ = doorStile.position[2] - doorStile.dimensions[2] / 2;
  assert.ok(
    Math.abs(doorArt.hingeZ - expectedFrontZ) < 0.01,
    `hingeZ (${doorArt.hingeZ}) should be at the wood door face (${expectedFrontZ}), not pulled forward by the knob`
  );
});

test('box lid is articulated as lid_hinged pivoting at back bottom edge with lid pull attached', () => {
  const spec = evaluateWoodworkingScript(`
    project("Jewelry Box");
    group("Carcase", () => {
      board("Carcase Front", [12, 0.5, 3.875], [0, 0, 0]);
    });
    group("Hinged Lid Assembly", () => {
      board("Box Lid", [12, 8.5, 0.625], [0, 0, 3.875]);
      board("Brass Lid Pull", [1.5, 0.375, 0.1875], [5.25, 0.0625, 4.5], { material: "brass", kind: "hardware" });
    });
  `);
  const { parts } = generate3DModel(spec, 'walnut');
  assert.equal(hasArticulatedParts(parts), true);
  const map = computePartArticulations(parts);
  const lid = parts.find(p => p.name === 'Box Lid')!;
  const pull = parts.find(p => p.name === 'Brass Lid Pull')!;
  const lidArt = map.get(lid.id);
  const pullArt = map.get(pull.id);
  assert.ok(lidArt && lidArt.kind === 'lid_hinged');
  assert.ok(pullArt && pullArt.kind === 'lid_hinged');
  assert.equal(lidArt.groupKey, pullArt.groupKey);
  assert.ok(lidArt.swingRad > 1.0, 'Lid should swing upward (+X rotation)');
  assert.ok(Math.abs(lidArt.hingeZ - (lid.position[2] + lid.dimensions[2] / 2)) < 0.01);
});

test('mitered case via extrudeAxis "y" trapezoids validates cleanly, builds 3D geometry, and round-trips DSL', () => {
  const spec = evaluateWoodworkingScript(`
    project("Mitered Walnut Case", "in");
    const W = 36, D = 16, H = 20, T = 0.75;
    group("Mitered Case", () => {
      polygon("Top", [[0, H], [W, H], [W - T, H - T], [T, H - T]], 0, D, { extrudeAxis: "y" });
      polygon("Bottom", [[T, T], [W - T, T], [W, 0], [0, 0]], 0, D, { extrudeAxis: "y" });
      polygon("Left Side", [[0, 0], [T, T], [T, H - T], [0, H]], 0, D, { extrudeAxis: "y" });
      polygon("Right Side", [[W - T, T], [W, 0], [W, H], [W - T, H - T]], 0, D, { extrudeAxis: "y" });
    });
  `);

  const val = validateFurnitureSpec(spec);
  assert.equal(val.valid, true);
  assert.equal(val.errors.length, 0);
  assert.equal(val.warnings.length, 0);

  const { parts } = generate3DModel(spec, 'walnut');
  assert.equal(parts.length, 4);
  const top = parts.find(p => p.name === 'Top')!;
  assert.deepEqual(top.dimensions, [36, 0.75, 16]);

  const cutReport = generateCutList(spec, 'walnut');
  assert.equal(cutReport.totalPartsCount, 4);

  const rtScript = specToScript({ ...spec, sourceScript: undefined });
  const rtSpec = evaluateWoodworkingScript(rtScript);
  assert.equal(rtSpec.parts.length, 4);
  assert.equal(rtSpec.parts[0].extrudeAxis, 'y');
});

test('bevelFront on mitered case slopes inner front edge and chamfer on vertical front panel bevels front face', () => {
  const spec = evaluateWoodworkingScript(`
    project("Beveled Mitered Case", "in");
    const W = 36, D = 16, H = 20, T = 0.75;
    polygon("Top", [[0, H], [W, H], [W - T, H - T], [T, H - T]], 0, D, { extrudeAxis: "y", bevelFront: 0.5 });
    board("Drawer Front", [18, 0.75, 6], [9, 0.5, 7], { shape: "chamfer", chamfer: 0.375 });
  `);

  const topSpec = spec.parts.find(p => p.name === 'Top')!;
  assert.equal(topSpec.bevelFront, 0.5);
  assert.ok(specToScript({ ...spec, sourceScript: undefined }).includes('bevelFront'));

  const { parts } = generate3DModel(spec, 'walnut');
  const topMesh = parts.find(p => p.name === 'Top')!;
  const pos = topMesh.geometry.attributes.position;

  // Outer top vertices (maxY) sit at front z = -8.0; inner bottom vertices (minY) slope back to z = -7.5
  let minZAtOuterTop = Infinity;
  let minZAtInnerBot = Infinity;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y > 0.37) minZAtOuterTop = Math.min(minZAtOuterTop, z);
    if (y < -0.37) minZAtInnerBot = Math.min(minZAtInnerBot, z);
  }
  assert.ok(Math.abs((minZAtInnerBot - minZAtOuterTop) - 0.5) < 0.02, `Expected 0.5" front bevel slope, got ${minZAtInnerBot - minZAtOuterTop}`);

  const drawerFront = parts.find(p => p.name === 'Drawer Front')!;
  const dfPos = drawerFront.geometry.attributes.position;
  // Front face (-Z) should be inset relative to full width 18" at back (+Z)
  const xsAtZ = (zTarget: number) => {
    const vals: number[] = [];
    for (let i = 0; i < dfPos.count; i++) {
      if (Math.abs(dfPos.getZ(i) - zTarget) < 0.02) vals.push(dfPos.getX(i));
    }
    return Math.max(...vals) - Math.min(...vals);
  };
  assert.ok(xsAtZ(-0.375) < xsAtZ(0.375) - 0.3, 'Front face (-Z) of Drawer Front should be beveled narrower than back (+Z)');
});

test('validateFurnitureSpec catches deep solid-body intersections while allowing shallow rabbets/grooves', () => {
  const intersecting = evaluateWoodworkingScript(`
    project("Intersecting Rail");
    board("Base", [12, 4, 1], [0, 0, 0]);
    board("Central Column", [1.5, 1.5, 8], [5.25, 1.25, 1]);
    board("Horizontal Rail", [12, 1.5, 1.5], [0, 1.25, 4]);
  `);
  const badRes = validateFurnitureSpec(intersecting);
  assert.ok(badRes.warnings.some(w => /deeply intersect/i.test(w)), 'Should warn on crossing rail through column');

  const splitClean = evaluateWoodworkingScript(`
    project("Clean Split Rail");
    board("Base", [12, 4, 1], [0, 0, 0]);
    board("Central Column", [1.5, 1.5, 8], [5.25, 1.25, 1]);
    board("Left Rail", [5.25, 1.5, 1.5], [0, 1.25, 4]);
    board("Right Rail", [5.25, 1.5, 1.5], [6.75, 1.25, 4]);
    board("Back Panel", [11.25, 0.25, 7], [0.375, 3.5, 1.25]);
  `);
  const goodRes = validateFurnitureSpec(splitClean);
  assert.equal(goodRes.warnings.filter(w => /deeply intersect/i.test(w)).length, 0);
});

test('angled A-frame trestle crossbars: square-ended boards warn, trapezoidal polygon crossbars pass cleanly', () => {
  const badTrestle = evaluateWoodworkingScript(`
    project("Bad A-Frame Trestle");
    board("Top", [48, 24, 1], [0, 0, 29]);
    polygon("Left Trestle Leg", [[0, 0], [2.5, 0], [7.5, 29], [5, 29]], 2, 2, { extrudeAxis: "y" });
    polygon("Right Trestle Leg", [[19.5, 0], [22, 0], [17, 29], [14.5, 29]], 2, 2, { extrudeAxis: "y" });
    board("Bottom Crossbar", [18, 1.5, 2.5], [2, 2.25, 3]);
    board("Top Crossbar", [10, 1.5, 2.5], [6, 2.25, 25]);
  `);
  const badRes = validateFurnitureSpec(badTrestle);
  assert.ok(
    badRes.warnings.some(w => /square ends that intersect angled/i.test(w)),
    'Square-ended crossbar intersecting angled trestle leg should trigger warning'
  );

  // Exact inner-face interpolation:
  // Left leg inner face goes from [2.5, 0] to [7.5, 29] -> xInnerL(z) = 2.5 + (5 / 29) * z
  // Right leg inner face goes from [19.5, 0] to [14.5, 29] -> xInnerR(z) = 19.5 - (5 / 29) * z
  const goodTrestle = evaluateWoodworkingScript(`
    project("Clean A-Frame Trestle");
    const xInnerL = (z) => 2.5 + (5 / 29) * z;
    const xInnerR = (z) => 19.5 - (5 / 29) * z;
    board("Top", [24, 24, 1], [0, 0, 29]);
    polygon("Left Trestle Leg", [[0, 0], [2.5, 0], [7.5, 29], [5, 29]], 2, 2, { extrudeAxis: "y" });
    polygon("Right Trestle Leg", [[19.5, 0], [22, 0], [17, 29], [14.5, 29]], 2, 2, { extrudeAxis: "y" });
    polygon("Bottom Crossbar", [[xInnerL(3), 3], [xInnerR(3), 3], [xInnerR(5.5), 5.5], [xInnerL(5.5), 5.5]], 2.25, 1.5, { extrudeAxis: "y" });
    polygon("Top Crossbar", [[xInnerL(25), 25], [xInnerR(25), 25], [xInnerR(27.5), 27.5], [xInnerL(27.5), 27.5]], 2.25, 1.5, { extrudeAxis: "y" });
  `);
  const goodRes = validateFurnitureSpec(goodTrestle);
  assert.equal(goodRes.valid, true);
  assert.equal(goodRes.warnings.length, 0, `Expected 0 warnings, got: ${goodRes.warnings.join('; ')}`);

  const { parts } = generate3DModel(goodTrestle, 'white_oak');
  assert.equal(parts.length, 5);
  const rt = evaluateWoodworkingScript(specToScript({ ...goodTrestle, sourceScript: undefined }));
  assert.equal(rt.parts.length, 5);
});

test('halfLap joinery keeps each leg and rail as a single part and notches interlocking halves', () => {
  const spec = evaluateWoodworkingScript(`
    project("Half-Lap A-Frame");
    board("Top", [24, 24, 1], [0, 0, 29]);
    polygon("Left Leg", [[0, 0], [2.5, 0], [7.5, 29], [5, 29]], 2, 1.5, { extrudeAxis: "y", halfLap: "back" });
    polygon("Right Leg", [[19.5, 0], [22, 0], [17, 29], [14.5, 29]], 2, 1.5, { extrudeAxis: "y", halfLap: "back" });
    board("Crossbar", [21, 1.5, 3], [0.5, 2, 4], { halfLap: "front" });
  `);

  const val = validateFurnitureSpec(spec);
  assert.equal(val.valid, true);
  assert.equal(val.warnings.length, 0, `Expected 0 warnings, got: ${val.warnings.join('; ')}`);

  const cut = generateCutList(spec, 'white_oak');
  assert.equal(cut.totalPartsCount, 4, 'Each half-lapped leg and crossbar must remain a single part');

  const rtScript = specToScript({ ...spec, sourceScript: undefined });
  assert.ok(rtScript.includes('"halfLap":"back"'));
  assert.ok(rtScript.includes('"halfLap":"front"'));

  const { parts } = generate3DModel(spec, 'white_oak');
  const leftLeg = parts.find(p => p.name === 'Left Leg')!;
  const crossbar = parts.find(p => p.name === 'Crossbar')!;
  assert.ok(leftLeg.geometry.attributes.position.count > 24, 'Half-lap leg should have notched geometry');
  assert.ok(crossbar.geometry.attributes.position.count > 24, 'Half-lap crossbar should have notched end geometry');

  // Cross-axis halfLap: extrudeAxis "x" trapezoidal cross rail with halfLap: "top"
  const crossAxisSpec = evaluateWoodworkingScript(`
    project("Trestle Cross-Axis Half-Lap");
    board("Top", [72, 36, 1.25], [0, 0, 28.75]);
    polygon("Mid Cross Rail", [[10, 10], [26, 10], [24, 13.5], [12, 13.5]], 12.5, 3, { extrudeAxis: "x", halfLap: "top" });
    board("Front Stretcher", [47, 2, 3.5], [12.5, 11, 10], { halfLap: "bottom" });
    board("Back Stretcher", [47, 2, 3.5], [12.5, 23, 10], { halfLap: "bottom" });
  `);
  const { parts: caParts } = generate3DModel(crossAxisSpec, 'white_oak');
  const rail = caParts.find(p => p.name === 'Mid Cross Rail')!;
  // Dimensions must remain [widthX=3, heightY=3.5, depthZ=16], NOT rotated!
  assert.deepEqual(rail.dimensions, [3, 3.5, 16]);
  rail.geometry.computeBoundingBox();
  const rbb = rail.geometry.boundingBox!;
  assert.ok(Math.abs((rbb.max.x - rbb.min.x) - 3) < 0.05);
  assert.ok(Math.abs((rbb.max.y - rbb.min.y) - 3.5) < 0.05);
  assert.ok(Math.abs((rbb.max.z - rbb.min.z) - 16) < 0.05);

  // Trestle bent sharing thin X plane (1.75"): even if "front"/"back" is passed, leg must stay continuous from floor (y=-14.375) to top
  const xPlaneBent = evaluateWoodworkingScript(`
    project("X-Plane Half-Lap Trestle Bent");
    board("Tabletop", [78, 38, 1.25], [0, 0, 28.75]);
    polygon("Front Splayed Leg", [[2.75, 0], [6.25, 0], [18.25, 28.75], [14.75, 28.75]], 12, 1.75, { extrudeAxis: "x", halfLap: "front" });
    board("Bottom Cross Rail", [1.75, 30, 3.5], [12, 4, 5], { halfLap: "back" });
  `);
  const { parts: xpParts } = generate3DModel(xPlaneBent, 'white_oak');
  const splayedLeg = xpParts.find(p => p.name === 'Front Splayed Leg')!;
  const legPos = splayedLeg.geometry.attributes.position;
  // At z-crossing height (Three.js y in [-9.375, -5.875]), the continuous half must still have vertices at the floor and top
  let hasFloorVert = false;
  let hasNotchVert = false;
  let hasTopVert = false;
  for (let i = 0; i < legPos.count; i++) {
    const y = legPos.getY(i);
    if (y < -14.0) hasFloorVert = true;
    if (y > -9.5 && y < -5.5) hasNotchVert = true;
    if (y > 14.0) hasTopVert = true;
  }
  assert.ok(hasFloorVert && hasNotchVert && hasTopVert, 'Splayed leg must stay continuous from floor through the half-lap notch to the top');

  // Verify no spurious mid-thickness seam edges exist on un-notched regions of the splayed leg
  assert.ok(splayedLeg.edgesGeometry, 'Splayed leg should have edgesGeometry');
  const ePos = splayedLeg.edgesGeometry!.attributes.position;
  let midSeamOutsideNotch = 0;
  for (let i = 0; i < ePos.count; i += 2) {
    const x0 = ePos.getX(i), y0 = ePos.getY(i);
    const x1 = ePos.getX(i + 1), y1 = ePos.getY(i + 1);
    const onMidX = Math.abs(x0) < 0.01 && Math.abs(x1) < 0.01;
    const outsideNotch = (y0 > -5.5 && y1 > -5.5) || (y0 < -9.5 && y1 < -9.5);
    if (onMidX && outsideNotch) midSeamOutsideNotch++;
  }
  assert.equal(midSeamOutsideNotch, 0, 'Un-notched leg faces must not have a mid-thickness split seam');

  // Verify partial-width notch on angled leg has no extra coplanar split line across the un-notched strip
  const partialNotchBent = evaluateWoodworkingScript(`
    project("Partial Notch Trestle");
    board("Top", [72, 36, 1.25], [0, 0, 28.75]);
    polygon("Front Angled Leg", [[4, 0], [7, 0], [13, 28.75], [10, 28.75]], 12, 1.75, { extrudeAxis: "x", halfLap: "right" });
    board("Mid Cross Rail", [1.75, 20, 3.5], [12, 6, 6], { halfLap: "left" });
  `);
  const { parts: pnParts } = generate3DModel(partialNotchBent, 'white_oak');
  const pnLeg = pnParts.find(p => p.name === 'Front Angled Leg')!;
  const pnEdges = pnLeg.edgesGeometry!.attributes.position;
  // On the outer face (x = -0.875 in Three.js), at rail top/bottom (y = -4.875 or -8.375),
  // any edge must NOT span into the un-notched strip (z < 1.27 in centered coords; rail starts at y_spec=6 -> z_three = 6 - 8.5 = -2.5? Wait: leg Y span is [4..13], center=8.5, rail starts at y_spec=6 -> z_three = 6 - 8.5 = -2.5)
  let spuriousCoplanarEdges = 0;
  for (let i = 0; i < pnEdges.count; i += 2) {
    const x0 = pnEdges.getX(i), y0 = pnEdges.getY(i), z0 = pnEdges.getZ(i);
    const x1 = pnEdges.getX(i + 1), y1 = pnEdges.getY(i + 1), z1 = pnEdges.getZ(i + 1);
    const onOuterFace = Math.abs(x0 - (-0.875)) < 0.01 && Math.abs(x1 - (-0.875)) < 0.01;
    const isHorizontalAtRail = Math.abs(y0 - y1) < 0.01 && (Math.abs(y0 - (-4.875)) < 0.05 || Math.abs(y0 - (-8.375)) < 0.05);
    const inUnnotchedStrip = Math.min(z0, z1) < -2.6;
    if (onOuterFace && isHorizontalAtRail && inUnnotchedStrip) {
      spuriousCoplanarEdges++;
    }
  }
  assert.equal(spuriousCoplanarEdges, 0, 'Un-notched strip next to half-lap pocket must not have a coplanar split line');

  // Wide shallow arch hole must stay bounded inside board height (never burst out of top)
  const archHoleSpec = evaluateWoodworkingScript(`
    project("Trestle Foot Arch Hole");
    board("Trestle Foot", [2.5, 30, 3.5], [0, 0, 0], {
      holes: [{ shape: "arch", center: [15, 0.5], size: [16, 1.25] }]
    });
  `);
  const { parts: ahParts } = generate3DModel(archHoleSpec, 'white_oak');
  const foot = ahParts.find(p => p.name === 'Trestle Foot')!;
  foot.geometry.computeBoundingBox();
  const fbb = foot.geometry.boundingBox!;
  assert.ok((fbb.max.y - fbb.min.y) <= 3.51, `Trestle Foot height must remain <= 3.5", got ${fbb.max.y - fbb.min.y}`);

  // Half-lap front edge (X-Z perimeter wall) must not draw horizontal T-junction lines across the kept half
  const hlEdgeSpec = evaluateWoodworkingScript(`
    project("Half-Lap Perimeter Edge Test");
    board("Top", [72, 36, 1.25], [0, 0, 28.75]);
    polygon("Front Leg", [[4, 0], [7.5, 0], [10.25, 26.25], [6.75, 26.25]], 12.25, 2.5, { extrudeAxis: "x", halfLap: "left" });
    polygon("Mid Rail", [[5.6, 12], [30.4, 12], [29.7, 16], [6.3, 16]], 12.25, 2.5, { extrudeAxis: "x", halfLap: "right" });
  `);
  const { parts: hlParts } = generate3DModel(hlEdgeSpec, 'white_oak');
  const hlLeg = hlParts.find(p => p.name === 'Front Leg')!;
  const hlEdges = hlLeg.edgesGeometry!.attributes.position;
  // Leg Z span is [0, 26.25] -> centered Three.js Y is [-13.125, +13.125].
  // Rail is at Z=[12, 16] -> Three.js Y = -1.125 and +2.875.
  // Kept half is X_three in [0, +1.25]. No edge at Y=-1.125 or +2.875 should lie in X_three > +0.05!
  let keptHalfCrossEdges = 0;
  for (let i = 0; i < hlEdges.count; i += 2) {
    const x0 = hlEdges.getX(i), y0 = hlEdges.getY(i);
    const x1 = hlEdges.getX(i + 1), y1 = hlEdges.getY(i + 1);
    const atRailBoundaryY = Math.abs(y0 - y1) < 0.01 && (Math.abs(y0 - (-1.125)) < 0.05 || Math.abs(y0 - 2.875) < 0.05);
    const inKeptHalf = Math.max(x0, x1) > 0.05;
    if (atRailBoundaryY && inKeptHalf) keptHalfCrossEdges++;
  }
  assert.equal(keptHalfCrossEdges, 0, 'Kept half of half-lap leg must not have horizontal T-junction lines at rail boundaries');
});

test('mortise and tenon joinery keeps each post and rail as a single part with recessed pocket and integral tenon', () => {
  const mtSpec = evaluateWoodworkingScript(`
    project("Mortise and Tenon Joint Sample");
    board("Mortise Post", [3, 3, 10], [0, 0, 0], { joinery: "mortise" });
    board("Tenon Rail", [4.5, 1.75, 4.5], [1.0, 0.625, 2.75], { joinery: "tenon" });
  `);
  assert.equal(mtSpec.parts.length, 2);

  const val = validateFurnitureSpec(mtSpec);
  assert.equal(val.valid, true, `Expected valid mortise & tenon spec, got errors: ${val.errors.join('; ')}`);
  assert.equal(val.warnings.length, 0, `Expected no collision warnings, got: ${val.warnings.join('; ')}`);

  // Round-trip script preserves joinery: "mortise" / "tenon"
  const rt = evaluateWoodworkingScript(specToScript(mtSpec));
  assert.equal(rt.parts[0].joinery, 'mortise');
  assert.equal(rt.parts[1].joinery, 'tenon');

  const { parts } = generate3DModel(mtSpec, 'white_oak');
  assert.equal(parts.length, 2);
  const post = parts.find(p => p.name === 'Mortise Post')!;
  const rail = parts.find(p => p.name === 'Tenon Rail')!;

  // Both post (with mortise pocket) and rail (with tenon shoulders) must have more geometry than a plain 24-vert box
  assert.ok(post.geometry.attributes.position.count > 24, 'Mortise post should have recessed pocket geometry');
  assert.ok(rail.geometry.attributes.position.count > 24, 'Tenon rail should have integral tenon shoulders');
  assert.ok(post.edgesGeometry && rail.edgesGeometry, 'Both parts should have edgesGeometry');

  // Verify tenon rail bounding box stays 4.5 x 4.5 x 1.75 in Three.js space
  rail.geometry.computeBoundingBox();
  const rbb = rail.geometry.boundingBox!;
  assert.ok(Math.abs((rbb.max.x - rbb.min.x) - 4.5) < 0.05);
  assert.ok(Math.abs((rbb.max.y - rbb.min.y) - 4.5) < 0.05);
  assert.ok(Math.abs((rbb.max.z - rbb.min.z) - 1.75) < 0.05);
});

test('A-frame trestle with angled polygon legs and flush-butted mortise/tenon stretcher preserves angles and forms real tenons', () => {
  const trestleSpec = evaluateWoodworkingScript(`
    project("A-Frame Mortise Trestle");
    board("Top", [78, 38, 1.25], [0, 0, 28.75]);
    function addTrestle(prefix, xPos) {
      board(prefix + " Floor Shoe", [3, 32, 3.5], [xPos, 3, 0], { joinery: "mortise" });
      board(prefix + " Upper Batten", [3, 28, 3.5], [xPos, 5, 25.25], { joinery: "mortise" });
      polygon(prefix + " Front A-Leg", [[5.5, 3.5], [8.5, 3.5], [11.5, 25.25], [8.5, 25.25]], xPos, 3, { extrudeAxis: "x", joinery: "tenon" });
      polygon(prefix + " Back A-Leg", [[32.5, 3.5], [29.5, 3.5], [26.5, 25.25], [29.5, 25.25]], xPos, 3, { extrudeAxis: "x", joinery: "tenon" });
      polygon(prefix + " Trestle Mid Rail", [[9.26, 9], [28.74, 9], [28.19, 13], [9.81, 13]], xPos, 3, { extrudeAxis: "x", joinery: "mortise" });
    }
    addTrestle("Left", 12);
    addTrestle("Right", 63);
    board("Longitudinal Stretcher", [48, 1.75, 4], [15, 18.125, 9], { joinery: "tenon" });
  `);

  const { parts } = generate3DModel(trestleSpec, 'white_oak');
  const frontLeg = parts.find(p => p.name === 'Left Front A-Leg')!;
  const midRail = parts.find(p => p.name === 'Left Trestle Mid Rail')!;
  const stretcher = parts.find(p => p.name === 'Longitudinal Stretcher')!;

  // 1. Angled leg must preserve its sloped profile (top edge at Z_three=10.875 is narrower/shifted vs bottom edge)
  const legPos = frontLeg.geometry.attributes.position;
  let minZAtBottom = Infinity, minZAtTop = Infinity;
  for (let i = 0; i < legPos.count; i++) {
    const y = legPos.getY(i);
    const z = legPos.getZ(i);
    if (y < -10) minZAtBottom = Math.min(minZAtBottom, z);
    if (y > 10) minZAtTop = Math.min(minZAtTop, z);
  }
  assert.ok(Math.abs((minZAtTop - minZAtBottom) - 3.0) < 0.1, 'Angled leg must retain its 3" splay rather than becoming a vertical box');

  // 2. Trapezoidal mid-rail must have mortise pocket geometry (> 24 verts) and keep sloped end width
  assert.ok(midRail.geometry.attributes.position.count > 24, 'Profile mid-rail should have carved mortise pocket geometry');

  // 3. Flush-butted longitudinal stretcher must be auto-extended into both mid-rails with integral tenons (> 24 verts and width > 48")
  assert.ok(stretcher.geometry.attributes.position.count > 24, 'Longitudinal stretcher should have integral tenon shoulders');
  stretcher.geometry.computeBoundingBox();
  const sbb = stretcher.geometry.boundingBox!;
  assert.ok((sbb.max.x - sbb.min.x) > 50, 'Flush-butted stretcher should auto-extend tenons into both mid-rails');
});

test('parseImportedModelText round-trips portable model JSON, raw spec JSON, and DSL blueprint text', () => {
  const sampleSpec = evaluateWoodworkingScript(`
    project("East Boston Rowhouse", "in");
    board("Front Facade", [240, 8, 360], [0, 0, 0]);
  `);

  const envelopeJson = JSON.stringify({
    version: 1,
    kind: 'jm-woodworking-model',
    spec: sampleSpec,
    species: 'cherry',
    craftsmanNote: 'Three-story brick rowhouse',
    openGroupKeys: ['Drawer 1'],
    isExploded: true
  });

  const fromEnvelope = parseImportedModelText(envelopeJson);
  assert.equal(fromEnvelope.spec.name, 'East Boston Rowhouse');
  assert.equal(fromEnvelope.species, 'cherry');
  assert.equal(fromEnvelope.craftsmanNote, 'Three-story brick rowhouse');
  assert.deepEqual(fromEnvelope.openGroupKeys, ['Drawer 1']);
  assert.equal(fromEnvelope.isExploded, true);
  assert.ok(fromEnvelope.spec.sourceScript?.includes('Front Facade'));

  const fromRawSpec = parseImportedModelText(JSON.stringify(sampleSpec));
  assert.equal(fromRawSpec.spec.name, 'East Boston Rowhouse');
  assert.equal(fromRawSpec.spec.parts.length, 1);

  const fromDsl = parseImportedModelText('project("Imported Bench");\nboard("Seat", [48, 14, 1.5], [0, 0, 16]);');
  assert.equal(fromDsl.spec.name, 'Imported Bench');
  assert.equal(fromDsl.spec.parts[0].name, 'Seat');
});
