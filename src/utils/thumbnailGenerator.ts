import * as THREE from 'three';
import { FurnitureSpec, WoodSpecies } from '../types/furniture';
import { getWoodSpecies } from '../types/woodSpecies';
import { generateFurnitureGeometry } from '../engine/generator';
import { createWoodTexture } from '../engine/materials';
import { createOakFloorTextures, createPlasterWallTexture } from '../components/RoomEnvironment';
import { BUILTIN_SPECS } from '../specs';
import examplesManifest from '../specs/examples.json';

const thumbnailMemoryCache: Record<string, string> = {};

/**
 * Computes optimal camera distance and target so the 3D model snugly
 * fills the camera viewport without clipping, respecting aspect ratio.
 */
function computeSmartFraming(
  bbox: THREE.Box3,
  fovDeg: number,
  aspect: number,
  dir: THREE.Vector3,
  marginFactor = 1.08
): { dist: number; target: THREE.Vector3 } {
  const center = new THREE.Vector3();
  bbox.getCenter(center);
  const target = center.clone();

  const w = dir.clone().normalize(); // points towards camera
  const up = new THREE.Vector3(0, 1, 0);
  const u = new THREE.Vector3().crossVectors(up, w).normalize(); // screen right
  const v = new THREE.Vector3().crossVectors(w, u).normalize(); // screen up

  const tanV = Math.tan(((fovDeg * Math.PI) / 180) / 2);
  const tanH = tanV * aspect;

  const corners = [
    new THREE.Vector3(bbox.min.x, bbox.min.y, bbox.min.z),
    new THREE.Vector3(bbox.min.x, bbox.min.y, bbox.max.z),
    new THREE.Vector3(bbox.min.x, bbox.max.y, bbox.min.z),
    new THREE.Vector3(bbox.min.x, bbox.max.y, bbox.max.z),
    new THREE.Vector3(bbox.max.x, bbox.min.y, bbox.min.z),
    new THREE.Vector3(bbox.max.x, bbox.min.y, bbox.max.z),
    new THREE.Vector3(bbox.max.x, bbox.max.y, bbox.min.z),
    new THREE.Vector3(bbox.max.x, bbox.max.y, bbox.max.z),
  ];

  let maxD = 0;
  for (const c of corners) {
    const r = c.clone().sub(target);
    const x_cam = Math.abs(r.dot(u));
    const y_cam = Math.abs(r.dot(v));
    const z_cam = r.dot(w);

    const dX = z_cam + x_cam / tanH;
    const dY = z_cam + y_cam / tanV;
    const d = Math.max(dX, dY);
    if (d > maxD) maxD = d;
  }

  const dist = Math.max(maxD * marginFactor, 5);
  return { dist, target };
}

/**
 * Renders a high-resolution, magazine-quality 3D thumbnail image of a furniture spec
 * using an offscreen WebGL canvas and returns a base64 WebP image data URL.
 */
