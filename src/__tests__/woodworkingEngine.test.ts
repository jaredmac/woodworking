import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import tableSpecJson from '../specs/table.json';
import { FurnitureSpec } from '../types/furniture';
import {
  createWoodBoxGeometry,
  createPerimeterChamferBoxGeometry,
  resolveTaperConfig,
  generateFurnitureGeometry
} from '../engine/generator';
import {
  extractSpecFromParsed,
  generateFurnitureModel,
  refineFurnitureModel
} from '../agent/geminiAgent';

const baseTrestleTable = JSON.parse(JSON.stringify(tableSpecJson)) as FurnitureSpec;

function getHorizontalSpanAtY(geom: THREE.BufferGeometry, targetY: number, tolerance = 0.05): { width: number; depth: number } {
  const pos = geom.attributes.position;
  let minX = Infinity, maxX = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (Math.abs(y - targetY) <= tolerance) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  }
  return { width: maxX - minX, depth: maxZ - minZ };
}

test('1. Initial table generation defaults to crisp square box edges (no unrequested chamfer)', () => {
  // Simulate Gemini proactively returning shape: "chamfer" on a standard dining table prompt
  const simulatedGeminiOutput = {
    spec: {
      name: 'Standard White Oak Dining Table',
      units: 'in',
      parts: [
        { id: 'top', role: 'top', origin: [0, 0, 28.5], size: [36, 72, 1.25], shape: 'chamfer', chamfer: 0.5 },
        { id: 'leg_1', role: 'leg', origin: [2, 2, 0], size: [3, 3, 28.5], shape: 'box' }
      ]
    },
    species: 'white_oak'
  };

  const result = extractSpecFromParsed(
    simulatedGeminiOutput,
    '6-foot dining table in white oak',
    undefined,
    '6-foot dining table in white oak'
  );

  const top = result.spec.parts.find(p => p.id === 'top')!;
  assert.equal(top.shape, 'box', 'Unrequested chamfer should be stripped to "box" on initial generation');
  assert.equal(top.chamfer, undefined, 'Unrequested chamfer property should be undefined');
});

test('2. Tabletop perimeter chamfer geometry distinguishes top vs. bottom (undercut) vs. both', () => {
  const dx = 30, dy = 1.25, dz = 68;

  // A. Top chamfer: flat full-width bottom, beveled inset top
  const topChamferGeom = createPerimeterChamferBoxGeometry(dx, dy, dz, 0.5, undefined, 'top');
  const topChamferTopSpan = getHorizontalSpanAtY(topChamferGeom, dy / 2);
  const topChamferBotSpan = getHorizontalSpanAtY(topChamferGeom, -dy / 2);
  assert.ok(Math.abs(topChamferBotSpan.width - dx) < 0.01, 'Top chamfer must keep bottom surface full width');
  assert.ok(topChamferTopSpan.width < dx - 0.5, 'Top chamfer must inset the top surface perimeter');

  // B. Bottom / undercut chamfer: flat full-width top, beveled inset bottom
  const bottomChamferGeom = createPerimeterChamferBoxGeometry(dx, dy, dz, 0.5, undefined, 'bottom');
  const botChamferTopSpan = getHorizontalSpanAtY(bottomChamferGeom, dy / 2);
  const botChamferBotSpan = getHorizontalSpanAtY(bottomChamferGeom, -dy / 2);
  assert.ok(Math.abs(botChamferTopSpan.width - dx) < 0.01, 'Bottom undercut chamfer must keep top surface full width');
  assert.ok(botChamferBotSpan.width < dx - 1.0, 'Bottom undercut chamfer must inset the bottom surface perimeter');

  // C. Both top and bottom chamfer: both top and bottom inset relative to full width
  const bothChamferGeom = createPerimeterChamferBoxGeometry(dx, dy, dz, 0.5, undefined, 'both');
  const bothTopSpan = getHorizontalSpanAtY(bothChamferGeom, dy / 2);
  const bothBotSpan = getHorizontalSpanAtY(bothChamferGeom, -dy / 2);
  assert.ok(bothTopSpan.width < dx - 0.5, 'Both-edge chamfer must inset top surface');
  assert.ok(bothBotSpan.width < dx - 0.5, 'Both-edge chamfer must inset bottom surface');
});

