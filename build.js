import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync, existsSync, readdirSync, watch, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { CRYPTO, DEFAULT_SETTINGS } from './src/shared/crypto.js';
import { SECRET_ALPHABET, SECRET_LENGTH } from './src/shared/secrets.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CONFIG_DIR = join(__dirname, 'build-configs');

const PKG = JSON.parse(readFileSync(join(__dirname, 'package.json'), 'utf-8'));
const APP_VERSION = PKG.version;
const REPO_URL = PKG.homepage;

const OPTIONAL_MODULES = [
  'advancedSearch', 'filtering', 'sorting', 'folders',
  'importExport', 'iosExport', 'batchActions', 'viewSettings', 'sessionManager',
];

// hosted: the online generator (dist/web/generator/) with the ? popover + Download button.
const OPTIONAL_FEATURES = ['readonly', 'hosted'];
// Dev flags, emitted as bare defines (e.g. autoUnlock → AUTO_UNLOCK).
const DEV_FEATURES = ['autoUnlock'];

const buildTargets = {
  vault: {
    entryPoint: join(__dirname, 'src', 'vault', 'main.js'),
    template: join(__dirname, 'src', 'vault', 'template.html'),
    prodOut: join(__dirname, 'dist', 'vault-generator.html'),
    devOut: join(__dirname, 'dist', 'dev.html'),
    webOut: join(__dirname, 'dist', 'web', 'generator', 'index.html'),
    styles: [
      { marker: '<!-- SHARED_STYLES -->', css: join(__dirname, 'src', 'vault', 'styles.css') },
    ],
  },
  ios: {
    entryPoint: join(__dirname, 'src', 'ios', 'main.js'),
    template: join(__dirname, 'src', 'ios', 'template.html'),
    prodOut: join(__dirname, 'dist', 'ios-viewer.html'),
    devOut: join(__dirname, 'dist', 'ios-viewer.dev.html'),
    webOut: join(__dirname, 'dist', 'web', 'viewer', 'index.html'),
    styles: [
      { marker: '<!-- SHARED_STYLES -->', css: join(__dirname, 'src', 'vault', 'styles.css') },
      { marker: '<!-- IOS_STYLES -->', css: join(__dirname, 'src', 'ios', 'styles.css') },
    ],
  },
};

function parseArgs() {
  const args = process.argv.slice(2);
  return {
    configName: args.find(a => !a.startsWith('--')) || null,
    watch: args.includes('--watch'),
    seed: args.includes('--seed'),
  };
}
function loadConfig(name) {
  if (!name) fail(`missing config name.`);

  const path = join(CONFIG_DIR, `${name}.json`);
  if (!existsSync(path)) {
    fail(`config not found: build-configs/${name}.json`);
  }

  const [ target, env ] = name.split('.');
  if (!target || !env) {
    fail(`failed to get target || env from ${name} config`);
  }

  let buildConfig;

  try {
    buildConfig = JSON.parse(readFileSync(path, 'utf-8'));
  } catch (e) {
    fail(`invalid JSON ${name}.json\n${e.message}`);
  }
  return {
    target, env,
    modules: buildConfig.modules || {},
    features: buildConfig.features || {},
    devFeatures: buildConfig.devFeatures || {},
  };
}

function resolveAllowlist(known, provided, label) {
  const resolved = {};
  for (const k of known) resolved[k] = false;
  for (const [k, v] of Object.entries(provided || {})) if (k in resolved) resolved[k] = Boolean(v);

  const unknown = Object.keys(provided || {}).filter(k => !known.includes(k));
  if (unknown.length) {
    console.warn(`build: warning - unknown ${label}s, ignored: ${unknown.join(', ')}`);
  }
  return resolved;
}

function loadSeed(target, env) {
  if (env !== 'dev') fail('--seed is only allowed with dev configs');
  if (target === 'ios') fail('--seed is not supported for the ios target yet (no DEV bypass in src/ios)');

  const seedData = join(CONFIG_DIR, 'dev-seed.json');
  if (!existsSync(seedData)) fail('dev-seed.json not found');

  try {
    return JSON.parse(readFileSync(seedData, 'utf-8'));
  } catch (e) {
    fail(`dev-seed.json - invalid JSON\n${e.message}`);
  }
}

function randomFrom(alphabet, length) {
  // Rejection sampling: skip bytes that would make some letters more likely (modulo bias).
  const n = alphabet.length;
  const limit = 256 - (256 % n); // largest multiple of the alphabet length that fits in a byte
  let s = '';
  while (s.length < length) {
    const bytes = crypto.getRandomValues(new Uint8Array(length - s.length));
    for (const b of bytes) if (b < limit) s += alphabet[b % n];
  }
  return s;
}

