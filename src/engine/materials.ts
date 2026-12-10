import * as THREE from 'three';
import { WoodSpecies, getWoodSpecies } from '../types/woodSpecies';

// Simplex 2D Noise Implementation for Natural Wood Grain & Fiber Simulation
function createSimplex2D() {
  const p = new Uint8Array([
    151,160,137,91,90,15,131,13,201,95,96,53,194,233,7,225,140,36,103,30,69,142,
    8,99,37,240,21,10,23,190,6,148,247,120,234,75,0,26,197,62,94,252,219,203,117,
    35,11,32,57,177,33,88,237,149,56,87,174,20,125,136,171,168,68,175,74,165,71,
    134,139,48,27,166,77,146,158,231,83,111,229,122,60,211,133,230,220,105,92,41,
    55,46,245,40,244,102,143,54,65,25,63,161,1,216,80,73,209,76,132,187,208,89,
    18,169,200,196,135,130,116,188,159,86,164,100,109,198,173,186,3,64,52,217,226,
    250,124,123,5,202,38,147,118,126,255,82,85,212,207,206,59,227,47,16,58,17,182,
    189,28,42,223,183,170,213,119,248,152,2,44,154,163,70,221,153,101,155,167,43,
    172,9,129,22,39,253,19,98,108,110,79,113,224,232,178,185,112,104,218,246,97,
    228,251,34,242,193,238,210,144,12,191,179,162,241,81,51,145,235,249,14,239,
    107,49,192,214,31,181,199,106,157,184,84,204,176,115,121,50,45,127,4,150,254,
    138,236,205,93,222,114,67,29,24,72,243,141,128,195,78,66,215,61,156,180
  ]);

  const perm = new Uint8Array(512);
  const gradP = new Float32Array(512 * 2);
  const grad2 = [
    [1, 1], [-1, 1], [1, -1], [-1, -1],
    [1, 0], [-1, 0], [0, 1], [0, -1]
  ];

  for (let i = 0; i < 512; i++) {
    perm[i] = p[i & 255];
    const g = grad2[perm[i] % 8];
    gradP[i * 2] = g[0];
    gradP[i * 2 + 1] = g[1];
  }

  const F2 = 0.5 * (Math.sqrt(3.0) - 1.0);
  const G2 = (3.0 - Math.sqrt(3.0)) / 6.0;

  function noise2D(xin: number, yin: number): number {
    let n0 = 0, n1 = 0, n2 = 0;

    const s = (xin + yin) * F2;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const t = (i + j) * G2;
    const X0 = i - t;
    const Y0 = j - t;
    const x0 = xin - X0;
    const y0 = yin - Y0;

    let i1 = 0, j1 = 0;
    if (x0 > y0) { i1 = 1; j1 = 0; }
    else { i1 = 0; j1 = 1; }

    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1.0 + 2.0 * G2;
    const y2 = y0 - 1.0 + 2.0 * G2;

    const ii = i & 255;
    const jj = j & 255;

    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 > 0) {
      t0 *= t0;
      const gi0 = (perm[ii + perm[jj]] % 8) * 2;
      n0 = t0 * t0 * (grad2[gi0 / 2][0] * x0 + grad2[gi0 / 2][1] * y0);
    }

    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 > 0) {
      t1 *= t1;
      const gi1 = (perm[ii + i1 + perm[jj + j1]] % 8) * 2;
      n1 = t1 * t1 * (grad2[gi1 / 2][0] * x1 + grad2[gi1 / 2][1] * y1);
    }

    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 > 0) {
      t2 *= t2;
      const gi2 = (perm[ii + 1 + perm[jj + 1]] % 8) * 2;
      n2 = t2 * t2 * (grad2[gi2 / 2][0] * x2 + grad2[gi2 / 2][1] * y2);
    }

    return 70.0 * (n0 + n1 + n2);
  }

  function fBm(x: number, y: number, octaves = 4, lacunarity = 2.0, gain = 0.5): number {
    let sum = 0;
    let amp = 1.0;
    let freq = 1.0;
    let maxAmp = 0;
    for (let i = 0; i < octaves; i++) {
      sum += noise2D(x * freq, y * freq) * amp;
      maxAmp += amp;
      freq *= lacunarity;
      amp *= gain;
    }
    return sum / maxAmp;
  }

  return { noise2D, fBm };
}

const simplex = createSimplex2D();

/** Procedural Three.js CanvasTexture set for solid hardwood and sheet plywood. */
export interface TextureBundle {
  diffuse: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  plywoodDiffuse: THREE.CanvasTexture;
  plywoodRoughness: THREE.CanvasTexture;
  plywoodBump: THREE.CanvasTexture;
}

