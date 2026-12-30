import assert from 'node:assert/strict';
import test from 'node:test';
import { defaults, loadInbox, mergeMatches, pullGroups, queryFor, taskStates } from './github-inbox.ts';

const pr = {
  id: 12, title: 'Handle retries', number: 7, pull_request: {}, updated_at: '2026-12-10T00:02:00Z',
  html_url: 'https://github.com/studio/web/pull/7', repository_url: 'https://api.github.com/repos/studio/web',
};

test('open authored PRs include drafts by default and stay separate from authored issues', () => {
  assert.ok(defaults.sources.includes('mine'));
  assert.ok(defaults.drafts);
  assert.equal(queryFor('mine', 'demo', true), 'is:open is:pr author:demo');
  assert.equal(queryFor('issues', 'demo', true), 'is:open is:issue author:demo');
  assert.equal(queryFor('review', 'demo', false), 'is:open is:pr user-review-requested:demo');
  assert.equal(queryFor('review', 'demo', true), 'is:open is:pr review-requested:demo');
});

test('an authored and assigned PR produces one candidate and one linked task across refreshes', () => {
  const items = mergeMatches([{ source: 'mine', items: [pr, pr] }, { source: 'assigned', items: [pr] }]);
  assert.deepEqual(items, [{ ...pr, repo: 'studio/web', reasons: ['mine','assigned'] }]);
  const task = { sourceUrl: pr.html_url, text: 'My edited title' };
  const state = flags => taskStates([{ ...task, ...flags }]).get(pr.html_url);
  assert.equal(state({}), 'On board');
  assert.equal(state({ completed: true }), 'Completed');
  assert.equal(state({ archived: true }), 'Archived');
  assert.equal(state({ deleted: true }), 'In Trash');
});

test('the Desk shows reviews first, never hides your own pull requests, and leaves issues out', () => {
  const item = (id, reasons, more = {}) => ({ ...pr, id, repo: 'studio/web', reasons, ...more });
  const groups = pullGroups([
    ...Array.from({ length: 6 }, (_, i) => item(i, ['review', 'mentions'])),
    item(10, ['mine', 'assigned']), item(11, ['changes']), item(12, ['assigned']), item(13, ['issues'], { pull_request: undefined }),
  ]);
  assert.deepEqual(groups.map(group => [group.label, group.total, group.items.length]), [['To review', 6, 2], ['Yours', 2, 1], ['Also open', 1, 1]]);
  assert.deepEqual(pullGroups([item(1, ['mine']), item(2, ['mine'])]).map(group => [group.label, group.items.length]), [['Yours', 2]]);
  assert.deepEqual(pullGroups([item(13, ['issues'], { pull_request: undefined })]), []);
});

test('use the token owner and keep successful sections when another search fails', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(opts.headers.Authorization, 'Bearer sample');
    const path = new URL(url);
    if (path.pathname === '/user') return Response.json({ login: 'owner' });
    calls.push(path.searchParams.get('q'));
    if (path.searchParams.get('q').includes('assignee:')) return Response.json({}, { status: 403 });
    return Response.json({ items: [pr], total_count: 62 });
  });
  const session = await loadInbox('someone-else', 'sample', { ...defaults, sources: ['mine', 'assigned'] }, new AbortController().signal);
  assert.equal(session.login, 'owner');
  assert.ok(calls.every(q => q.includes(':owner')));
  assert.equal(session.sections[0].next, 2);
  assert.match(session.sections[1].error, /denied/);
  assert.equal(mergeMatches(session.sections).length, 1);
});

test('public inbox paginates without credentials or repeated requests for complete sections', async t => {
  const urls = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(opts.headers.Authorization, undefined);
    urls.push(new URL(url));
    return Response.json({ items: [pr], total_count: 52 });
  });
  const session = await loadInbox('@demo', '', { ...defaults, sources: ['mine','review'] }, new AbortController().signal,
    [{ source: 'mine', items: [pr], next: 2 }, { source: 'review', items: [] }]);
  assert.equal(urls.length, 1);
  assert.equal(urls[0].searchParams.get('page'), '2');
  assert.equal(session.sections[0].next, undefined);
  assert.equal(mergeMatches(session.sections).length, 1);
});
