import spec_0 from './credenza.json';
import spec_1 from './table.json';
import spec_2 from './bookshelf.json';
import spec_3 from './chair.json';
import spec_4 from './round_table.json';
import spec_5 from './corner_shelf.json';
import spec_6 from './modern_open_tunnel_side_table.json';
import spec_7 from './shaker_platform_bed.json';
import spec_8 from './shaker_writing_desk.json';
import spec_9 from './modern_maple_desk.json';
import spec_10 from './cherry_shaker_table.json';
import spec_11 from './walnut_credenza.json';
import spec_12 from './dovetailed_jewelry_box_2.json';
import spec_13 from './glass_top_coffee_table.json';
import examplesList from './examples.json';
import { FurnitureSpec } from '../types/furniture';

/** Map of built-in starter furniture specifications keyed by template id. */
export const BUILTIN_SPECS: Record<string, FurnitureSpec> = {
  'credenza': spec_0 as unknown as FurnitureSpec,
  'table': spec_1 as unknown as FurnitureSpec,
  'bookshelf': spec_2 as unknown as FurnitureSpec,
  'chair': spec_3 as unknown as FurnitureSpec,
  'round_table': spec_4 as unknown as FurnitureSpec,
  'corner_shelf': spec_5 as unknown as FurnitureSpec,
  'modern_open_tunnel_side_table': spec_6 as unknown as FurnitureSpec,
  'shaker_platform_bed': spec_7 as unknown as FurnitureSpec,
  'shaker_writing_desk': spec_8 as unknown as FurnitureSpec,
  'modern_maple_desk': spec_9 as unknown as FurnitureSpec,
  'cherry_shaker_table': spec_10 as unknown as FurnitureSpec,
  'walnut_credenza': spec_11 as unknown as FurnitureSpec,
  'dovetailed_jewelry_box_2': spec_12 as unknown as FurnitureSpec,
  'glass_top_coffee_table': spec_13 as unknown as FurnitureSpec,
};

/** Ordered list of built-in starter templates shown in the UI. */
export const SPEC_LIST = examplesList.map((item) => ({
  id: item.specId,
  name: item.title,
}));
