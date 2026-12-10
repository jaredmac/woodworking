/**
 * Single object-oriented source of truth for all wood species metadata, display labels,
 * UI swatches, loader colors, and procedural grain/texture parameters.
 *
 * Adding a new wood species only requires adding one entry to `SPECIES_ENTRIES` below.
 */

/** Procedural grain, color, and PBR roughness parameters for a wood species. */
export interface SpeciesTextureProfile {
  earlyWood: [number, number, number];
  midTone: [number, number, number];
  lateWood: [number, number, number];
  highlight: [number, number, number];
  ringDensity: number;
  ringSharpness: number;
  turbStrength: number;
  fiberScale: number;
  hasMedullaryRays: boolean;
  baseRoughness: number;
}

/** Configuration arguments used to construct a {@link WoodSpeciesDef}. */
export interface WoodSpeciesConfig<ID extends string = string> {
  id: ID;
  shortName: string;
  swatchHex: string;
  loaderHex: string;
  isPrimaryOption?: boolean;
  isClientFinish?: boolean;
  isPainted?: boolean;
  textureProfile: SpeciesTextureProfile;
}

/**
 * Encapsulates all domain data and behavior for a single wood species or paint finish.
 */
export class WoodSpeciesDef<ID extends string = string> {
  readonly id: ID;
  readonly shortName: string;
  readonly swatchHex: string;
  readonly loaderHex: string;
  readonly isPrimaryOption: boolean;
  readonly isClientFinish: boolean;
  readonly isPainted: boolean;
  readonly textureProfile: SpeciesTextureProfile;

  constructor(config: WoodSpeciesConfig<ID>) {
    this.id = config.id;
    this.shortName = config.shortName;
    this.swatchHex = config.swatchHex;
    this.loaderHex = config.loaderHex;
    this.isPrimaryOption = config.isPrimaryOption ?? false;
    this.isClientFinish = config.isClientFinish ?? false;
    this.isPainted = config.isPainted ?? false;
    this.textureProfile = config.textureProfile;
  }

  /** Returns the UI and cut-list name (e.g. "White Oak"). */
  getShortName(): string {
    return this.shortName;
  }

  /** Returns the hex color used for UI finish swatches. */
  getSwatchColor(): string {
    return this.swatchHex;
  }

  /** Returns the hex color used for the 3D loading block placeholder. */
  getLoaderColor(): string {
    return this.loaderHex;
  }

  /** Returns the procedural wood-grain and roughness profile for Three.js textures. */
  getTextureProfile(): SpeciesTextureProfile {
    return this.textureProfile;
  }
}

