import test from 'node:test';
import assert from 'node:assert/strict';
import { canDraw } from './svg-draw.ts';

test('limits outline work and avoids overriding animated or masked artwork', () => {
  assert.equal(canDraw('<path/>', 100000, 60), true);
  assert.equal(canDraw('<path/>', 100001, 1), false);
  assert.equal(canDraw('<path/>', 50, 61), false);
  for (const style of ['animation:spin 1s', 'mask:url(#a)', 'filter:invert(1)', 'stroke-dasharray:2']) {
    assert.equal(canDraw(style, 50, 1), false);
  }
});
