/* The two pages an agent is sent to, and the person before it: /start and /keep-going. A browser shows them as plain text.
   They name the one commit that this site was built from, so that what people read before they paste a line is what runs. With
   no such commit they say main, and scripts/ready.mjs lets nobody publish that. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { APIRoute } from 'astro';
import { program } from '../../scripts/program.mjs';

const { commit, date } = program(resolve('..'));            // Said here, because the build puts this code into a file somewhere else.
const day = new Date((date ?? new Date().toISOString().slice(0, 10)) + 'T12:00:00Z').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });

export const getStaticPaths = () => ['start', 'keep-going'].map((page) => ({ params: { page } }));
export const GET: APIRoute = ({ params }) => new Response(readFileSync(resolve(`../docs/${params.page}.md`), 'utf8').replaceAll('{commit}', commit ?? 'main').replaceAll('{date}', day));
