/* Keeps words that belong together on one line, on every page: school years such as 2025-26, and amounts
   such as $6.0 billion. It looks at text only, never at tags, scripts, styles or the page title. */
import { defineMiddleware } from 'astro:middleware';
import { TOGETHER } from './lib/format.ts';

const SKIP = /<(?<name>script|style|title|textarea|option)\b[\s\S]*?<\/\k<name>>/.source;
const TAG = /<[^>"']*(?:"[^"]*"[^>"']*|'[^']*'[^>"']*)*>/.source;
const PIECES = new RegExp(`(?<tag>${SKIP}|${TAG})|[^<]+`, 'g');

const together = (text: string) => text.replace(TOGETHER, (words) => (words.startsWith('$') ? words.replace(' ', '\u00a0') : `<span class="nb">${words}</span>`));

export const onRequest = defineMiddleware(async (_, next) => {
  const reply = await next();
  if (!reply.headers.get('content-type')?.includes('text/html')) return reply;
  const html = (await reply.text()).replace(PIECES, (all, tag: string | undefined) => (tag === undefined ? together(all) : all));
  return new Response(html, { status: reply.status, headers: reply.headers });
});
