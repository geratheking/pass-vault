const SECRET_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SECRET_LENGTH = 20;

function normalizeSecret(raw) {
  return (raw || '').toUpperCase().replace(/[\s-]/g, '');
}

function formatSecret(raw) {
  const s = normalizeSecret(raw);
  if (!s) return '';
  return s.match(/.{1,4}/g)?.join(' ') || s;
}

// Live input formatting: cap at SECRET_LENGTH chars and group in fours. Invalid chars stay in
// place so the user can see and fix them; validateSecret reports the error.
function formatSecretLive(raw) {
  const chars = (raw || '').toUpperCase().replace(/[\s-]/g, '').slice(0, SECRET_LENGTH);
  return chars.match(/.{1,4}/g)?.join(' ') || '';
}

function validateSecret(raw) {
  const normalized = normalizeSecret(raw);
  if (!normalized) {
    return { valid: false, reason: 'empty', error: 'Enter secret key', normalized: '', formatted: '' };
  }
  // Check invalid chars before length, so the error shows while the user is still typing.
  for (const ch of normalized) {
    if (!SECRET_ALPHABET.includes(ch)) {
      return {
        valid: false,
        reason: 'char',
        error: `Character "${ch}" not allowed. Allowed: A–Z (no I, O) and digits 2–9`,
        normalized,
        formatted: ''
      };
    }
  }
  if (normalized.length !== SECRET_LENGTH) {
    return {
      valid: false,
      reason: 'length',
      error: `Need ${SECRET_LENGTH} characters (pattern XXXX XXXX XXXX XXXX XXXX), now: ${normalized.length}`,
      normalized,
      formatted: formatSecret(normalized)
    };
  }
  return { valid: true, reason: 'ok', error: '', normalized, formatted: formatSecret(normalized) };
}

function generateUserSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(SECRET_LENGTH));
  let s = '';
  for (let i = 0; i < SECRET_LENGTH; i++) s += SECRET_ALPHABET[bytes[i] % SECRET_ALPHABET.length];
  return formatSecret(s);
}

function vaultRequiresSecret(blob) {
  return blob && (blob.v || 1) >= 2;
}

export { SECRET_ALPHABET, SECRET_LENGTH, normalizeSecret, formatSecretLive, validateSecret, generateUserSecret, vaultRequiresSecret };
