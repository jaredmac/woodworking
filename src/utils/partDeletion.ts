import { FurnitureSpec, PartDef } from '../types/furniture';
import { validateFurnitureSpec } from '../engine/validator';

export interface DeleteAnalysis {
  nextSpec: FurnitureSpec;
  removedParts: PartDef[];
  removedNames: string[];
  requiresConfirmation: boolean;
  reasons: string[];
}

const CORE_STRUCTURAL_PART_RE = /\b(leg|legs|post|posts|foot|feet|top|tabletop|desktop|seat|apron|side\s*panel|end\s*panel)\b/i;

/**
 * Simulates removing the given part IDs from `spec` and checks whether the
 * deletion breaks structural/assembly rules or removes core structural parts
 * that Gemini is likely to regenerate on the next refinement.
 */
export function analyzePartDeletion(
  spec: FurnitureSpec,
  partIdsToDelete: string[]
): DeleteAnalysis | null {
  const deleteSet = new Set(partIdsToDelete);
  const removedParts = spec.parts.filter(p => deleteSet.has(p.id));
  if (removedParts.length === 0) return null;

  const removedNames = removedParts.map(p => p.name || p.id);
  const nextSpec: FurnitureSpec = {
    ...spec,
    parts: spec.parts.filter(p => !deleteSet.has(p.id))
  };

  const reasons: string[] = [];

  if (nextSpec.parts.length === 0) {
    reasons.push('Removing all remaining parts will leave an empty model.');
  } else {
    const before = validateFurnitureSpec(spec);
    const after = validateFurnitureSpec(nextSpec);
    const beforeIssues = new Set([...before.errors, ...before.warnings]);
    const newIssues = [...after.errors, ...after.warnings].filter(
      msg => !beforeIssues.has(msg)
    );
    reasons.push(...newIssues);

    const structuralRemoved = removedParts.filter(p =>
      CORE_STRUCTURAL_PART_RE.test(p.name || p.id || '')
    );
    if (structuralRemoved.length > 0 && newIssues.length === 0) {
      const names = structuralRemoved.map(p => p.name || p.id).join(', ');
      reasons.push(
        `Removing core structural part(s) (${names}) may leave the piece incomplete, so it may be regenerated on your next edit.`
      );
    }
  }

  return {
    nextSpec,
    removedParts,
    removedNames,
    requiresConfirmation: reasons.length > 0,
    reasons
  };
}
