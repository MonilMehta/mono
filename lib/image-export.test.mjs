import assert from 'node:assert/strict';
import test from 'node:test';
import { exportImage, imageSizeError } from './image-export.ts';
import { extractColors } from './image-palette.ts';

const image = { naturalWidth: 626, naturalHeight: 218 };
const signal = new AbortController().signal;

test('validates both dimensions before allocating a canvas', async () => {
  for (const [width, height] of [[1, 1], [16_384, 1], [8_000, 4_000]]) {
    assert.equal(imageSizeError(width, height), '');
  }
  for (const [width, height] of [[0, 1], [1, -1], [1.5, 1], [1, NaN], [16_385, 1], [1, 16_385], [8_000, 4_001]]) {
    const message = imageSizeError(width, height);
    assert.ok(message);
    await assert.rejects(exportImage(image, 'png', width, height, 82, signal), { message });
  }
});

// Node has no DOM. Capture the render geometry and exercise the actual file encoders.
function stubCanvas(t) {
  const context = {
    fillRect() {},
    drawImage(_image, ...rect) { this.rect = rect; },
    getImageData(x, y, width, height) { return { width, height, data: new Uint8ClampedArray(width * height * 4) }; },
  };
  const canvas = {
    getContext: () => context,
    toBlob: callback => callback(new Blob(['png'], { type: 'image/png' })),
  };
  globalThis.document = { createElement: () => canvas };
  t.after(() => { delete globalThis.document; });
  return { canvas, context };
}

test('resizing changes the rendered pixels and the bitmap header, including row padding', async t => {
  const { canvas, context } = stubCanvas(t);
  const bmp = await exportImage(image, 'bmp', 313, 109, 82, signal);
  assert.deepEqual([canvas.width, canvas.height], [313, 109]);
  assert.deepEqual(context.rect, [0, 0, 313, 109]);
  const header = new DataView(await bmp.arrayBuffer());
  assert.equal(header.getUint32(18, true), 313);
  assert.equal(header.getUint32(22, true), 109);
  assert.equal(bmp.size, 54 + 940 * 109);
});

test('fit, crop and stretch keep the requested square output and center the source', async t => {
  const { canvas, context } = stubCanvas(t);
  const wide = { naturalWidth: 512, naturalHeight: 256 };
  for (const [fit, rect] of [
    ['contain', [0, 64, 256, 128]],
    ['cover', [-128, 0, 512, 256]],
    ['stretch', [0, 0, 256, 256]],
  ]) {
    await exportImage(wide, 'png', 256, 256, 82, signal, fit);
    assert.deepEqual([canvas.width, canvas.height], [256, 256]);
    assert.deepEqual(context.rect, rect);
  }
});

test('favicon keeps the source centered and encodes the 256 px directory entry as zero', async t => {
  const { canvas, context } = stubCanvas(t);
  const ico = await exportImage({ naturalWidth: 512, naturalHeight: 256 }, 'ico', 256, 256, 82, signal, 'cover');
  assert.deepEqual([canvas.width, canvas.height], [256, 256]);
  assert.deepEqual(context.rect, [0, 64, 256, 128]);
  const header = new DataView(await ico.arrayBuffer());
  assert.equal(header.getUint16(6, true), 0);
  assert.equal(header.getUint32(14, true), ico.size - 22);
});

test('rejects an unsupported format when the browser silently writes PNG', async t => {
  stubCanvas(t);
  await assert.rejects(exportImage(image, 'webp', 626, 218, 82, signal), /cannot write/);
});

test('the source palette keeps sampled RGB values and ignores transparent pixels', t => {
  const { context } = stubCanvas(t);
  context.getImageData = () => ({ data: new Uint8ClampedArray([
    255, 255, 255, 255, 76, 124, 179, 255, 76, 124, 179, 255, 0, 0, 0, 0,
  ]) });
  assert.deepEqual(extractColors(image), ['#4c7cb3', '#ffffff']);
  assert.equal(context.imageSmoothingEnabled, false);
});
