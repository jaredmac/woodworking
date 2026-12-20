import { 
  FurnitureSpec, 
  CutPart, 
  CutListReport, 
  PlywoodSheetGroup, 
  HardwoodLumberGroup, 
  WoodSpecies 
} from '../types/furniture';
import { getSpeciesDisplayName } from './materials';
import { getWoodSpecies } from '../types/woodSpecies';

function cleanPartName(id: string, role?: string): string {
  const name = id.toLowerCase();
  
  if (role === 'leg' || name.includes('leg')) return 'Leg';
  if (role === 'foot' || name.includes('foot')) return 'Foot';
  if (role === 'post' || name.includes('post')) return 'Post';
  if (role === 'toekick') return 'Toekick';
  if (role === 'seat') return 'Seat Panel';
  if (role === 'crest') return 'Crest Rail';
  if (role === 'splat') return 'Back Splat';
  if (role === 'drawer_front' || name.includes('drawer_front')) return 'Drawer Front';
  if (role === 'drawer_side' || name.includes('drawer_side')) return 'Drawer Side';
  if (role === 'drawer_back' || name.includes('drawer_back')) return 'Drawer Back';
  if (role === 'drawer_bottom' || name.includes('drawer_bottom')) return 'Drawer Bottom';
  if (role === 'pull' || name.includes('pull')) return 'Pull';
  if (role === 'divider') return 'Divider Panel';
  if (role === 'bottom') return 'Bottom Panel';
  if (role === 'back' || role === 'back_panel') return 'Back Panel';
  if (role === 'side_panel' || name.includes('side_panel')) return 'Side Panel';
  if (role === 'side' || name.includes('side')) {
    if (name.includes('base')) return 'Side Base';
    return 'Side';
  }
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

const QUALIFIER_ORDER = [
  'Subfront', 'Front', 'Back', 'Rear', 'Left', 'Right',
  'Upper', 'Lower', 'Inner', 'Outer', 'Middle', 'Center'
];

function extractPositionQualifier(name: string): string | null {
  const abbrMap: Record<string, string> = {
    FL: 'Front Left',
    FR: 'Front Right',
    BL: 'Back Left',
    BR: 'Back Right',
    RL: 'Rear Left',
    RR: 'Rear Right',
  };
  const tokens: string[] = [];
  const regex = /\b(FL|FR|BL|BR|RL|RR|Sub-?Front|Front|Back|Rear|Left|Right|Upper|Lower|Inner|Outer|Middle|Center)\b/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(name)) !== null) {
    const raw = match[1];
    const upper = raw.toUpperCase();
    if (abbrMap[upper]) {
      tokens.push(abbrMap[upper]);
    } else if (/^sub-?front$/i.test(raw)) {
      tokens.push('Subfront');
    } else {
      tokens.push(raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase());
    }
  }
  return tokens.length > 0 ? tokens.join(' ') : null;
}

