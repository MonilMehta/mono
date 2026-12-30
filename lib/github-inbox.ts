export type GitHubItem = {
  id: number;
  title: string;
  html_url: string;
  repository_url: string;
  number: number;
  pull_request?: unknown;
  draft?: boolean;
  updated_at: string;
};

export const sources = {
  mine: 'My open PRs',
  review: 'Direct reviews',
  assigned: 'Assigned to me',
  issues: 'My open issues',
  changes: 'Changes requested',
  mentions: 'Mentions',
} as const;
export type Source = keyof typeof sources;
export type Filters = { sources: Source[]; teams: boolean; drafts: boolean };
export const defaults: Filters = { sources: ['mine', 'review', 'assigned', 'issues'], teams: true, drafts: true };
export type Section = { source: Source; items: GitHubItem[]; next?: number; error?: string };
export type Match = GitHubItem & { reasons: Source[]; repo: string };

export function queryFor(source: Source, login: string, teams: boolean) {
  const query = {
    mine: `is:pr author:${login}`,
    issues: `is:issue author:${login}`,
    assigned: `assignee:${login}`,
    changes: `is:pr author:${login} review:changes_requested`,
    review: `is:pr ${teams ? 'review-requested' : 'user-review-requested'}:${login}`,
    mentions: `mentions:${login}`,
  };
  return 'is:open ' + query[source];
}

export function mergeMatches(sections: Section[]) {
  const items = new Map<number, Match>();
  for (const { source, items: rows } of sections) {
    for (const row of rows) {
      const old = items.get(row.id);
      if (old) {
        if (!old.reasons.includes(source)) old.reasons.push(source);
      } else {
        items.set(row.id, { ...row, reasons: [source], repo: row.repository_url.split('/').slice(-2).join('/') });
      }
    }
  }
  return [...items.values()].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export type PullGroup = { label: string; total: number; items: Match[] };

/** Open pull requests for the Desk: what waits for your review first, then your own. */
export function pullGroups(items: readonly Match[], rows = 4): PullGroup[] {
  const groups = ['To review', 'Yours', 'Also open'].map(label => ({ label, all: [] as Match[], shown: 0 }));
  for (const item of items) {
    if (!item.pull_request) continue;
    const { reasons } = item;
    groups[reasons.includes('review') ? 0 : reasons.includes('mine') || reasons.includes('changes') ? 1 : 2].all.push(item);
  }
  // Share the rows out one at a time, so a long review list never hides your own work.
  for (let left = rows, given = true; left > 0 && given;) {
    given = false;
    for (const group of groups) if (left > 0 && group.shown < group.all.length) { group.shown++; left--; given = true; }
  }
  return groups.filter(group => group.all.length).map(({ label, all, shown }) => ({ label, total: all.length, items: all.slice(0, shown) }));
}

type LinkedTask = { sourceUrl?: string; archived?: boolean; completed?: boolean; deleted?: boolean };
export function taskStates(tasks: LinkedTask[]) {
  const states = new Map<string, string>();
  for (const task of tasks) {
    if (!task.sourceUrl || states.get(task.sourceUrl) === 'On board') continue;
    states.set(task.sourceUrl, task.deleted ? 'In Trash' : task.completed ? 'Completed' : task.archived ? 'Archived' : 'On board');
  }
  return states;
}

async function githubRequestError(response: Response, action: string) {
  const payload = await response.json().catch(() => null) as { message?: string } | null;
  if (response.status === 401) {
    return new Error('GitHub rejected this token (401). It may be expired, revoked, or issued for a different GitHub host.');
  }
  if (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0') {
    return new Error('GitHub’s API rate limit has been reached. Wait for it to reset, then try again.');
  }
  if (response.status === 403) {
    const permissions = response.headers.get('x-accepted-github-permissions');
    return new Error(permissions
      ? `The token is valid, but it cannot ${action}. GitHub requires: ${permissions}.`
      : `The token is valid, but GitHub denied access to ${action}. Check its repository selection and organization approval.`);
  }
  return new Error(payload?.message ? `GitHub: ${payload.message}` : `GitHub could not ${action} (${response.status}).`);
}

export async function loadInbox(username: string, token: string, filters: Filters, signal: AbortSignal, previous?: Section[]) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
  async function get(path: string, action: string) {
    const response = await fetch('https://api.github.com/' + path, { headers, signal, cache: 'no-store' });
    if (!response.ok) throw await githubRequestError(response, action);
    return response.json();
  }
  const login: string = token ? (await get('user', 'authenticate')).login : username.trim().replace(/^@/, '');
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(login)) throw new Error('Enter a GitHub username.');
  const sections = await Promise.all(filters.sources.map(async (source): Promise<Section> => {
    const old = previous?.find(section => section.source === source);
    if (old && !old.next) return old;
    const page = old?.next ?? 1;
    const params = new URLSearchParams({
      q: queryFor(source, login, filters.teams),
      per_page: '50', page: String(page), sort: 'updated', order: 'desc',
    });
    try {
      const data = await get('search/issues?' + params, 'search for issues and pull requests');
      const more = page * 50 < Math.min(1000, data.total_count);
      return {
        source, items: [...(old?.items ?? []), ...data.items],
        next: more ? page + 1 : undefined,
        error: data.incomplete_results ? 'GitHub returned partial results. Refresh to try again.' : undefined,
      };
    } catch (error) {
      if (signal.aborted) throw error;
      return { source, items: old?.items ?? [], next: page, error: error instanceof Error ? error.message : 'Could not reach GitHub.' };
    }
  }));
  return { login, sections };
}
