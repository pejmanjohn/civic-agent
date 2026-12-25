/* The coming meetings of a council, for anybody's calendar: civic.sh/ca/fresno/council.ics. */
import type { APIRoute } from 'astro';
import { calendarFile } from '../../../country/council-ics.ts';
import { councilOf } from '../../../country/council.ts';
import { folders } from '../../../country/sources.ts';

export const getStaticPaths = () => folders('').filter((id) => /^[a-z]{2}\/[a-z0-9-]+\/meetings$/.test(id)).map((id) => id.replace(/\/meetings$/, '')).filter((id) => councilOf(id)?.facts.next.length).map((id) => ({ params: { state: id.slice(0, 2), place: id.slice(3) } }));
export const GET: APIRoute = ({ params }) => new Response(calendarFile(councilOf(`${params.state}/${params.place}`)!.facts, new Date()), { headers: { 'Content-Type': 'text/calendar; charset=utf-8' } });
