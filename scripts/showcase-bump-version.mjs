// After every edit of public/showcase/showcase.js: stamp its content hash into index.html
// (showcase.js?v=<16 hex>), so browsers and the "new version" bar pick up the change.
// Usage: node scripts/showcase-bump-version.mjs   (prints the new hash)
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const js = readFileSync(root + 'public/showcase/showcase.js', 'utf8');
const hash = createHash('sha256').update(js.replace(/\r\n/g, '\n')).digest('hex').slice(0, 16);
const page = root + 'public/showcase/index.html';
const html = readFileSync(page, 'utf8');
if (!/showcase\.js\?v=[a-f0-9]{16}/.test(html)) throw new Error('index.html has no showcase.js?v=<hash> to update');
writeFileSync(page, html.replace(/showcase\.js\?v=[a-f0-9]{16}/, 'showcase.js?v=' + hash));
console.log(hash);
