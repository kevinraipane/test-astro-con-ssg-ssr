// Genera salt + hash PBKDF2-SHA256 (100.000 iteraciones) compatible con Web Crypto API
const ITERATIONS = 100_000;
const CONTROL_CHARS_RE = /[\x00-\x1F\x7F]/;

function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashPasswordPbkdf2(password) {
  if (typeof password !== 'string' || password.length < 14 || password.length > 128) {
    throw new Error('La contraseña debe tener entre 14 y 128 caracteres.');
  }
  if (CONTROL_CHARS_RE.test(password)) {
    throw new Error('La contraseña no puede contener caracteres de control.');
  }

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await globalThis.crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    256
  );

  return {
    algorithm: 'PBKDF2-SHA256',
    iterations: ITERATIONS,
    salt: toHex(salt),
    hash: toHex(new Uint8Array(derivedBits)),
  };
}

const isDirectRun = process.argv[1]?.endsWith('hash-password.mjs');
if (isDirectRun) {
  const password = process.env.HASH_PASSWORD ?? process.argv[2];
  if (!password) {
    console.error('Uso: node scripts/hash-password.mjs "<password_min_14_chars>" (o env HASH_PASSWORD)');
    process.exit(1);
  }
  const result = await hashPasswordPbkdf2(password);
  console.log(JSON.stringify(result, null, 2));
}
