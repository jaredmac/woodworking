import { 
  FurnitureSpec, 
  CutPart, 
  CutListReport, 
  PlywoodSheetGroup, 
  HardwoodLumberGroup, 
  WoodSpecies 
} from '../types/furniture';
import { getSpeciesDisplayName } from './materials';

function cleanPartName(id: string, role?: string): string {
  const name = id.toLowerCase();
  
  if (role === 'leg' || name.includes('leg')) return 'Leg';
  if (role === 'foot' || name.includes('foot')) return 'Foot';
  if (role === 'post' || name.includes('post')) return 'Post';
  if (role === 'toekick') return 'Toekick';
  if (role === 'seat') return 'Seat Panel';
  if (role === 'crest') return 'Crest Rail';
  if (role === 'splat') return 'Back Splat';
  if (role === 'divider') return 'Divider Panel';
  if (role === 'bottom') return 'Bottom Panel';
  if (role === 'back' || role === 'back_panel') return 'Back Panel';
  if (role === 'side_panel' || name.includes('side_panel')) return 'Side Panel';
  if (role === 'side' || name.includes('side')) {
    if (name.includes('base')) return 'Side Base';
    return 'Side';
  }
  if (role === 'drawer_front' || name.includes('drawer_front')) return 'Drawer Front';
  if (role === 'shelf_front') return 'Shelf Front Trim';
  if (role === 'faceframe' || name.startsWith('ff_')) {
    if (name.includes('stile')) return 'Face Frame Stile';
    if (name.includes('rail')) return 'Face Frame Rail';
    return 'Face Frame';
  }
  if (role === 'top_frame') return 'Top Frame Rail';
  if (role === 'top_panel') return 'Top Panel';
  if (role === 'top') return 'Top';
  if (role === 'shelf') return 'Shelf';
  if (role === 'rail') {
    if (name.includes('top')) return 'Top Rail';
    if (name.includes('bottom')) return 'Bottom Rail';
    if (name.includes('cross')) return 'Cross Rail';
    return 'Rail';
  }
  if (role === 'stile') return 'Stile';
  if (role === 'stretcher') {
    if (name.includes('upper')) return 'Upper Stretcher';
    if (name.includes('lower')) return 'Lower Stretcher';
    return 'Stretcher';
  }
  if (role === 'key_fixed') return 'Fixed Key Hook';
  if (role === 'key_hinged') return 'Folding Key Hook';

  return id
    .replace(/_[0-9]+$/, '')
    .replace(/_([0-9]+)$/, '')
    .replace(/(^|_)left($|_)/g, '$1$2')
    .replace(/(^|_)right($|_)/g, '$1$2')
    .replace(/(^|_)front($|_)/g, '$1$2')
    .replace(/(^|_)rear($|_)/g, '$1$2')
    .replace(/(^|_)back($|_)/g, '$1$2')
    .replace(/_+/g, ' ')
    .trim()
    .replace(/\b\w/g, c => c.toUpperCase());
}

