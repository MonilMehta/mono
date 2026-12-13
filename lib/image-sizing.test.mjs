import assert from 'node:assert/strict';
import test from 'node:test';
import { editDimension, hasDifferentRatio, sizeDraft, sizePresets } from './image-sizing.ts';

const original = { width: 626, height: 218 };

test('editing either locked field uses the same ratio across rounding and clearing', () => {
  let size = editDimension(sizeDraft(original), 'width', '100');
  assert.equal(size.height, '35');
  size = editDimension(size, 'height', '109');
  assert.equal(size.width, '313');
  size = editDimension(size, 'width', '');
  assert.equal(size.height, '');
  size = editDimension(size, 'height', '218');
  assert.deepEqual(size, sizeDraft(original));
  assert.equal(editDimension(size, 'width', '1').height, '1');
});

test('unlocked changes are independent and locking a custom size keeps its ratio', () => {
  const wide = editDimension(sizeDraft(original, false), 'height', '313');
  assert.deepEqual(wide, { width: '626', height: '313', ratio: null });
  const relocked = sizeDraft({ width: Number(wide.width), height: Number(wide.height) });
  assert.equal(editDimension(relocked, 'width', '400').height, '200');
});

test('presets lock to their own shape and original size restores both fields', () => {
  const presets = sizePresets(original);
  const square = presets.find(p => p.name === 'Square');
  assert.equal(editDimension(sizeDraft(square), 'height', '500').width, '500');
  assert.deepEqual(sizeDraft(presets[0]), sizeDraft(original));
  const fullHD = sizePresets({ width: 1920, height: 1080 });
  assert.equal(fullHD.filter(p => p.width === 1920 && p.height === 1080).length, 1);
});

test('fit options appear for different shapes, ignoring pixel rounding on linked edits', () => {
  assert.equal(hasDifferentRatio(original, { width: 1080, height: 376 }), false);
  assert.equal(hasDifferentRatio(original, { width: 1080, height: 1080 }), true);
});
