import { FurnitureSpec, WoodSpecies } from '../types/furniture';
import { specToScript } from '../engine/dsl';

export interface SavedModelEntry {
  id: string;
  name: string;
  spec: FurnitureSpec;
  species: WoodSpecies;
  craftsmanNote: string;
  thumbnailDataUrl?: string;
  sourceExampleId?: string;
  archived?: boolean;
  openGroupKeys?: string[];
  isExploded?: boolean;
  updatedAt: string;
}

const SAVED_MODELS_KEY = 'woodworking_saved_models_v1';

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch (_) {}
  return null;
}

/**
 * Returns all user-saved custom woodworking models from localStorage, newest first.
 */
export function listSavedModels(): SavedModelEntry[] {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(SAVED_MODELS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item: any) => item && typeof item.id === 'string' && item.spec && Array.isArray(item.spec.parts)
    );
  } catch (_) {
    return [];
  }
}

/**
 * Saves a new custom model or updates an existing saved model in localStorage.
 */
export function saveModelToLibrary(input: {
  id?: string | null;
  name: string;
  spec: FurnitureSpec;
  species: WoodSpecies;
  craftsmanNote: string;
  thumbnailDataUrl?: string;
  sourceExampleId?: string;
  archived?: boolean;
  openGroupKeys?: string[];
  isExploded?: boolean;
}): SavedModelEntry {
  const storage = getStorage();
  const existing = listSavedModels();
  const now = new Date().toISOString();
  const cleanName = input.name.trim() || input.spec.name || 'Custom Woodwork';

  const specWithScript: FurnitureSpec = {
    ...input.spec,
    name: cleanName,
    sourceScript: specToScript(input.spec)
  };

  const entryId =
    input.id && existing.some(e => e.id === input.id)
      ? input.id
      : `saved_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const prev = existing.find(e => e.id === entryId);
  const entry: SavedModelEntry = {
    id: entryId,
    name: cleanName,
    spec: specWithScript,
    species: input.species,
    craftsmanNote: input.craftsmanNote,
    thumbnailDataUrl: input.thumbnailDataUrl || prev?.thumbnailDataUrl,
    sourceExampleId: input.sourceExampleId ?? prev?.sourceExampleId,
    archived: input.archived ?? prev?.archived,
    openGroupKeys: input.openGroupKeys !== undefined ? input.openGroupKeys : prev?.openGroupKeys,
    isExploded: input.isExploded !== undefined ? input.isExploded : prev?.isExploded,
    updatedAt: now
  };

  const next = [entry, ...existing.filter(e => e.id !== entryId)].slice(0, 30);
  if (storage) {
    try {
      storage.setItem(SAVED_MODELS_KEY, JSON.stringify(next));
    } catch (_) {
      // If quota exceeded due to thumbnails, retry without thumbnails
      const compact = next.map(({ thumbnailDataUrl: _drop, ...rest }) => rest);
      storage.setItem(SAVED_MODELS_KEY, JSON.stringify(compact));
    }
  }
  return entry;
}

/**
 * Removes a saved model from localStorage by id.
 */
export function deleteSavedModel(id: string): SavedModelEntry[] {
  const storage = getStorage();
  const next = listSavedModels().filter(e => e.id !== id);
  if (storage) {
    storage.setItem(SAVED_MODELS_KEY, JSON.stringify(next));
  }
  return next;
}

/**
 * Renames a saved model in localStorage by id.
 */
export function renameSavedModel(id: string, nextName: string): SavedModelEntry[] {
  const trimmed = nextName.trim();
  const existing = listSavedModels();
  if (!trimmed) return existing;
  const target = existing.find(e => e.id === id);
  if (!target) return existing;
  saveModelToLibrary({
    id: target.id,
    name: trimmed,
    spec: target.spec,
    species: target.species,
    craftsmanNote: target.craftsmanNote,
    thumbnailDataUrl: target.thumbnailDataUrl,
    sourceExampleId: target.sourceExampleId,
    archived: target.archived,
    openGroupKeys: target.openGroupKeys,
    isExploded: target.isExploded,
  });
  return listSavedModels();
}

/**
 * Sets or clears the archived flag on a saved model in localStorage.
 */
export function setSavedModelArchived(id: string, archived: boolean): SavedModelEntry[] {
  const storage = getStorage();
  const next = listSavedModels().map((entry) =>
    entry.id === id ? { ...entry, archived } : entry
  );
  if (storage) {
    storage.setItem(SAVED_MODELS_KEY, JSON.stringify(next));
  }
  return next;
}
