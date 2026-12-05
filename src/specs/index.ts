import tableSpec from './table.json';
import bookshelfSpec from './bookshelf.json';
import chairSpec from './chair.json';
import roundTableSpec from './round_table.json';
import credenzaSpec from './credenza.json';
import cornerShelfSpec from './corner_shelf.json';
import { FurnitureSpec } from '../types/furniture';

/** Map of built-in starter furniture specifications keyed by template id. */
export const BUILTIN_SPECS: Record<string, FurnitureSpec> = {
  'credenza': credenzaSpec as unknown as FurnitureSpec,
  'table': tableSpec as unknown as FurnitureSpec,
  'bookshelf': bookshelfSpec as unknown as FurnitureSpec,
  'chair': chairSpec as unknown as FurnitureSpec,
  'round_table': roundTableSpec as unknown as FurnitureSpec,
  'corner_shelf': cornerShelfSpec as unknown as FurnitureSpec,
};

/** Ordered list of built-in starter templates shown in the UI. */
export const SPEC_LIST = [
  { id: 'credenza', name: 'Credenza' },
  { id: 'table', name: 'Dining Table' },
  { id: 'bookshelf', name: 'Bookshelf' },
  { id: 'chair', name: 'Dining Chair' },
  { id: 'round_table', name: 'Round Table' },
  { id: 'corner_shelf', name: 'Corner Shelf' },
];
