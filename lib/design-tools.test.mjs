import assert from 'node:assert/strict';
import test from 'node:test';
import { hexToRgb, hslToRgb, parseHsl, parseRgb, rgbToHex } from './color-values.ts';
import { svgComponent } from './svg-output.ts';

test('color inputs normalize complete values and reject partial or out-of-range edits', () => {
  assert.equal(rgbToHex(hexToRgb(' #AbC ')), '#aabbcc');
  assert.equal(rgbToHex(parseRgb('rgb(0, 126, 255)')), '#007eff');
  assert.equal(rgbToHex(hslToRgb(parseHsl('hsl(240, 100%, 50%)'))), '#0000ff');
  for (const invalid of ['##fff', 'f#ff', '1234', 'ff']) assert.equal(hexToRgb(invalid), null);
  for (const invalid of ['-1,2,3', '256,2,3', '123,4,5,6', '1,2,3px']) assert.equal(parseRgb(invalid), null);
  for (const invalid of ['-1,0,0', '20,101%,30%', '20,10%,50%junk']) assert.equal(parseHsl(invalid), null);
});

test('HSL keeps the chosen hue when starting at zero saturation or lightness', () => {
  const gray = parseHsl('240, 0%, 50%');
  assert.equal(rgbToHex(hslToRgb(gray)), '#808080');
  assert.equal(rgbToHex(hslToRgb({ ...gray, s: 100 })), '#0000ff');
  const black = parseHsl('120, 100%, 0%');
  assert.equal(rgbToHex(hslToRgb({ ...black, l: 50 })), '#00ff00');
});

test('React and native SVG components convert names without changing IDs, URLs or text', () => {
  const text = {
    nodeType: 1, localName: 'text',
    attributes: [{ name: 'stroke-width', value: '2' }, { name: 'fill', value: 'url(#red-blue)' }],
    childNodes: [{ nodeType: 3, textContent: 'one-two {three}' }],
  };
  const root = {
    localName: 'svg', querySelectorAll: () => [text], childNodes: [text],
    attributes: [{ name: 'aria-label', value: 'red-blue' }, { name: 'class', value: 'my-icon' }],
  };
  for (const native of [false, true]) {
    const output = svgComponent(root, native);
    assert.match(output, /aria-label=\{"red-blue"\}/);
    assert.match(output, /className=\{"my-icon"\}/);
    assert.match(output, /strokeWidth=\{"2"\}/);
    assert.match(output, /url\(#red-blue\)/);
    assert.match(output, /one-two \{three\}/);
    if (native) assert.match(output, /import Svg, \{ type SvgProps, Text \}/);
  }
});

test('SVG emits a numeric tabIndex and prefers modern href in native components', () => {
  const use = {
    nodeType: 1, localName: 'use', childNodes: [], hasAttribute: name => name === 'href',
    attributes: [{ name: 'xlink:href', value: '#old' }, { name: 'href', value: '#new' }],
  };
  const root = {
    localName: 'svg', querySelectorAll: () => [use], childNodes: [use],
    attributes: [{ name: 'tabindex', value: '-1' }],
  };
  assert.match(svgComponent(root, false), /tabIndex=\{-1\}/);
  assert.match(svgComponent(root, true), /<Use href=\{"#new"\} \/>/);
});
