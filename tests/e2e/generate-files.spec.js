// File generation - produce concrete, inspectable artifacts into generated/ so the review
// has real files to open (a user vault with entries, an iOS .svault export, a JSON backup).
// Save is mocked via the Blob-download fallback (native File System Access pickers are stubbed),
// so no human "Save file" prompt is ever triggered.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { stubFsApi, createVault, addEntry, readDownload } from './helpers.js';

const OUT = path.join(process.cwd(), 'generated');
fs.mkdirSync(OUT, { recursive: true });

test('generate: user vault (with entries) + iOS .svault + JSON backup', async ({ page }) => {
  await stubFsApi(page);
  await page.goto('/dist/vault-generator.html');

  // Create a vault.
  const { password, secret } = await createVault(page);

  // Add a few realistic entries.
  await addEntry(page, 'GitHub', 'dev-user');
  await addEntry(page, 'Netflix', 'family-plan');
  await addEntry(page, 'Bank Online', 'acct-4219');

  // 1. User vault HTML (the saved file - encrypted blob, no plaintext).
  const [vaultDl] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-action="save-file"]').first().click(),
  ]);
  const vaultHtml = await readDownload(vaultDl);
  const vaultPath = path.join(OUT, 'user-vault.html');
  fs.writeFileSync(vaultPath, vaultHtml, 'utf8');
  expect(vaultHtml).toContain('vault-encrypted-data');
  expect(vaultHtml).not.toContain(password); // password never in the file
  expect(vaultHtml).not.toContain('dev-user'); // entry values encrypted at rest

  // 2. iOS .svault export (the hosted viewer's input format).
  const [iosDl] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-action="ios-export"]').first().click(),
  ]);
  const iosText = await readDownload(iosDl);
  const iosPath = path.join(OUT, 'user-vault.svault');
  fs.writeFileSync(iosPath, iosText, 'utf8');
  const iosParsed = JSON.parse(iosText);
  expect(iosParsed.version).toBe(1);
  expect(iosParsed.vault.data).toBeTruthy(); // encrypted payload

  // 3. JSON backup export (encrypted, decryptable only with the same password+key).
  const [jsonDl] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-action="export"]').first().click(),
  ]);
  const jsonText = await readDownload(jsonDl);
  const jsonPath = path.join(OUT, 'user-vault-backup.json');
  fs.writeFileSync(jsonPath, jsonText, 'utf8');
  expect(jsonText.length).toBeGreaterThan(0);

  // Sanity: all three artifacts exist on disk.
  for (const f of ['user-vault.html', 'user-vault.svault', 'user-vault-backup.json']) {
    expect(fs.existsSync(path.join(OUT, f))).toBe(true);
  }
});
