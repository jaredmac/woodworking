import LZString from 'lz-string';
import { FurnitureModel, FurnitureSpec, WoodSpecies } from '../types/furniture';

export interface SharedCameraState {
  position: [number, number, number];
  target: [number, number, number];
}

export interface SharedPiecePayload {
  spec: FurnitureSpec;
  species: WoodSpecies;
  craftsmanNote?: string;
  camera?: SharedCameraState;
  isOpen?: boolean;
}

/** Compresses a furniture model into a shareable URL hash (`#model=` or `#client=`). */
export function encodeModelToHash(model: FurnitureModel, clientOnly = false): string {
  try {
    const json = JSON.stringify(model);
    const compressed = LZString.compressToEncodedURIComponent(json);
    const prefix = clientOnly ? 'client=' : 'model=';
    return `${window.location.origin}${window.location.pathname}#${prefix}${compressed}`;
  } catch (e) {
    console.error('Failed to encode model to URL', e);
    return window.location.href;
  }
}

/** Compresses a FurnitureSpec + species + optional camera view into a single shareable `#model=` URL. */
export function encodeSharedPieceToHash(payload: SharedPiecePayload): string {
  try {
    const { sourceScript: _omit, ...compactSpec } = payload.spec;
    const round3 = (arr: [number, number, number]): [number, number, number] => [
      Math.round(arr[0] * 100) / 100,
      Math.round(arr[1] * 100) / 100,
      Math.round(arr[2] * 100) / 100,
    ];
    const compactPayload: Record<string, unknown> = {
      v: 2,
      spec: compactSpec,
      species: payload.species,
      craftsmanNote: payload.craftsmanNote,
    };
    if (payload.camera) {
      compactPayload.camera = {
        position: round3(payload.camera.position),
        target: round3(payload.camera.target),
      };
    }
    if (payload.isOpen) {
      compactPayload.isOpen = true;
    }
    const compressed = LZString.compressToEncodedURIComponent(JSON.stringify(compactPayload));
    return `${window.location.origin}${window.location.pathname}#model=${compressed}`;
  } catch (e) {
    console.error('Failed to encode shared piece to URL', e);
    return window.location.href;
  }
}

/** Decodes a compressed furniture spec + species from `window.location.hash` (`#model=` or `#client=`). */
export function decodeSharedPieceFromHash(): SharedPiecePayload | null {
  try {
    const hash = window.location.hash;
    if (!hash || hash.length < 3) return null;

    let dataPart = '';
    if (hash.startsWith('#model=')) {
      dataPart = hash.slice('#model='.length);
    } else if (hash.startsWith('#client=')) {
      dataPart = hash.slice('#client='.length);
    } else {
      return null;
    }

    if (!dataPart) return null;
    const decompressed = LZString.decompressFromEncodedURIComponent(dataPart);
    if (!decompressed) return null;

    const parsed = JSON.parse(decompressed);
    if (parsed && parsed.spec && Array.isArray(parsed.spec.parts)) {
      const cam =
        parsed.camera &&
        Array.isArray(parsed.camera.position) &&
        parsed.camera.position.length === 3 &&
        Array.isArray(parsed.camera.target) &&
        parsed.camera.target.length === 3
          ? {
              position: parsed.camera.position.map(Number) as [number, number, number],
              target: parsed.camera.target.map(Number) as [number, number, number],
            }
          : undefined;
      return {
        spec: parsed.spec as FurnitureSpec,
        species: (parsed.species as WoodSpecies) || 'walnut',
        craftsmanNote: typeof parsed.craftsmanNote === 'string' ? parsed.craftsmanNote : undefined,
        camera: cam,
        isOpen: Boolean(parsed.isOpen),
      };
    }
    if (parsed && Array.isArray(parsed.parts)) {
      return {
        spec: parsed as FurnitureSpec,
        species: 'walnut',
      };
    }
    return null;
  } catch (e) {
    console.warn('Failed to parse shared piece from URL hash', e);
    return null;
  }
}

/** Decodes a compressed furniture model and client-view flag from `window.location.hash`. */
export function decodeModelFromHash(): { model: FurnitureModel | null; isClientView: boolean } {
  try {
    const hash = window.location.hash;
    if (!hash || hash.length < 3) return { model: null, isClientView: false };

    let isClientView = false;
    let dataPart = '';

    if (hash.startsWith('#client=')) {
      isClientView = true;
      dataPart = hash.slice('#client='.length);
    } else if (hash.startsWith('#model=')) {
      dataPart = hash.slice('#model='.length);
    } else {
      return { model: null, isClientView: false };
    }

    if (!dataPart) return { model: null, isClientView };

    const decompressed = LZString.decompressFromEncodedURIComponent(dataPart);
    if (!decompressed) return { model: null, isClientView };

    const parsed = JSON.parse(decompressed) as FurnitureModel;
    return { model: parsed, isClientView };
  } catch (e) {
    console.warn('Failed to parse model from URL hash', e);
    return { model: null, isClientView: false };
  }
}
