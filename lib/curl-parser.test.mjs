import assert from 'node:assert/strict';
import test from 'node:test';
import { curlToBrowserRequest, curlToFetch, curlToPython, curlToRnFetch, parseCurl } from './curl-parser.ts';

test('browser requests omit restricted cURL headers', () => {
  const parsed = parseCurl("curl 'https://example.com' -H 'Cookie: secret=1' -H 'Accept: application/json'");
  const request = curlToBrowserRequest(parsed);
  assert.deepEqual(request.init.headers, { Accept: 'application/json' });
  assert.deepEqual(request.omittedHeaders, ['Cookie']);
  assert.equal(request.init.credentials, 'omit');
});

test('browser requests reject GET bodies', () => {
  const parsed = parseCurl("curl 'https://example.com' -X GET --data 'hello'");
  assert.throws(() => curlToBrowserRequest(parsed), /cannot send a body with GET/);
});

test('compact options and repeated body fields survive conversion', () => {
  const parsed = parseCurl("curl -XPATCH --url=https://example.com -H'X-Test: yes' -da=1 --data b=2");
  assert.equal(parsed.method, 'PATCH');
  assert.equal(parsed.body, 'a=1&b=2');
  assert.equal(parsed.headers['X-Test'], 'yes');
  assert.equal(parsed.headers['Content-Type'], 'application/x-www-form-urlencoded');
});

test('query data uses the URL, and empty quoted form data never consumes a following flag', () => {
  const parsed = parseCurl("curl -G 'https://example.com?x=1#end' --data-urlencode 'q=hi there' -d x=2");
  assert.equal(parsed.url, 'https://example.com?x=1&q=hi%20there&x=2#end');
  assert.equal(parsed.method, 'GET');
  assert.equal(parsed.body, null);
  assert.equal(parseCurl("curl https://example.com -d '' -H 'example: header'").body, '');
  assert.throws(() => parseCurl("curl https://example.com -d 'unfinished"), /Finish/);
});

test('Python and fetch preserve the request body and quote URL strings', () => {
  const parsed = parseCurl(`curl "https://example.com/it's" --json '{"ok":true,"other":null}'`);
  assert.ok(curlToPython(parsed).includes(`payload = ${JSON.stringify(parsed.body)}.encode("utf-8")`));
  assert.ok(curlToFetch(parsed).includes(`fetch("https://example.com/it's"`));
  assert.equal(parsed.headers.Accept, 'application/json');
});

test('generated fetch and Expo snippets handle empty, text and JSON responses', async () => {
  const parsed = parseCurl('curl https://example.com');
  const AsyncFunction = (async () => {}).constructor;
  for (const code of [curlToFetch(parsed) + '\nreturn data;', curlToRnFetch(parsed)]) {
    const run = new AsyncFunction('fetch', code);
    assert.equal(await run(() => new Response(null, { status: 204 })), '');
    assert.equal(await run(() => new Response('<svg/>')), '<svg/>');
    assert.deepEqual(await run(() => Response.json({ ok: true })), { ok: true });
  }
});
