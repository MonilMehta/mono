import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deleteAtPath, extractRootArrayFields, flattenJson, formatJsonPathSegment, formatJsonSource,
  parseJsonWithRepair, queryJsonPath, renameJsonKey, sortJsonKeys, unflattenJson,
} from './json-utils.ts';

test('repairs common JSON mistakes only when the result is valid', () => {
  const result = parseJsonWithRepair("{name: 'Mono', enabled: True,}");

  assert.equal(result.ok, true);
  assert.deepEqual(result.data, { name: 'Mono', enabled: true });
  assert.equal(result.text, '{"name": "Mono", "enabled": true}');
});

test('leaves unrepairable JSON invalid', () => {
  assert.equal(parseJsonWithRepair('{"name": }').ok, false);
});

test('repairs Markdown-wrapped lists of JSON objects', () => {
  const input = [
    '{"looking\\_for":"Backend developers!","logo":"[https://example.com/logo\\_1.png](https://example.com/logo_1.png)"},',
    '```json',
    '{"looking_for":"Entrepreneur in Residence","logo":"https://example.com/logo_2.png"},',
    '```',
  ].join('\n');
  const result = parseJsonWithRepair(input);

  assert.equal(result.ok, true);
  assert.deepEqual(result.data, [
    { looking_for: 'Backend developers!', logo: 'https://example.com/logo_1.png' },
    { looking_for: 'Entrepreneur in Residence', logo: 'https://example.com/logo_2.png' },
  ]);
});

test('repairs HTML-indented object fragments', () => {
  const input = [
    '&#x20;"resumeShareMetadata": {',
    '&#x20;  "isResumeUpload": true,',
    '&#x20;  "resumeDataPermissions": {',
    '&#x20;    "currentCtc": true',
    '&#x20;  }',
    '&#x20;}',
    '}',
  ].join('\n');
  const result = parseJsonWithRepair(input);

  assert.equal(result.ok, true);
  assert.deepEqual(result.data, {
    resumeShareMetadata: {
      isResumeUpload: true,
      resumeDataPermissions: { currentCtc: true },
    },
  });
});

test('formatting changes whitespace only, including long IDs, duplicate names and escaped keys', () => {
  const compact = String.raw`{"order":9007199254740993,"ratio":1.00,"key":"a  b,\" : \u263a","k\u0065y":4,"flags":[],"nested":[{},-0,1e-05]}`;
  const result = formatJsonSource(compact, 2, true);
  assert.ok(result.ok);
  assert.match(result.text, /\n  "order": 9007199254740993,/);
  assert.match(result.warning, /Duplicate/);
  assert.equal(formatJsonSource(result.text, 0).text, compact);
  assert.equal(formatJsonSource(result.text, 2).text, result.text);
});

test('repair changes only broken syntax when the values contain HTML entities', () => {
  const broken = '{product:"Mono &nbsp;","id":9007199254740993,}';
  const fixed = formatJsonSource(broken, 2, true);
  assert.equal(fixed.text, '{\n  "product": "Mono &nbsp;",\n  "id": 9007199254740993\n}');
  assert.ok(fixed.changes.length);
  assert.equal(formatJsonSource(broken, 2).ok, false);
  assert.equal(formatJsonSource('{"bad":}', 2, true).ok, false);
});

test('close clipped containers after complete values without inventing missing content', () => {
  const result = formatJsonSource('{items:[{label:"[test] }",ok:true,', 0, true);
  assert.equal(result.text, '{"items":[{"label":"[test] }","ok":true}]}');
  assert.equal(formatJsonSource('{"qty":2},', 0, true).text, '{"qty":2}');
  for (const partial of ['{"items":[{"name":', '{"items":["missing', '{"test":[1}', '// comment']) {
    assert.equal(formatJsonSource(partial, 2, true).ok, false, partial);
  }
});

test('object views stay available for equivalent decimals and pause for loss of precision', () => {
  assert.equal(formatJsonSource('[1.00,1e0,10.0,-3.140,0.000002E+1,1e-05]', 0).warning, '');
  for (const source of ['9007199254740993', '1e-500', '2e900', '1.000000000000000001']) {
    assert.match(formatJsonSource(source, 2).warning, /precision/);
  }
});

test('format top-level primitives, empty objects and nested lists without touching string contents', () => {
  for (const item of ['{"x":[true,false,null,{},[],[" , : { } "]]}', '"\\tvalue"', 'null', '5', 'false', '{}', '[]']) {
    assert.equal(formatJsonSource(item, 4).text, JSON.stringify(JSON.parse(item), null, 4));
  }
  assert.equal(formatJsonSource('['.repeat(600) + ']'.repeat(600), 2).ok, false);
});

test('tree paths preserve literal object keys, nested fields and array indices', () => {
  const source = { a: { b: 'nested' }, list: ['a', 'b'] };
  for (const key of ['a.b', 'list[1]', '0', '*', '', 'a]"z', 'a\\b', '__proto__']) {
    const data = { ...source, [key]: 'literal' };
    const path = formatJsonPathSegment('$', key);
    assert.deepEqual(queryJsonPath(data, path), [{ path, value: 'literal' }]);
    assert.deepEqual(deleteAtPath(data, path), source);
    assert.equal(data[key], 'literal');
  }
  assert.deepEqual(deleteAtPath([1, 2], '$[0]'), [2]);
});

test('JSONPath caps actual matches after following nested properties', () => {
  const data = [...Array(110).fill({}), { id: 3 }, { id: 4 }];
  assert.deepEqual(queryJsonPath(data, '$[*].id', 1), [{ path: '$[110].id', value: 3 }]);
});

test('flatten and unflatten preserve arrays, object keys and empty containers', () => {
  const row = { 'a.b': [true, null, {}], '': { ']': 3, '*': [4] }, ['__proto__']: { special: 7 } };
  for (const data of [row, [row, []], 5, 'plain', [], {}]) {
    assert.deepEqual(unflattenJson(flattenJson(data)), data);
  }
  assert.deepEqual(sortJsonKeys(row), row);
  assert.deepEqual(extractRootArrayFields([row], ['__proto__']), [{ ['__proto__']: row.__proto__ }]);
});

test('conflicting transforms fail without overwriting sibling values', () => {
  assert.throws(() => renameJsonKey({ nested: { x: 1, y: 2 } }, 'x', 'y'), /already exists/);
  assert.throws(() => unflattenJson({ '$.x': 1, '$.x.y': 2 }), /Overlapping/);
  assert.throws(() => unflattenJson({ '$.x': 1, '$[0]': 2 }), /Inconsistent/);
  assert.throws(() => unflattenJson({ '$.*': 2 }), /wildcard/);
});