/** Computes a grouped hardwood and plywood {@link CutListReport} from a furniture spec. */
export function generateCutList(
  spec: FurnitureSpec,
  species: WoodSpecies = 'white_oak'
): CutListReport {
  const partMap = new Map<string, CutPart>();
  const defaultSpeciesName = getSpeciesDisplayName(species);

  spec.parts.forEach(part => {
    // Exclude hardware / glazing (acrylic, brass) from wood / sheet goods
    if (part.role === 'glazing' || part.material === 'acrylic' || part.material === 'brass') {
      return;
    }

    const [sx, sy, sz] = part.size;
    const sortedDims = [sx, sy, sz].sort((a, b) => a - b);
    const thickness = parseFloat(sortedDims[0].toFixed(3));
    const width = parseFloat(sortedDims[1].toFixed(3));
    const length = parseFloat(sortedDims[2].toFixed(3));

    // WOODWORKING RULE:
    // Pieces wider than 10" are classified as Plywood (sheet goods).
    // Pieces <= 10" wide are classified as Solid Hardwood.
    const isExplicitPlywood = (part.material && part.material.toLowerCase().includes('plywood')) ||
                              (part.role && part.role.toLowerCase().includes('plywood'));
    const isPlywood = width > 10.0 || Boolean(isExplicitPlywood);

    const bfSingle = (thickness * width * length) / 144;
    const areaSingleSqFt = (width * length) / 144;

    const cleanName = cleanPartName(part.id, part.role);

    let materialName = part.material;
    if (!materialName) {
      materialName = isPlywood 
        ? `${defaultSpeciesName} Veneer Plywood` 
        : `Solid ${defaultSpeciesName}`;
    }

    const key = `${cleanName}_${thickness}_${width}_${length}_${materialName}_${isPlywood ? 'ply' : 'hard'}`;

    if (partMap.has(key)) {
      const existing = partMap.get(key)!;
      existing.quantity += 1;
      existing.boardFeet = parseFloat((existing.boardFeet + bfSingle).toFixed(2));
      existing.areaSqFt = parseFloat((existing.areaSqFt + areaSingleSqFt).toFixed(2));
    } else {
      partMap.set(key, {
        id: part.id,
        name: cleanName,
        role: part.role,
        subassembly: part.role,
        quantity: 1,
        thickness,
        width,
        length,
        material: materialName,
        boardFeet: parseFloat(bfSingle.toFixed(2)),
        isPlywood,
        areaSqFt: parseFloat(areaSingleSqFt.toFixed(2))
      });
    }
  });

  const allParts = Array.from(partMap.values());
  const hardwoodParts = allParts.filter(p => !p.isPlywood);
  const plywoodParts = allParts.filter(p => p.isPlywood);

  const totalPartsCount = allParts.reduce((acc, p) => acc + p.quantity, 0);
  const hardwoodPartsCount = hardwoodParts.reduce((acc, p) => acc + p.quantity, 0);
  const plywoodPartsCount = plywoodParts.reduce((acc, p) => acc + p.quantity, 0);

  // Solid Hardwood Metrics
  const totalBoardFeet = parseFloat(hardwoodParts.reduce((acc, p) => acc + p.boardFeet, 0).toFixed(2));
  const estimatedBoardFeetWithWaste = parseFloat((totalBoardFeet * 1.20).toFixed(2)); // +20% rough lumber waste

  // Group Solid Hardwood Lumber
  const hardwoodGroupMap = new Map<string, HardwoodLumberGroup>();
  hardwoodParts.forEach(p => {
    let nominal = '4/4 (1" Rough / 3/4" Net)';
    if (p.thickness > 1.85) {
      nominal = '10/4 - 12/4 (Thick Turning Stock)';
    } else if (p.thickness > 1.35) {
      nominal = '8/4 (2" Rough / 1-3/4" Net)';
    } else if (p.thickness > 1.1) {
      nominal = '6/4 (1-1/2" Rough / 1-1/4" Net)';
    } else if (p.thickness > 0.8) {
      nominal = '5/4 (1-1/4" Rough / 1" Net)';
    }

    const key = `${nominal}_${p.material}`;
    if (!hardwoodGroupMap.has(key)) {
      hardwoodGroupMap.set(key, {
        nominal,
        material: p.material,
        parts: [],
        netBF: 0,
        recommendedBF: 0
      });
    }
    const group = hardwoodGroupMap.get(key)!;
    group.parts.push(`${p.name} (×${p.quantity})`);
    group.netBF += p.boardFeet;
  });

  const hardwoodGroups = Array.from(hardwoodGroupMap.values()).map(g => {
    const netBF = parseFloat(g.netBF.toFixed(2));
    const recommendedBF = parseFloat((netBF * 1.20).toFixed(2));
    return { ...g, netBF, recommendedBF };
  });

  // Plywood Sheet Goods Metrics (Standard 4' x 8' sheet = 32 sq ft)
  const totalPlywoodAreaSqFt = parseFloat(plywoodParts.reduce((acc, p) => acc + p.areaSqFt, 0).toFixed(2));

  // Group Plywood by Thickness and Material
  const plywoodGroupMap = new Map<string, PlywoodSheetGroup>();
  plywoodParts.forEach(p => {
    const key = `${p.thickness}_${p.material}`;
    if (!plywoodGroupMap.has(key)) {
      plywoodGroupMap.set(key, {
        thickness: p.thickness,
        material: p.material,
        parts: [],
        totalPartsCount: 0,
        netAreaSqFt: 0,
        sheetsNeeded: 0
      });
    }
    const group = plywoodGroupMap.get(key)!;
    group.parts.push(`${p.name} (×${p.quantity})`);
    group.totalPartsCount += p.quantity;
    group.netAreaSqFt += p.areaSqFt;
  });

  const plywoodGroups = Array.from(plywoodGroupMap.values()).map(g => {
    const netAreaSqFt = parseFloat(g.netAreaSqFt.toFixed(2));
    // Standard 4' x 8' sheet is 32 sq ft (48" x 96"). Include 15% allowance for kerf and breakdown yield
    const sheetsNeeded = Math.max(1, Math.ceil((netAreaSqFt * 1.15) / 32.0));
    return { ...g, netAreaSqFt, sheetsNeeded };
  });

  const totalPlywoodSheets = plywoodGroups.reduce((acc, g) => acc + g.sheetsNeeded, 0);

  return {
    parts: allParts,
    hardwoodParts,
    plywoodParts,
    totalPartsCount,
    hardwoodPartsCount,
    plywoodPartsCount,
    totalBoardFeet,
    estimatedBoardFeetWithWaste,
    totalPlywoodAreaSqFt,
    totalPlywoodSheets,
    hardwoodGroups,
    plywoodGroups,
    units: spec.units || 'in'
  };
}

