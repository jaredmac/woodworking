import fs from 'fs';
const specs = ['table', 'bookshelf', 'chair', 'round_table', 'credenza', 'corner_shelf', 'piano_coat_rack', 'three_decker'];
for (const s of specs) {
  const json = JSON.parse(fs.readFileSync('specs/' + s + '.json', 'utf8'));
  console.log('=== ' + s + ' ===');
  const ply = [];
  const hard = [];
  for (const p of json.parts) {
    if (p.role === 'glazing' || p.material === 'acrylic' || p.material === 'brass') continue;
    const sorted = [...p.size].sort((a,b) => a - b);
    const w = sorted[1];
    if (w > 10.0 || (p.material && p.material.toLowerCase().includes('plywood'))) {
      ply.push({ id: p.id, dims: sorted, role: p.role });
    } else {
      hard.push({ id: p.id, dims: sorted, role: p.role });
    }
  }
  console.log(`Plywood (>10"): ${ply.length} parts -> ${ply.slice(0, 5).map(x => `${x.id}(w=${x.dims[1]})`).join(', ')}`);
  console.log(`Hardwood (<=10"): ${hard.length} parts -> ${hard.slice(0, 5).map(x => `${x.id}(w=${x.dims[1]})`).join(', ')}`);
}
