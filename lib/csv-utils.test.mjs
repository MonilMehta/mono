import test from 'node:test';
import assert from 'node:assert/strict';
import { csvToJson, detectDelimiter, jsonToCsv, jsonToMarkdownTable } from './csv-utils.ts';

test('CSV, TSV and semicolon exports round-trip embedded separators, escaped quotes and multiline cells', () => {
  const rows = [{ 'First, middle, last': 'Ada "A" Lovelace', notes: 'a\r\nb\nc;d\te', code: '007' }];
  for (const separator of [',', '\t', ';']) {
    const text = '\uFEFF' + jsonToCsv(rows, separator);
    assert.equal(detectDelimiter(text), separator);
    assert.deepEqual(csvToJson(text), rows);
  }
  assert.deepEqual(csvToJson('one\ttwo\n\t\n'), [{ one: '', two: '' }]);
});

test('CSV retains high-precision IDs, literal keys, missing fields and basic numbers', () => {
  const rows = csvToJson('id,__proto__,count,active,note\n9007199254740993,hi,42,true\n012345,ok,1.25,false,saved');
  assert.deepEqual(rows[0], { id: '9007199254740993', ['__proto__']: 'hi', count: 42, active: true, note: '' });
  assert.equal(rows[1].id, '012345');
  assert.equal(rows[1].count, 1.25);
  assert.equal(jsonToCsv([{ toString: 'text' }, { id: 1 }]), 'toString,id\ntext,\n,1');
});

test('bad rows report data loss instead of dropping fields', () => {
  assert.throws(() => csvToJson('id,id\n1,2'), /duplicate/i);
  assert.throws(() => csvToJson('id,name\n1,2,3'), /row 2/i);
  assert.throws(() => csvToJson('id,name\n1,"Bob'), /quote/i);
  for (const convert of [jsonToCsv, jsonToMarkdownTable]) {
    assert.throws(() => convert([{ id: 1 }, null]), /objects/i);
  }
});

test('Markdown escapes pipes and line breaks in the header as well as cells', () => {
  assert.equal(jsonToMarkdownTable([{ 'a|b': 'x|y\r\nz' }]), '| a\\|b |\n| --- |\n| x\\|y z |');
});

test('filtered records keep visible headers, empty single-field rows and precise decimals', () => {
  assert.equal(jsonToCsv([{ id: 1 }], ',', ['id', 'name']), 'id,name\n1,');
  assert.deepEqual(csvToJson(jsonToCsv([{ note: '' }, { note: 'a;b' }])), [{ note: '' }, { note: 'a;b' }]);
  assert.equal(csvToJson('value\n1.0000000000000000123')[0].value, '1.0000000000000000123');
});
