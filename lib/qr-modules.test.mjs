import test from 'node:test';
import assert from 'node:assert/strict';
import { bulkChange, printOrder } from './qr-modules.ts';

test('ignores single character inserts and replacements', () => {
  assert.equal(bulkChange('ab', 'a😀b'), false);
  assert.equal(bulkChange('abc', 'adc'), false);
  assert.equal(bulkChange('abc', 'axy'), true);
});

test('prints only changed modules, nearest first', () => {
  const pixels = (...values) => new Uint8ClampedArray(values.flatMap(v => [0,0,0,v]));
  const next = pixels(1,1,1,0,0,0,0,0,1);
  assert.deepEqual(printOrder(next, pixels(0,1,0,1,0,0,0,0,0)), [[0],[3],[2,8]]);
  assert.deepEqual(printOrder(next, pixels(1)), [[0],[1],[2,8]]);
});
