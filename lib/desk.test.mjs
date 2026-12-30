import assert from 'node:assert/strict';
import test from 'node:test';
import { ago, CLOCK_ID, dayCounts, dayKey, freeSpot, keepScrap, looksSecret, PULLS_ID, replaced, SCRAP_LIFETIME, SCRAP_LIMIT, snap, tidyScraps } from './desk.ts';
import { pixels } from './pixel-font.ts';

const scrap = (id, text, more = {}) => ({ id, tool: 'json', text, createdAt: 1000, usedAt: 1000, ...more });
const clock = scrap(CLOCK_ID, '', { tool: 'timestamp', usedAt: 0 });

test('the same work keeps one scrap and its place, however it is formatted', () => {
  const place = { x: .5, y: 74 };
  const first = keepScrap([clock], scrap('a', '{"id":1,"name":"A B"}', { boardPosition: place }));
  assert.equal(first.isNew, true);
  const again = keepScrap(first.list, scrap('b', '{\n  "id": 1,\n  "name": "A B"\n}', { createdAt: 9000, usedAt: 9000 }));
  assert.equal(again.isNew, false);
  assert.deepEqual(again.list.map(item => item.id), [CLOCK_ID, 'b']);
  assert.deepEqual(again.list[1].boardPosition, place);
  assert.equal(again.list[1].createdAt, 1000);
  assert.equal(again.list[1].usedAt, 9000);
});

test('spaces inside strings, the other side and the tool all make work different', () => {
  const { list } = keepScrap([], scrap('a', '{"name":"A B"}'));
  assert.equal(keepScrap(list, scrap('b', '{"name":"AB"}')).list.length, 2);
  assert.equal(keepScrap(list, scrap('b', '{"name":"A B"}', { compare: '{}' })).list.length, 2);
  assert.equal(keepScrap(list, scrap('b', '{"name":"A B"}', { tool: 'log' })).list.length, 2);
  assert.equal(keepScrap(list, scrap('a', '{"name":"edited"}')).list.length, 1, 'editing one document updates its scrap');
});

test('an edited card keeps its own place when it comes to match another one', () => {
  const list = [scrap('other', '{"id":2}', { boardPosition: { x: 0, y: 52 } }), scrap('mine', '{"id":1}', { boardPosition: { x: 1, y: 300 } })];
  const next = keepScrap(list, scrap('mine', '{"id":2}'));
  assert.equal(next.list.length, 1);
  assert.deepEqual(next.list[0].boardPosition, { x: 1, y: 300 });
});

test('editing stays on the same card, and pasting over it does not', () => {
  const url = 'https://api.example.com/orders?page=1', json = '{"order":"A-1","status":"paid"}';
  for (const [before, after] of [
    [url, `${url}&sort=desc`], [url, url.replace('page=1', 'page=22')], [url, 'https://api.example.com/orders'], ['', 'anything'],
    ['# Plan\n\nWrite it\nShip it', '```\n# Plan\n\nWrite it\nShip it\n```'], ['one\ntwo\nthree', '> one\n> two\n> three'], ['# Plan\n\n' + 'word '.repeat(12), '# Plan\n\n'],
    ['5', '55'], [json, JSON.stringify(JSON.parse(json), null, 2)], [JSON.stringify(JSON.parse(json), null, 2), json],
  ]) assert.equal(replaced(before, after), false, `${before} → ${after}`);
  for (const [before, after] of [[url, ''], [url, 'h'], [url, 'https://github.com/a/b'], [json, '[1,2,3]'], [json, '{"order":"B-2","status":"open"}'], ['# Notes\n\n- one', 'Something else entirely']])
    assert.equal(replaced(before, after), true, `${before} → ${after}`);
});

test('scraps clear after a week and stay within the limit, but the clock stays', () => {
  const now = SCRAP_LIFETIME * 3;
  const many = Array.from({ length: SCRAP_LIMIT + 4 }, (_, i) => scrap(`s${i}`, `${i}`, { usedAt: now - i }));
  const kept = tidyScraps([clock, scrap('old', 'x', { usedAt: now - SCRAP_LIFETIME }), ...many], now);
  assert.equal(kept.length, SCRAP_LIMIT + 1);
  assert.ok(kept.includes(clock));
  const pulls = scrap(PULLS_ID, '', { tool: 'github', usedAt: 0 });
  assert.ok(tidyScraps([pulls, ...many], now).includes(pulls));
  assert.equal(keepScrap([pulls], scrap('blank', '', { tool: 'github' })).list.length, 2, 'the pull requests card is never merged away');
  const pinned = scrap('pinned', 'x', { usedAt: 0, pinned: true });
  assert.ok(tidyScraps([pinned, ...many], now).includes(pinned));
  assert.equal(keepScrap([pinned], scrap('again', 'x')).list[0].pinned, true);
  assert.ok(!kept.some(item => item.id === 'old' || item.id === `s${SCRAP_LIMIT}`));
});

