import {
  generateFurnitureModel,
  refineFurnitureModel,
  setApiKey,
  setStudioPasscode
} from '../src/agent/geminiAgent';
import { validateFurnitureSpec } from '../src/engine/validator';
import { generateFurnitureGeometry } from '../src/engine/generator';
import { FurnitureSpec, WoodSpecies } from '../src/types/furniture';

// Minimal browser globals for running geminiAgent in Node
const memStore = new Map<string, string>();
(globalThis as any).window = {};
(globalThis as any).localStorage = {
  getItem: (k: string) => memStore.get(k) ?? null,
  setItem: (k: string, v: string) => { memStore.set(k, v); },
  removeItem: (k: string) => { memStore.delete(k); }
};

interface EvalContext {
  spec: FurnitureSpec;
  geometryParts: ReturnType<typeof generateFurnitureGeometry>['parts'];
}

interface EvalCase {
  name: string;
  prompt: string;
  species?: WoodSpecies;
  refinePrompt?: string;
  check: (initial: EvalContext, refined?: EvalContext) => string[];
}

const EVAL_CASES: EvalCase[] = [
  {
    name: 'basic-mortise-tenon',
    prompt: 'show me a basic mortise and tenon joint',
    species: 'white_oak',
    check: ({ spec, geometryParts }) => {
      const errs: string[] = [];
      const val = validateFurnitureSpec(spec);
      if (!val.valid) errs.push(`Validation errors: ${val.errors.join('; ')}`);
      if (val.warnings.length > 0) errs.push(`Validation warnings: ${val.warnings.join('; ')}`);
      if (!spec.parts.some(p => p.joinery === 'mortise')) errs.push('Missing joinery: "mortise" part');
      if (!spec.parts.some(p => p.joinery === 'tenon')) errs.push('Missing joinery: "tenon" part');
      if (spec.parts.some(p => /\b(cheek|backing|upper|lower|tongue)\b/i.test(p.name))) {
        errs.push(`Split mortise/tenon parts detected: ${spec.parts.map(p => p.name).join(', ')}`);
      }
      if (spec.parts.some(p => /\b(pin|peg|dowel)\b/i.test(p.name))) {
        errs.push(`Unrequested drawbore pins/pegs added: ${spec.parts.map(p => p.name).join(', ')}`);
      }
      const mortisedDef = spec.parts.find(p => p.joinery === 'mortise');
      const tenonedDef = spec.parts.find(p => p.joinery === 'tenon');
      const mortised = mortisedDef ? geometryParts.find(p => p.id === mortisedDef.id) : undefined;
      const tenoned = tenonedDef ? geometryParts.find(p => p.id === tenonedDef.id) : undefined;
      if (!mortised || mortised.geometry.attributes.position.count <= 24) {
        errs.push('Mortise part did not generate recessed pocket geometry');
      }
      if (!tenoned || tenoned.geometry.attributes.position.count <= 24) {
        errs.push('Tenon part did not generate integral tenon geometry');
      }
      return errs;
    }
  },
  {
    name: 'aframe-trestle-mortise-tenon',
    prompt: 'white oak a-frame trestle table with mortise and tenon joints',
    species: 'white_oak',
    check: ({ spec, geometryParts }) => {
      const errs: string[] = [];
      const val = validateFurnitureSpec(spec);
      if (!val.valid) errs.push(`Validation errors: ${val.errors.join('; ')}`);
      if (val.warnings.length > 0) errs.push(`Validation warnings: ${val.warnings.join('; ')}`);
      const angledLegs = spec.parts.filter(p => /leg/i.test(p.name) && p.shape === 'profile');
      if (angledLegs.length < 4) errs.push(`Expected 4 angled profile legs, found ${angledLegs.length}`);
      const stretcherDef = spec.parts.find(p => /stretcher/i.test(p.name) && p.joinery === 'tenon');
      const stretcher = stretcherDef ? geometryParts.find(p => p.id === stretcherDef.id) : undefined;
      if (!stretcher) errs.push('Missing longitudinal stretcher with joinery: "tenon"');
      else if (stretcher.geometry.attributes.position.count <= 24) {
        errs.push('Longitudinal stretcher did not generate integral tenon geometry');
      }
      return errs;
    }
  },
  {
    name: 'aframe-trestle-half-lap',
    prompt: 'a-frame white oak trestle table with half-lap joints between the legs and the rails',
    species: 'white_oak',
    check: ({ spec }) => {
      const errs: string[] = [];
      const val = validateFurnitureSpec(spec);
      if (!val.valid) errs.push(`Validation errors: ${val.errors.join('; ')}`);
      if (val.warnings.length > 0) errs.push(`Validation warnings: ${val.warnings.join('; ')}`);
      const halfLapParts = spec.parts.filter(p => Boolean(p.halfLap));
      if (halfLapParts.length < 4) errs.push(`Expected at least 4 halfLap parts, found ${halfLapParts.length}`);
      if (spec.parts.some(p => /leg/i.test(p.name) && /\b(upper|lower|top|bottom)\b/i.test(p.name))) {
        errs.push('Half-lap legs were split into upper/lower segments');
      }
      return errs;
    }
  },
  {
    name: 'mcm-walnut-credenza-beveled-case',
    prompt: 'make a mid-century walnut credenza with a mitered case and beveled front face, with 6 drawers',
    species: 'walnut',
    refinePrompt: 'make the case plywood',
    check: (initial, refined) => {
      const errs: string[] = [];
      const val = validateFurnitureSpec(initial.spec);
      if (!val.valid) errs.push(`Initial validation errors: ${val.errors.join('; ')}`);
      const casePanels = initial.spec.parts.filter(
        p => p.shape === 'profile' && Boolean(p.bevelFront)
      );
      if (casePanels.length < 4) errs.push(`Expected 4 mitered case panels with bevelFront, found ${casePanels.length}`);
      const chamferedDrawers = initial.spec.parts.filter(
        p => (p.role === 'drawer_front' || /drawer.*front/i.test(p.name)) && p.shape === 'chamfer'
      );
      if (chamferedDrawers.length > 0) {
        errs.push(`Drawer fronts were unexpectedly chamfered: ${chamferedDrawers.map(p => p.name).join(', ')}`);
      }
      if (refined) {
        const valRef = validateFurnitureSpec(refined.spec);
        if (!valRef.valid) errs.push(`Refined validation errors: ${valRef.errors.join('; ')}`);
        const refinedCaseSheet = refined.spec.parts.filter(
          p => p.shape === 'profile' && p.kind === 'sheet'
        );
        if (refinedCaseSheet.length < 4) {
          errs.push(`Expected 4 case panels to become kind: "sheet" after refine, found ${refinedCaseSheet.length}`);
        }
        const refinedChamferedDrawers = refined.spec.parts.filter(
          p => (p.role === 'drawer_front' || /drawer.*front/i.test(p.name)) && p.shape === 'chamfer'
        );
        if (refinedChamferedDrawers.length > 0) {
          errs.push('Drawer fronts became chamfered after "make the case plywood"');
        }
      }
      return errs;
    }
  },
  {
    name: 'table-chamfer-control',
    prompt: 'white oak dining table, 72x36x30',
    species: 'white_oak',
    refinePrompt: 'chamfer the underside edge of the tabletop',
    check: (initial, refined) => {
      const errs: string[] = [];
      const val = validateFurnitureSpec(initial.spec);
      if (!val.valid) errs.push(`Initial validation errors: ${val.errors.join('; ')}`);
      const top0 = initial.spec.parts.find(p => p.role === 'top' || /top/i.test(p.name));
      if (!top0) errs.push('Missing tabletop');
      else if (top0.shape === 'chamfer') errs.push('Added unrequested chamfer to initial tabletop');
      if (refined) {
        const top1 = refined.spec.parts.find(p => p.role === 'top' || /top/i.test(p.name));
        if (!top1 || top1.shape !== 'chamfer' || top1.chamferEdge !== 'bottom') {
          errs.push(`Expected bottom chamfer on tabletop, got shape=${top1?.shape}, edge=${top1?.chamferEdge}`);
        }
      }
      return errs;
    }
  },
  {
    name: 'box-lid-open-close',
    prompt: 'small walnut keepsake box with a hinged lid',
    species: 'walnut',
    refinePrompt: 'open the lid',
    check: (initial, refined) => {
      const errs: string[] = [];
      const val = validateFurnitureSpec(initial.spec);
      if (!val.valid) errs.push(`Initial validation errors: ${val.errors.join('; ')}`);
      if (!initial.spec.parts.some(p => /lid/i.test(p.name) || /lid/i.test(p.subassembly || ''))) {
        errs.push('Missing lid part/subassembly');
      }
      if (refined) {
        const valRef = validateFurnitureSpec(refined.spec);
        if (!valRef.valid) errs.push(`Refined validation errors: ${valRef.errors.join('; ')}`);
        const lidRotated = refined.spec.parts.some(
          p => (/lid/i.test(p.name) || /lid/i.test(p.subassembly || '')) &&
               Boolean(p.rotation && p.rotation.some(r => Math.abs(r) > 1))
        );
        if (!lidRotated) errs.push('Lid did not open (no rotation found on lid parts after "open the lid")');
      }
      return errs;
    }
  },
  {
    name: 'birdhouse-gable-perch',
    prompt: 'cedar birdhouse with pitched gable roof, circular entrance hole, and perch',
    species: 'cedar',
    check: ({ spec }) => {
      const errs: string[] = [];
      const val = validateFurnitureSpec(spec);
      if (!val.valid) errs.push(`Validation errors: ${val.errors.join('; ')}`);
      const hasHole = spec.parts.some(p => Array.isArray(p.holes) && p.holes.some(h => h.shape === 'circle'));
      if (!hasHole) errs.push('Missing circular entrance hole cutout on wall');
      const hasPerch = spec.parts.some(p => p.shape === 'cylinder' || /perch|dowel/i.test(p.name));
      if (!hasPerch) errs.push('Missing perch cylinder/dowel');
      return errs;
    }
  },
  {
    name: 'plywood-thickness-limit',
    prompt: 'solid walnut workbench with thick 1.5 inch top and lower shelf',
    species: 'walnut',
    check: ({ spec }) => {
      const errs: string[] = [];
      const val = validateFurnitureSpec(spec);
      if (!val.valid) errs.push(`Validation errors: ${val.errors.join('; ')}`);
      const thickSheets = spec.parts.filter(p => p.kind === 'sheet' && Math.min(...p.size) > 0.7501);
      if (thickSheets.length > 0) {
        errs.push(`Parts > 3/4" marked as kind: "sheet": ${thickSheets.map(p => p.name).join(', ')}`);
      }
      return errs;
    }
  }
];

