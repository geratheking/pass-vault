# Offline Data Vault

A password manager that lives in **one HTML file** and works offline.

Your passwords, notes and other secrets live inside that file, **encrypted**.
You open it in your browser, type your password and secret key, and see your data.
No account, no cloud, no install, no internet needed.

---

## Download

1. Go to the [latest release](https://github.com/geratheking/pass-vault/releases/latest).
2. Download **`vault-generator.html`**.

Or [download it directly](https://github.com/geratheking/pass-vault/releases/latest/download/vault-generator.html).

## How to use

### Create your vault (once)

1. Open `vault-generator.html` in **Chrome, Edge or Firefox**. Double-click it.
2. Type a **master password** (at least 8 characters).
3. Click **Create Vault**. You get a **secret key**, like `ABCD EFGH JKLM NPQR STUV` or create our own key.
4. **Write down the password and the secret key.** Keep them somewhere safe.
5. Save the file. This is **your vault**, for example `my-vault.html`.

> ⚠️ If you lose the password **or** the secret key, your data is gone.
> Nobody can recover it. Not even us.

### Use your vault

1. Open your generated vault file (`my-vault.html`) in the browser.
2. Type your password and secret key, then click **Login**.
3. Add, edit and search your entries.
4. Click **Save File** to keep your changes.

> Always save with the **Save File** button in the app.
> Do not use the browser's "Save page as". It can save your data unencrypted.

> In Firefox and Safari, **Save File** downloads a new copy of your vault. Move it over your old file,
> then click **⬇ Confirm download** at the top right. Until you do, closing the tab asks first.

> File is checked before every save in Chrome. If it was changed somewhere else
> (another tab or browser, another computer, a sync app), the app asks first: reload the newer file,
> save as a copy, or overwrite. After each save it reads the file back to make sure the save worked.

### What you can store

- Logins, passwords, notes, links, emails, numbers, dates
- Tables
- Crypto seed phrases (BIP-39)
- Any field can be marked **Encrypted**. It stays hidden until you click 👁.

Use **folders** and **tags** to keep things in order. Search finds everything.

### Backups

- **Export** saves an encrypted backup (`.json`). Only your password + secret key can open it.
- **Import** adds the backup back into a vault.
- Or simply keep copies of your vault file, for example on a USB stick.

### Ios

iOS can't run the vault file directly due to security reasons.
Instead, you can host you own ios-viewer and open it on you 

1. After you add some values to your vault, click **Export iOS** in top left corner. You will get a `.svault` file.
2. Send the `.svault` file to your iPhone.
3. Host `ios-viewer.html` (can be downloaded here [latest release](https://github.com/geratheking/pass-vault/releases/latest)) on the server you can trust.
4. You will be able to open and view your password on iOS.

The viewer can only **read**. Edit on the computer, then export again.

### Android

Not tested.

### Auto-lock

The vault locks itself after a while with no activity. You can change it in **Settings ⚙**.

---

## For developers

### Why it is secure

- **Strong encryption.** AES-256-GCM. The key comes from your password + secret key via
  PBKDF2-SHA256 (300k iterations by default, up to 1M).
- **Two secrets.** The password is in your head, the 20-character secret key is on paper.
  A weak password alone is not enough to break the vault.
- **The key is never stored.** The file holds only encrypted data, salt and IV.
  Open the file in a text editor and you see gibberish.
- **No network at all.** A strict Content-Security-Policy (`connect-src 'none'`) blocks every
  request. The browser itself makes sure nothing leaves your computer.
- **No dependencies at runtime.** No CDN, no libraries, no trackers. Only the browser's
  built-in Web Crypto. Less code from others = fewer places for bugs and attacks.
- **Hidden fields stay hidden.** An "Encrypted" field is not even in the page until you reveal it.
- **Locking clears the screen.** Logout and auto-lock remove all decrypted data from the page.
- **Open source.** Read the code, build it yourself, compare the result.

### How it works

- The app (HTML + CSS + JS) and your encrypted data are in **one file**.
- On **Save File**, the app writes a new copy of itself with the new encrypted data inside.
- On open, it asks for the password + secret key and decrypts the data in memory only.
- `vault-generator.html` is the empty "template". Your saved vault is the same app plus your data.

### Build


```bash
npm install
npm run build:vault:prod   # dist/vault-generator.html
npm run build:ios:prod     # dist/ios-viewer.html
```

| Command | Result |
|---|---|
| `npm run build:vault:prod` | `dist/vault-generator.html` (the release file) |
| `npm run build:ios:prod` | `dist/ios-viewer.html` |
| `npm run build:vault:web` | `dist/web/generator/index.html` (online version, with a Download button) |
| `npm run build:ios:web` | `dist/web/viewer/index.html` (online iOS viewer) |
| `npm run build:vault:dev` | `dist/dev.html` (not minified) |
| `npm run dev:vault` | rebuild on every save |
| `npm run dev:vault:demo` | same, with demo data and auto-login |


### Online version

Upload `dist/web/` to any static web host:

- `dist/web/generator/` → `https://your-site/generator/`
- `dist/web/viewer/` → `https://your-site/viewer/`


### Tests

```bash
npx playwright install chromium   # once
npm run test:e2e
```

End-to-end tests (Playwright) build every file first, then test them in a real browser.

### Project layout

```
src/vault/     the vault app
src/ios/       the iOS viewer (read-only)
src/shared/    crypto, search, sort, entry view
build.js       bundles everything into single HTML files
build-configs/ bundle config
tests/e2e/     Playwright tests
```

## License

[AGPL-3.0-or-later](LICENSE). Free to use, change and share.
If you share a changed version, or run it as an online service, you must publish your source code too.