function formatConsolidatedName(
  canonicalBase: string,
  speciesSuffix: string,
  rawBaseNames: Set<string>
): string {
  const qualifiers = Array.from(
    new Set(
      Array.from(rawBaseNames)
        .map(extractPositionQualifier)
        .filter((q): q is string => Boolean(q))
    )
  ).sort((a, b) => {
    const ia = QUALIFIER_ORDER.indexOf(a.split(' ')[0]);
    const ib = QUALIFIER_ORDER.indexOf(b.split(' ')[0]);
    if (ia !== -1 && ib !== -1 && ia !== ib) return ia - ib;
    return a.localeCompare(b);
  });

  if (qualifiers.length === 1) {
    // All consolidated parts shared the same positional word (e.g. "Drawer 1 Front".."Drawer 3 Front");
    // strip only part numbers so we preserve "Drawer Front" / "Drawer Box Back".
    const firstRaw = Array.from(rawBaseNames)[0];
    const withoutNumbers = firstRaw.replace(/(?:^|\s)#?\d+\b/g, ' ').replace(/\s+/g, ' ').trim();
    return `${withoutNumbers || canonicalBase}${speciesSuffix}`;
  }

  if (qualifiers.length >= 2 && qualifiers.length <= 3) {
    return `${canonicalBase} (${qualifiers.join(', ')})${speciesSuffix}`;
  }
  return `${canonicalBase}${speciesSuffix}`;
}

/**
 * Strips positional/numbering qualifiers (Left/Right, FL/FR/BL/BR, Subfront/Front/Back/Rear,
 * and part numbers like 1, 2, #3) so identical mirror/repeated parts consolidate cleanly in the cut list.
 */
function canonicalizeCutlistName(name: string): string {
  const cleaned = name
    .replace(/\b(FL|FR|BL|BR|RL|RR)\b/gi, '')
    .replace(/\b(Left|Right|Inner|Outer|Upper|Lower|Middle|Center)\b/gi, '')
    .replace(/\b(Sub-?Front|Front|Back|Rear)\b/gi, '')
    .replace(/(?:^|\s)#?\d+\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || name.trim();
}

/** Computes a grouped hardwood and plywood {@link CutListReport} from a furniture spec. */
export function generateCutList(
  spec: FurnitureSpec,
  species: WoodSpecies = 'white_oak'
): CutListReport {
  const partMap = new Map<
    string,
    CutPart & {
      _rawNames: Set<string>;
      _rawBaseNames: Set<string>;
      _canonicalBase: string;
      _speciesSuffix: string;
    }
  >();
  const defaultSpeciesName = getSpeciesDisplayName(species);

  spec.parts.forEach(part => {
    // Exclude hardware / glazing (glass, acrylic, brass) from wood / sheet goods
    if (
      part.kind === 'hardware' ||
      part.role === 'glazing' ||
      /\b(glass|acrylic|plexiglass|glazing)\b/i.test(part.material || '') ||
      part.material === 'brass'
    ) {
      return;
    }

    const [sx, sy, sz] = part.size;
    const sortedDims = [sx, sy, sz].sort((a, b) => a - b);
    const thickness = parseFloat(sortedDims[0].toFixed(3));
    const width = parseFloat(sortedDims[1].toFixed(3));
    const length = parseFloat(sortedDims[2].toFixed(3));

    // Follow the model's material classification: sheet/plywood only when explicitly marked in the spec and <= 3/4" thick
    const isExplicitPlywood = part.kind === 'sheet' ||
                              (part.material && part.material.toLowerCase().includes('plywood')) ||
                              (part.role && part.role.toLowerCase().includes('plywood'));
    const isPlywood = Boolean(isExplicitPlywood) && thickness <= 0.7501;

    const bfSingle = (thickness * width * length) / 144;
    const areaSingleSqFt = (width * length) / 144;

    const rawBaseName = part.name ? part.name.trim() : cleanPartName(part.id, part.role);
    const normalizedName = (part.shape === 'gable'
      ? rawBaseName
      : rawBaseName
          .replace(/\bSolid\s+Gable\s+Panels?\b/gi, 'Side Panel')
          .replace(/\bGable\s+End\s+Panels?\b/gi, 'Side Panel')
          .replace(/\bGable\s+(?=Panels?\b)/gi, '')
          .replace(/\bGable\b/gi, 'Side')
    )
      .replace(/\bCorner\s+Gussets?\b/gi, 'Corner Brace')
      .replace(/\bGussets?\b/gi, 'Corner Brace')
      .replace(/\s+/g, ' ')
      .trim();
    const baseName = normalizedName;
    const hasCustomSpecies = Boolean(part.species && part.species !== species);
    const speciesSuffix = hasCustomSpecies ? ` (${getWoodSpecies(part.species!).getShortName()})` : '';
    const cleanName = `${baseName}${speciesSuffix}`;
    const canonicalBase = canonicalizeCutlistName(baseName);
    const canonicalName = `${canonicalBase}${speciesSuffix}`;

    const isGenericMaterial = !part.material ||
      /^\s*(\d+(?:\.\d+)?(?:\/\d+)?["']?\s*)?(solid\s+)?(hardwood|softwood|wood|lumber|plywood|sheet(\s*goods)?)\s*$/i.test(part.material);
    let materialName = isGenericMaterial ? '' : part.material!;
    if (!materialName) {
      const partSpecies = part.species || species;
      const speciesDef = getWoodSpecies(partSpecies);
      const partSpeciesLabel = speciesDef.getShortName();
      if (speciesDef.isPainted) {
        materialName = isPlywood
          ? `Painted Plywood (${partSpeciesLabel})`
          : `Painted Hardwood (${partSpeciesLabel})`;
      } else {
        materialName = isPlywood 
          ? `${partSpeciesLabel} Veneer Plywood` 
          : `Solid ${partSpeciesLabel}`;
      }
    }

    const key = `${canonicalName}_${thickness}_${width}_${length}_${materialName}_${isPlywood ? 'ply' : 'hard'}`;

    if (partMap.has(key)) {
      const existing = partMap.get(key)!;
      existing.quantity += 1;
      existing.boardFeet = parseFloat((existing.boardFeet + bfSingle).toFixed(2));
      existing.areaSqFt = parseFloat((existing.areaSqFt + areaSingleSqFt).toFixed(2));
      existing._rawNames.add(cleanName);
      existing._rawBaseNames.add(baseName);
      if (existing._rawNames.size > 1) {
        existing.name = formatConsolidatedName(
          existing._canonicalBase,
          existing._speciesSuffix,
          existing._rawBaseNames
        );
      }
    } else {
      const isGlueUp = !isPlywood && width > 10.0;
      partMap.set(key, {
        id: part.id,
        name: cleanName,
        role: part.role || 'wood',
        subassembly: part.subassembly || part.role || 'General',
        quantity: 1,
        thickness,
        width,
        length,
        material: materialName,
        boardFeet: parseFloat(bfSingle.toFixed(2)),
        isPlywood,
        isGlueUp,
        glueUpBoards: isGlueUp ? Math.ceil(width / 8) : undefined,
        areaSqFt: parseFloat(areaSingleSqFt.toFixed(2)),
        _rawNames: new Set([cleanName]),
        _rawBaseNames: new Set([baseName]),
        _canonicalBase: canonicalBase,
        _speciesSuffix: speciesSuffix,
      });
    }
  });

  const allParts: CutPart[] = Array.from(partMap.values()).map(
    ({ _rawNames, _rawBaseNames, _canonicalBase, _speciesSuffix, ...item }) => item
  );
  const hardwoodParts = allParts.filter(p => !p.isPlywood);
  const plywoodParts = allParts.filter(p => p.isPlywood);

  const totalPartsCount = allParts.reduce((acc, p) => acc + p.quantity, 0);
  const hardwoodPartsCount = hardwoodParts.reduce((acc, p) => acc + p.quantity, 0);
  const plywoodPartsCount = plywoodParts.reduce((acc, p) => acc + p.quantity, 0);

  // Solid Hardwood Metrics
  const totalBoardFeet = parseFloat(hardwoodParts.reduce((acc, p) => acc + p.boardFeet, 0).toFixed(2));
  const estimatedBoardFeetWithWaste = parseFloat((totalBoardFeet * 1.20).toFixed(2)); // +20% rough lumber waste

  // Group Solid Hardwood Lumber by final thickness and material
  const hardwoodGroupMap = new Map<string, HardwoodLumberGroup>();
  hardwoodParts.forEach(p => {
    const nominal = `${formatDim(p.thickness)}"`;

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
  rows.push(['"Solid Hardwood Parts"', '', '', report.hardwoodPartsCount]);
  rows.push(['"Hardwood Net Board Feet"', '', '', '', '', '', '', '', report.totalBoardFeet]);
  rows.push(['"Hardwood Rough Purchase (+20% Waste)"', '', '', '', '', '', '', '', report.estimatedBoardFeetWithWaste]);
  rows.push(['"Plywood Sheet Parts"', '', '', report.plywoodPartsCount]);
  rows.push(['"Plywood Net Area (sq ft)"', '', '', '', '', '', '', '', '', report.totalPlywoodAreaSqFt]);
  rows.push(['"Standard 4x8 Plywood Sheets Needed"', '', '', '', '', '', '', '', '', `${report.totalPlywoodSheets} sheets`]);

  return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
}

const CATEGORY_ORDER = ['Top', 'Base and Frame', 'Pedestal', 'Doors', 'Drawers', 'Shelves', 'General'];

/**
 * Classifies a cut part into a logical furniture category for grouped display.
 */
export function getCutlistCategory(part: Pick<CutPart, 'name' | 'subassembly' | 'role'>): string {
  const sub = (part.subassembly || '').toLowerCase();
  const role = (part.role || '').toLowerCase();
  const name = (part.name || '').toLowerCase();
  const text = `${sub} ${role} ${name}`;

  if (role.startsWith('drawer') || /\bdrawer\b/.test(name)) return 'Drawers';
  if (/\bpedestal\b/.test(name)) return 'Pedestal';
  if (/\bdrawer\b/.test(text)) return 'Drawers';
  if (/\bpedestal\b/.test(text)) return 'Pedestal';
  if (role === 'door' || /\bdoor\b/.test(text)) return 'Doors';
  if (role === 'top' || role === 'top_panel' || role === 'top_frame' || /\b(tabletop|desktop|top panel|top)\b/.test(text)) return 'Top';
  if (role === 'shelf' || role === 'shelf_front' || /\bshel(f|ves)\b/.test(text)) return 'Shelves';
  if (
    ['leg', 'foot', 'post', 'apron', 'stretcher', 'rail', 'stile', 'faceframe', 'divider', 'side', 'side_panel', 'end_panel', 'back', 'back_panel', 'bottom', 'toekick', 'cleat', 'support', 'brace', 'gusset'].includes(role) ||
    /\b(leg|apron|stretcher|base|trestle|frame|rail|stile|divider|side|end panel|gable|back|bottom|cleat|support|brace|gusset|toekick)\b/.test(text)
  ) {
    return 'Base and Frame';
  }

  const rawSub = (part.subassembly || '').trim();
  if (rawSub && !['general', 'main', 'default'].includes(rawSub.toLowerCase())) {
    return rawSub
      .replace(/[_-]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }

  return 'General';
}

/**
 * Groups cut parts by logical category when a section spans multiple categories.
 * If all parts belong to a single category, returns a single group with an empty category label.
 */
export function groupCutPartsByCategory(parts: CutPart[]): { category: string; parts: CutPart[] }[] {
  if (parts.length === 0) return [];
  const map = new Map<string, CutPart[]>();
  for (const part of parts) {
    const cat = getCutlistCategory(part);
    const list = map.get(cat);
    if (list) list.push(part);
    else map.set(cat, [part]);
  }
  if (map.size <= 1) {
    return [{ category: '', parts }];
  }
  const ordered = Array.from(map.entries()).sort(([a], [b]) => {
    const ia = CATEGORY_ORDER.indexOf(a);
    const ib = CATEGORY_ORDER.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return ia === CATEGORY_ORDER.length - 1 ? 1 : -1;
    if (ib !== -1) return ib === CATEGORY_ORDER.length - 1 ? -1 : 1;
    return a.localeCompare(b);
  });
  return ordered.map(([category, groupParts]) => ({ category, parts: groupParts }));
}

/**
 * Generates a formatted Woodworking Cut List and Shopping List in Markdown,
 * respecting each part's model classification (sheet/plywood vs. solid hardwood).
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

  const hasBothMaterials = report.hardwoodParts.length > 0 && report.plywoodParts.length > 0;
  const formatMdPartRows = (parts: CutPart[]) => {
    const groups = groupCutPartsByCategory(parts);
    return groups.map(group => {
      const headerRow = group.category ? `| **${group.category}** | | | |\n` : '';
      const itemRows = group.parts.map(p => {
        const typeLabel = p.isPlywood ? 'Plywood' : 'Hardwood';
        const glueNote = p.isGlueUp && p.glueUpBoards ? `, glued-up ~${p.glueUpBoards} boards` : '';
        const nameWithType = hasBothMaterials ? `${p.name} (${typeLabel}${glueNote})` : (p.isGlueUp && p.glueUpBoards ? `${p.name} (glued-up ~${p.glueUpBoards} boards)` : p.name);
        const dimStr = `${formatDim(p.thickness)}"x${formatDim(p.width)}"`;
        const lenStr = `${formatDim(p.length)}${u}`;
        return `| ${nameWithType.padEnd(36)} | ${String(p.quantity).padStart(3)} | ${dimStr.padStart(17)} | ${lenStr.padStart(9)} |`;
      }).join('\n');
      return `${headerRow}${itemRows}`;
    }).join('\n');
  };

  let cutListTable = '';
  if (report.parts.length > 0) {
    const rows = formatMdPartRows(report.parts);

    cutListTable = `| Part Name                            | Qty | Thickness × Width | Length    |
|:-------------------------------------|:---:|:------------------|:----------|
${rows}
`;
  } else {
    cutListTable = `*No parts in this specification.*
`;
  }

  // 3. Consolidated Shopping List Table
  const shoppingRows = [
    ...report.hardwoodGroups.map(g =>
      `| **${g.nominal}** | ${g.material} | **${g.recommendedBF.toFixed(1)} BF** | ${g.parts.slice(0, 3).join(', ')}${g.parts.length > 3 ? '...' : ''} |`
    ),
    ...report.plywoodGroups.map(g =>
      `| **${formatDim(g.thickness)}${u}** | ${g.material} | **${g.sheetsNeeded} Sheet${g.sheetsNeeded > 1 ? 's' : ''}** | ${g.parts.slice(0, 3).join(', ')}${g.parts.length > 3 ? '...' : ''} |`
    ),
  ].join('\n');

  return `# Woodworking Cut List and Shopping List
## Project: ${spec.name}

- **Date Generated:** ${dateStr}
- **Primary Wood Selection:** ${primarySpecies}
- **Measurement Units:** ${spec.units}
- **Total Unique Component Groups:** ${report.parts.length}
- **Total Component Count:** ${report.totalPartsCount} (${report.hardwoodPartsCount} Hardwood, ${report.plywoodPartsCount} Plywood)

---

## Component Cut List

${cutListTable}

---

## Lumber Yard Shopping List

| Thickness             | Material                 | Quantity                       | Used For |
|:----------------------|:-------------------------|:-------------------------------|:---------|
${shoppingRows || '| *None* | - | - | - |'}

- **Hardwood (+20% Waste):** ~**${report.estimatedBoardFeetWithWaste} BF**
- **Plywood (4' × 8' Sheets):** **${report.totalPlywoodSheets} Sheet${report.totalPlywoodSheets !== 1 ? 's' : ''}**
`;
}
