import fs from 'fs';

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
  const grad2 = [
    [1, 1], [-1, 1], [1, -1], [-1, -1],
    [1, 0], [-1, 0], [0, 1], [0, -1]
  ];
  const gradP = new Float32Array(512 * 2);
  for (let i = 0; i < 512; i++) {
    perm[i] = p[i & 255];
    const g = grad2[perm[i] % 8];
    gradP[i * 2] = g[0];
    gradP[i * 2 + 1] = g[1];
  }

  const F2 = 0.5 * (Math.sqrt(3.0) - 1.0);
  const G2 = (3.0 - Math.sqrt(3.0)) / 6.0;

  function noise2D(xin, yin) {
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

  function fBm(x, y, octaves = 4, lacunarity = 2.0, gain = 0.5) {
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

function lerpColor(c1, c2, t) {
  const clamped = Math.max(0, Math.min(1, t));
  return [
    Math.round(c1[0] + (c2[0] - c1[0]) * clamped),
    Math.round(c1[1] + (c2[1] - c1[1]) * clamped),
    Math.round(c1[2] + (c2[2] - c1[2]) * clamped)
  ];
}

function writeBMP(filename, width, height, rgbData) {
  const rowSize = Math.floor((24 * width + 31) / 32) * 4;
  const pixelArraySize = rowSize * height;
  const fileSize = 54 + pixelArraySize;
  const buf = Buffer.alloc(fileSize);

  buf.write('BM', 0);
  buf.writeUInt32LE(fileSize, 2);
  buf.writeUInt32LE(54, 10);
  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(width, 18);
  buf.writeInt32LE(height, 22);
  buf.writeUInt16LE(1, 26);
  buf.writeUInt16LE(24, 28);
  buf.writeUInt32LE(0, 30);
  buf.writeUInt32LE(pixelArraySize, 34);
  buf.writeInt32LE(2835, 38);
  buf.writeInt32LE(2835, 42);
  buf.writeUInt32LE(0, 46);
  buf.writeUInt32LE(0, 50);

  for (let y = 0; y < height; y++) {
    const srcY = height - 1 - y;
    const rowOffset = 54 + y * rowSize;
    for (let x = 0; x < width; x++) {
      const srcIdx = (srcY * width + x) * 3;
      const r = rgbData[srcIdx];
      const g = rgbData[srcIdx + 1];
      const b = rgbData[srcIdx + 2];
      const dstIdx = rowOffset + x * 3;
      buf[dstIdx] = b;
      buf[dstIdx + 1] = g;
      buf[dstIdx + 2] = r;
    }
  }

  fs.writeFileSync(filename, buf);
}

function generateGrain(speciesName, cfg, isPlywood = false) {
  const width = 512;
  const height = 512;
  const rgb = new Uint8Array(width * height * 3);

  // If plywood, lighten colors by ~14%
  let earlyWood = cfg.earlyWood;
  let midTone = cfg.midTone;
  let lateWood = cfg.lateWood;
  let highlight = cfg.highlight;

  if (isPlywood) {
    earlyWood = lerpColor(earlyWood, [255, 250, 240], 0.16);
    midTone = lerpColor(midTone, [255, 250, 240], 0.16);
    lateWood = lerpColor(lateWood, [255, 250, 240], 0.16);
    highlight = lerpColor(highlight, [255, 255, 250], 0.14);
  }

  // Branch knots and cathedral apex centers
  // Hardwood has organic knots and cathedrals; Plywood (cabinet face veneer) has wider, more uniform gentle cathedral flow
  const knots = isPlywood 
    ? [{ u: 0.50, v: 0.50, radius: 0.02, strength: 0.015 }]
    : [
        { u: 0.48, v: 0.32, radius: 0.038, strength: 0.034 },
        { u: 0.62, v: 0.76, radius: 0.028, strength: 0.026 }
      ];

  const vApex1 = 0.30;
  const vApex2 = 0.78;

  for (let y = 0; y < height; y++) {
    const v = y / height;
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const idx = (y * width + x) * 3;

      // 1. Natural log wander & heartwood pith line
      const pithX = 0.50 + simplex.fBm(v * 1.8, 0.4, 2) * 0.06;

      // 2. Knot fiber deflection (divert coordinates around knots)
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

      // 3. Parabolic Cathedral contours
      // Conic section: quadratic distance from cathedral apex creates nested parabolic arches
      const dAcross = (uDef - pithX) * 2.2;
      const archTerm1 = Math.pow(Math.abs(vDef - vApex1) * 1.5, 1.7);
      const archTerm2 = Math.pow(Math.abs(vDef - vApex2) * 1.4, 1.7);
      const archCoord = Math.min(archTerm1, archTerm2);

      // Distance from virtual growth center
      const logRadius = Math.sqrt(0.20 * 0.20 + dAcross * dAcross + archCoord * 0.48);

      // Organic trunk turbulence
      const turb = simplex.fBm(u * 2.0, v * 0.9, 3) * 0.032;

      // Ring coordinate: rings are spaced broadly (low frequency -> not stripy!)
      const ringDensity = isPlywood ? 6.0 : (cfg.ringDensity * 65.0);
      const ringCoord = (logRadius + turb) * ringDensity;

      // Ring wave: smooth Gaussian/sine profile without harsh transitions
      const phase = ((ringCoord % 1.0) + 1.0) % 1.0;
      // Gentle asymmetric curve: gradual springwood rise, soft autumnwood crest
      const ringIntensity = Math.exp(-Math.pow((phase - 0.5) / 0.32, 2));

      // 4. Longitudinal fine wood fibers
      const fiber = simplex.noise2D(x * 0.40 * cfg.fiberScale, y * 0.018) * 0.55 +
                    simplex.noise2D(x * 0.85 * cfg.fiberScale, y * 0.045) * 0.45;

      // 5. Color interpolation with balanced, authentic contrast (soft and rich, never stripy)
      let color = lerpColor(earlyWood, midTone, ringIntensity * 0.45);
      
      // Soft latewood line (gentle 18% blend)
      if (ringIntensity > 0.4) {
        const latewoodAmt = (ringIntensity - 0.4) / 0.6;
        color = lerpColor(color, lateWood, latewoodAmt * (isPlywood ? 0.14 : 0.22));
      }

      // Micro fiber grain
      if (fiber > 0) {
        color = lerpColor(color, lateWood, fiber * 0.07);
      } else {
        color = lerpColor(color, highlight, -fiber * 0.06);
      }

      // Knot whorl shading
      if (isKnotCore && !isPlywood) {
        const knotWhorl = (Math.sin(knotCoreFactor * Math.PI * 6.0) + 1.0) * 0.5;
        color = lerpColor(color, lateWood, knotCoreFactor * 0.32 + knotWhorl * 0.14);
      }

      // Medullary rays (White oak flecks)
      if (cfg.hasMedullaryRays && !isPlywood) {
        const rayNoise = simplex.noise2D(x * 0.035, y * 0.22);
        if (rayNoise > 0.62) {
          const rayAmt = (rayNoise - 0.62) / 0.38;
          color = lerpColor(color, highlight, rayAmt * 0.15);
        }
      }

      rgb[idx] = color[0];
      rgb[idx + 1] = color[1];
      rgb[idx + 2] = color[2];
    }
  }

  const filename = `test_${speciesName}${isPlywood ? '_plywood' : ''}.bmp`;
  writeBMP(filename, width, height, rgb);

  // Stats
  let rMin = 255, rMax = 0, sum = 0;
  for (let i = 0; i < rgb.length; i += 3) {
    const r = rgb[i];
    if (r < rMin) rMin = r;
    if (r > rMax) rMax = r;
    sum += r;
  }
  const mean = (sum / (rgb.length / 3)).toFixed(1);
  console.log(`${filename}: rMin=${rMin}, rMax=${rMax}, range=${rMax - rMin}, mean=${mean}`);
}

const WHITE_OAK = {
  earlyWood: [214, 186, 150],
  midTone: [202, 172, 134],
  lateWood: [180, 148, 110],
  highlight: [224, 198, 164],
  ringDensity: 0.11,
  fiberScale: 0.8,
  hasMedullaryRays: true
};

const WALNUT = {
  earlyWood: [136, 106, 84],
  midTone: [122, 92, 70],
  lateWood: [96, 68, 48],
  highlight: [148, 118, 96],
  ringDensity: 0.10,
  fiberScale: 0.7,
  hasMedullaryRays: false
};

generateGrain('white_oak', WHITE_OAK, false);
generateGrain('white_oak', WHITE_OAK, true);
generateGrain('walnut', WALNUT, false);
generateGrain('walnut', WALNUT, true);