function parseArg(prefix: string): string | undefined {
  const hit = process.argv.find(a => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

async function main() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const passcode = process.env.STUDIO_PASSCODE?.trim();
  if (!apiKey && !passcode) {
    console.error('Set GEMINI_API_KEY or STUDIO_PASSCODE in the environment to run live LLM evals.');
    console.error('Example (PowerShell): $env:GEMINI_API_KEY="..."; npm run eval:llm');
    process.exit(1);
  }
  if (apiKey) setApiKey(apiKey);
  if (passcode) setStudioPasscode(passcode);

  const runs = Math.max(1, Number(parseArg('--runs=') || '1'));
  const filter = (parseArg('--filter=') || '').toLowerCase();
  const minPassRate = Number(parseArg('--min-pass-rate=') || (runs > 1 ? '0.85' : '1'));

  const selected = filter
    ? EVAL_CASES.filter(c => c.name.toLowerCase().includes(filter))
    : EVAL_CASES;

  if (selected.length === 0) {
    console.error(`No eval cases matched --filter=${filter}`);
    process.exit(1);
  }

  console.log(`Running ${selected.length} Gemini eval(s) x ${runs} run(s) (min pass rate: ${Math.round(minPassRate * 100)}%)...\n`);

  let totalRuns = 0;
  let passedRuns = 0;

  for (const tc of selected) {
    let casePasses = 0;
    for (let r = 1; r <= runs; r++) {
      totalRuns++;
      const label = runs > 1 ? `${tc.name} [${r}/${runs}]` : tc.name;
      try {
        const gen = await generateFurnitureModel(tc.prompt, tc.species || 'white_oak');
        const initialCtx: EvalContext = {
          spec: gen.spec,
          geometryParts: generateFurnitureGeometry(gen.spec, gen.species).parts
        };

        let refinedCtx: EvalContext | undefined;
        if (tc.refinePrompt) {
          const ref = await refineFurnitureModel(
            tc.refinePrompt,
            gen.spec,
            gen.species,
            [tc.prompt]
          );
          refinedCtx = {
            spec: ref.spec,
            geometryParts: generateFurnitureGeometry(ref.spec, ref.species).parts
          };
        }

        const failures = tc.check(initialCtx, refinedCtx);
        if (failures.length === 0) {
          casePasses++;
          passedRuns++;
          console.log(`PASS  ${label}`);
        } else {
          console.log(`FAIL  ${label}`);
          failures.forEach(f => console.log(`      - ${f}`));
        }
      } catch (err: any) {
        console.log(`ERROR ${label}: ${err?.message || err}`);
      }
    }
    if (runs > 1) {
      console.log(`      => ${tc.name}: ${casePasses}/${runs} passed\n`);
    }
  }

  const rate = totalRuns > 0 ? passedRuns / totalRuns : 0;
  console.log(`\nSummary: ${passedRuns}/${totalRuns} runs passed (${Math.round(rate * 100)}%).`);
  if (rate < minPassRate) {
    process.exitCode = 1;
  }
}

main();
