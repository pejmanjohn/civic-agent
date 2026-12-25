/* One small file for each state: its school districts and counties, for the comparisons on the home page. */
import { everywhere, near } from '../../../components/home/near.ts';

export const getStaticPaths = () => everywhere().map((state) => ({ params: { state } }));
export const GET = ({ params }: { params: { state: string } }) => new Response(JSON.stringify(near(params.state)), { headers: { 'content-type': 'application/json' } });
