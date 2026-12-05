import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateWoodworkingScript, specToScript } from '../engine/dsl';
import { validateFurnitureSpec } from '../engine/validator';
import { generateCutList } from '../engine/cutlist';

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
