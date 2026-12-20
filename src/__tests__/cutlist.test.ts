import test from 'node:test';
import assert from 'node:assert/strict';

import { FurnitureSpec } from '../types/furniture';
import {
  generateCutList,
  formatDim,
  exportCutListToCSV,
  exportCutListToMarkdown,
  groupCutPartsByCategory
} from '../engine/cutlist';

test('cutlist: classifies hardwood vs plywood, excludes hardware, and groups identical parts', () => {
  const spec: FurnitureSpec = {
    name: 'Test Sideboard',
    units: 'in',
    parts: [
      // Two identical 2x2x28 legs -> grouped qty=2, solid hardwood
      { id: 'leg_fl', role: 'leg', origin: [0, 0, 0], size: [2, 2, 28] },
      { id: 'leg_fr', role: 'leg', origin: [20, 0, 0], size: [2, 2, 28] },
      // Wide solid hardwood top 0.75 x 16 x 36 -> remains solid hardwood (model is truth, not width > 10")
      { id: 'top', role: 'top', origin: [0, 0, 28], size: [36, 16, 0.75] },
      // Explicit plywood panel via kind: 'sheet'
      { id: 'back', role: 'back_panel', kind: 'sheet', origin: [0, 15, 4], size: [36, 0.75, 24] },
      // Explicit plywood role even when narrow
      { id: 'cleat', role: 'plywood', origin: [0, 0, 27], size: [18, 4, 0.75] },
      // Hardware / glazing excluded from lumber cut list
      { id: 'glass_door', role: 'glazing', origin: [2, 0, 4], size: [12, 0.25, 20], material: 'acrylic' },
      { id: 'pull', role: 'hardware', origin: [6, 0, 12], size: [4, 0.5, 0.5], material: 'brass' }
    ]
  };

  const report = generateCutList(spec, 'walnut');

  assert.equal(report.totalPartsCount, 5, 'Hardware/glazing must be excluded');
  assert.equal(report.hardwoodPartsCount, 3);
  assert.equal(report.plywoodPartsCount, 2);
  assert.equal(report.hardwoodParts.length, 2, 'Identical legs grouped + wide solid top');
  const legs = report.hardwoodParts.find(p => p.name === 'Leg');
  const top = report.hardwoodParts.find(p => p.name === 'Top');
  assert.equal(legs?.quantity, 2);
  assert.ok(top, 'Wide solid top without kind: "sheet" should stay in solid hardwood');
  assert.match(legs!.material, /Walnut/);

  // Net BF for two 2x2x28 legs + 0.75x16x36 top = 1.555... + 3.0 = 4.56
  assert.ok(Math.abs(report.totalBoardFeet - 4.56) < 0.02);
  assert.ok(report.estimatedBoardFeetWithWaste >= report.totalBoardFeet * 1.19);
  assert.equal(report.totalPlywoodSheets, 1);
  assert.ok(report.hardwoodGroups.length >= 1);
  assert.ok(report.plywoodGroups.length >= 1);
});

test('cutlist: formatDim formats whole numbers, fractions, and decimals', () => {
  assert.equal(formatDim(12), '12');
  assert.equal(formatDim(0.75), '3/4');
  assert.equal(formatDim(2.5), '2-1/2');
  assert.equal(formatDim(1.375), '1-3/8');
  assert.equal(formatDim(4.33), '4.33');
});

