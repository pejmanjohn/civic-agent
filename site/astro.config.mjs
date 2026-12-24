import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { site } from './site.config.ts';

// Pages are written as /answers.html and /answers/<slug>.html and served without
// the extension, so links never end in a slash.
export default defineConfig({
  site: site.address,
  output: 'static',
  trailingSlash: 'never',
  build: { format: 'file', assets: '_a' },
  integrations: [sitemap({ filter: (page) => !/\/(404|design|design-deep)$/.test(page) })],
  devToolbar: { enabled: false },
  server: { port: 4321 },
});