// Encrypt the seed with the app's own CRYPTO module,
// so the crypto params stay in one place (src/shared/crypto.js).
async function prepareSeed(seedData) {
  let password = seedData.password || null;
  let secret = seedData.secretKey || null;
  if (!password || !secret) {
    password = password || randomFrom('abcdefghjkmnpqrstuvwxyz23456789', 16);
    secret = secret || randomFrom(SECRET_ALPHABET, SECRET_LENGTH);
    console.log(`seed: generated demo credentials - password: ${password}   key: ${secret}`);
  }
  const km = await CRYPTO.importKeyMaterial(password, secret);
  const blob = await CRYPTO.encryptPayload(
    { entries: seedData.entries || [], settings: { ...DEFAULT_SETTINGS }, _folders: seedData._folders || [] },
    km, DEFAULT_SETTINGS.iterations, true
  );
  return { blobText: JSON.stringify(blob), credentials: { password, secret } };
}

function buildDefines(modules, features, devFeatures, dev) {
  const defines = {};

  for (const key of OPTIONAL_MODULES) {
    defines[`FEATURE_${key.toUpperCase()}`] = JSON.stringify(!!modules[key]);
  }

  for (const key of OPTIONAL_FEATURES) {
    defines[key.toUpperCase()] = JSON.stringify(!!features[key]);
  }

  for (const key of DEV_FEATURES) {
    const name = key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase(); // autoUnlock → AUTO_UNLOCK
    defines[name] = JSON.stringify(!!devFeatures[key]);
  }

  defines['DEV'] = JSON.stringify(dev);
  return defines;
}

function esbuildOptions(entry, defines, minify) {
  return {
    entryPoints: [entry],
    bundle: true,
    format: 'iife',
    minify,
    write: false,
    platform: 'browser',
    target: ['chrome120', 'firefox120', 'safari17'],
    define: defines,
  };
}

function injectStyles(html, styles) {
  for (const { marker, css } of styles || []) {
    if (!html.includes(marker)) continue;
    const text = existsSync(css) ? readFileSync(css, 'utf-8') : '';
    // Use a function so the CSS is inserted as-is; a string replacement
    // would expand $& / $' / $$ sequences inside it.
    html = html.replace(marker, () => `<style>\n${text}\n</style>`);
  }
  return html;
}

// Disabled modules also drop their HTML: strip the <!--FEATURE:key-->…<!--/FEATURE:key--> blocks.
function stripFeatureSections(html, modules) {
  for (const [key, enabled] of Object.entries(modules)) {
    if (enabled) continue;
    const re = new RegExp(`<!--FEATURE:${key}-->[\\s\\S]*?<!--/FEATURE:${key}-->`, 'g');
    html = html.replace(re, '');
  }
  // Drop leftover markers for enabled features.
  return html.replace(/<!--\/?FEATURE:[a-zA-Z]+-->/g, '');
}

function injectAndWrite(jsCode, templatePath, outPath, sections, styles, seedBlobText) {
  let html;

  if (existsSync(templatePath)) {
    html = readFileSync(templatePath, 'utf-8');
  } else {
    fail(`${templatePath}  template not found`);
  }

  html = stripFeatureSections(html, sections);
  html = injectStyles(html, styles);
  html = html.replaceAll('{{APP_VERSION}}', () => APP_VERSION).replaceAll('{{REPO_URL}}', () => REPO_URL);
  if (seedBlobText) {
    const re = /(<script[^>]*id="vault-encrypted-data"[^>]*>)[\s\S]*?(<\/script>)/i;
    if (!re.test(html)) fail('template has no <script id="vault-encrypted-data"> tag - cannot inject seed');
    html = html.replace(re, (m, open, close) => `${open}\n${seedBlobText}\n${close}`);
  }
  const scriptTag = `\n<script>\n${jsCode}\n<\/script>\n`;
  // Use a function so the bundle is inserted as-is; a string replacement
  // would expand $& / $' / $$ sequences and corrupt the code.
  html = html.replace('</body>', () => scriptTag + '</body>');
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, html, 'utf-8');
}

