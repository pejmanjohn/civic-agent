import { site } from '../../site.config.ts';
/* /next hands a record to one person and holds it for them, so nothing that only looks around may open it. */
export const GET = () => new Response(`User-agent: *\nDisallow: /next\nAllow: /\n\nSitemap: ${site.address}/sitemap-index.xml\n`);