const textureCache = new Map<string, TextureBundle>();

function lerpColor(c1: [number, number, number], c2: [number, number, number], t: number): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, t));
  return [
    Math.round(c1[0] + (c2[0] - c1[0]) * clamped),
    Math.round(c1[1] + (c2[1] - c1[1]) * clamped),
    Math.round(c1[2] + (c2[2] - c1[2]) * clamped)
  ];
}

/**
 * Creates subtle, low-contrast procedural wood textures with organic noise,
 * fine tracheid fibers, authentic plain-sawn cathedral arches, and branch knots.
 * Also generates parallel plywood veneer textures that are slightly lighter.
 */
export function createWoodTexture(species: WoodSpecies): TextureBundle {
  const cacheKey = `wood_procedural_v9_${species}`;
  if (textureCache.has(cacheKey)) {
    return textureCache.get(cacheKey)!;
  }

  const width = 512;
  const height = 512;

  // Solid Hardwood Canvases
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = width;
  diffCanvas.height = height;
  const diffCtx = diffCanvas.getContext('2d')!;
  const diffImg = diffCtx.createImageData(width, height);
  const diffData = diffImg.data;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bumpCtx = bumpCanvas.getContext('2d')!;
  const bumpImg = bumpCtx.createImageData(width, height);
  const bumpData = bumpImg.data;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(width, height);
  const roughData = roughImg.data;

  // Plywood Canvases (Lighter, smooth architectural veneer)
  const plyDiffCanvas = document.createElement('canvas');
  plyDiffCanvas.width = width;
  plyDiffCanvas.height = height;
  const plyDiffCtx = plyDiffCanvas.getContext('2d')!;
  const plyDiffImg = plyDiffCtx.createImageData(width, height);
  const plyDiffData = plyDiffImg.data;

  const plyBumpCanvas = document.createElement('canvas');
  plyBumpCanvas.width = width;
  plyBumpCanvas.height = height;
  const plyBumpCtx = plyBumpCanvas.getContext('2d')!;
  const plyBumpImg = plyBumpCtx.createImageData(width, height);
  const plyBumpData = plyBumpImg.data;

  const plyRoughCanvas = document.createElement('canvas');
  plyRoughCanvas.width = width;
  plyRoughCanvas.height = height;
  const plyRoughCtx = plyRoughCanvas.getContext('2d')!;
  const plyRoughImg = plyRoughCtx.createImageData(width, height);
  const plyRoughData = plyRoughImg.data;

  const cfg = getWoodSpecies(species).getTextureProfile();

  // Plywood colors: lightened by ~15% relative to solid hardwood
  const plyEarlyWood = lerpColor(cfg.earlyWood, [255, 250, 240], 0.16);
  const plyMidTone = lerpColor(cfg.midTone, [255, 250, 240], 0.16);
  const plyLateWood = lerpColor(cfg.lateWood, [255, 250, 240], 0.16);
  const plyHighlight = lerpColor(cfg.highlight, [255, 255, 250], 0.14);

  // Natural branch knots and whorls that shape authentic plain-sawn cathedral arches
  const knots = [
    { u: 0.48, v: 0.32, radius: 0.038, strength: 0.034 },
    { u: 0.62, v: 0.76, radius: 0.028, strength: 0.026 }
  ];

  const vApex1 = 0.30;
  const vApex2 = 0.78;

  for (let y = 0; y < height; y++) {
    const v = y / height;
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const idx = (y * width + x) * 4;

      // 1. Natural heartwood pith line with organic trunk wander
      const pithX = 0.50 + simplex.fBm(v * 1.8, 0.4, 2) * 0.06;

      // 2. Fiber deflection around natural branch knots
      let uDef = u;
      let vDef = v;
      let isKnotCore = false;
      let knotCoreFactor = 0;

      for (const k of knots) {
        const du = u - k.u;
        const dv = (v - k.v) * 2.2;
        const dist2 = du * du + dv * dv;
        const dist = Math.sqrt(dist2);

        if (dist < k.radius) {
          isKnotCore = true;
          knotCoreFactor = Math.max(knotCoreFactor, (k.radius - dist) / k.radius);
        }

        const w = k.strength / (dist2 + 0.007);
        uDef += du * w * 0.16;
        vDef += dv * w * 0.05;
      }

      // 3. Tall, natural plain-sawn cathedral arches + straight outer grain
      // Conic section intersection stretched along board length (v) so grain flows naturally
      const dAcross = (uDef - pithX) * 3.2;
      const archTerm1 = Math.pow(Math.abs(vDef - vApex1) * 0.95, 1.55);
      const archTerm2 = Math.pow(Math.abs(vDef - vApex2) * 0.90, 1.55);
      const archCoord = Math.min(archTerm1, archTerm2);

      const logRadius = Math.sqrt(0.14 * 0.14 + dAcross * dAcross + archCoord * 0.20);

      // Multi-scale organic trunk turbulence + irregular growth-year spacing jitter
      const turb = simplex.fBm(u * 2.4, v * 0.8, 3) * 0.028 + simplex.noise2D(u * 7.0, v * 2.2) * 0.008;
      const baseRingCoord = (logRadius + turb) * (cfg.ringDensity * 145.0);
      const ringJitter = simplex.fBm(baseRingCoord * 0.18, v * 0.6, 2) * 0.85;
      const ringCoord = baseRingCoord + ringJitter;
      const phase = ((ringCoord % 1.0) + 1.0) % 1.0;

      // Asymmetric growth ring profile: broad earlywood, crisp thin latewood boundary (no blurry tiger stripes)
      const ringIntensity =
        phase < 0.78
          ? Math.pow(phase / 0.78, 2.5) * 0.35
          : 0.35 + 0.65 * Math.exp(-Math.pow((phase - 0.84) / 0.072, 2));

      // 4. Longitudinal fine tracheid fibers + open vessel pores
      const fiber =
        simplex.noise2D(x * 0.42 * cfg.fiberScale, y * 0.014) * 0.55 +
        simplex.noise2D(x * 0.95 * cfg.fiberScale, y * 0.038) * 0.45;
      const poreSignal =
        simplex.noise2D(u * 140.0, v * 8.5) * 0.65 +
        simplex.noise2D(u * 285.0, v * 21.0) * 0.35;
      const pore = poreSignal > 0.46 ? Math.pow((poreSignal - 0.46) / 0.54, 1.35) : 0;

      // Subtle heartwood tonal variation across board width
      const heartwoodTone = (simplex.fBm(u * 4.8, v * 0.35, 2) + 1.0) * 0.5;

      // ==========================================
      // SOLID HARDWOOD COLOR & TEXTURE MAPS
      // ==========================================
      let color = lerpColor(cfg.earlyWood, cfg.midTone, heartwoodTone * 0.28 + ringIntensity * 0.42);

      // Crisp latewood lines
      if (ringIntensity > 0.38) {
        const latewoodAmt = (ringIntensity - 0.38) / 0.62;
        color = lerpColor(color, cfg.lateWood, latewoodAmt * 0.44);
      }

      // Fine longitudinal fibers
      if (fiber > 0) {
        color = lerpColor(color, cfg.lateWood, fiber * 0.08);
      } else {
        color = lerpColor(color, cfg.highlight, -fiber * 0.06);
      }

      // Open wood vessel pores (characteristic dark micro-streaks in walnut & oak)
      if (pore > 0) {
        color = lerpColor(color, cfg.lateWood, pore * 0.34);
      }

      // Branch knot core & whorl
      if (isKnotCore) {
        const knotWhorl = (Math.sin(knotCoreFactor * Math.PI * 6.0) + 1.0) * 0.5;
        color = lerpColor(color, cfg.lateWood, knotCoreFactor * 0.30 + knotWhorl * 0.12);
      }

      // Medullary Ray Flecks (White Oak)
      let isRay = false;
      if (cfg.hasMedullaryRays) {
        const rayNoise = simplex.noise2D(x * 0.035, y * 0.22);
        if (rayNoise > 0.65) {
          isRay = true;
          const rayAmt = (rayNoise - 0.65) / 0.35;
          color = lerpColor(color, cfg.highlight, rayAmt * 0.15);
        }
      }

      diffData[idx] = color[0];
      diffData[idx + 1] = color[1];
      diffData[idx + 2] = color[2];
      diffData[idx + 3] = 255;

      let bumpVal = Math.round(128 + ringIntensity * 5 + fiber * 3 - pore * 7);
      if (isRay) bumpVal = Math.min(150, bumpVal + 4);
      bumpData[idx] = bumpVal;
      bumpData[idx + 1] = bumpVal;
      bumpData[idx + 2] = bumpVal;
      bumpData[idx + 3] = 255;

      let roughVal = Math.round(cfg.baseRoughness * 255 - ringIntensity * 5 + pore * 12);
      if (isRay) roughVal = Math.max(75, roughVal - 10);
      roughData[idx] = roughVal;
      roughData[idx + 1] = roughVal;
      roughData[idx + 2] = roughVal;
      roughData[idx + 3] = 255;

      // ==========================================
      // PLYWOOD VENEER COLOR & TEXTURE MAPS
      // (Slightly lighter, broad rotary-cut veneer grain)
      // ==========================================
      const plyRingCoord = (logRadius + turb) * 14.0;
      const plyPhase = ((plyRingCoord % 1.0) + 1.0) % 1.0;
      const plyRingIntensity =
        plyPhase < 0.78
          ? Math.pow(plyPhase / 0.78, 2.2) * 0.30
          : 0.30 + 0.70 * Math.exp(-Math.pow((plyPhase - 0.85) / 0.09, 2));

      let plyColor = lerpColor(plyEarlyWood, plyMidTone, heartwoodTone * 0.18 + plyRingIntensity * 0.32);
      if (plyRingIntensity > 0.42) {
        const latewoodAmt = (plyRingIntensity - 0.42) / 0.58;
        plyColor = lerpColor(plyColor, plyLateWood, latewoodAmt * 0.22);
      }
      if (fiber > 0) {
        plyColor = lerpColor(plyColor, plyLateWood, fiber * 0.05);
      } else {
        plyColor = lerpColor(plyColor, plyHighlight, -fiber * 0.04);
      }
      if (pore > 0) {
        plyColor = lerpColor(plyColor, plyLateWood, pore * 0.16);
      }

      plyDiffData[idx] = plyColor[0];
      plyDiffData[idx + 1] = plyColor[1];
      plyDiffData[idx + 2] = plyColor[2];
      plyDiffData[idx + 3] = 255;

      let plyBumpVal = Math.round(128 + plyRingIntensity * 4 + fiber * 2);
      plyBumpData[idx] = plyBumpVal;
      plyBumpData[idx + 1] = plyBumpVal;
      plyBumpData[idx + 2] = plyBumpVal;
      plyBumpData[idx + 3] = 255;

      let plyRoughVal = Math.round(0.55 * 255 - plyRingIntensity * 4);
      plyRoughData[idx] = plyRoughVal;
      plyRoughData[idx + 1] = plyRoughVal;
      plyRoughData[idx + 2] = plyRoughVal;
      plyRoughData[idx + 3] = 255;
    }
  }

  diffCtx.putImageData(diffImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  plyDiffCtx.putImageData(plyDiffImg, 0, 0);
  plyBumpCtx.putImageData(plyBumpImg, 0, 0);
  plyRoughCtx.putImageData(plyRoughImg, 0, 0);

  // Solid textures
  const diffuseTexture = new THREE.CanvasTexture(diffCanvas);
  diffuseTexture.wrapS = THREE.RepeatWrapping;
  diffuseTexture.wrapT = THREE.RepeatWrapping;
  diffuseTexture.anisotropy = 8;
  diffuseTexture.colorSpace = THREE.SRGBColorSpace;

  const bumpTexture = new THREE.CanvasTexture(bumpCanvas);
  bumpTexture.wrapS = THREE.RepeatWrapping;
  bumpTexture.wrapT = THREE.RepeatWrapping;
  bumpTexture.anisotropy = 8;

  const roughnessTexture = new THREE.CanvasTexture(roughCanvas);
  roughnessTexture.wrapS = THREE.RepeatWrapping;
  roughnessTexture.wrapT = THREE.RepeatWrapping;
  roughnessTexture.anisotropy = 8;

  // Plywood textures
  const plywoodDiffuseTexture = new THREE.CanvasTexture(plyDiffCanvas);
  plywoodDiffuseTexture.wrapS = THREE.RepeatWrapping;
  plywoodDiffuseTexture.wrapT = THREE.RepeatWrapping;
  plywoodDiffuseTexture.anisotropy = 8;
  plywoodDiffuseTexture.colorSpace = THREE.SRGBColorSpace;

  const plywoodBumpTexture = new THREE.CanvasTexture(plyBumpCanvas);
  plywoodBumpTexture.wrapS = THREE.RepeatWrapping;
  plywoodBumpTexture.wrapT = THREE.RepeatWrapping;
  plywoodBumpTexture.anisotropy = 8;

  const plywoodRoughnessTexture = new THREE.CanvasTexture(plyRoughCanvas);
  plywoodRoughnessTexture.wrapS = THREE.RepeatWrapping;
  plywoodRoughnessTexture.wrapT = THREE.RepeatWrapping;
  plywoodRoughnessTexture.anisotropy = 8;

  const bundle: TextureBundle = {
    diffuse: diffuseTexture,
    bump: bumpTexture,
    roughness: roughnessTexture,
    plywoodDiffuse: plywoodDiffuseTexture,
    plywoodBump: plywoodBumpTexture,
    plywoodRoughness: plywoodRoughnessTexture
  };

  textureCache.set(cacheKey, bundle);
  return bundle;
}

/** Returns the human-readable lumber species name for UI and cut-list labels. */
export function getSpeciesDisplayName(species: WoodSpecies): string {
  return getWoodSpecies(species).getShortName();
}
