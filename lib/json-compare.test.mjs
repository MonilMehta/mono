import assert from 'node:assert/strict';
import test from 'node:test';
import { compareJson } from './json-compare.ts';

const summary = (a, b) => {
  const text = value => typeof value === 'string' ? value : JSON.stringify(value);
  return compareJson(text(a), text(b)).changes.map(({ kind, path, before, after }) =>
    [kind, path, before?.text, after?.text].filter(part => part !== undefined).join(' '));
};

test('ignores key order and formatting at every level', () => {
  assert.deepEqual(summary(
    '{"id":1,"user":{"name":"Asha","tags":["a","b"]},"active":true}',
    '{\n  "active": true,\n  "user": {"tags": ["a", "b"], "name": "Asha"},\n  "id": 1\n}',
  ), []);
});

test('reports changed, removed and added values by path', () => {
  assert.deepEqual(summary(
    { status: 'pending', customer: { name: 'Asha', phone: '555' } },
    { paidAt: '2026-12-25', customer: { name: 'Asha' }, status: 'paid' },
  ), ['changed status "pending" "paid"', 'removed customer.phone "555"', 'added paidAt "2026-12-25"']);
});

test('keeps long IDs exact and treats equal numbers as equal', () => {
  assert.deepEqual(summary('{"id":9007199254740993}', '{"id":9007199254740992}'),
    ['changed id 9007199254740993 9007199254740992']);
  assert.deepEqual(summary('[1, 1.50, 100, 0, 0.05, -2, 12000]', '[1.0, 1.5, 1e2, -0, 5E-2, -2.0, 1.2e+4]'), []);
  assert.equal(summary('[-1]', '[1]').length, 1);
  assert.equal(summary('[10]', '[1]').length, 1);
});

test('tells types apart', () => {
  assert.deepEqual(summary('{"a":1,"b":null,"c":[]}', '{"a":"1","b":false,"c":{}}'),
    ['changed a 1 "1"', 'changed b null false', 'changed c [] {}']);
});

test('matches list items by ID and reports a new order once', () => {
  assert.deepEqual(summary(
    [{ id: 1, price: 5 }, { id: 2, price: 6 }, { id: 3, price: 7 }],
    [{ id: 3, price: 7 }, { id: 1, price: 9 }, { id: 4, price: 8 }],
  ), ['reordered Whole document [ 3 items ] [ 3 items ]', 'changed [id=1].price 5 9', 'removed [id=2] { 2 keys }', 'added [id=4] { 2 keys }']);
});

test('does not read an inserted item as a change to everything after it', () => {
  assert.deepEqual(summary({ tags: ['a', 'b', 'c'] }, { tags: ['new', 'a', 'b', 'c'] }), ['added tags[0] "new"']);
  assert.deepEqual(summary({ tags: ['a', 'b', 'c'] }, { tags: ['a', 'c'] }), ['removed tags[1] "b"']);
  assert.deepEqual(summary(['a', 'b', 'c'], ['a', 'x', 'c']), ['changed [1] "b" "x"']);
  assert.deepEqual(summary({ tags: ['a', 'b'] }, { tags: ['b', 'a'] }), ['reordered tags [ 2 items ] [ 2 items ]']);
});

test('compares lists without shared IDs by position', () => {
  assert.deepEqual(summary([{ id: 1, a: 1 }], [{ id: 2, a: 1 }]), ['changed [0].id 1 2']);
  assert.deepEqual(summary([{ id: 1, a: 1 }, { id: 1, a: 2 }], [{ id: 1, a: 1 }, { id: 1, a: 3 }]), ['changed [1].a 2 3']);
});

test('points at the exact source of each change', () => {
  const before = '{ "keep": 1, "old key": [1, "a \\" }"] }';
  const after = '{ "keep": 2 }';
  const [changed, removed] = compareJson(before, after).changes;
  assert.equal(after.slice(changed.after.from, changed.after.to), '"keep": 2');
  assert.equal(before.slice(removed.before.from, removed.before.to), '"old key": [1, "a \\" }"]');
  assert.equal(removed.path, '["old key"]');
});

test('handles escapes, prototype keys, duplicates and different roots', () => {
  assert.deepEqual(summary('{"caf\\u00e9":"\\u0041"}', '{"café":"A"}'), []);
  assert.deepEqual(summary('{"__proto__":1,"constructor":2}', '{"constructor":2,"__proto__":3}'), ['changed __proto__ 1 3']);
  assert.equal(compareJson('{"a":1,"a":2}', '{"a":2}').duplicateKeys, true);
  assert.deepEqual(summary('{"a":1,"a":2}', '{"a":2}'), []);
  assert.deepEqual(summary('[]', '{}'), ['changed Whole document [] {}']);
  assert.deepEqual(summary(' 1 ', '1'), []);
});

test('fails clearly on extreme nesting and caps the number of changes', () => {
  const deep = '['.repeat(1500) + ']'.repeat(1500);
  assert.throws(() => compareJson(deep, '[]'), /nested too deeply/);
  const many = n => '{' + Array.from({ length: 6000 }, (_, i) => `"k${i}":${n}`).join() + '}';
  const result = compareJson(many(1), many(2));
  assert.equal(result.changes.length, 5000);
  assert.equal(result.truncated, true);
});

test('keeps large exponents exact and bounds repeated parent paths', () => {
  assert.equal(summary('1e9007199254740992', '1e9007199254740993').length, 1);
  const nested = n => JSON.stringify({ ['k'.repeat(10000)]: Array(200).fill(n) });
  assert.equal(compareJson(nested(1), nested(2)).truncated, true);
});