test('3. Refinement prompts accurately add, move (top <-> bottom undercut), and eliminate tabletop chamfers', () => {
  const startSpec = JSON.parse(JSON.stringify(baseTrestleTable)) as FurnitureSpec;

  // Step 1: Add perimeter chamfer around the table
  const step1Gemini = extractSpecFromParsed(
    { spec: startSpec },
    'Dining Table',
    startSpec,
    'add a chamfer around the perimeter of the table'
  );
  assert.equal(step1Gemini.spec.parts.length, startSpec.parts.length, 'Must preserve all 11 trestle table parts');
  const top1 = step1Gemini.spec.parts.find(p => p.id === 'top')!;
  assert.equal(top1.shape, 'chamfer');
  assert.equal(top1.chamferEdge, 'top');

  // Step 2: Ask for the chamfer on the bottom of the tabletop (undercut bevel)
  const step2Gemini = extractSpecFromParsed(
    { spec: step1Gemini.spec },
    'Dining Table',
    step1Gemini.spec,
    'Put the chamfer on the bottom of the tabletop instead'
  );
  const top2 = step2Gemini.spec.parts.find(p => p.id === 'top')!;
  assert.equal(top2.shape, 'chamfer');
  assert.equal(top2.chamferEdge, 'bottom', 'Prompt asking for chamfer on bottom of tabletop must set chamferEdge="bottom"');

  // Step 3: Eliminate the chamfer
  const step3Gemini = extractSpecFromParsed(
    { spec: step2Gemini.spec },
    'Dining Table',
    step2Gemini.spec,
    'eliminate the chamfer'
  );
  const top3 = step3Gemini.spec.parts.find(p => p.id === 'top')!;
  assert.equal(top3.shape, 'box', 'Eliminating chamfer must restore shape="box"');
  assert.equal(top3.chamfer, undefined, 'Eliminating chamfer must delete chamfer property');
  assert.equal(top3.chamferEdge, undefined, 'Eliminating chamfer must delete chamferEdge property');
});

test('3b. Missing Gemini API key errors gracefully instead of falling back to a local heuristic engine', async () => {
  const startSpec = JSON.parse(JSON.stringify(baseTrestleTable)) as FurnitureSpec;
  await assert.rejects(
    () => generateFurnitureModel('Build a walnut bookshelf', 'walnut'),
    /API key is not configured/i
  );
  await assert.rejects(
    () => refineFurnitureModel('Make it wider', startSpec, 'white_oak'),
    /API key is not configured/i
  );
});

test('4. Bidirectional leg tapering & inch-to-ratio normalization lock down both taper directions', () => {
  // A. Guard against LLMs outputting foot width in inches (e.g. taper: 1.5 on a 2.5" leg)
  const cfgFromInches = resolveTaperConfig(1.5, 2.5);
  assert.equal(cfgFromInches.hasTaper, true);
  assert.ok(cfgFromInches.ratio < 1.0 && Math.abs(cfgFromInches.ratio - 0.6) < 0.01, '1.5" on a 2.5" leg must normalize to 0.60 ratio (< 1.0)');
  assert.equal(cfgFromInches.end, 'bottom', 'Default taperEnd must be "bottom" (narrower at floor)');

  // B. 3D Geometry check for standard downward taper (taperEnd: "bottom") vs reverse upward taper (taperEnd: "top")
  const legW = 2.5, legH = 28.5, legD = 3.0;
  const downTaperGeom = createWoodBoxGeometry(legW, legH, legD, 0.55, 'bottom');
  const downTopSpan = getHorizontalSpanAtY(downTaperGeom, legH / 2);
  const downBotSpan = getHorizontalSpanAtY(downTaperGeom, -legH / 2);
  assert.ok(downTopSpan.width > downBotSpan.width, 'Standard taper (taperEnd="bottom") must be wider at top and narrower at bottom');
  assert.ok(Math.abs(downTopSpan.width - legW) < 0.01);
  assert.ok(Math.abs(downBotSpan.width - legW * 0.55) < 0.01);

  const upTaperGeom = createWoodBoxGeometry(legW, legH, legD, 0.55, 'top');
  const upTopSpan = getHorizontalSpanAtY(upTaperGeom, legH / 2);
  const upBotSpan = getHorizontalSpanAtY(upTaperGeom, -legH / 2);
  assert.ok(upBotSpan.width > upTopSpan.width, 'Reverse taper (taperEnd="top") must be wider at bottom and narrower at top');
  assert.ok(Math.abs(upBotSpan.width - legW) < 0.01);
  assert.ok(Math.abs(upTopSpan.width - legW * 0.55) < 0.01);

  // C. Prompt workflow: Standard taper -> Flip/reverse to upward taper -> Flip back to downward taper -> Remove taper
  const startSpec = JSON.parse(JSON.stringify(baseTrestleTable)) as FurnitureSpec;

  // 1) "taper the legs" -> smaller at bottom
  const taperedDown = extractSpecFromParsed(
    { spec: startSpec },
    'Dining Table',
    startSpec,
    'taper the legs'
  ).spec;
  const legsDown = taperedDown.parts.filter(p => p.role === 'leg');
  assert.equal(legsDown.length, 4);
  legsDown.forEach(l => {
    assert.ok(l.taper! < 1.0, 'Leg taper ratio must be < 1.0');
    assert.equal(l.taperEnd, 'bottom', 'Default leg taper must put smaller end at bottom');
  });

  // 2) "taper the legs in the other direction" / "larger end towards the bottom" -> smaller at top
  const taperedUp = extractSpecFromParsed(
    { spec: taperedDown },
    'Dining Table',
    taperedDown,
    'taper the legs in the other direction'
  ).spec;
  taperedUp.parts.filter(p => p.role === 'leg').forEach(l => {
    assert.equal(l.taperEnd, 'top', 'Flipping taper direction must switch taperEnd to "top"');
  });

  // 3) "make the smaller end at the bottom" -> back to 'bottom'
  const correctedDown = extractSpecFromParsed(
    { spec: taperedUp },
    'Dining Table',
    taperedUp,
    'make the smaller end at the bottom'
  ).spec;
  correctedDown.parts.filter(p => p.role === 'leg').forEach(l => {
    assert.equal(l.taperEnd, 'bottom');
  });

  // 4) "remove the taper" -> untapered straight legs
  const untapered = extractSpecFromParsed(
    { spec: correctedDown },
    'Dining Table',
    correctedDown,
    'remove the taper'
  ).spec;
  untapered.parts.filter(p => p.role === 'leg').forEach(l => {
    assert.equal(l.taper, undefined, 'Removing taper must clear taper property');
    assert.equal(l.taperEnd, undefined, 'Removing taper must clear taperEnd property');
  });
});