const SPECIES_ENTRIES = [
  new WoodSpeciesDef({
    id: 'white_oak',
    shortName: 'White Oak',
    swatchHex: '#BFA47F',
    loaderHex: '#cbb085',
    isPrimaryOption: true,
    isClientFinish: true,
    textureProfile: {
      earlyWood: [198, 158, 114],
      midTone: [186, 146, 102],
      lateWood: [166, 126, 84],
      highlight: [212, 174, 128],
      ringDensity: 0.11,
      ringSharpness: 1.15,
      turbStrength: 16.0,
      fiberScale: 0.8,
      hasMedullaryRays: true,
      baseRoughness: 0.55
    }
  }),
  new WoodSpeciesDef({
    id: 'walnut',
    shortName: 'Walnut',
    swatchHex: '#4A3326',
    loaderHex: '#5d4332',
    isPrimaryOption: true,
    isClientFinish: true,
    textureProfile: {
      earlyWood: [136, 106, 84],
      midTone: [122, 92, 70],
      lateWood: [98, 70, 50],
      highlight: [148, 118, 96],
      ringDensity: 0.10,
      ringSharpness: 1.1,
      turbStrength: 20.0,
      fiberScale: 0.7,
      hasMedullaryRays: false,
      baseRoughness: 0.48
    }
  }),
  new WoodSpeciesDef({
    id: 'cherry',
    shortName: 'Cherry',
    swatchHex: '#8C402B',
    loaderHex: '#a25e3b',
    isPrimaryOption: true,
    isClientFinish: true,
    textureProfile: {
      earlyWood: [172, 110, 84],
      midTone: [160, 96, 72],
      lateWood: [138, 78, 56],
      highlight: [182, 120, 94],
      ringDensity: 0.10,
      ringSharpness: 1.05,
      turbStrength: 16.0,
      fiberScale: 0.6,
      hasMedullaryRays: false,
      baseRoughness: 0.46
    }
  }),
  new WoodSpeciesDef({
    id: 'pine',
    shortName: 'Pine',
    swatchHex: '#D6B47C',
    loaderHex: '#deb87a',
    isPrimaryOption: true,
    isClientFinish: false,
    textureProfile: {
      earlyWood: [226, 202, 158],
      midTone: [216, 190, 144],
      lateWood: [196, 168, 124],
      highlight: [234, 212, 170],
      ringDensity: 0.09,
      ringSharpness: 1.2,
      turbStrength: 18.0,
      fiberScale: 0.8,
      hasMedullaryRays: false,
      baseRoughness: 0.56
    }
  }),
  new WoodSpeciesDef({
    id: 'maple',
    shortName: 'Maple',
    swatchHex: '#EAD7BA',
    loaderHex: '#ded0b6',
    isPrimaryOption: true,
    isClientFinish: true,
    textureProfile: {
      earlyWood: [214, 186, 150],
      midTone: [202, 172, 134],
      lateWood: [182, 150, 112],
      highlight: [224, 198, 164],
      ringDensity: 0.10,
      ringSharpness: 1.05,
      turbStrength: 14.0,
      fiberScale: 0.5,
      hasMedullaryRays: false,
      baseRoughness: 0.44
    }
  }),
  new WoodSpeciesDef({
    id: 'ash',
    shortName: 'Ash',
    swatchHex: '#C7B194',
    loaderHex: '#e4d8c3',
    isPrimaryOption: false,
    isClientFinish: false,
    textureProfile: {
      earlyWood: [208, 188, 160],
      midTone: [194, 172, 142],
      lateWood: [168, 144, 114],
      highlight: [220, 202, 176],
      ringDensity: 0.12,
      ringSharpness: 1.25,
      turbStrength: 18.0,
      fiberScale: 0.9,
      hasMedullaryRays: false,
      baseRoughness: 0.58
    }
  }),
  new WoodSpeciesDef({
    id: 'black_walnut_rustic',
    shortName: 'Rustic Walnut',
    swatchHex: '#3A271E',
    loaderHex: '#4c3527',
    isPrimaryOption: false,
    isClientFinish: false,
    textureProfile: {
      earlyWood: [112, 86, 68],
      midTone: [98, 72, 54],
      lateWood: [76, 52, 38],
      highlight: [124, 98, 78],
      ringDensity: 0.10,
      ringSharpness: 1.2,
      turbStrength: 24.0,
      fiberScale: 0.8,
      hasMedullaryRays: false,
      baseRoughness: 0.50
    }
  }),
  new WoodSpeciesDef({
    id: 'ebonized_oak',
    shortName: 'Ebonized Oak',
    swatchHex: '#222224',
    loaderHex: '#2b2a29',
    isPrimaryOption: false,
    isClientFinish: true,
    textureProfile: {
      earlyWood: [52, 52, 54],
      midTone: [42, 42, 44],
      lateWood: [30, 30, 32],
      highlight: [64, 64, 66],
      ringDensity: 0.11,
      ringSharpness: 1.15,
      turbStrength: 16.0,
      fiberScale: 0.8,
      hasMedullaryRays: true,
      baseRoughness: 0.56
    }
  }),
  new WoodSpeciesDef({
    id: 'natural_birch',
    shortName: 'Natural Birch',
    swatchHex: '#DFD5BD',
    loaderHex: '#dfd5bd',
    isPrimaryOption: false,
    isClientFinish: false,
    textureProfile: {
      earlyWood: [230, 212, 182],
      midTone: [216, 194, 160],
      lateWood: [194, 170, 134],
      highlight: [240, 224, 198],
      ringDensity: 0.09,
      ringSharpness: 1.1,
      turbStrength: 16.0,
      fiberScale: 0.6,
      hasMedullaryRays: false,
      baseRoughness: 0.48
    }
  }),
  new WoodSpeciesDef({
    id: 'paint_white',
    shortName: 'White',
    swatchHex: '#F3F1EC',
    loaderHex: '#f3f1ec',
    isPrimaryOption: false,
    isClientFinish: true,
    isPainted: true,
    textureProfile: {
      earlyWood: [243, 241, 236],
      midTone: [241, 239, 234],
      lateWood: [238, 236, 231],
      highlight: [247, 245, 240],
      ringDensity: 0.02,
      ringSharpness: 1.0,
      turbStrength: 2.0,
      fiberScale: 0.1,
      hasMedullaryRays: false,
      baseRoughness: 0.42
    }
  }),
  new WoodSpeciesDef({
    id: 'paint_cream',
    shortName: 'Warm Cream',
    swatchHex: '#E8DFCC',
    loaderHex: '#e8dfcc',
    isPrimaryOption: false,
    isClientFinish: true,
    isPainted: true,
    textureProfile: {
      earlyWood: [232, 223, 204],
      midTone: [230, 221, 202],
      lateWood: [226, 217, 198],
      highlight: [237, 228, 210],
      ringDensity: 0.02,
      ringSharpness: 1.0,
      turbStrength: 2.0,
      fiberScale: 0.1,
      hasMedullaryRays: false,
      baseRoughness: 0.42
    }
  }),
  new WoodSpeciesDef({
    id: 'paint_sage',
    shortName: 'Sage Green',
    swatchHex: '#7D8E7A',
    loaderHex: '#7d8e7a',
    isPrimaryOption: false,
    isClientFinish: true,
    isPainted: true,
    textureProfile: {
      earlyWood: [125, 142, 122],
      midTone: [122, 139, 119],
      lateWood: [118, 135, 115],
      highlight: [130, 147, 127],
      ringDensity: 0.02,
      ringSharpness: 1.0,
      turbStrength: 2.0,
      fiberScale: 0.1,
      hasMedullaryRays: false,
      baseRoughness: 0.44
    }
  }),
  new WoodSpeciesDef({
    id: 'paint_navy',
    shortName: 'Navy Blue',
    swatchHex: '#2B3B4E',
    loaderHex: '#2b3b4e',
    isPrimaryOption: false,
    isClientFinish: true,
    isPainted: true,
    textureProfile: {
      earlyWood: [43, 59, 78],
      midTone: [41, 57, 76],
      lateWood: [38, 53, 71],
      highlight: [47, 64, 84],
      ringDensity: 0.02,
      ringSharpness: 1.0,
      turbStrength: 2.0,
      fiberScale: 0.1,
      hasMedullaryRays: false,
      baseRoughness: 0.44
    }
  }),
  new WoodSpeciesDef({
    id: 'paint_charcoal',
    shortName: 'Charcoal',
    swatchHex: '#3B3D40',
    loaderHex: '#3b3d40',
    isPrimaryOption: false,
    isClientFinish: true,
    isPainted: true,
    textureProfile: {
      earlyWood: [59, 61, 64],
      midTone: [57, 59, 62],
      lateWood: [53, 55, 58],
      highlight: [63, 65, 68],
      ringDensity: 0.02,
      ringSharpness: 1.0,
      turbStrength: 2.0,
      fiberScale: 0.1,
      hasMedullaryRays: false,
      baseRoughness: 0.45
    }
  }),
  new WoodSpeciesDef({
    id: 'paint_black',
    shortName: 'Matte Black',
    swatchHex: '#1F2022',
    loaderHex: '#1f2022',
    isPrimaryOption: false,
    isClientFinish: true,
    isPainted: true,
    textureProfile: {
      earlyWood: [31, 32, 34],
      midTone: [29, 30, 32],
      lateWood: [26, 27, 29],
      highlight: [35, 36, 38],
      ringDensity: 0.02,
      ringSharpness: 1.0,
      turbStrength: 2.0,
      fiberScale: 0.1,
      hasMedullaryRays: false,
      baseRoughness: 0.52
    }
  })
] as const;

