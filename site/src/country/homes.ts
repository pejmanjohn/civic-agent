/* The answers of a place for a page that is built ahead, from .astro/homes, which scripts/homes.mjs writes before every build. The Worker
   reads the same files from the site. Without them the page is drawn from the tables, as before. */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { hasHome, linesOf, type HomeFile } from './home.ts';
import { councilOf, squares } from './council.ts';
import { order } from './records.ts';
import { documents } from './rows.ts';
import { byNews, here, slots, trail, week, type Slots } from './slots.ts';
import { inTime } from './gate.ts';
import { dayAt } from './seats.ts';
import { ends, townPage, townSlots, type TownView } from './town.ts';
import { credit } from './twelve.ts';
import type { View } from './types.ts';
import type { Near } from './view.ts';

const FOLDER = resolve(process.env.HOMES ?? '.astro/homes'), read = new Map<string, unknown>();
const load = async <T = HomeFile>(path: string): Promise<T | undefined> => { if (!read.has(path)) { const file = resolve(FOLDER, path.replace('/homes/', '')); read.set(path, existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined); } return read.get(path) as T | undefined; };
/** The parts of a place's page, whichever way it can be drawn. */
export async function parts(v: View, about: Near, today = dayAt(v.card.id)): Promise<Slots> {
  const { card } = v, lines = hasHome(card.kind) ? await linesOf(card.id, load) : undefined;
  if (!lines) return slots(v, about);
  /* What a program knows of its council counts as brought, too. */
  const council = councilOf(card.id), held = { ...v.held, ...(council && squares(council)) }, its = (href: string) => href.startsWith(`/${card.id}/`);
  const papers = order.flatMap((record) => (held[record] && its(held[record].href) ? documents({ held: { [record]: held[record] } }).map((row) => ({ ...row, record, brought: true as const })) : []));
  const lead = v.news.some((n) => its(n.href)) ? byNews(v, about) : undefined, news = lead && { ask: lead.question, say: lead.answer, from: lead.from, link: v.news.find((n) => n.question === lead.question)?.href ?? `/${card.id}` };
  const town: TownView = { card, ...lines, today, week: week(v.council), inside: card.kind === 'county' ? here(v) : '', papers, news, credit: credit(v) };
  return { ...slots(v, about), ...townSlots(town), town: inTime(today, ends(town), (day) => townPage({ ...town, today: day })), trail: trail(card, v.stateName) };
}
