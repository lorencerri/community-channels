import { OWNER, VIEW, type Channel, type Overwrite, type Settings } from '../src/pages.ts';
export const NONE: Settings = { added: [], removed: [], active: null, search: null };
export const viewer = (id: string): Overwrite => ({ id, member: true, allow: VIEW, deny: 0n });
export const owner = (id: string): Overwrite => ({ id, member: true, allow: OWNER, deny: 0n });
let clock = 0;
export const category = (id: string, name: string, position = 0): Channel => ({ id, name, kind: 'category', parentId: null, position, createdAt: ++clock, overwrites: [] });
export const page = (id: string, name: string, parentId: string | null, ...overwrites: Overwrite[]): Channel => ({ id, name, kind: 'text', parentId, position: ++clock, createdAt: clock, overwrites });
export const fill = (parentId: string, n: number) => Array.from({ length: n }, (_, i) => page(`${parentId}-${i}`, `filler-${i}`, parentId));
