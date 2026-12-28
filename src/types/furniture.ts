import { WoodSpecies } from './woodSpecies';
export type { WoodSpecies } from './woodSpecies';

/** Dimension unit used by a furniture specification. */
export type UnitType = 'in' | 'mm' | 'cm';

/** Material or hardware finish entry referenced by parts in a spec. */
export interface MaterialDef {
  name: string;
  thickness?: number;
  kind?: 'wood' | 'hardware' | 'sheet' | string;
  color?: [number, number, number]; // RGB array in 0..1 scale
}

/** Rotation transform applied to a part around a spec-space pivot. */
export interface RotateDef {
  axis: 'x' | 'y' | 'z';
  deg: number;
  pivot: [number, number, number];
}

/** 2D or 3D through-hole or cutout pierced through a board or wall. */
export interface HoleDef {
  shape?: 'circle' | 'rect' | 'arch' | 'rounded_rect' | 'polygon';
  /**
   * Either [u, v] in the board's local 2D face coordinates (measured from bottom-left of the face),
   * or [x, y, z] in global spec coordinates.
   */
  center: [number, number] | [number, number, number];
  radius?: number;         // For circular holes (inches)
  size?: [number, number]; // [width, height] for rectangular, rounded_rect, or arched cutouts (inches)
  cornerRadius?: number;   // Corner radius for rounded_rect cutouts (inches)
  points?: [number, number][]; // Local 2D polygon vertices for polygon cutouts
}

/** Single structural or hardware component within a {@link FurnitureSpec}. */
export type TaperFace = '+x' | '-x' | '+y' | '-y';
export type HalfLapSide = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

export interface PartDef {
  id: string;
  name?: string;
  subassembly?: string;
  role?: string;
  origin: [number, number, number]; // [minX, minY, minZ] in spec units (where Z is vertical elevation)
  size: [number, number, number];   // [sizeX, sizeY, sizeZ]
  shape?: 'box' | 'cylinder' | 'sphere' | 'chamfer' | 'ogee' | 'rounded' | 'profile' | 'gable' | 'arch';
  grain?: 'x' | 'y' | 'z';
  kind?: 'wood' | 'sheet' | 'hardware';
  species?: WoodSpecies;
  taper?: number;
  taperEnd?: 'bottom' | 'top';
  taperLength?: number;
  taperFaces?: TaperFace[];
  chamfer?: number | [number, number, number, number];
  chamferEdge?: 'top' | 'bottom' | 'both';
  edgeProfile?: 'chamfer' | 'ogee';
  bevelFront?: number;
  joinery?: 'dovetail_tails' | 'dovetail_pins' | 'box_tails' | 'box_pins' | 'mortise' | 'tenon';
  joineryDepth?: number;
  halfLap?: HalfLapSide;
  cornerRadius?: number;
  wallThickness?: number;
  extrudeAxis?: 'x' | 'y' | 'z';
  profile?: [number, number][];
  segments?: { length: number; profile: [number, number][] }[];
  holes?: HoleDef[];
  eaveHeight?: number;
  material?: string;
  rotate?: RotateDef | RotateDef[];
  color?: [number, number, number];
}

/** Optional window placed on a configured room wall. */
export interface RoomWindowConfig {
  wall: 'back' | 'left' | 'right';
  offset?: number;     // horizontal offset from wall center in inches (0 = centered)
  sillHeight?: number; // inches from floor to bottom of window (default 30)
  width?: number;      // inches (default 36)
  height?: number;     // inches (default 44)
}

/** Optional architectural room/alcove wall configuration surrounding the piece. */
export interface RoomWallsConfig {
  enabled: boolean;
  back?: boolean;
  left?: boolean;
  right?: boolean;
  backGap?: number;
  leftGap?: number;
  rightGap?: number;
  height?: number;
  color?: string;
  windows?: RoomWindowConfig[];
}

/** Complete parametric woodworking specification for a piece of furniture or craft project. */
export interface FurnitureSpec {
  name: string;
  units: UnitType;
  view?: [number, number]; // [azimuth, elevation]
  rotation?: number;       // degrees to rotate model around vertical Y axis
  material?: MaterialDef | MaterialDef[];
  parts: PartDef[];
  sourceScript?: string;
  roomWalls?: RoomWallsConfig;
  // Optional metadata
  width?: number;
  height?: number;
  depth?: number;
}

import tableSpec from '../specs/table.json';

/** Backward-compatibility alias for legacy model payloads. */
export type FurnitureModel = any;
/** Default dining table specification used as the fallback starter spec. */
export const DEFAULT_DESK: FurnitureSpec = tableSpec as unknown as FurnitureSpec;

/** Aggregated cut-list entry for one or more identical parts. */
export interface CutPart {
  id: string;
  name: string;
  role?: string;
  subassembly: string;
  quantity: number;
  thickness: number;
  width: number;
  length: number;
  material: string;
  boardFeet: number;
  isPlywood: boolean;
  isGlueUp?: boolean;
  glueUpBoards?: number;
  areaSqFt: number; // in square feet (Width * Length * Qty / 144)
}

/** Sheet-goods summary grouped by plywood thickness and material (4'x8' sheets). */
export interface PlywoodSheetGroup {
  thickness: number;
  material: string;
  parts: string[];
  totalPartsCount: number;
  netAreaSqFt: number;
  sheetsNeeded: number; // Standard 4' x 8' sheet (32 sq ft) with +15% cutting/yield allowance
}

/** Solid hardwood lumber summary grouped by nominal thickness (4/4, 6/4, 8/4, etc.). */
export interface HardwoodLumberGroup {
  nominal: string;
  material: string;
  parts: string[];
  netBF: number;
  recommendedBF: number;
}

/** Full bill of materials and lumber/plywood summary generated from a {@link FurnitureSpec}. */
export interface CutListReport {
  parts: CutPart[]; // All parts (for backwards compatibility)
  hardwoodParts: CutPart[];
  plywoodParts: CutPart[];
  totalPartsCount: number;
  hardwoodPartsCount: number;
  plywoodPartsCount: number;
  totalBoardFeet: number; // Solid hardwood net BF
  estimatedBoardFeetWithWaste: number; // Solid hardwood +20% rough milling waste
  totalPlywoodAreaSqFt: number;
  totalPlywoodSheets: number; // Total standard 4' x 8' sheets
  hardwoodGroups: HardwoodLumberGroup[];
  plywoodGroups: PlywoodSheetGroup[];
  units: string;
}
