// autoSave: seconds of inactivity before a linked file is auto-saved; 0 = off (default)
const DEFAULT_SETTINGS = { timeout: 3600, iterations: 300000, autoSave: 0 };
// Minimum PBKDF2 iterations for new writes. Older vaults with fewer still open (decryption
// uses the count stored in the blob) and get re-encrypted at this minimum on their next write.
const MIN_ITERATIONS = 300000;
const AUTOSAVE_CHOICES = [0, 60, 300, 600];

// Auto-save must run before auto-logout (timeout 0 = never logs out).
function autoSaveAllowed(autoSave, timeout) {
  return !autoSave || !timeout || autoSave < timeout;
}

function normalizeSettings(stored) {
  const s = { ...DEFAULT_SETTINGS, ...(stored || {}) };
  if (!(Number(s.iterations) >= MIN_ITERATIONS)) s.iterations = MIN_ITERATIONS;
  // Snap old values (e.g. 1 hour) down to an offered choice.
  s.autoSave = Math.max(0, ...AUTOSAVE_CHOICES.filter(v => v <= (Number(s.autoSave) || 0)));
  if (!autoSaveAllowed(s.autoSave, s.timeout)) s.autoSave = 0;
  return s;
}

import { normalizeSecret } from './secrets.js';

function b64FromBytes(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function bytesFromB64(b64) {
  const s = atob(b64);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return bytes;
}

const CRYPTO = {
  b64FromBytes,
  bytesFromB64,

  async importKeyMaterial(masterPassword, userSecret) {
    const enc = new TextEncoder();
    const secret = normalizeSecret(userSecret);
    const material = secret
      ? masterPassword + '\x00' + secret
      : masterPassword;
    return crypto.subtle.importKey('raw', enc.encode(material), 'PBKDF2', false, ['deriveKey']);
  },

  async deriveAesKey(keyMaterial, salt, iterations) {
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  },

  async encryptPayload(dataObj, keyMaterial, iterations, useSecret = true) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await this.deriveAesKey(keyMaterial, salt, iterations);
    const enc = new TextEncoder();
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(dataObj))
    );
    return {
      v: useSecret ? 2 : 1,
      salt: this.b64FromBytes(salt),
      iv: this.b64FromBytes(iv),
      iterations,
      data: this.b64FromBytes(new Uint8Array(ciphertext))
    };
  },

  async decryptPayload(encrypted, keyMaterial) {
    return (await this.openPayload(encrypted, keyMaterial)).payload;
  },

  // Also returns the derived AES key + salt so the caller can reuse that slow PBKDF2 derivation
  // for later writes (see encryptWithSessionKey).
  async openPayload(encrypted, keyMaterial) {
    const salt = this.bytesFromB64(encrypted.salt);
    const iterations = encrypted.iterations || DEFAULT_SETTINGS.iterations;
    const aesKey = await this.deriveAesKey(keyMaterial, salt, iterations);
    const payload = await this.decryptWithKey(encrypted, aesKey);
    return { payload, sessionKey: { aesKey, salt, iterations } };
  },

  async decryptWithKey(encrypted, aesKey) {
    const iv = this.bytesFromB64(encrypted.iv);
    const data = this.bytesFromB64(encrypted.data);
    const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, data);
    return JSON.parse(new TextDecoder().decode(decrypted));
  },

  // Derives one AES key with a fresh random salt; that key can be reused for many writes.
  async newSessionKey(keyMaterial, iterations) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const aesKey = await this.deriveAesKey(keyMaterial, salt, iterations);
    return { aesKey, salt, iterations };
  },

  // Encrypt with an already-derived session key (no PBKDF2 here). The IV is a fresh random 12
  // bytes on every call: reusing an IV under one key breaks AES-GCM. Salt stays in the blob.
  async encryptWithSessionKey(dataObj, sessionKey, useSecret = true) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv }, sessionKey.aesKey, new TextEncoder().encode(JSON.stringify(dataObj))
    );
    return {
      v: useSecret ? 2 : 1,
      salt: this.b64FromBytes(sessionKey.salt),
      iv: this.b64FromBytes(iv),
      iterations: sessionKey.iterations,
      data: this.b64FromBytes(new Uint8Array(ciphertext))
    };
  }
};

export { DEFAULT_SETTINGS, MIN_ITERATIONS, autoSaveAllowed, normalizeSettings, CRYPTO };
