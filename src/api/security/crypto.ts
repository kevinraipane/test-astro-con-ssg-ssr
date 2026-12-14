import { ApiError } from '../errors/apiError.ts';

export type RolUsuario = 'admin' | 'alumno';

export interface SessionTokenClaims {
  sub: string;
  rol: RolUsuario;
  ver: number;
}

export interface SessionTokenPayload extends SessionTokenClaims {
  iat: number;
  exp: number;
}

export const SESSION_TTL_SECONDS = 14_400;

const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_BITS = 256;
const SALT_BYTES = 16;
const HASH_BYTES = 32;
const TOKEN_VERSION = 'v1';
const CLOCK_SKEW_SECONDS = 60;
const MIN_SECRET_LENGTH = 32;
const DUMMY_SALT = new Uint8Array(SALT_BYTES);
const encoder = new TextEncoder();
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string, expectedBytes: number): Uint8Array<ArrayBuffer> | null {
  if (typeof hex !== 'string' || hex.length !== expectedBytes * 2 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(expectedBytes);
  for (let i = 0; i < expectedBytes; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
}

async function derivePbkdf2(password: string, salt: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await globalThis.crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    PBKDF2_BITS,
  );
  return new Uint8Array(bits);
}

function encodeBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const byte of bytes) {
    bin += String.fromCharCode(byte);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64Url(input: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) return null;
  const pad = (4 - (input.length % 4)) % 4;
  if (pad === 3) return null;
  try {
    const bin = atob(input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(pad));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string, usage: 'sign' | 'verify'): Promise<CryptoKey> {
  if (typeof secret !== 'string' || secret.length < MIN_SECRET_LENGTH) {
    throw new ApiError(500, 'INTERNAL_ERROR', 'Configuración del servidor incompleta.');
  }
  return globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    [usage],
  );
}

function isValidPayload(raw: unknown, nowSeconds: number): raw is SessionTokenPayload {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return false;
  const p = raw as Record<string, unknown>;
  if (typeof p.sub !== 'string' || p.sub.trim().length === 0) return false;
  if (p.rol !== 'admin' && p.rol !== 'alumno') return false;
  if (typeof p.ver !== 'number' || !Number.isSafeInteger(p.ver) || p.ver < 1) return false;
  if (typeof p.iat !== 'number' || !Number.isSafeInteger(p.iat) || p.iat < 0) return false;
  if (typeof p.exp !== 'number' || !Number.isSafeInteger(p.exp) || p.exp <= p.iat) return false;
  return p.exp > nowSeconds && p.iat <= nowSeconds + CLOCK_SKEW_SECONDS;
}

/** Genera salt aleatorio (16 bytes) y hash PBKDF2-SHA256 en hexadecimal. */
export async function hashPassword(password: string): Promise<{ salt: string; hash: string }> {
  const saltBytes = globalThis.crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const derived = await derivePbkdf2(password, saltBytes);
  return { salt: toHex(saltBytes), hash: toHex(derived) };
}

/** Verifica una contraseña contra salt/hash hex usando comparación XOR en tiempo constante. */
export async function verifyPassword(
  password: string,
  saltHex: string,
  expectedHashHex: string,
): Promise<boolean> {
  if (typeof password !== 'string' || password.length === 0) return false;
  const saltBytes = hexToBytes(saltHex, SALT_BYTES);
  const expectedBytes = hexToBytes(expectedHashHex, HASH_BYTES);
  if (!saltBytes || !expectedBytes) return false;

  const derived = await derivePbkdf2(password, saltBytes);
  return constantTimeEqual(derived, expectedBytes);
}

/** Ejecuta PBKDF2 dummy para igualar latencia cuando el usuario no existe o está bloqueado. */
export async function runDummyPasswordCheck(password: string): Promise<void> {
  await derivePbkdf2(typeof password === 'string' ? password : '', DUMMY_SALT);
}

/** Firma un token de sesión HMAC-SHA256 v1 sin PII en el payload. */
export async function signSessionToken(
  claims: SessionTokenClaims,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<{ token: string; payload: SessionTokenPayload }> {
  const payload: SessionTokenPayload = {
    sub: claims.sub,
    rol: claims.rol,
    ver: claims.ver,
    iat: nowSeconds,
    exp: nowSeconds + SESSION_TTL_SECONDS,
  };
  const signingInput = `${TOKEN_VERSION}.${encodeBase64Url(encoder.encode(JSON.stringify(payload)))}`;
  const key = await importHmacKey(secret, 'sign');
  const signature = await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(signingInput));
  return {
    token: `${signingInput}.${encodeBase64Url(new Uint8Array(signature))}`,
    payload,
  };
}

/** Verifica firma HMAC-SHA256, versión v1, estructura del payload y vigencia temporal. */
export async function verifySessionToken(
  token: string,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<SessionTokenPayload | null> {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [version, payloadB64, sigB64] = parts;
  if (version !== TOKEN_VERSION || !payloadB64 || !sigB64) return null;

  const sigBytes = decodeBase64Url(sigB64);
  if (!sigBytes) return null;

  const key = await importHmacKey(secret, 'verify');
  const isValidSig = await globalThis.crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes,
    encoder.encode(`${version}.${payloadB64}`),
  );
  if (!isValidSig) return null;

  const payloadBytes = decodeBase64Url(payloadB64);
  if (!payloadBytes) return null;

  try {
    const parsed: unknown = JSON.parse(utf8Decoder.decode(payloadBytes));
    return isValidPayload(parsed, nowSeconds) ? parsed : null;
  } catch {
    return null;
  }
}
