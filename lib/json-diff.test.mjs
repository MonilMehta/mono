import test from 'node:test';
import assert from 'node:assert/strict';
import { bubblePath } from './bubble.ts';
import { jsonDiff } from './json-diff.ts';
import { migratePins } from './tools-registry.ts';

test('legacy pins keep their position and editor destination once', () => {
  assert.deepEqual(migratePins(['curl', 'json-editor', 'json', 'library', null]), { pinned: ['curl', 'json'], editorPin: false });
  assert.deepEqual(migratePins(['json-editor']), { pinned: ['json'], editorPin: true });
  assert.equal(migratePins(['json']).editorPin, false);
});

test('invalid documents use source lines and group adjacent changes', () => {
  const diff = jsonDiff('a\nb\nc\nd', 'a\nB\nC\nd\ne', true);
  assert.deepEqual(diff.removed, [2,3]);
  assert.deepEqual(diff.added, [2,3,5]);
  assert.deepEqual(diff.stops, [[2,2],[5,5]]);
  assert.equal(jsonDiff('x'.repeat(1000001), '', false), undefined);
});

test('nested key order maps edits back to their real lines and preserves array order', () => {
  const left = '{\n"x":{"a":1,"b":2},\n"z":0}';
  const right = '{\n"z":0,\n"x":{"b":2,"a":1}}';
  assert.deepEqual(jsonDiff(left, right, true).stops, []);
  assert.deepEqual(jsonDiff(left, right.replace('a":1','a":3'), true).stops, [[2,3]]);
  assert.ok(jsonDiff('[1,2]', '[2,1]', true).stops.length);
  assert.ok(jsonDiff(left, right, false).stops.length);
});

test('separate insertions and deletions both count, including blank lines', () => {
  const diff = jsonDiff('a\nb\nc', 'b\nc\nd', false);
  assert.equal(diff.changed, 2);
  assert.deepEqual(jsonDiff('a\n\nb', 'a\nb', false).removed, [2]);
  assert.deepEqual(jsonDiff('', 'added', false).removed, []);
});

test('the two surfaces touch before the snap and settle 16px apart on either axis', () => {
  for (const vertical of [true, false]) {
    for (const progress of [0, .3, .5, .7, 1]) {
      const { surface, outline } = bubblePath(600, 360, progress, vertical, 300, 16, 17);
      assert.doesNotMatch(surface + outline, /NaN|Infinity/);
      const [first, second] = surface.split('Z').slice(0, 2).map(half =>
        [...half.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(match => Number(match[vertical ? 2 : 1])));
      const gap = Math.min(...second) - Math.max(...first);
      if (progress <= .5) assert.ok(gap <= 0, `joined at ${progress}`);
      else assert.ok(gap > 0, `apart at ${progress}`);
      if (progress === 1) assert.equal(gap, 16);
    }
  }
});

test('unequal panes settle on their measured bounds', () => {
  for (const [vertical, first, gap, second, radius] of [
    [false, 441.25, 20, 539.75, 20],
    [true, 350, 16, 514, 17],
    [true, 278, 24, 430, 20],
  ]) {
    const total = first + gap + second;
    const { surface } = bubblePath(total, 333, 1, vertical, first + gap / 2, gap, radius);
    const bounds = surface.split('Z').slice(0, 2).map(half => {
      const points = [...half.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)];
      return [1, 2].map(axis => {
        const values = points.map(match => Number(match[axis]));
        return [Math.min(...values), Math.max(...values)];
      });
    });
    const expected = [[0, first], [first + gap, total]];
    assert.deepEqual(bounds, expected.map(range => vertical ? [[0, 333], range] : [range, [0, 333]]));
  }
});
