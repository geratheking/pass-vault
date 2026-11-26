// One-off: produce a .svault file from dev-seed.json using the app's own CRYPTO,
// so the iOS viewer can be tested end-to-end (same format the vault's "Export iOS" emits).
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { CRYPTO, DEFAULT_SETTINGS } from '../src/shared/crypto.js';
import { SECRET_ALPHABET, SECRET_LENGTH } from '../src/shared/secrets.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const seed = JSON.parse(readFileSync(join(__dirname, '..', 'build-configs', 'dev-seed.json'), 'utf-8'));

const password = seed.password;
const secret = seed.secretKey;

const km = await CRYPTO.importKeyMaterial(password, secret);
const blob = await CRYPTO.encryptPayload(
  { entries: seed.entries || [], settings: { ...DEFAULT_SETTINGS }, _folders: seed._folders || [] },
  km, DEFAULT_SETTINGS.iterations, true
);

const payload = { version: 1, vault: blob };
const out = join(__dirname, '..', 'test-results', 'ios-test.svault');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(payload));
console.log(`wrote ${out}`);
console.log(`password: ${password}`);
console.log(`secret:   ${secret}`);