test('anything that looks like a credential is not saved', () => {
  for (const text of [
    'curl https://api.test/me -H "Authorization: Bearer abcd1234"', '{"password":"hunter22"}', '{"user":{"access_token":"abc123def"}}',
    'curl -u admin:hunter2 https://api.test/me', "curl 'https://api.test/me' \\\n  -H 'accept: */*' \\\n  -b 'sid=abcdef123456'", 'curl --cookie=sid=abc https://api.test',
    'https://x.blob.test/a?sv=2024&sig=abcdEFGH1234%3D', '{"pwd":"hunter22"}', 'fetch with Bearer abcdef123456',
    'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig', 'API_KEY=abcdef123456', 'postgres://admin:s3cret@db.test/app',
    '-----BEGIN RSA PRIVATE KEY-----', `ghp_${'a'.repeat(30)}`,
  ]) assert.equal(looksSecret(text), true, text);
  for (const text of ['{"id":1,"status":"paid"}', 'https://example.com/orders?page=2', '2026-12-31T09:30:00Z', 'curl https://example.com/orders -X POST -d "a=1"', '# Release notes\n- tokens are counted', '{"token":null}'])
    assert.equal(looksSecret(text), text === '{"token":null}', text);
});

test('long text is checked for secrets quickly', () => {
  const start = performance.now();
  looksSecret('ab-cd_'.repeat(43_000)); looksSecret('curl ' + ' -x'.repeat(80_000)); looksSecret('://a:'.repeat(50_000));
  assert.ok(performance.now() - start < 400, `${performance.now() - start} ms`);
});

test('with a long task list, cards go below it instead of on top', () => {
  const tasks = Array.from({ length: 120 }, (_, i) => ({ left: 28 + (i % 2) * 278, top: 64 + Math.floor(i / 2) * 310, width: 250, height: 220 }));
  const spot = freeSpot(tasks, 590, { width: 250, height: 198 });
  assert.ok(tasks.every(task => spot.top >= task.top + task.height));
  assert.equal((spot.top - 52) % 22, 0);
});

test('free spots sit on the squares and never cover another card', () => {
  const size = { width: 242, height: 132 };
  const taken = [];
  for (let i = 0; i < 9; i++) {
    const spot = freeSpot(taken, 900, size);
    assert.equal((spot.left - 28) % 22, 0);
    assert.equal((spot.top - 52) % 22, 0);
    assert.ok(spot.left + size.width <= 900 - 28);
    assert.ok(!taken.some(other => spot.left < other.left + other.width && other.left < spot.left + size.width
      && spot.top < other.top + other.height && other.top < spot.top + size.height));
    taken.push({ ...spot, ...size });
  }
  assert.deepEqual(freeSpot([], 200, size), { left: 28, top: 52 });
  assert.equal(snap(60, 28), 50);
});

test('days count tasks added, tasks finished and work opened', () => {
  const day = new Date(2026, 11, 30, 23, 59).getTime(), next = new Date(2026, 11, 31, 0, 1).getTime();
  const days = dayCounts([{ createdAt: day, completed: true, completedAt: next }, { createdAt: day }, { createdAt: day, completed: false, completedAt: next }], { '2026-12-31': 2 });
  assert.equal(days.get('2026-12-30'), 3);
  assert.equal(days.get('2026-12-31'), 3);
  assert.equal(dayKey(day), '2026-12-30');
});

test('ages read naturally across midnight', () => {
  const now = new Date(2026, 11, 31, 0, 30).getTime();
  assert.equal(ago(now - 20e3, now), 'Just now');
  assert.equal(ago(now - 12 * 6e4, now), '12 min ago');
  assert.equal(ago(now - 3 * 36e5, now), 'Yesterday');
  assert.equal(ago(new Date(2026, 11, 31, 9).getTime(), new Date(2026, 11, 31, 14).getTime()), '5 h ago');
});

test('every tool word and time has squares to light', () => {
  for (const word of ['JSON', 'DIFF', 'CSV', 'LOG', 'SVG', 'CURL', 'URL', 'COLOR', 'TOKEN', 'TIME', 'TEXT', 'QR', 'DONE', '09:41', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789']) {
    const { cells, width } = pixels(word);
    assert.ok(cells.length >= word.length * 2, word);
    assert.ok(cells.every(([column, row]) => column < width && row < 5), word);
    assert.equal(new Set(cells.map(String)).size, cells.length, word);
  }
  assert.equal(pixels('09:41').width, 17);
});
