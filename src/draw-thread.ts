import { parentPort } from 'node:worker_threads';
import { banner, card } from './animate.ts';
import { render } from './render.ts';

/** Runs in its own thread, so drawing never keeps the bot from answering people. */
const jobs = { banner, card, list: render };
export type Jobs = typeof jobs;
export interface Ask { id: number; kind: keyof Jobs; input: unknown }
export interface Answer { id: number; drawn?: Uint8Array | Uint8Array[]; error?: string }

parentPort!.on('message', async ({ id, kind, input }: Ask) => {
  const answer: Answer = { id };
  try { answer.drawn = await (jobs[kind] as (x: unknown) => Promise<Buffer | Buffer[]>)(input); } catch (e) { answer.error = (e as Error).message; }
  parentPort!.postMessage(answer);
});
