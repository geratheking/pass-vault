// Playwright globalSetup: run BEFORE any test, AFTER Playwright cleans the output dir.
// Builds all artifacts and (re)generates the seeded .svault that the iOS specs need.
// Keeping this out of the webServer command makes the suite robust whether or not an
// existing server is reused (reuse skips the webServer command entirely).
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const root = process.cwd();

function run(cmd, args) {
  process.stdout.write(`[globalSetup] ${cmd} ${args.join(' ')}\n`);
  execFileSync(cmd, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
}

export default function globalSetup() {
  // Rebuild all targets so the suite always runs against fresh dist/ artifacts.
  run('node', ['build.js', 'vault.prod']);
  run('node', ['build.js', 'vault.dev']);
  run('node', ['build.js', 'vault.web']);
  run('node', ['build.js', 'ios.prod']);
  run('node', ['build.js', 'ios.web']);
  // Regenerate the seeded .svault (test-results/ is wiped by Playwright before this runs).
  run('node', ['tests/make-svault.mjs']);
  return () => {
    /* globalTeardown: nothing to clean up */
  };
}
