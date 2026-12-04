import LZString from 'lz-string';
import { FurnitureModel } from '../types/furniture';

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
