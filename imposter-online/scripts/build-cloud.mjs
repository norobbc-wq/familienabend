import { readFile, mkdir, writeFile } from 'node:fs/promises';
const directory = 'artifacts/cloud';
await mkdir(directory, { recursive: true });
const words = JSON.parse(await readFile('data/words.json', 'utf8'));
const game = (await readFile('game.mjs', 'utf8'))
  .replace("import { readFileSync } from 'node:fs';", '')
  .replace(/const WORDS = JSON.parse\(readFileSync\(new URL\('\.\/data\/words\.json', import\.meta\.url\)\)\);/, 'const WORDS = ' + JSON.stringify(words) + ';');
if (game.includes('readFileSync')) throw new Error('Unresolved filesystem access in cloud bundle');
const handler = (await readFile('cloud/handler.mjs', 'utf8')).replace("from '../game.mjs'", "from './game.mjs'");
await writeFile(directory + '/game.mjs', game);
await writeFile(directory + '/handler.mjs', handler);
await writeFile(directory + '/index.mjs', `import { createCloudHandler } from './handler.mjs';
const baseUrl = Deno.env.get('SUPABASE_URL');
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
if (!baseUrl || !serviceKey) throw new Error('Missing storage configuration');
Deno.serve(createCloudHandler({ baseUrl, serviceKey }));
`);
console.log('Prepared cloud function source in ' + directory);
