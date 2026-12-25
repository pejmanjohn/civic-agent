import sitemap from '@astrojs/sitemap';
import { cpSync, constants, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import { site } from './site.config.ts';
import { listed } from './src/country/listed.ts';

/* /_place is the page the Worker fills for a place with none of its own, /_answer the one for an answer, /_who the one for everybody who decides at an address, and /cards holds what it fills in. */
const places = { name: 'places', hooks: {
  'astro:config:setup': ({ injectRoute }) => { for (const name of ['_place', '_answer', '_who']) injectRoute({ pattern: `/${name}`, entrypoint: `./src/country/${name}.astro` }); },
  'astro:build:done': ({ dir }) => { if (existsSync('../build/cards')) cpSync('../build/cards', fileURLToPath(new URL('cards', dir)), { recursive: true, mode: constants.COPYFILE_FICLONE }); },
} };

/* The Worker draws these when somebody opens them. A search engine takes at most 50,000 addresses in one file. */
const drawn = existsSync(process.env.US_DB ?? '../build/us.db') ? listed().map((id) => `${site.address}/${id}`) : [];

// Pages are written as /answers.html and /answers/<slug>.html and served without
// the extension, so links never end in a slash.
export default defineConfig({
  site: site.address,
  output: 'static',
  trailingSlash: 'never',
  build: { format: 'file', assets: '_a' },
  integrations: [places, sitemap({ filter: (page) => !/\/(404|_place|_answer|_who|design|design-deep)$/.test(page), customPages: drawn, entryLimit: 45_000 })],
  devToolbar: { enabled: false },
  server: { port: 4321 },
});