test('cutlist: CSV and Markdown exporters include parts, totals, and shopping list', () => {
  const spec: FurnitureSpec = {
    name: 'Bench',
    units: 'in',
    parts: [
      { id: 'seat', role: 'top', origin: [0, 0, 17], size: [48, 14, 1.5] },
      { id: 'shelf', role: 'shelf', kind: 'sheet', origin: [2, 2, 6], size: [44, 12, 0.75] },
      { id: 'leg_1', role: 'leg', origin: [2, 2, 0], size: [2, 2, 17] }
    ]
  };
  const report = generateCutList(spec, 'white_oak');

  const csv = exportCutListToCSV(report, spec.name);
  assert.match(csv, /^Type,Part Name,Quantity/m);
  assert.match(csv, /Solid Hardwood/);
  assert.match(csv, /Plywood Sheet/);
  assert.match(csv, /Hardwood Net Board Feet/);

  const md = exportCutListToMarkdown(spec, 'white_oak');
  assert.match(md, /# Woodworking Cut List and Shopping List/);
  assert.match(md, /## Project: Bench/);
  assert.match(md, /Lumber Yard Shopping List/);
});

test('cutlist: consolidates identical left/right and numbered parts into a single entry', () => {
  const spec: FurnitureSpec = {
    name: 'Desk',
    units: 'in',
    parts: [
      { id: 'r1', name: 'Pencil Drawer Left Runner', origin: [0, 0, 20], size: [0.75, 17.5, 0.75] },
      { id: 'r2', name: 'Pencil Drawer Right Runner', origin: [20, 0, 20], size: [0.75, 17.5, 0.75] },
      { id: 'l1', name: 'Front Left Leg', origin: [0, 0, 0], size: [2, 2, 29] },
      { id: 'l2', name: 'Front Right Leg', origin: [46, 0, 0], size: [2, 2, 29] },
      { id: 'l3', name: 'Back Left Leg', origin: [0, 22, 0], size: [2, 2, 29] },
      { id: 'l4', name: 'Back Right Leg', origin: [46, 22, 0], size: [2, 2, 29] },
      { id: 'a_f', name: 'Front Apron', origin: [2, 0, 24], size: [44, 0.75, 4] },
      { id: 'a_l', name: 'Left Apron', origin: [0, 2, 24], size: [0.75, 20, 4] },
      { id: 'tr_f', name: 'Top Rail Front', origin: [0, 0, 28], size: [58, 1, 1] },
      { id: 'tr_b', name: 'Top Rail Back', origin: [0, 17, 28], size: [58, 1, 1] },
      { id: 'tr_l', name: 'Top Rail Left', origin: [0, 1, 28], size: [1, 16, 1] },
      { id: 'tr_r', name: 'Top Rail Right', origin: [57, 1, 28], size: [1, 16, 1] },
    ]
  };
  const report = generateCutList(spec, 'cherry');
  const runners = report.hardwoodParts.find(p => p.name === 'Pencil Drawer Runner (Left, Right)');
  const legs = report.hardwoodParts.find(p => p.name === 'Leg');
  const frontApron = report.hardwoodParts.find(p => p.name === 'Front Apron');
  const leftApron = report.hardwoodParts.find(p => p.name === 'Left Apron');
  const topRailsFB = report.hardwoodParts.find(p => p.name === 'Top Rail (Front, Back)');
  const topRailsLR = report.hardwoodParts.find(p => p.name === 'Top Rail (Left, Right)');

  assert.ok(runners);
  assert.equal(runners.quantity, 2);
  assert.ok(legs);
  assert.equal(legs.quantity, 4);
  assert.ok(frontApron);
  assert.equal(frontApron.quantity, 1);
  assert.ok(leftApron);
  assert.equal(leftApron.quantity, 1);
  assert.ok(topRailsFB);
  assert.equal(topRailsFB.quantity, 2);
  assert.ok(topRailsLR);
  assert.equal(topRailsLR.quantity, 2);
});

test('cutlist: groupCutPartsByCategory groups multi-category parts and skips headers for single-category', () => {
  const singleSpec: FurnitureSpec = {
    name: 'Simple Frame',
    units: 'in',
    parts: [
      { id: 'leg1', name: 'Leg', role: 'leg', origin: [0, 0, 0], size: [2, 2, 28] },
      { id: 'apron1', name: 'Apron', role: 'apron', origin: [2, 0, 24], size: [24, 0.75, 4] }
    ]
  };
  const singleReport = generateCutList(singleSpec, 'walnut');
  const singleGroups = groupCutPartsByCategory(singleReport.hardwoodParts);
  assert.equal(singleGroups.length, 1);
  assert.equal(singleGroups[0].category, '');

  const multiSpec: FurnitureSpec = {
    name: 'Pedestal Desk',
    units: 'in',
    parts: [
      { id: 'top', name: 'Desktop', role: 'top', origin: [0, 0, 29], size: [60, 28, 1] },
      { id: 'ped_side', name: 'Pedestal Side', subassembly: 'pedestal', role: 'side', origin: [0, 0, 0], size: [0.75, 24, 29] },
      { id: 'drw_front', name: 'Drawer Front', subassembly: 'drawer', role: 'drawer_front', origin: [2, 0, 20], size: [16, 0.75, 6] },
      { id: 'drw_bottom', name: 'Drawer Bottom', subassembly: 'drawer', role: 'drawer_bottom', kind: 'sheet', origin: [2.5, 0.5, 20.25], size: [15, 18, 0.25] },
      { id: 'leg', name: 'Leg', role: 'leg', origin: [56, 0, 0], size: [2, 2, 29] }
    ]
  };
  const multiReport = generateCutList(multiSpec, 'walnut');
  const unifiedGroups = groupCutPartsByCategory(multiReport.parts);
  assert.deepEqual(
    unifiedGroups.map(g => g.category),
    ['Top', 'Base and Frame', 'Pedestal', 'Drawers']
  );
  // Both hardwood drawer front and plywood drawer bottom are grouped together under Drawers
  const drawerGroup = unifiedGroups.find(g => g.category === 'Drawers')!;
  assert.equal(drawerGroup.parts.some(p => !p.isPlywood), true);
  assert.equal(drawerGroup.parts.some(p => p.isPlywood), true);

  const md = exportCutListToMarkdown(multiSpec, 'walnut');
  assert.doesNotMatch(md, /Net Area/);
  assert.match(md, /\*\*Base and Frame\*\*/);
  assert.match(md, /\*\*Drawers\*\*/);
  assert.match(md, /Drawer Front \(Hardwood\)/);
  assert.match(md, /Drawer Bottom \(Plywood\)/);
});

test('cutlist: groups desk side panels into Base & Frame, normalizes Gable panel names, and keeps Pedestal parts out of Drawers', () => {
  const deskSpec: FurnitureSpec = {
    name: 'Minimalist Desk',
    units: 'in',
    parts: [
      { id: 'top', name: 'Desk Top', role: 'top', origin: [0, 0, 29.25], size: [34.5, 19, 0.75] },
      { id: 'gable_l', name: 'Solid Gable Panel', subassembly: 'Gable Panels', origin: [0, 0, 0], size: [0.75, 19, 29.25] },
      { id: 'gable_r', name: 'Solid Gable Panel', subassembly: 'Gable Panels', origin: [33.75, 0, 0], size: [0.75, 19, 29.25] },
      { id: 'div', name: 'Center Divider Gable Panel', subassembly: 'Base', origin: [23.25, 0, 0], size: [0.75, 19, 29.25] },
      { id: 'brace', name: 'Back Left Corner Gusset', subassembly: 'Frame', origin: [0, 15, 25], size: [4, 4, 0.75] },
      { id: 'ped_shelf', name: 'Pedestal Bottom Shelf', subassembly: 'drawers', origin: [24, 0, 0], size: [9, 18.25, 0.75] },
      { id: 'drw_front', name: 'Drawer Front', subassembly: 'drawers', role: 'drawer_front', origin: [24, 0, 20], size: [8.875, 0.75, 8.875] }
    ]
  };
  const report = generateCutList(deskSpec, 'maple');
  const groups = groupCutPartsByCategory(report.parts);
  assert.deepEqual(
    groups.map(g => g.category),
    ['Top', 'Base and Frame', 'Pedestal', 'Drawers']
  );

  const baseGroup = groups.find(g => g.category === 'Base and Frame')!;
  assert.ok(baseGroup.parts.some(p => p.name === 'Side Panel' && p.quantity === 2));
  assert.ok(baseGroup.parts.some(p => p.name === 'Center Divider Panel'));
  assert.ok(baseGroup.parts.some(p => p.name === 'Back Left Corner Brace'));
  assert.equal(report.parts.some(p => /gable|gusset/i.test(p.name)), false);

  const pedGroup = groups.find(g => g.category === 'Pedestal')!;
  assert.ok(pedGroup.parts.some(p => p.name === 'Pedestal Bottom Shelf'));
});

test('cutlist: preserves Drawer Front across numbered drawers and combines equal-sized Subfront + Back', () => {
  const spec: FurnitureSpec = {
    name: 'Chest of Drawers',
    units: 'in',
    parts: [
      { id: 'd1_f', name: 'Drawer 1 Front', role: 'drawer_front', origin: [0, 0, 0], size: [25.75, 0.75, 7.6] },
      { id: 'd2_f', name: 'Drawer 2 Front', role: 'drawer_front', origin: [0, 0, 8], size: [25.75, 0.75, 7.6] },
      { id: 'd3_f', name: 'Drawer 3 Front', role: 'drawer_front', origin: [0, 0, 16], size: [25.75, 0.75, 7.6] },
      { id: 'd1_sf', name: 'Drawer 1 Box Subfront', role: 'drawer_front', origin: [1, 1, 0.5], size: [23.5, 0.625, 6.5] },
      { id: 'd2_sf', name: 'Drawer 2 Box Subfront', role: 'drawer_front', origin: [1, 1, 8.5], size: [23.5, 0.625, 6.5] },
      { id: 'd3_sf', name: 'Drawer 3 Box Subfront', role: 'drawer_front', origin: [1, 1, 16.5], size: [23.5, 0.625, 6.5] },
      { id: 'd1_bk', name: 'Drawer 1 Box Back', role: 'drawer_back', origin: [1, 15, 0.5], size: [23.5, 0.625, 6.5] },
      { id: 'd2_bk', name: 'Drawer 2 Box Back', role: 'drawer_back', origin: [1, 15, 8.5], size: [23.5, 0.625, 6.5] },
      { id: 'd3_bk', name: 'Drawer 3 Box Back', role: 'drawer_back', origin: [1, 15, 16.5], size: [23.5, 0.625, 6.5] },
    ]
  };
  const report = generateCutList(spec, 'walnut');
  const fronts = report.hardwoodParts.find(p => p.name === 'Drawer Front');
  const boxEnds = report.hardwoodParts.find(p => p.name === 'Drawer Box (Subfront, Back)');

  assert.ok(fronts);
  assert.equal(fronts.quantity, 3);
  assert.ok(boxEnds);
  assert.equal(boxEnds.quantity, 6);
});

test('cutlist: flags wide hardwood panels (> 10") as glued-up and clears glue-up when switched to sheet', () => {
  const hardwoodSpec: FurnitureSpec = {
    name: 'Credenza',
    units: 'in',
    parts: [
      { id: 'top', name: 'Credenza Top', role: 'top', origin: [0, 0, 29], size: [60, 18, 0.75], kind: 'wood' },
      { id: 'rail', name: 'Front Rail', role: 'rail', origin: [0, 0, 5], size: [60, 2, 0.75], kind: 'wood' }
    ]
  };

  const hardwoodReport = generateCutList(hardwoodSpec, 'walnut');
  const topHardwood = hardwoodReport.hardwoodParts.find(p => p.name === 'Credenza Top');
  const railHardwood = hardwoodReport.hardwoodParts.find(p => p.name === 'Front Rail');

  assert.ok(topHardwood);
  assert.equal(topHardwood.isPlywood, false);
  assert.equal(topHardwood.isGlueUp, true);
  assert.equal(topHardwood.glueUpBoards, Math.ceil(18 / 8));

  assert.ok(railHardwood);
  assert.equal(railHardwood.isGlueUp, false);
  assert.equal(railHardwood.glueUpBoards, undefined);

  const mdHardwood = exportCutListToMarkdown(hardwoodSpec, 'walnut');
  assert.match(mdHardwood, /glued-up ~3 boards/);

  const sheetSpec: FurnitureSpec = {
    ...hardwoodSpec,
    parts: [
      { ...hardwoodSpec.parts[0], kind: 'sheet' },
      hardwoodSpec.parts[1]
    ]
  };

  const sheetReport = generateCutList(sheetSpec, 'walnut');
  const topSheet = sheetReport.plywoodParts.find(p => p.name === 'Credenza Top');
  assert.ok(topSheet);
  assert.equal(topSheet.isPlywood, true);
  assert.equal(topSheet.isGlueUp, false);
  assert.equal(topSheet.glueUpBoards, undefined);

  const mdSheet = exportCutListToMarkdown(sheetSpec, 'walnut');
  assert.doesNotMatch(mdSheet, /glued-up/);

  // Parts thicker than 3/4" cannot be plywood even if tagged kind: 'sheet'
  const thickSheetSpec: FurnitureSpec = {
    name: 'Thick Slab Table',
    units: 'in',
    parts: [
      { id: 'slab', name: 'Tabletop', role: 'top', origin: [0, 0, 28.75], size: [72, 36, 1.25], kind: 'sheet' }
    ]
  };
  const thickReport = generateCutList(thickSheetSpec, 'walnut');
  const slab = thickReport.hardwoodParts.find(p => p.name === 'Tabletop');
  assert.ok(slab);
  assert.equal(slab.isPlywood, false);
  assert.equal(slab.isGlueUp, true);
  assert.equal(thickReport.plywoodParts.length, 0);
});
