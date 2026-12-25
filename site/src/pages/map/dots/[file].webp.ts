/* The dots of each map of dots. See src/charts/dotmap-ink.ts. */
import { dotFiles } from '../../../charts/dotmap-files.ts';

export const getStaticPaths = async () => (await dotFiles()).map((f) => ({ params: { file: f.name }, props: { body: f.body } }));
export const GET = ({ props }: { props: { body: Buffer } }) => new Response(new Uint8Array(props.body), { headers: { 'content-type': 'image/webp' } });
