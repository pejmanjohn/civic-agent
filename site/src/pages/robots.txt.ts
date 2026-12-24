import { site } from '../../site.config.ts';
export const GET = () => new Response(`User-agent: *\nAllow: /\n\nSitemap: ${site.address}/sitemap-index.xml\n`);
