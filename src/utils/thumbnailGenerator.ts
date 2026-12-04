import * as THREE from 'three';
import { FurnitureSpec, WoodSpecies } from '../types/furniture';
import { generateFurnitureGeometry } from '../engine/generator';
import { createWoodTexture } from '../engine/materials';
import { BUILTIN_SPECS } from '../specs';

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
  const cacheKey = `v3_${spec.name}_${species}_${spec.rotation || 0}_${width}x${height}`;
  if (thumbnailMemoryCache[cacheKey]) {
    return thumbnailMemoryCache[cacheKey];
  }

  // Create an offscreen canvas
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  let renderer: THREE.WebGLRenderer | null = null;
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
    scene.background = new THREE.Color('#f5f4ef');

    // Studio Gallery Lighting (Warm, balanced, and high-fidelity)
    const ambientLight = new THREE.AmbientLight(0xfff8f0, 0.65);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.25);
    dirLight.position.set(45, 70, -50);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    dirLight.shadow.camera.far = 300;
    dirLight.shadow.camera.left = -60;
    dirLight.shadow.camera.right = 60;
    dirLight.shadow.camera.top = 60;
    dirLight.shadow.camera.bottom = -60;
    dirLight.shadow.bias = -0.0001;
    scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight(0xfff3e6, 0.35);
    fillLight.position.set(-30, 40, 40);
    scene.add(fillLight);

    // Ground plane for soft contact shadow
    const groundGeo = new THREE.PlaneGeometry(300, 300);
    const groundMat = new THREE.ShadowMaterial({ opacity: 0.24 });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.01;
    ground.receiveShadow = true;
    scene.add(ground);

    // Generate Geometry & Textures
    const { parts } = generateFurnitureGeometry(spec, species);
    const textureData = createWoodTexture(species);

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
        const activeDiffuse = part.isPlywood ? textureData.plywoodDiffuse : textureData.diffuse;
        const activeBump = part.isPlywood ? textureData.plywoodBump : textureData.bump;
        const activeRoughness = part.isPlywood ? textureData.plywoodRoughness : textureData.roughness;

        mat = new THREE.MeshStandardMaterial({
          map: activeDiffuse,
          bumpMap: activeBump,
          bumpScale: part.isPlywood ? 0.0012 : 0.0028,
          roughnessMap: activeRoughness,
          roughness: part.isPlywood ? 0.55 : 0.65,
          metalness: 0.02,
        });
      }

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

    // Compute exact bounding box in world space after all rotations
    modelGroup.updateMatrixWorld(true);
    const bbox = new THREE.Box3().setFromObject(modelGroup);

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

  const specsToRender: { id: string; species: WoodSpecies }[] = [
    { id: 'piano_coat_rack', species: 'white_oak' },
    { id: 'credenza', species: 'walnut' },
    { id: 'table', species: 'white_oak' },
    { id: 'bookshelf', species: 'white_oak' },
    { id: 'chair', species: 'white_oak' },
    { id: 'round_table', species: 'cherry' },
    { id: 'corner_shelf', species: 'maple' },
    { id: 'three_decker', species: 'pine' },
  ];

  specsToRender.forEach(({ id, species }) => {
    const spec = BUILTIN_SPECS[id];
    if (spec) {
      result[id] = renderSpecThumbnail(spec, species);
    }
  });

  return result;
}
