import test from 'node:test';
import assert from 'node:assert/strict';

import { FurnitureSpec } from '../types/furniture';
import {
  generateCutList,
  formatDim,
  exportCutListToCSV,
  exportCutListToMarkdown
} from '../engine/cutlist';

test('cutlist: classifies hardwood vs plywood, excludes hardware, and groups identical parts', () => {
  const spec: FurnitureSpec = {
    name: 'Test Sideboard',
    units: 'in',
    parts: [
      // Two identical 2x2x28 legs -> grouped qty=2, solid hardwood (<= 10" wide)
      { id: 'leg_fl', role: 'leg', origin: [0, 0, 0], size: [2, 2, 28] },
      { id: 'leg_fr', role: 'leg', origin: [20, 0, 0], size: [2, 2, 28] },
      // Wide top 0.75 x 16 x 36 -> plywood (> 10" wide)
      { id: 'top', role: 'top', origin: [0, 0, 28], size: [36, 16, 0.75] },
      // Explicit plywood role even when narrow
      { id: 'cleat', role: 'plywood', origin: [0, 0, 27], size: [18, 4, 0.75] },
      // Hardware / glazing excluded from lumber cut list
      { id: 'glass_door', role: 'glazing', origin: [2, 0, 4], size: [12, 0.25, 20], material: 'acrylic' },
      { id: 'pull', role: 'hardware', origin: [6, 0, 12], size: [4, 0.5, 0.5], material: 'brass' }
    ]
  };

  const report = generateCutList(spec, 'walnut');

  assert.equal(report.totalPartsCount, 4, 'Hardware/glazing must be excluded');
  assert.equal(report.hardwoodPartsCount, 2);
  assert.equal(report.plywoodPartsCount, 2);
  assert.equal(report.hardwoodParts.length, 1, 'Identical legs should be grouped into one entry');
  assert.equal(report.hardwoodParts[0].quantity, 2);
  assert.match(report.hardwoodParts[0].material, /Walnut/);

  // Net BF for two 2x2x28 legs = 2 * (2 * 2 * 28 / 144) = 1.555... -> 1.56
  assert.ok(Math.abs(report.totalBoardFeet - 1.56) < 0.02);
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
  assert.match(md, /# Woodworking Cut List & Shopping List/);
  assert.match(md, /## Project: Bench/);
  assert.match(md, /Lumber Yard Shopping List/);
});
