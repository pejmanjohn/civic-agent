/* Puts the map in ../docs/map.png, for the README at the top of the repository. The build draws it as it is that day.
     npm run build:fast && npm run readme-map */
import { copyFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const from = resolve(import.meta.dirname, '../dist/share/map.png'), to = resolve(import.meta.dirname, '../../docs/map.png');
if (!existsSync(from)) { console.error('Build the site first: npm run build:fast'); process.exit(1); }
copyFileSync(from, to);
console.log(`Wrote ${to}`);
