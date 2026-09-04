// Copy the repository LICENSE into public/ so the deployed site serves it as a
// plain file at /LICENSE (linked from the sitemap and the licence page).
import { copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
copyFileSync(join(root, '..', 'LICENSE'), join(root, 'public', 'LICENSE'));
