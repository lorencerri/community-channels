import { EMPTY, MANAGE_CHANNEL, OWNER, SEND, VIEW, type Channel, type Overwrite } from '../src/pages.ts';
export const NONE = EMPTY;
/** Pages are closed to everyone who hasn't joined. */
export const closed: Overwrite = { id: '1', member: false, allow: 0n, deny: VIEW | SEND };
/** Owners from 2022 to 2026 could also delete their channel. */
export const oldOwner = (id: string): Overwrite => ({ id, member: true, allow: OWNER | MANAGE_CHANNEL, deny: 0n });
export const viewer = (id: string): Overwrite => ({ id, member: true, allow: VIEW, deny: 0n });
export const owner = (id: string): Overwrite => ({ id, member: true, allow: OWNER, deny: 0n });
let clock = 0;
export const category = (id: string, name: string, position = 0): Channel => ({ id, name, kind: 'category', parentId: null, position, createdAt: ++clock, topic: null, overwrites: [] });
export const page = (id: string, name: string, parentId: string | null, ...overwrites: Overwrite[]): Channel => ({ id, name, kind: 'text', parentId, position: ++clock, createdAt: clock, topic: null, overwrites });
export const fill = (parentId: string, n: number) => Array.from({ length: n }, (_, i) => page(`${parentId}-${i}`, `filler-${i}`, parentId));
