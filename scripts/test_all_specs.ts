import { generateCutList, exportCutListToMarkdown, exportCutListToCSV } from '../src/engine/cutlist.ts';
import fs from 'fs';

const specs = ['table', 'bookshelf', 'chair', 'round_table', 'credenza', 'corner_shelf', 'piano_coat_rack', 'three_decker'];

console.log('| Spec | Hardwood Parts | Net BF | Rough BF (+20%) | Plywood Parts | Net Area (sq ft) | 4x8 Sheets |');
console.log('|:---|:---:|:---:|:---:|:---:|:---:|:---:|');

for (const s of specs) {
  const json = JSON.parse(fs.readFileSync(`specs/${s}.json`, 'utf8'));
  const rep = generateCutList(json, 'white_oak');
  const md = exportCutListToMarkdown(json, 'white_oak');
  const csv = exportCutListToCSV(rep, json.name);

  console.log(`| ${s.padEnd(15)} | ${String(rep.hardwoodPartsCount).padStart(4)} | ${String(rep.totalBoardFeet).padStart(6)} BF | ${String(rep.estimatedBoardFeetWithWaste).padStart(6)} BF | ${String(rep.plywoodPartsCount).padStart(4)} | ${String(rep.totalPlywoodAreaSqFt).padStart(7)} sq ft | ${String(rep.totalPlywoodSheets).padStart(2)} sheet(s) |`);
}
