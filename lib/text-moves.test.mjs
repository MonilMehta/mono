import test from 'node:test';
import assert from 'node:assert/strict';
import { matchLines } from './text-moves.ts';

test('reordered duplicates keep their occurrence order', () => {
  assert.deepEqual(matchLines(['b', 'a', 'b', ''], ['a', 'b', 'b', 'b'], false),
    { from: [1, 0, 2, undefined], removed: [3] });
  assert.deepEqual(matchLines([' x ', 'x', 'y'], ['x', 'y'], true),
    { from: [0, 2], removed: [1] });
});
