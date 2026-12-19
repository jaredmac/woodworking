import * as THREE from 'three';
import { PartDef, WoodSpecies } from '../../types/furniture';

export interface MortisePocket {
  face: '+x' | '-x' | '+y' | '-y' | '+z' | '-z';
  uMin: number;
  uMax: number;
  vMin: number;
  vMax: number;
  depth: number;
}

export interface TenonJoint {
  axis: 'x' | 'y' | 'z';
  end: 'min' | 'max';
  length: number;
  uMin: number;
  uMax: number;
  vMin: number;
  vMax: number;
}

/** Internal PartDef extended with precomputed flush roof-to-wall polygon contours. */
export interface InternalPartDef extends PartDef {
  _customPolygon?: [number, number][];
  _customPlane?: 'xz' | 'yz';
  _roofCeilingFn?: (u: number) => number;
  _dovetailPinEnd?: 'front' | 'back';
  _dovetailFrontDepth?: number;
  _dovetailBackDepth?: number;
  _halfLapCuts?: [number, number][][];
  _halfLapAxis?: 'x' | 'y' | 'z';
  _halfLapKeep?: 'min' | 'max';
  _mortisePockets?: MortisePocket[];
  _tenonJoints?: TenonJoint[];
}

/** Single axis-angle rotation around a Three.js-space pivot point. */
export interface RotationTransform {
  axis: 'x' | 'y' | 'z';
  angleRad: number;
  pivot: [number, number, number]; // In Three.js space
}

/** Render-ready 3D mesh definition produced for each solid or hardware part in a spec. */
export interface PartMeshDef {
  id: string;
  name: string;
  subassembly?: string;
  role: string;
  position: [number, number, number]; // [x, y, z] in Three.js coords (Y is UP)
  dimensions: [number, number, number]; // [width, height, depth] in Three.js coords
  geometry: THREE.BufferGeometry;
  edgesGeometry?: THREE.BufferGeometry; // Precomputed chamfer edge lines
  rotations: RotationTransform[];
  isHardware: boolean;
  hardwareColor?: string;
  materialName?: string;
  roughness?: number;
  metalness?: number;
  opacity?: number;
  transparent?: boolean;
  species: WoodSpecies;
  hasCustomSpecies?: boolean;
  isPlywood: boolean;
}

/** Overall assembled scene bounding dimensions and vertical center in Three.js units. */
export interface SpecSceneBounds {
  width: number;
  height: number;
  depth: number;
  centerY: number;
}
