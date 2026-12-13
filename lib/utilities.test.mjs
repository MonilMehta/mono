import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeBase64, encodeBase64, parseAddress, uuidV4 } from './encoding.ts';
import { fileDigest, matchesChecksum } from './file-digest.ts';
import { findMatches } from './regex-matches.ts';
import { parseUnix, parseIso } from './timestamps.ts';
import { groupErrors, parseLogs } from './log-utils.ts';
import { parseStackTrace, formatCleanStack } from './stack-utils.ts';

test('UUIDs keep the v4 version and variant bits without randomUUID', () => {
  assert.equal(uuidV4({ getRandomValues: bytes => bytes.fill(255) }), 'ffffffff-ffff-4fff-bfff-ffffffffffff');
  assert.equal(uuidV4({ getRandomValues: bytes => bytes.fill(0) }), '00000000-0000-4000-8000-000000000000');
});

test('Base64 handles wrapped UTF-8, space-only inputs and URL-safe unpadded data', () => {
  for (const text of ['   ', '🙂 नमस्ते', '\ufeffhello', '🌲'.repeat(3000)]) {
    for (const safe of [true, false]) {
      const encoded = encodeBase64(text, safe);
      if (safe) assert.doesNotMatch(encoded, /[+/=]/);
      assert.equal(decodeBase64(encoded.replace(/.{4}/g, '$&\r\n'), safe), text);
    }
  }
  assert.throws(() => decodeBase64('abc!', false));
});

test('URL breakdown keeps repeated and empty params, reserved keys and fragments', () => {
  const { params, hash } = parseAddress('example.com/path?tag=a&tag=b&tag=&__proto__=ok&q=a%2Bb#top');
  assert.deepEqual(params.tag, ['a', 'b', '']);
  assert.equal(params.__proto__, 'ok');
  assert.equal(params.q, 'a+b');
  assert.equal(hash, '#top');
});

test('file digest output verifies as hex or case-sensitive SRI for each algorithm', async () => {
  for (const algorithm of ['SHA-256', 'SHA-384', 'SHA-512']) {
    const result = await fileDigest(new Blob(['abc']), algorithm);
    if (algorithm === 'SHA-256') assert.equal(result.sri, 'sha256-ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0=');
    assert.ok(matchesChecksum(result.hex.toUpperCase(), result));
    assert.ok(matchesChecksum(result.sri, result));
    assert.ok(!matchesChecksum(result.sri.toLowerCase(), result));
  }
});

test('zero-width Unicode matches advance past emoji and invalid patterns recover', () => {
  const run = pattern => findMatches({ pattern, flags: 'gu', text: '🙂a' });
  assert.ok(run('(').error);
  assert.deepEqual(run('(?:)').matches.map(m => m.index), [0, 2, 3]);
  assert.deepEqual(run('.').matches.map(m => m.match), ['🙂', 'a']);
  assert.equal(findMatches({ pattern: 'a', flags: '', text: 'aaa' }).matches.length, 1);
  assert.ok(findMatches({ pattern: '.', flags: 'g', text: 'x'.repeat(1001) }).truncated);
});

test('timestamp unit overrides and impossible calendar dates', () => {
  assert.equal(parseUnix('1000', 'ms').date.getTime(), 1000);
  assert.equal(parseUnix('1000', 's').date.getTime(), 1000000);
  assert.equal(parseUnix('-1.25', 'auto').date.getTime(), -1250);
  assert.equal(parseUnix('1704067200000', 'auto').date.toISOString(), '2024-01-01T00:00:00.000Z');
  assert.equal(parseUnix('', 's'), null);
  assert.equal(parseIso('2024-02-29T00:30:00+05:30').toISOString(), '2024-02-28T19:00:00.000Z');
  for (const value of ['2025-02-29', '2026-04-31T12:00:00Z', '2026', '10']) assert.equal(parseIso(value), null);
});

test('timestamped JSON logs retain their severity and standalone timestamps start new entries', () => {
  const entries = parseLogs('12:34:55 {"level":"warn","message":"check"}\n12:34:56');
  assert.equal(entries[0].level, 'warn');
  assert.equal(entries[0].message, 'check');
  assert.equal(entries[1].timestamp, '12:34:56');
});

test('logs skip bracketed levels, retain raw frames and group by actual error messages', () => {
  const entries = parseLogs([
    '[ERROR] load {"name":"}","data":[1,2]}', '    at main (src/app.ts:1:2)',
    '[ERROR] load {"id":4}', '{"level":"error","message":"first"}',
    '{"level":"error","msg":"second"}', 'TypeError: undefined',
  ].join('\n'));
  assert.deepEqual(entries[0].json, {name:'}', data:[1,2]});
  assert.ok(entries[0].raw.endsWith('src/app.ts:1:2)'));
  assert.deepEqual(groupErrors(entries).map(g => [g.message, g.count]),
    [['load', 2], ['first', 1], ['second', 1], ['TypeError: undefined', 1]]);
});

test('compact stack copies keep app files in react-native projects and strip dependencies', () => {
  const parsed = parseStackTrace('Error: bad\n    at load (/app/react-native/src/file.ts:3:4)\n    at src/main.js:5:6\n    at fn (/app/node_modules/react/index.js:1:2)');
  assert.equal(formatCleanStack(parsed, true, true), 'Error: bad\n/app/react-native/src/file.ts:3:4\nsrc/main.js:5:6');
  assert.match(formatCleanStack(parsed, false), /at fn \(\/app\/node_modules/);
});
