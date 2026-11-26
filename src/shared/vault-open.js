// Shared unlock for every target that opens an existing vault (vault login, iOS viewer, dev
// demo auto-unlock): derive key material from password + secret, then decrypt.
import { CRYPTO } from './crypto.js';
import { vaultRequiresSecret } from './secrets.js';

export async function openVault(blob, { password, secret }) {
  if (!blob) throw new Error('no-vault');
  const usesSecret = vaultRequiresSecret(blob);
  // No char/length validation of the secret: a wrong key just fails decryption, so a guesser
  // gets no hint about which chars are valid. CRYPTO.importKeyMaterial normalizes it internally.
  const keyMaterial = await CRYPTO.importKeyMaterial(password, usesSecret ? secret : null);
  // sessionKey = the AES key derived during this decrypt. The vault reuses it for writes so a save
  // doesn't run PBKDF2 again (the read-only iOS viewer ignores it).
  const { payload, sessionKey } = await CRYPTO.openPayload(blob, keyMaterial);
  return { keyMaterial, payload, usesSecret, sessionKey };
}
