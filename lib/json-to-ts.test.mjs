import assert from 'node:assert/strict';
import test from 'node:test';
import { jsonToTypeScript, jsonToZod, toFactory } from './json-to-ts.ts';

const rows = [{ id: 1, meta: { enabled: true } }, { id: 'x', meta: { user: 'A' } }];

test('array roots keep their collection type and distinguish nested shapes', () => {
  const ts = jsonToTypeScript([...rows, rows[0]]);
  assert.match(ts, /export type Root = \(RootItem \| RootItem2\)\[\]/);
  assert.match(ts, /meta: Meta2;/);
  assert.equal(ts.match(/export interface Meta /g).length, 1);
  assert.match(jsonToTypeScript({ root: { n: 1 } }), /root: Root2;/);
});

test('Zod declares referenced objects before their parents and covers every array type', () => {
  const code = jsonToZod(rows, 'Users');
  assert.ok(code.indexOf('export const MetaSchema') < code.indexOf('export const UserSchema'));
  assert.match(code, /export const UsersSchema = z.array\(z.union\(\[UserSchema, User2Schema\]\)\);$/);
  assert.match(jsonToZod([null, true, false]), /z.union\(\[z.null\(\), z.boolean\(\)\]\)/);
});

test('factory names match generated types and preserve array and primitive roots', () => {
  assert.match(jsonToTypeScript(rows, { rootName: '2 new users' }), /export type Type2NewUsers =/);
  assert.match(toFactory(rows, '2 new users'), /function createType2NewUsers\(value: Type2NewUsers = \[/);
  assert.match(toFactory(null, 'thing'), /function createThing\(value: Thing = null\): Thing/);
  assert.match(toFactory({ n: 1 }, 'thing'), /overrides: Partial<Thing>/);
});
