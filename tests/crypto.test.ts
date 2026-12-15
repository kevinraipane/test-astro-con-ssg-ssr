import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hashPasswordPbkdf2 } from '../scripts/hash-password.mjs';
import { ApiError } from '../src/api/errors/apiError.ts';
import {
  hashPassword,
  runDummyPasswordCheck,
  SESSION_TTL_SECONDS,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../src/api/security/crypto.ts';
import {
  AUTH_MAX_BODY_BYTES,
  assertSameOrigin,
  CRUD_MAX_BODY_BYTES,
  guardJsonMutation,
  methodNotAllowed,
  readJsonBody,
} from '../src/api/security/requestGuard.ts';

const TEST_SECRET = 'secreto-super-seguro-de-prueba-32chars!';

function assertApiError(err: unknown, status: number, code: string): err is ApiError {
  assert.ok(err instanceof ApiError);
  assert.equal(err.status, status);
  assert.equal(err.code, code);
  return true;
}

describe('crypto PBKDF2-SHA256', () => {
  it('genera salt/hash hex compatibles con scripts/hash-password.mjs y los verifica', async () => {
    const generated = await hashPassword('CeramicaTorno#2026!');
    assert.match(generated.salt, /^[0-9a-f]{32}$/);
    assert.match(generated.hash, /^[0-9a-f]{64}$/);
    assert.equal(await verifyPassword('CeramicaTorno#2026!', generated.salt, generated.hash), true);
    assert.equal(await verifyPassword('ClaveIncorrecta#2026', generated.salt, generated.hash), false);

    const seedCompat = await hashPasswordPbkdf2('AdminTaller#2026!');
    assert.equal(await verifyPassword('AdminTaller#2026!', seedCompat.salt, seedCompat.hash), true);
  });

  it('rechaza hash alterado, salt o hash malformados y ejecuta dummy check', async () => {
    const { salt, hash } = await hashPassword('ClaveRobusta#1234');
    const altered = (hash[0] === 'a' ? 'b' : 'a') + hash.slice(1);
    assert.equal(await verifyPassword('ClaveRobusta#1234', salt, altered), false);
    assert.equal(await verifyPassword('ClaveRobusta#1234', 'bad-salt', hash), false);
    assert.equal(await verifyPassword('ClaveRobusta#1234', salt, 'abcd'), false);

    await assert.doesNotReject(() => runDummyPasswordCheck('cualquier-clave'));
  });
});

describe('crypto tokens HMAC-SHA256 v1', () => {
  it('firma y verifica payload válido sin PII dentro de la ventana temporal', async () => {
    const now = 1_765_720_000;
    const { token, payload } = await signSessionToken(
      { sub: '550e8400-e29b-41d4-a716-446655440000', rol: 'admin', ver: 1 },
      TEST_SECRET,
      now,
    );

    assert.match(token, /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    assert.equal(payload.exp, now + SESSION_TTL_SECONDS);

    const verified = await verifySessionToken(token, TEST_SECRET, now + 60);
    assert.deepEqual(verified, payload);
  });

  it('rechaza token alterado, secreto incorrecto, versión inválida, expirado o futuro', async () => {
    const now = 1_765_720_000;
    const { token } = await signSessionToken(
      { sub: '550e8400-e29b-41d4-a716-446655440000', rol: 'admin', ver: 2 },
      TEST_SECRET,
      now,
    );

    const [ver, body, sig] = token.split('.');
    const flippedSig = (sig![0] === 'A' ? 'B' : 'A') + sig!.slice(1);

    assert.equal(await verifySessionToken(`${ver}.${body}.${flippedSig}`, TEST_SECRET, now), null);
    assert.equal(await verifySessionToken(`v2.${body}.${sig}`, TEST_SECRET, now), null);
    assert.equal(await verifySessionToken('invalido', TEST_SECRET, now), null);
    assert.equal(await verifySessionToken(token, `${TEST_SECRET}extra`, now), null);
    assert.equal(await verifySessionToken(token, TEST_SECRET, now + SESSION_TTL_SECONDS), null);
    assert.equal(await verifySessionToken(token, TEST_SECRET, now - 61), null);
  });
});

describe('requestGuard HTTP/CSRF/body', () => {
  it('assertSameOrigin acepta same-origin y rechaza cross-origin o ausencia de headers', () => {
    const okOrigin = new Request('https://taller.test/api/auth/login', {
      method: 'POST',
      headers: { Origin: 'https://taller.test', 'Sec-Fetch-Site': 'same-origin' },
    });
    assert.doesNotThrow(() => assertSameOrigin(okOrigin));

    const badHeaders: Array<Record<string, string>> = [
      { Origin: 'https://evil.test', 'Sec-Fetch-Site': 'cross-site' },
      { Origin: 'null' },
      { Origin: 'https://taller.test', 'Sec-Fetch-Site': 'same-site' },
      {},
    ];
    for (const headers of badHeaders) {
      const req = new Request('https://taller.test/api/admin/cursos', { method: 'POST', headers });
      assert.throws(() => assertSameOrigin(req), (err) => assertApiError(err, 403, 'FORBIDDEN'));
    }
  });

  it('readJsonBody valida Content-Type (415), límite de bytes (413) y JSON válido (400)', async () => {
    const okReq = new Request('https://taller.test/api/auth/login', {
      method: 'POST',
      headers: {
        Origin: 'https://taller.test',
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify({ identificador: 'admin', password: 'clave' }),
    });
    assert.deepEqual(await guardJsonMutation(okReq, AUTH_MAX_BODY_BYTES), {
      identificador: 'admin',
      password: 'clave',
    });

    const wrongType = new Request('https://taller.test/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: '{}',
    });
    await assert.rejects(() => readJsonBody(wrongType), (err) => assertApiError(err, 415, 'UNSUPPORTED_MEDIA_TYPE'));

    const tooLargeHeader = new Request('https://taller.test/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': String(AUTH_MAX_BODY_BYTES + 1),
      },
      body: '{}',
    });
    await assert.rejects(
      () => readJsonBody(tooLargeHeader, AUTH_MAX_BODY_BYTES),
      (err) => assertApiError(err, 413, 'PAYLOAD_TOO_LARGE'),
    );

    const chunkedTooLarge = new Request('https://taller.test/api/admin/cursos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre: 'x'.repeat(CRUD_MAX_BODY_BYTES + 100) }),
    });
    await assert.rejects(
      () => readJsonBody(chunkedTooLarge, CRUD_MAX_BODY_BYTES),
      (err) => assertApiError(err, 413, 'PAYLOAD_TOO_LARGE'),
    );

    const malformed = new Request('https://taller.test/api/admin/cursos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid',
    });
    await assert.rejects(() => readJsonBody(malformed), (err) => assertApiError(err, 400, 'VALIDATION_ERROR'));
  });

  it('methodNotAllowed devuelve 405 JSON uniforme con header Allow', async () => {
    const res = methodNotAllowed(['GET', 'POST']);
    assert.equal(res.status, 405);
    assert.equal(res.headers.get('Allow'), 'GET, POST');
    const json = (await res.json()) as { error: { code: string } };
    assert.equal(json.error.code, 'METHOD_NOT_ALLOWED');
  });
});
