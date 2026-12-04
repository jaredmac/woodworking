import { exportCutListToMarkdown } from '../src/engine/cutlist.ts';
import fs from 'fs';

const json = JSON.parse(fs.readFileSync('specs/table.json', 'utf8'));
const md = exportCutListToMarkdown(json, 'white_oak');
const shoppingIdx = md.indexOf('## 🛒 Lumber Yard Shopping List');
console.log(md.slice(shoppingIdx));