/** Formats an inch measurement as a carpenter-friendly fraction to the nearest 1/16". */
export function formatDim(val: number): string {
  const rounded = Math.round(val);
  if (Math.abs(val - rounded) < 0.005) {
    return String(rounded);
  }
  const whole = Math.floor(val);
  const frac = val - whole;
  const fractions: [number, string][] = [
    [1 / 16, '1/16'],
    [1 / 8, '1/8'],
    [3 / 16, '3/16'],
    [1 / 4, '1/4'],
    [5 / 16, '5/16'],
    [3 / 8, '3/8'],
    [7 / 16, '7/16'],
    [1 / 2, '1/2'],
    [9 / 16, '9/16'],
    [5 / 8, '5/8'],
    [11 / 16, '11/16'],
    [3 / 4, '3/4'],
    [13 / 16, '13/16'],
    [7 / 8, '7/8'],
    [15 / 16, '15/16']
  ];
  for (const [fVal, fStr] of fractions) {
    if (Math.abs(frac - fVal) < 0.015) {
      return whole > 0 ? `${whole}-${fStr}` : fStr;
    }
  }
  return String(parseFloat(val.toFixed(2)));
}

/** Serializes a {@link CutListReport} into a downloadable CSV string. */
export function exportCutListToCSV(report: CutListReport, modelName: string): string {
  const headers = ['Type', 'Part Name', 'Quantity', `Thickness x Width (${report.units})`, `Length (${report.units})`, 'Material', 'Board Feet (BF)', 'Area (sq ft)'];
  
  const rows: (string | number)[][] = [];

  // Solid Hardwood
  report.hardwoodParts.forEach(p => {
    rows.push([
      '"Solid Hardwood"',
      `"${p.name}"`,
      p.quantity,
      `"${formatDim(p.thickness)}\"x${formatDim(p.width)}\""`,
      `"${formatDim(p.length)}\""`,
      `"${p.material}"`,
      p.boardFeet,
      '-'
    ]);
  });

  // Plywood Sheet Goods
  report.plywoodParts.forEach(p => {
    rows.push([
      '"Plywood Sheet"',
      `"${p.name}"`,
      p.quantity,
      `"${formatDim(p.thickness)}\"x${formatDim(p.width)}\""`,
      `"${formatDim(p.length)}\""`,
      `"${p.material}"`,
      '-',
      p.areaSqFt
    ]);
  });

  rows.push([]);
  rows.push(['"SUMMARY"']);
  rows.push(['"Total Parts"', '', '', report.totalPartsCount]);
  rows.push(['"Solid Hardwood Parts (<=10" Width)"', '', '', report.hardwoodPartsCount]);
  rows.push(['"Hardwood Net Board Feet"', '', '', '', '', '', '', '', report.totalBoardFeet]);
  rows.push(['"Hardwood Rough Purchase (+20% Waste)"', '', '', '', '', '', '', '', report.estimatedBoardFeetWithWaste]);
  rows.push(['"Plywood Parts (>10" Width)"', '', '', report.plywoodPartsCount]);
  rows.push(['"Plywood Net Area (sq ft)"', '', '', '', '', '', '', '', '', report.totalPlywoodAreaSqFt]);
  rows.push(['"Standard 4x8 Plywood Sheets Needed"', '', '', '', '', '', '', '', '', `${report.totalPlywoodSheets} sheets`]);

  return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
}