test('5. Birdhouse smart joinery: negative hole subtraction, horizontal perch orientation, and flush gable roof walls', () => {
  // Build a birdhouse spec where front/back walls are flat boxes under a 45° pitched gable roof
  // and a standalone "entry_hole" cylinder was emitted by an LLM
  const birdhouseSpec: FurnitureSpec = {
    name: 'Craftsman Birdhouse',
    units: 'in',
    parts: [
      { id: 'floor', role: 'bottom', origin: [0, 0, 0], size: [8, 8, 0.75], shape: 'box' },
      { id: 'wall_left', role: 'side', origin: [0.5, 0.75, 0.75], size: [0.75, 6.5, 7.0], shape: 'box' },
      { id: 'wall_right', role: 'side', origin: [6.75, 0.75, 0.75], size: [0.75, 6.5, 7.0], shape: 'box' },
      // Flat front wall (sizeZ = 7.0) even though roof peaks higher at Z = 10.5
      { id: 'wall_front', role: 'front', origin: [1.25, 0.75, 0.75], size: [5.5, 0.75, 7.0], shape: 'box' },
      { id: 'wall_back', role: 'back', origin: [1.25, 6.5, 0.75], size: [5.5, 0.75, 7.0], shape: 'box' },
      // Standalone negative hole part that should be converted into a real through-hole in wall_front
      { id: 'entry_hole', role: 'hole', origin: [3.25, 0.5, 4.5], size: [1.5, 1.25, 1.5], shape: 'cylinder' },
      // Horizontal perch dowel pointing forward along Y
      { id: 'perch', role: 'perch', origin: [3.8125, -1.25, 3.8], size: [0.375, 2.0, 0.375], shape: 'cylinder' },
      // Dual 45-degree pitched roof panels meeting at ridge X = 4.0, Z = 10.5
      { id: 'roof_left', role: 'roof', origin: [-1.0, 0, 10.5], size: [5.0, 8.0, 0.75], rotate: { axis: 'y', deg: -45, pivot: [4.0, 4.0, 10.5] } },
      { id: 'roof_right', role: 'roof', origin: [4.0, 0, 10.5], size: [5.0, 8.0, 0.75], rotate: { axis: 'y', deg: 45, pivot: [4.0, 4.0, 10.5] } }
    ]
  };

  const { parts } = generateFurnitureGeometry(birdhouseSpec, 'white_oak');

  // 1) Standalone "entry_hole" part must be removed as a separate mesh
  assert.equal(parts.find(p => p.id === 'entry_hole'), undefined, 'Negative hole part must not render as a protruding solid mesh');

  // 2) Front wall must be automatically extended upwards to meet the pitched gable roof peak (> 9" tall instead of flat 7")
  const frontWallMesh = parts.find(p => p.id === 'wall_front')!;
  frontWallMesh.geometry.computeBoundingBox();
  const frontBBox = frontWallMesh.geometry.boundingBox!;
  const frontActualHeight = frontBBox.max.y - frontBBox.min.y;
  assert.ok(frontActualHeight > 8.5, `Front wall should extend up into the gable peak (got height ${frontActualHeight.toFixed(2)}")`);

  // 3) Perch dowel must be oriented horizontally along Three.js Z (Spec Y depth = 2.0"), not standing vertically along Y
  const perchMesh = parts.find(p => p.id === 'perch')!;
  perchMesh.geometry.computeBoundingBox();
  const perchBBox = perchMesh.geometry.boundingBox!;
  const perchSpanZ = perchBBox.max.z - perchBBox.min.z;
  const perchSpanY = perchBBox.max.y - perchBBox.min.y;
  assert.ok(Math.abs(perchSpanZ - 2.0) < 0.05 && perchSpanY < 0.5, 'Horizontal perch dowel must point forward along depth axis');
});
