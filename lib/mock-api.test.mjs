import assert from 'node:assert/strict';
import test from 'node:test';
import { buildMockConfig, createMockId, decodeMockConfig, encodeMockConfig, isValidMockId, MOCK_TTL_SECONDS, validateMockConfig } from './mock-api.ts';

test('mock configurations round-trip Unicode response bodies', () => {
  const config = {
    v: 1,
    responses: {
      GET: { status: 200, body: { message: 'hello 👋' } },
      POST: { status: 201, body: { created: true } },
      PATCH: { status: 200, body: { updated: true } },
    },
  };

  assert.deepEqual(decodeMockConfig(encodeMockConfig(config)), config);
});

test('invalid response statuses are rejected', () => {
  const config = {
    v: 1,
    responses: {
      GET: { status: 0, body: null },
      POST: { status: 201, body: null },
      PATCH: { status: 200, body: null },
    },
  };

  assert.throws(() => decodeMockConfig(encodeMockConfig(config)), /Invalid GET response/);
});

test('invalid mock requests and missing JSON bodies fail validation before storage', () => {
  assert.throws(() => validateMockConfig(null), /Invalid mock configuration/);
  const config = { v: 1, responses: { GET: { status: 200 }, POST: { status: 205 }, PATCH: { status: 304 } } };
  assert.throws(() => validateMockConfig(config), /Invalid GET response/);
  config.responses.GET.body = null;
  assert.deepEqual(validateMockConfig(config), config);
});

test('short mock IDs avoid ambiguous characters', () => {
  const id = createMockId(() => 0);
  assert.equal(id, 'AAAAAAAAAA');
  assert.equal(isValidMockId(id), true);
  assert.equal(isValidMockId('ABC1O0XYZQ'), false);
});

test('mock endpoints expire after four hours', () => {
  assert.equal(MOCK_TTL_SECONDS, 4 * 60 * 60);
});

test('204 ignores the JSON draft while other status codes validate it', () => {
  const statuses = { GET: 200, POST: 201, PATCH: 204 };
  const drafts = { GET: '[]', POST: '{}', PATCH: '{' };
  const { config, path } = buildMockConfig('/team inbox/list', statuses, drafts);
  assert.equal(path, 'team%20inbox/list');
  assert.deepEqual(config.responses.PATCH, { status: 204, body: null });
  assert.throws(() => buildMockConfig('todos', { ...statuses, PATCH: 200 }, drafts), /PATCH response/);
  assert.throws(() => buildMockConfig('../todos', statuses, drafts), /Enter a route/);
});