/** Union of all supported wood species identifiers derived from the central registry. */
export type WoodSpecies = (typeof SPECIES_ENTRIES)[number]['id'];

/** Central registry mapping each {@link WoodSpecies} id to its {@link WoodSpeciesDef} instance. */
export const WOOD_SPECIES: Record<WoodSpecies, WoodSpeciesDef<WoodSpecies>> = Object.fromEntries(
  SPECIES_ENTRIES.map(entry => [entry.id, entry])
) as Record<WoodSpecies, WoodSpeciesDef<WoodSpecies>>;

/** Looks up a {@link WoodSpeciesDef} by id, defaulting to White Oak if unrecognized. */
export function getWoodSpecies(species?: string): WoodSpeciesDef<WoodSpecies> {
  if (species && species in WOOD_SPECIES) {
    return WOOD_SPECIES[species as WoodSpecies];
  }
  return WOOD_SPECIES.white_oak;
}

/** Returns all registered wood species definitions in display order. */
export function getAllWoodSpecies(): WoodSpeciesDef<WoodSpecies>[] {
  return [...SPECIES_ENTRIES];
}

/** Returns primary wood species options for the main selector and AI prompt schema. */
export function getPrimaryWoodSpecies(): WoodSpeciesDef<WoodSpecies>[] {
  return SPECIES_ENTRIES.filter(s => s.isPrimaryOption);
}

/** Returns common paint finish options for the finish selector and AI prompt schema. */
export function getPrimaryPaintFinishes(): WoodSpeciesDef<WoodSpecies>[] {
  return SPECIES_ENTRIES.filter(s => s.isPainted);
}

/** Returns wood species options exposed in the client presentation view. */
export function getClientFinishSpecies(): WoodSpeciesDef<WoodSpecies>[] {
  return SPECIES_ENTRIES.filter(s => s.isClientFinish);
}
