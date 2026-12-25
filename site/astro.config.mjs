import sitemap from '@astrojs/sitemap';
import { cpSync, constants, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import { site } from './site.config.ts';

/* /_place is the page the Worker fills for a place with none of its own, /_who the one for everybody who decides at an address, and /cards holds what it fills in. */
const places = { name: 'places', hooks: {
  'astro:config:setup': ({ injectRoute }) => { for (const name of ['_place', '_who']) injectRoute({ pattern: `/${name}`, entrypoint: `./src/country/${name}.astro` }); },
  'astro:build:done': ({ dir }) => { if (existsSync('../build/cards')) cpSync('../build/cards', fileURLToPath(new URL('cards', dir)), { recursive: true, mode: constants.COPYFILE_FICLONE }); },
} };

// Pages are written as /answers.html and /answers/<slug>.html and served without
// the extension, so links never end in a slash.
export default defineConfig({
  site: site.address,
  output: 'static',
  trailingSlash: 'never',
  build: { format: 'file', assets: '_a' },
  integrations: [places, sitemap({ filter: (page) => !/\/(404|_place|_who|design|design-deep)$/.test(page) })],
  devToolbar: { enabled: false },
  server: { port: 4321 },
});
