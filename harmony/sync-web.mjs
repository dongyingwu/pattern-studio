// Copies the web app (../src) into the HarmonyOS project as rawfile/www.
// Run before each build: node harmony/sync-web.mjs   (or: npm run harmony:web)
import { cpSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const from = join(here, '..', 'src');
const to = join(here, 'entry', 'src', 'main', 'resources', 'rawfile', 'www');
if (!existsSync(join(from, 'index.html'))) throw new Error(`No web app at ${from}`);
rmSync(to, { recursive: true, force: true });
cpSync(from, to, { recursive: true });
console.log(`Copied ${from} -> ${to}`);
