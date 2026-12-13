import assert from 'node:assert/strict';
import test from 'node:test';
import { transformText } from './text-tools.ts';

const defaults = { casing: 'Original', trim: false, unique: false, removeBlank: false, sort: 'original' };

test('preserves whitespace by default, including the final newline', () => {
  for (const input of ['', '  ', 'one\n', 'one\n\ntwo', '\r\n', 'one\r\ntwo\r\n', 'a\rb\nc\r\n']) {
    assert.equal(transformText(input, defaults), input);
  }
});

test('converts identifiers one line at a time, including acronyms and Unicode', () => {
  assert.equal(transformText('APIResponse ID\nÉcole du Nord', { ...defaults, casing: 'camelCase' }), 'apiResponseId\nécoleDuNord');
  assert.equal(transformText('helloWorld\nuser-ID', { ...defaults, casing: 'snake_case' }), 'hello_world\nuser_id');
  assert.equal(transformText('helloWorld\ruser-ID', { ...defaults, casing: 'snake_case' }), 'hello_world\ruser_id');
});

test('cleans before deduplication and sorts numerically', () => {
  const opts = { trim: true, removeBlank: true, unique: true, sort: 'asc', casing: 'lowercase' };
  assert.equal(transformText(' item10 \nItem2\n\n ITEM2\n', opts), 'item2\nitem10\n');
  assert.equal(transformText('\n  \n', opts), '');
});
