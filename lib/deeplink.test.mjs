import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDeepLinks } from './deeplink.ts';

test('Expo Go is the primary test target and existing query params and fragments are preserved', () => {
  const { links } = buildDeepLinks('expo-go', 'app://', 'exp://localhost:8081/', '/--/my page?x=1#title', 'tag=a\ntag=b\nq=ok=1');
  assert.equal(links[0].url, 'exp://localhost:8081/--/my%20page?x=1&tag=a&tag=b&q=ok%3D1#title');
  assert.equal(links[1].url, 'app://my%20page?x=1&tag=a&tag=b&q=ok%3D1#title');
});

test('normalize a pasted domain and suppress output for incomplete link fields', () => {
  assert.equal(buildDeepLinks('universal', 'app', 'https://example.com/', 'foo', '').links[0].url, 'https://example.com/foo');
  assert.equal(buildDeepLinks('universal', 'app', '', 'foo', '').links.length, 0);
  assert.equal(buildDeepLinks('custom', '', '', 'foo', '').links.length, 0);
});