function prepareBuild(opts) {
  const config = loadConfig(opts.configName);
  const buildTarget = buildTargets[config.target];
  if (!buildTarget || !existsSync(buildTarget.entryPoint)) {
    fail(`entry not found (${buildTarget && buildTarget.entryPoint})`);
  }

  const modules = resolveAllowlist(OPTIONAL_MODULES, config.modules, 'module');
  const features = resolveAllowlist(OPTIONAL_FEATURES, config.features, 'feature');
  const devFeatures = resolveAllowlist(DEV_FEATURES, config.devFeatures, 'devFeature');

  const seedData = opts.seed ? loadSeed(config.target, config.env) : null;

  return { config, buildTarget, seedData, modules, features, devFeatures };
}

async function prepareSeededBuild(prepared) {
  // Encrypt the seed once so one-shot and watch builds inject the same blob.
  let seedBlobText = null;
  let credentials = null;
  if (prepared.seedData) {
    const seeded = await prepareSeed(prepared.seedData);
    seedBlobText = seeded.blobText;
    credentials = seeded.credentials;
  }
  return { seedBlobText, credentials };
}

async function buildComponent(opts) {
  const prepared = prepareBuild(opts);
  const { config, buildTarget, modules, features, devFeatures } = prepared;
  const dev = config.env === 'dev';

  const defines = buildDefines(modules, features, devFeatures, dev);
  const minify = !dev;
  const outPath = buildTarget[`${config.env}Out`];
  if (!outPath) fail(`target "${config.target}" has no "${config.env}" output`);
  const sections = { ...modules, ...features };

  const { seedBlobText, credentials } = await prepareSeededBuild(prepared);
  defines['DEMO_CREDENTIALS'] = credentials ? JSON.stringify(credentials) : 'null';

  const enabled = OPTIONAL_MODULES.filter(k => modules[k]).join(', ');

  console.log(`Building ${config.target} [${config.env}${minify ? ', min' : ''}]`);
  console.log(`  config: build-configs/${opts.configName}.json${seedBlobText ? ' + seed' : ''}`);
  console.log(`  modules: ${enabled}`);

  if (features.readonly) console.log('  read only mode enabled');
  if (features.hosted) console.log('  hosted (online) build');
  if (devFeatures.autoUnlock) console.log('  auto-unlock demo mode enabled');

  const result = await esbuild.build(esbuildOptions(buildTarget.entryPoint, defines, minify));
  injectAndWrite(result.outputFiles[0].text, buildTarget.template, outPath, sections, buildTarget.styles, seedBlobText);
  console.log(`done: ${outPath}`);
}

async function watchTarget(opts) {
  const prepared = prepareBuild(opts);
  const { config, buildTarget, modules, features, devFeatures } = prepared;
  const dev = config.env === 'dev';
  const defines = buildDefines(modules, features, devFeatures, dev);
  const minify = !dev;
  const outPath = buildTarget[`${config.env}Out`];
  if (!outPath) fail(`target "${config.target}" has no "${config.env}" output`);
  const sections = { ...modules, ...features };

  const { seedBlobText, credentials } = await prepareSeededBuild(prepared);
  defines['DEMO_CREDENTIALS'] = credentials ? JSON.stringify(credentials) : 'null';

  const ctx = await esbuild.context({
    ...esbuildOptions(buildTarget.entryPoint, defines, minify),
    plugins: [{
      name: 'inject-html',
      setup(build) {
        build.onEnd(result => {
            if (result.outputFiles && result.outputFiles[0]) {
              injectAndWrite(result.outputFiles[0].text, buildTarget.template, outPath, sections, buildTarget.styles, seedBlobText);
            console.log(`  → ${outPath} (rebuilt)`);
          }
        });
      },
    }],
  });
  await ctx.watch();

  // esbuild only watches the JS module graph. The template and CSS are read
  // manually in onEnd, so watch them here to rebuild on html/css changes.
  let t;
  const kick = () => { clearTimeout(t); t = setTimeout(() => ctx.rebuild().catch(e => console.error(e)), 50); };
  for (const p of [buildTarget.template, ...buildTarget.styles.map(s => s.css)]) {
    if (existsSync(p)) watch(p, { persistent: false }, kick);
  }

  return ctx;
}

function fail(msg) {
  console.error(`build: ${msg}`);
  process.exit(1);
}

async function main() {
  const opts = parseArgs();

  if (opts.watch) {
    const ctx = await watchTarget(opts);
    console.log('Watching for changes...');
    process.on('SIGINT', async () => { await ctx.dispose(); process.exit(0); });
  } else {
    try {
      await buildComponent(opts);
    } catch (err) {
      fail(err.message);
    }
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