/**
 * Generates a comprehensive, formatted Woodworking Cut List & Shopping List in Markdown,
 * adhering to fine woodworking rules:
 * - Pieces > 10" wide are classified as Plywood and broken down from standard 4' x 8' sheets.
 * - Pieces <= 10" wide are classified as Solid Hardwood measured in Board Feet (BF).
 */
export function exportCutListToMarkdown(
  spec: FurnitureSpec,
  species: WoodSpecies = 'white_oak'
): string {
  const report = generateCutList(spec, species);
  const u = report.units === 'in' ? '"' : ` ${report.units}`;
  const primarySpecies = getSpeciesDisplayName(species);
  const dateStr = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });

  // 1. Solid Hardwood Cutlist Table
  let hardwoodTable = '';
  if (report.hardwoodParts.length > 0) {
    const rows = report.hardwoodParts.map(p => {
      const dimStr = `${formatDim(p.thickness)}"x${formatDim(p.width)}"`;
      const lenStr = `${formatDim(p.length)}${u}`;
      return `| ${p.name.padEnd(24)} | ${String(p.quantity).padStart(3)} | ${dimStr.padStart(17)} | ${lenStr.padStart(9)} | ${p.material.padEnd(24)} | ${String(p.boardFeet.toFixed(2) + ' BF').padStart(9)} |`;
    }).join('\n');

    hardwoodTable = `### 1. Solid Hardwood Cut List (Components ≤ 10" Width)

| Part Name                | Qty | Thickness × Width | Length    | Material                 | Board Feet |
|:-------------------------|:---:|:------------------|:----------|:-------------------------|:-----------|
${rows}
| **HARDWOOD TOTALS**       | **${report.hardwoodPartsCount}** |                   |           | **Net Board Footage**    | **${report.totalBoardFeet} BF** |
`;
  } else {
    hardwoodTable = `### 1. Solid Hardwood Cut List (Components ≤ 10" Width)
*No solid hardwood parts in this specification.*
`;
  }

  // 2. Plywood Cutlist Table
  let plywoodTable = '';
  if (report.plywoodParts.length > 0) {
    const rows = report.plywoodParts.map(p => {
      const dimStr = `${formatDim(p.thickness)}"x${formatDim(p.width)}"`;
      const lenStr = `${formatDim(p.length)}${u}`;
      return `| ${p.name.padEnd(24)} | ${String(p.quantity).padStart(3)} | ${dimStr.padStart(17)} | ${lenStr.padStart(9)} | ${p.material.padEnd(26)} | ${String(p.areaSqFt.toFixed(2) + ' sq ft').padStart(11)} |`;
    }).join('\n');

    plywoodTable = `### 2. Plywood & Sheet Goods Cut List (Components > 10" Width)

> **Woodworking Standard:** Wide panels (> 10") are specified as plywood / sheet goods to prevent seasonal wood movement, cupping, and splitting.

| Part Name                | Qty | Thickness × Width | Length    | Material / Veneer          | Net Area   |
|:-------------------------|:---:|:------------------|:----------|:---------------------------|:-----------|
${rows}
| **PLYWOOD TOTALS**        | **${report.plywoodPartsCount}** |                   |           | **Total Net Area**         | **${report.totalPlywoodAreaSqFt} sq ft** |
`;
  } else {
    plywoodTable = `### 2. Plywood & Sheet Goods Cut List (Components > 10" Width)
*No sheet goods or components > 10" wide required for this piece.*
`;
  }

  // 3. Shopping List Tables
  const hardwoodShoppingRows = report.hardwoodGroups.map(g => {
    return `| **${g.nominal}** | ${g.material} | ${g.netBF.toFixed(1)} BF | **${g.recommendedBF.toFixed(1)} BF** | ${g.parts.slice(0, 3).join(', ')}${g.parts.length > 3 ? '...' : ''} |`;
  }).join('\n');

  const plywoodShoppingRows = report.plywoodGroups.map(g => {
    return `| **${g.thickness}${u} Sheet Goods** | ${g.material} | ${g.netAreaSqFt.toFixed(1)} sq ft | **${g.sheetsNeeded} Sheet${g.sheetsNeeded > 1 ? 's' : ''} (4' × 8')** | ${g.parts.slice(0, 3).join(', ')}${g.parts.length > 3 ? '...' : ''} |`;
  }).join('\n');

  return `# Woodworking Cut List & Shopping List
## Project: ${spec.name}

- **Date Generated:** ${dateStr}
- **Primary Wood Selection:** ${primarySpecies}
- **Measurement Units:** ${spec.units}
- **Total Unique Component Groups:** ${report.parts.length}
- **Total Component Count:** ${report.totalPartsCount} (${report.hardwoodPartsCount} Hardwood, ${report.plywoodPartsCount} Plywood)

---

## 📋 Component Cut Lists

${hardwoodTable}

---

${plywoodTable}

---

## 🛒 Lumber Yard Shopping List (Buy List)

### A. Solid Hardwood Lumber (Milled from Rough Stock)
Calculated with a standard **20% waste allowance** for knot avoidance, grain orientation, and jointer/planer surfacing:

| Stock / Thickness     | Material / Species       | Net Volume | Recommended Purchase (+20%) | Used For |
|:----------------------|:-------------------------|:-----------|:-----------------------------|:---------|
${hardwoodShoppingRows || '| *None* | - | - | - | - |'}

**Hardwood Purchase Total:** ~**${report.estimatedBoardFeetWithWaste} BF** rough lumber (${report.totalBoardFeet} BF net).

### B. Plywood Sheet Goods (Standard 4' × 8' Sheets)
Calculated from standard **$4' \\times 8'$ sheets (32 sq ft per sheet)** with a **15% cutting & kerf yield allowance**:

| Sheet Thickness       | Material / Veneer        | Net Area   | Standard 4' × 8' Sheets to Buy | Used For |
|:----------------------|:-------------------------|:-----------|:-------------------------------|:---------|
${plywoodShoppingRows || '| *None* | - | - | - | - |'}

**Plywood Purchase Total:** **${report.totalPlywoodSheets} Sheet${report.totalPlywoodSheets !== 1 ? 's' : ''} (4' × 8')** (${report.totalPlywoodAreaSqFt} sq ft net area).

---

## 🛠️ Woodworking Rules & Build Notes

1. **Hardwood vs. Plywood Dimension Rule:** Components wider than 10" are classified as plywood sheet goods to guarantee dimensional stability across seasons. Solid hardwood boards over 10" are susceptible to cupping, seasonal shrinkage, and splitting unless edge-glued into multi-board panels.
2. **Grain Orientation:** Wood grain runs lengthwise along the primary dimension of each component. When breaking down 4' × 8' plywood sheets, ensure face veneer grain aligns with the length of shelves, sides, and tabletops.
3. **Plywood Finish:** Plywood face veneer is naturally slightly lighter and smoother than solid wood. Edge-band exposed plywood edges with matching hardwood edge-banding before finishing.
4. **Rough Lumber Milling:** Solid hardwood parts should be cross-cut 1" to 2" long from rough lumber, faced on the jointer, planed to thickness, and allowed to rest before final ripping and trimming.
`;
}
