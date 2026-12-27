import type { CardFacts } from './animate.ts';
import type { Channel } from './pages.ts';

/** What a command answers, before it's turned into a Discord message. */
export interface Press { label: string; id: string; quiet?: boolean }
export interface Reply {
  text?: string; title?: string; body?: string; footer?: string;
  /** Shows Professor Helper. */
  picture?: boolean;
  /** An animated card of a page. */
  card?: CardFacts;
  buttons?: Press[]; links?: { label: string; url: string }[]; choices?: { name: string; value: string }[];
  /** Only the person who used the command sees it. */
  hidden?: boolean;
  /** Changes the message whose button was tapped, instead of adding one. */
  replaces?: boolean;
  /** The search results need another look. */
  refresh?: boolean;
}
export interface Call {
  command: string; sub?: string; options: Record<string, string | undefined>; serverId: string; channelId: string;
  user: { id: string; name: string; roles: string[]; serverManager: boolean; moderator: boolean; joinedAt: number | null };
}

export const no = (text: string): Reply => ({ text: `> ${text}`, hidden: true });
export const members = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'member' : 'members'}`;
/** Shows a page name as it is, without Discord turning parts of it into formatting. */
export const plain = (s: string) => s.replace(/[\\*_`~|<>[\]()#@]/g, '\\$&');
export const link = (p: Channel) => `<#${p.id}>`;
export const joinButton = (p: Channel, label = 'Join Page'): Press => ({ label, id: `join_${p.id}` });
