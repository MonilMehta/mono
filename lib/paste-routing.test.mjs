import assert from 'node:assert/strict';
import test from 'node:test';
import { detectText, routeFile } from './paste-routing.ts';

test('routes structured input while preserving ambiguous prose as Markdown', () => {
  for (const [text, tool] of [
    ['{"ok":true}', 'json'], ['[{"id":1}]', 'json'], ['[\n]', 'json'], ['{bad}', 'json'],
    ['```json\n{"id":1,}\n```', 'json'], ["['hi']", 'json'], ['"keys": [1,2]}', 'json'],
    ['#AfD', 'color'], ['#aa22cc', 'color'], ['# Heading', 'markdown'],
    ['[INFO] cache warm', 'log'], ['[link](https://example.com)', 'markdown'],
    ['name,score\nAda,10', 'csv'], ['alpha, bravo', 'markdown'], ['https://example.com/a=b', 'url'],
    ['curl -X GET https://example.com', 'curl'], ['2026-12-10T12:30:00Z', 'timestamp'],
    ['<svg viewBox="0 0 1 1"></svg>', 'svg'], ['notes for today', 'markdown'],
    ['2024-01-15T10:22:01Z INFO Server started\n2024-01-15T10:22:05Z ERROR Failed', 'log'],
    ['{"level":"info"}\n{"level":"error"}', 'log'],
    ['name,id\n"Jones, A",23', 'csv'], ['name;notes\nAda;"a\nb"', 'csv'],
    ['2024-02-29', 'timestamp'], ['-1704067200', 'timestamp'],
    ['Bearer eyJhbGciOiJub25lIn0.eyJpZCI6MX0.', 'base64'],
  ]) assert.equal(detectText(text), tool, text);
});

test('routes files without losing the original bytes, name, or text', async () => {
  const file = new File([new Uint8Array([0, 1, 2])], 'blob');
  assert.deepEqual(await routeFile(file), { tool: 'checksum', input: { file } });
  const text = '[Release notes]\n\nToday';
  assert.deepEqual(await routeFile(new File([text], 'notes.md')), { tool: 'markdown', input: { text, name: 'notes.md' } });
});