export function renderSpecThumbnail(
  spec: FurnitureSpec,
  species: WoodSpecies = 'white_oak',
  width = 540,
  height = 300
): string {
  const cacheKey = `v4_${spec.name}_${species}_${spec.rotation || 0}_${width}x${height}`;
  if (thumbnailMemoryCache[cacheKey]) {
    return thumbnailMemoryCache[cacheKey];
  }

  // Create an offscreen canvas
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  let renderer: THREE.WebGLRenderer | null = null;
  const disposableTextures: THREE.Texture[] = [];
  const disposableGeometries: THREE.BufferGeometry[] = [];
  const disposableMaterials: THREE.Material[] = [];

  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#f3f1ec');

    // Warm architectural daylight + soft studio fill
    const hemiLight = new THREE.HemisphereLight(0xfffdf8, 0xcfb898, 0.78);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfff6e8, 1.45);
    dirLight.position.set(-55, 85, -60);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    dirLight.shadow.camera.far = 320;
    dirLight.shadow.camera.left = -90;
    dirLight.shadow.camera.right = 90;
    dirLight.shadow.camera.top = 90;
    dirLight.shadow.camera.bottom = -90;
    dirLight.shadow.bias = -0.0003;
    dirLight.shadow.normalBias = 0.02;
    scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight(0xf6f3ed, 0.45);
    fillLight.position.set(55, 50, -35);
    scene.add(fillLight);

    // Generate Geometry & per-part Textures (supporting painted & wood overrides)
    const { parts } = generateFurnitureGeometry(spec, species);
    const textureCache = new Map<WoodSpecies, ReturnType<typeof createWoodTexture>>();
    const getSpeciesTextures = (sp: WoodSpecies) => {
      let tex = textureCache.get(sp);
      if (!tex) {
        tex = createWoodTexture(sp);
        textureCache.set(sp, tex);
        disposableTextures.push(
          tex.diffuse,
          tex.bump,
          tex.roughness,
          tex.plywoodDiffuse,
          tex.plywoodBump,
          tex.plywoodRoughness
        );
      }
      return tex;
    };

    const modelGroup = new THREE.Group();
    if (spec.rotation) {
      modelGroup.rotation.y = (spec.rotation * Math.PI) / 180;
    }

    parts.forEach((part) => {
      let mat: THREE.Material;
      if (part.isHardware) {
        mat = new THREE.MeshStandardMaterial({
          color: part.hardwareColor || '#d4af37',
          metalness: part.metalness ?? 0.85,
          roughness: part.roughness ?? 0.25,
          transparent: part.transparent ?? false,
          opacity: part.opacity ?? 1.0,
        });
      } else {
        const partSpecies = (part.species || species) as WoodSpecies;
        const speciesDef = getWoodSpecies(partSpecies);
        const textureData = getSpeciesTextures(partSpecies);
        const activeDiffuse = part.isPlywood ? textureData.plywoodDiffuse : textureData.diffuse;
        const activeBump = part.isPlywood ? textureData.plywoodBump : textureData.bump;
        const activeRoughness = part.isPlywood ? textureData.plywoodRoughness : textureData.roughness;

        mat = new THREE.MeshStandardMaterial({
          map: activeDiffuse,
          bumpMap: activeBump,
          bumpScale: speciesDef.isPainted ? 0.0005 : (part.isPlywood ? 0.0012 : 0.0028),
          roughnessMap: activeRoughness,
          roughness: speciesDef.isPainted
            ? speciesDef.textureProfile.baseRoughness
            : (part.isPlywood ? 0.55 : 0.65),
          metalness: 0.02,
        });
      }
      disposableMaterials.push(mat);
      disposableGeometries.push(part.geometry);

      const mesh = new THREE.Mesh(part.geometry, mat);
      mesh.position.set(part.position[0], part.position[1], part.position[2]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      // Subtle edge lines for craftsman definition
      let partNode: THREE.Object3D = mesh;
      if (!part.isHardware && part.edgesGeometry) {
        const line = new THREE.LineSegments(
          part.edgesGeometry,
          new THREE.LineBasicMaterial({ color: 0x262320, opacity: 0.22, transparent: true })
        );
        mesh.add(line);
      }

      // Sequential pivot rotations
      if (part.rotations && part.rotations.length > 0) {
        for (let i = 0; i < part.rotations.length; i++) {
          const r = part.rotations[i];
          const rotEuler = new THREE.Euler(
            r.axis === 'x' ? r.angleRad : 0,
            r.axis === 'y' ? r.angleRad : 0,
            r.axis === 'z' ? r.angleRad : 0
          );
          const gPivot = new THREE.Group();
          gPivot.position.set(r.pivot[0], r.pivot[1], r.pivot[2]);
          const gRot = new THREE.Group();
          gRot.rotation.copy(rotEuler);
          const gNeg = new THREE.Group();
          gNeg.position.set(-r.pivot[0], -r.pivot[1], -r.pivot[2]);
          gNeg.add(partNode);
          gRot.add(gNeg);
          gPivot.add(gRot);
          partNode = gPivot;
        }
      }

      modelGroup.add(partNode);
    });

    scene.add(modelGroup);

    // Compute exact bounding box in world space after all rotations (before adding room)
    modelGroup.updateMatrixWorld(true);
    const bbox = new THREE.Box3().setFromObject(modelGroup);
    const size = new THREE.Vector3();
    bbox.getSize(size);

    // Architectural Room Backdrop (matte oak plank floor, plaster white walls, crisp baseboards)
    const oakFloor = createOakFloorTextures();
    const wallMap = createPlasterWallTexture();
    disposableTextures.push(oakFloor.colorMap, oakFloor.roughnessMap, oakFloor.bumpMap, wallMap);

    const roomW = Math.max(size.x * 3.5, 220);
    const roomD = Math.max(size.z * 3.5, 220);
    const wallH = Math.max(size.y * 2.8, 120);
    const halfW = roomW / 2;
    const floorY = bbox.min.y - 0.01;
    const backZ = bbox.max.z + Math.max(16, size.z * 0.45);
    const frontZ = backZ - roomD;
    const centerZ = (backZ + frontZ) / 2;

    const repX = roomW / 44;
    const repY = roomD / 44;
    oakFloor.colorMap.repeat.set(repX, repY);
    oakFloor.roughnessMap.repeat.set(repX, repY);
    oakFloor.bumpMap.repeat.set(repX, repY);

    const floorGeo = new THREE.PlaneGeometry(roomW, roomD);
    const floorMat = new THREE.MeshStandardMaterial({
      map: oakFloor.colorMap,
      roughnessMap: oakFloor.roughnessMap,
      bumpMap: oakFloor.bumpMap,
      bumpScale: 0.22,
      roughness: 1.0,
      metalness: 0.02,
    });
    disposableGeometries.push(floorGeo);
    disposableMaterials.push(floorMat);

    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(0, floorY, centerZ);
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const wallMat = new THREE.MeshStandardMaterial({
      map: wallMap,
      roughness: 0.92,
      metalness: 0.0,
    });
    disposableMaterials.push(wallMat);

    const backWallGeo = new THREE.PlaneGeometry(roomW, wallH);
    const sideWallGeo = new THREE.PlaneGeometry(roomD, wallH);
    disposableGeometries.push(backWallGeo, sideWallGeo);

    const backWall = new THREE.Mesh(backWallGeo, wallMat);
    backWall.position.set(0, floorY + wallH / 2, backZ);
    backWall.rotation.y = Math.PI;
    backWall.receiveShadow = true;
    scene.add(backWall);

    const frontWall = new THREE.Mesh(backWallGeo, wallMat);
    frontWall.position.set(0, floorY + wallH / 2, frontZ);
    frontWall.receiveShadow = true;
    scene.add(frontWall);

    const leftWall = new THREE.Mesh(sideWallGeo, wallMat);
    leftWall.position.set(-halfW, floorY + wallH / 2, centerZ);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.receiveShadow = true;
    scene.add(leftWall);

    const rightWall = new THREE.Mesh(sideWallGeo, wallMat);
    rightWall.position.set(halfW, floorY + wallH / 2, centerZ);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.receiveShadow = true;
    scene.add(rightWall);

    // Baseboards
    const baseboardH = 5.5;
    const baseboardT = 0.75;
    const capH = 0.75;
    const baseboardMat = new THREE.MeshStandardMaterial({ color: '#f5f3ee', roughness: 0.58 });
    disposableMaterials.push(baseboardMat);

    const backBaseGeo = new THREE.BoxGeometry(roomW, baseboardH, baseboardT);
    const backCapGeo = new THREE.BoxGeometry(roomW, capH, baseboardT + 0.25);
    const sideBaseGeo = new THREE.BoxGeometry(baseboardT, baseboardH, roomD);
    const sideCapGeo = new THREE.BoxGeometry(baseboardT + 0.25, capH, roomD);
    disposableGeometries.push(backBaseGeo, backCapGeo, sideBaseGeo, sideCapGeo);

    const addBaseboard = (geo: THREE.BufferGeometry, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(geo, baseboardMat);
      m.position.set(x, y, z);
      m.receiveShadow = true;
      scene.add(m);
    };
    addBaseboard(backBaseGeo, 0, floorY + baseboardH / 2, backZ - baseboardT / 2);
    addBaseboard(backCapGeo, 0, floorY + baseboardH + capH / 2, backZ - (baseboardT + 0.25) / 2);
    addBaseboard(sideBaseGeo, -halfW + baseboardT / 2, floorY + baseboardH / 2, centerZ);
    addBaseboard(sideCapGeo, -halfW + (baseboardT + 0.25) / 2, floorY + baseboardH + capH / 2, centerZ);
    addBaseboard(sideBaseGeo, halfW - baseboardT / 2, floorY + baseboardH / 2, centerZ);
    addBaseboard(sideCapGeo, halfW - (baseboardT + 0.25) / 2, floorY + baseboardH + capH / 2, centerZ);

    // Determine camera viewing direction
    let dir: THREE.Vector3;
    if (spec.view) {
      const [azimuthDeg, elevationDeg] = spec.view;
      const phi = ((90 - elevationDeg) * Math.PI) / 180;
      const theta = (azimuthDeg * Math.PI) / 180;
      dir = new THREE.Vector3(
        Math.sin(phi) * Math.sin(theta),
        Math.cos(phi),
        Math.sin(phi) * Math.cos(theta)
      ).normalize();
    } else {
      // 3/4 frontal isometric showcase angle
      dir = new THREE.Vector3(0.82, 0.44, -0.92).normalize();
    }

    const fov = 35;
    const aspect = width / height;
    const { dist, target } = computeSmartFraming(bbox, fov, aspect, dir, 1.08);

    const camera = new THREE.PerspectiveCamera(fov, aspect, Math.max(0.5, dist * 0.1), dist * 5);
    camera.position.copy(target).addScaledVector(dir, dist);
    camera.lookAt(target);

    renderer.render(scene, camera);
    const dataUrl = canvas.toDataURL('image/webp', 0.88);

    thumbnailMemoryCache[cacheKey] = dataUrl;
    return dataUrl;
  } catch (err) {
    console.error('Failed to generate 3D thumbnail for spec:', spec.name, err);
    return '';
  } finally {
    disposableTextures.forEach((t) => t.dispose());
    disposableGeometries.forEach((g) => g.dispose());
    disposableMaterials.forEach((m) => m.dispose());
    if (renderer) {
      renderer.dispose();
      renderer.forceContextLoss();
    }
  }
}

/**
 * Pre-generates and caches thumbnails for all example specs on the homepage.
 */
export function getAllExampleThumbnails(): Record<string, string> {
  const result: Record<string, string> = {};

  examplesManifest.forEach((item) => {
    const spec = BUILTIN_SPECS[item.specId];
    if (spec) {
      result[item.specId] = renderSpecThumbnail(spec, item.defaultSpecies as WoodSpecies);
    }
  });

  return result;
}
