import { expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

// Force the app's Blob-download fallback by removing the (un-automatable) File System Access API.
export async function stubFsApi(page) {
  await page.addInitScript(() => {
    try { Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }); } catch (e) {}
    try { Object.defineProperty(window, 'showOpenFilePicker', { value: undefined, configurable: true }); } catch (e) {}
  });
}

// Fake File System Access API: Playwright can't drive the native Save dialog, so this replaces
// window.showSaveFilePicker with handles that write into `disk` (a Map owned by the test, shared by
// every tab in the context - like a real disk). Per page: __fsHold()/__fsOpen() keep a write stuck
// in close() (slow USB stick / network share), __fsFail = 'NotAllowedError' makes writes fail,
// __fsCorrupt = true stores the write one character short (a write that didn't land intact).
// Each write stamps the file's lastModified; a test that edits `disk` directly should call
// touchFakeFile() so the app can see the change.
const fakeMtimes = new WeakMap();

export function touchFakeFile(disk, name) {
  const mtimes = fakeMtimes.get(disk);
  mtimes.set(name, Math.max(Date.now(), (mtimes.get(name) || 0) + 1));
}

export async function installFakeFs(context, disk) {
  fakeMtimes.set(disk, new Map());
  await context.exposeBinding('__fsWrite', (_src, name, data) => { disk.set(name, data); touchFakeFile(disk, name); });
  await context.exposeBinding('__fsRead', (_src, name) => (disk.has(name)
    ? { data: disk.get(name), mtime: fakeMtimes.get(disk).get(name) || 0 }
    : null));
  await context.addInitScript(() => {
    window.__fsStarted = 0;
    window.__fsDone = 0;
    window.__fsGate = null;
    window.__fsFail = null;
    window.__fsCorrupt = false;
    window.__fsHold = () => { window.__fsGate = new Promise(r => { window.__fsRelease = r; }); };
    window.__fsOpen = () => { const r = window.__fsRelease; window.__fsGate = null; if (r) r(); };
    const makeHandle = (name) => ({
      kind: 'file',
      name,
      async getFile() {
        const f = await window.__fsRead(name);
        return new File([f ? f.data : ''], name, { type: 'text/html', lastModified: f ? f.mtime : 0 });
      },
      async createWritable() {
        window.__fsStarted++;
        let buf = '';
        return {
          async write(chunk) { buf += typeof chunk === 'string' ? chunk : await new Blob([chunk]).text(); },
          async close() {
            if (window.__fsGate) await window.__fsGate;
            if (window.__fsFail) { const e = new Error('fake fs failure'); e.name = window.__fsFail; throw e; }
            await window.__fsWrite(name, window.__fsCorrupt ? buf.slice(0, -1) : buf);
            window.__fsDone++;
          },
          async abort() {},
        };
      },
    });
    window.__pickName = 'my-vault.html';
    window.showSaveFilePicker = async () => makeHandle(window.__pickName);
  });
}

export async function readDownload(download) {
  const p = await download.path();
  return fs.readFileSync(p, 'utf8');
}

// Persist captured vault HTML into test-results/ so the static server can reload it; returns served path.
export function writeReopenFile(html, name) {
  const rel = path.join('test-results', 'reopen', name);
  const abs = path.join(process.cwd(), rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, html, 'utf8');
  return '/' + rel.split(path.sep).join('/');
}

// Create a vault from the fresh template. Returns { password, secret, emptyHtml }.
export async function createVault(page, password = 'test-password-123') {
  await page.locator('#master-password').fill(password);
  await page.locator('#confirm-password').fill(password);
  await page.locator('[data-action="create-vault"]').click();
  await expect(page.locator('#secret-setup-modal')).toHaveClass(/active/);
  const secret = (await page.locator('#new-secret-display').textContent()).trim();
  await page.locator('#secret-saved-check').check();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#secret-continue-btn').click(),
  ]);
  const emptyHtml = await readDownload(download);
  await expect(page.locator('#first-save-modal')).toHaveClass(/active/);
  await page.locator('#first-save-modal [data-action="first-save-close"]').first().click();
  await expect(page.locator('#app-screen')).toBeVisible();
  return { password, secret, emptyHtml };
}

// Create a vault whose first save goes through the (fake) Save-As picker, so the tab is linked
// to a file. Needs installFakeFs. Returns { password, secret }.
export async function createLinkedVault(page, password = 'test-password-123') {
  await page.locator('#master-password').fill(password);
  await page.locator('#confirm-password').fill(password);
  await page.locator('[data-action="create-vault"]').click();
  const secret = (await page.locator('#new-secret-display').textContent()).trim();
  await page.locator('#secret-saved-check').check();
  await page.locator('#secret-continue-btn').click();
  await expect(page.locator('#first-save-title')).toContainText('saved');
  await page.locator('#first-save-modal [data-action="first-save-close"]').first().click();
  return { password, secret };
}

// Log in to an opened vault file.
export async function login(page, { password, secret }) {
  await page.locator('#master-password').fill(password);
  await page.locator('#secret-key').fill(secret);
  await page.locator('[data-action="login"]').click();
  await expect(page.locator('#app-screen')).toBeVisible();
}

// Save the current vault to disk (Blob fallback) and return the saved HTML.
export async function saveVault(page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('[data-action="save-file"]').first().click(),
  ]);
  return readDownload(download);
}

// DEV-only plain-JSON import (entries + optional _folders) with fixed timestamps -
// gives tests deterministic createdAt/updatedAt values instead of "now".
export async function importFixture(page, data) {
  const abs = path.join(
    process.cwd(), 'test-results',
    `fixture-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`,
  );
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, JSON.stringify(data, null, 2));
  await page.setInputFiles('#import-file', abs);
}

// Minimal valid entry record for importFixture().
export function fixtureEntry(id, name, { createdAt, updatedAt, tags = [], fields } = {}) {
  return {
    id,
    name,
    fields: fields || [{
      id: `${id}-f1`, type: 'text', label: 'Login',
      value: `${name.toLowerCase()}@example.com`, encrypted: false,
    }],
    tags,
    createdAt,
    updatedAt,
  };
}

export async function addEntry(page, name, login = 'user@example.com', tags = []) {
  await page.locator('#add-entry-btn').click();
  await expect(page.locator('#entry-modal')).toHaveClass(/active/);
  await page.locator('#entry-name').fill(name);
  // Save requires EVERY field to have a value - fill the first (Login) with `login`
  // and any remaining default fields (e.g. Password) with a generic value.
  const rows = page.locator('.field-row');
  const count = await rows.count();
  for (let i = 0; i < count; i++) {
    const input = rows.nth(i).locator('input.field-value-input, textarea.field-value-input').first();
    if (!(await input.count())) continue; // e.g. date/table rows are handled by the caller
    const value = i === 0 ? login : `value-${i}`;
    await input.fill(value);
    await expect(input).toHaveValue(value); // catch focus/target races before saving
  }
  for (const t of tags) {
    const tagInput = page.locator('#tags-input');
    await tagInput.fill(t);
    await tagInput.press('Enter');
  }
  await expect(page.locator('#entry-name')).toHaveValue(name); // name must survive the field fills
  await page.locator('[data-action="entry-save"]').click();
  await expect(page.locator('#entry-modal')).not.toHaveClass(/active/);
}
