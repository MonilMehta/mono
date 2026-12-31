'use client';

import { DayBand } from './day-band';
import { useLeavingRow } from './row-motion';
import { ChoiceGroup } from '@/components/choice-group';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Clock, ExternalLink, GitPullRequest, Pin, Settings2, LayoutGrid, RefreshCw } from 'lucide-react';
import { defaults, loadInbox, mergeMatches, sources, type Filters, type Match, type Section, type Source } from '@/lib/github-inbox';
import { PULLS_ID } from '@/lib/desk';
import { removeScraps, showPulls, useDesk } from '@/lib/desk-store';
import styles from './github-inbox.module.css';

type Priority = 'p0' | 'p1' | 'p2';

// Connection lives in the app shell so visiting another tool doesn't discard it.
// Never put the token, search results or filters in browser storage. The Desk card only marks where to reconnect.
export function useGitHubInbox() {
  const [username, setUsername] = useState('');
  const [token, setToken] = useState('');
  const [login, setLogin] = useState('');
  const [sections, setSections] = useState<Section[]>([]);
  const [filters, setFilters] = useState(defaults);
  const [loadedAt, setLoadedAt] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [hidden, setHidden] = useState<Record<number, string>>({});
  const [options, setOptions] = useState<Filters | null>(null);
  const [repo, setRepo] = useState('');
  const [source, setSource] = useState<Source | ''>('');
  const [priority, setPriority] = useState<Priority>('p1');
  const [selected, select] = useState<number[]>([]);
  const [all, showAll] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function fetchItems(next = filters, more = false) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError('');
    try {
      const result = await loadInbox(username, token.trim(), next, controller.signal, more ? sections : undefined);
      if (controller.signal.aborted) return;
      if (result.sections.every(section => section.error && !section.items.length)) {
        setError(result.sections[0].error ?? 'Could not load your inbox.');
        return;
      }
      if (!login) void showPulls();
      setLoadedAt(Date.now());
      setLogin(result.login);
      setSections(result.sections);
      setFilters(next);
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Unable to reach GitHub.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  function disconnect() {
    request.current?.abort();
    setLogin('');
    setUsername('');
    setToken('');
    setSections([]);
    setFilters(defaults);
    setError('');
    setLoading(false);
    setHidden({});
    removeScraps([PULLS_ID]);
  }
  return {
    login, loadedAt, username, setUsername, token, setToken, sections, loading, error, filters, hidden, setHidden, fetchItems, disconnect,
    options, setOptions, repo, setRepo, source, setSource, priority, setPriority, selected, select, all, showAll,
  };
}

const BAND = ['--foreground', '--muted-foreground', '--input', '--border', '--foreground'];

export function GitHubPage({ count, onTasks, children }: { count: number; onTasks: () => void; children: ReactNode }) {
  const [today] = useState(Date.now);
  return <section className={styles.page}>
    <DayBand now={today} inks={BAND} sun={false} />
    <div className={styles.content}>
      <header>
        <h1>GitHub inbox</h1>
        <button type="button" onClick={onTasks}><LayoutGrid size={15}/>Desk <span>{count}</span></button>
      </header>
      {children}
    </div>
  </section>;
}

function InboxPrint() {
  return <div className={styles.print} aria-hidden="true">
    <svg viewBox="0 0 320 146" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <g transform="rotate(-8 78 74)">
        <rect x="42" y="34" width="78" height="80" rx="9" fill="#d9d2e9"/>
        <g stroke="#514a67" strokeWidth="4">
          <circle cx="65" cy="56" r="5"/><circle cx="65" cy="92" r="5"/><circle cx="96" cy="92" r="5"/>
          <path d="M65 61v26m31 0V65q0-9-9-9h-5m5-5-5 5 5 5"/>
        </g>
      </g>
      <path d="M133 72q25-22 54 0m-4-9 5 10-11 2" stroke="#111113" strokeDasharray="3 5" strokeWidth="2"/>
      <g transform="rotate(7 236 72)">
        <rect x="199" y="31" width="77" height="89" rx="5" fill="#fbf6df"/>
        <path d="M214 57h44m-44 10h27m-27 10h36m-36 10h17" stroke="#9ba48b" strokeWidth="3.5"/>
        <path d="M240 101l6 5 14-15" stroke="#46765c" strokeWidth="3"/>
        <circle cx="238" cy="35" r="7" fill="#7a543e"/><circle cx="238" cy="32" r="7" fill="#d88b61"/>
        <circle cx="236" cy="30" r="2" fill="#ffe8bd"/>
      </g>
    </svg>
  </div>;
}

type Props = {
  inbox: ReturnType<typeof useGitHubInbox>;
  states: Map<string, string>;
  availableToday: number;
  pin: (items: Match[], priority: Priority) => void;
};

export function GitHubInbox({ inbox, states, availableToday, pin }: Props) {
  const { login, username, setUsername, token, setToken, sections, loading, error, filters, hidden, setHidden, fetchItems, disconnect } = inbox;
  const { options, setOptions, repo, setRepo, source, setSource, priority, setPriority, selected, select, all, showAll } = inbox;
  const leave = useLeavingRow();
  const results = useRef<HTMLDivElement>(null);
  const { ready, scraps } = useDesk();
  const [notice, setNotice] = useState('');
  const items = mergeMatches(sections);
  const repos = [...new Set(items.map(item => item.repo))].sort();
  const label = (key: Source) => key === 'review' && filters.teams ? 'Direct & team reviews' : sources[key];
  const muted = (item: Match) => hidden[item.id] === item.updated_at;
  const available = (item: Match) => !states.has(item.html_url) && !muted(item);
  const matches = items.filter(item => (!repo || repo === item.repo) && (!source || item.reasons.includes(source))
    && (filters.drafts || !item.draft) && (all || available(item)));
  const eligible = matches.filter(available);
  const picked = eligible.filter(item => selected.includes(item.id));
  const full = priority === 'p0' && picked.length > availableToday;

  function pinItems(rows: Match[]) {
    if (!rows.length || (priority === 'p0' && rows.length > availableToday)) return;
    if (rows.length <= 30) {
      for (const item of rows) {
        const row = results.current?.querySelector<HTMLElement>(`[data-match="${item.id}"]`);
        if (row) leave(row, 'pin', all);
      }
    }
    pin(rows, priority);
    select([]);
    setNotice(rows.length === 1 ? `Pinned ${rows[0].repo} #${rows[0].number} to your desk.` : `Pinned ${rows.length} tasks.`);
  }

  const settings = options && <section className={styles.sources}>
    <div>
      {(Object.keys(sources) as Source[]).map(key => <label key={key}>
        <input type="checkbox" checked={options.sources.includes(key)} onChange={e => setOptions({ ...options, sources: e.target.checked
          ? [...options.sources, key] : options.sources.filter(s => s !== key) })} />{sources[key]}
      </label>)}
      <label><input type="checkbox" checked={options.teams} disabled={!options.sources.includes('review')}
        onChange={e => setOptions({ ...options, teams: e.target.checked })} />Include team reviews</label>
      <label><input type="checkbox" checked={options.drafts} onChange={e => setOptions({ ...options, drafts: e.target.checked })} />Include drafts</label>
    </div>
    <div className={styles.row}>
      <button type="button" onClick={() => setOptions(defaults)}>Reset</button>
      <button type="button" className={styles.primary} disabled={!options.sources.length || loading} onClick={() => {
        select([]); setRepo(''); setSource(''); setOptions(null); setNotice('');
        void fetchItems(options);
      }}>Apply filters</button>
    </div>
  </section>;

  if (!login) return <form className={styles.body} onSubmit={e => { e.preventDefault(); if (!loading) void fetchItems(); }}>
    <InboxPrint />
    <div className={styles.intro}>
      <h2>Bring your GitHub work to your Desk</h2>
      <p>Choose which pull requests, reviews and issues to pin as tasks.</p>
    </div>
    <div className={styles.fields}>
      <label>GitHub username
        <input value={username} placeholder="Public activity" autoCapitalize="none" spellCheck={false} disabled={loading || !!token.trim()} onChange={e => setUsername(e.target.value)} />
      </label>
      <label>Personal access token
        <input type="password" autoComplete="off" placeholder="Optional for public repos" value={token} disabled={loading} onChange={e => setToken(e.target.value)} />
      </label>
    </div>
    <p>With a token, Mono uses the token owner’s account. The token stays in memory until you disconnect or reload and goes directly to GitHub.</p>
    <div className={styles.row}>
      <button className={styles.primary} disabled={loading || !(username.trim() || token.trim())}><GitPullRequest size={15}/>{loading ? 'Connecting…' : 'Connect GitHub'}</button>
    </div>
    {error && <p role="alert">{error}</p>}
  </form>;

  return <div className={styles.body}>
    <div className={styles.row}>
      <strong className={styles.account}><GitPullRequest size={15}/> @{login}</strong>
      <button onClick={() => { setNotice(''); void fetchItems(); }} disabled={loading}><RefreshCw size={14}/>{loading ? 'Loading…' : 'Refresh'}</button>
      <button onClick={() => setOptions(options ? null : filters)} aria-expanded={!!options}><Settings2 size={14}/> Sources</button>
      {ready && !scraps.some(scrap => scrap.id === PULLS_ID) && <button onClick={() => void showPulls()}><LayoutGrid size={14}/> Show on Desk</button>}
      <button onClick={() => { disconnect(); setOptions(null); setNotice(''); select([]); setSource(''); setRepo(''); showAll(false); }}>Disconnect</button>
    </div>
    {settings}
    {error && <p role="alert">{error}</p>}
    {sections.map(section => section.error && <p role="alert" key={section.source}>{label(section.source)} · {section.error}</p>)}
    <div className={styles.row}>
      <ChoiceGroup className={styles.modes} aria-label="Inbox view">
        <button aria-pressed={!all} onClick={() => { showAll(false); select([]); }}>Inbox</button>
        <button aria-pressed={all} title="Include pinned and hidden items" onClick={() => { showAll(true); select([]); }}>All matches</button>
      </ChoiceGroup>
      <select value={source} aria-label="GitHub source" onChange={e => { select([]); setSource(e.target.value as Source | ''); }}>
        <option value="">All sources</option>{filters.sources.map(s => <option key={s} value={s}>{label(s)}</option>)}
      </select>
      <select value={repo} aria-label="Repository" onChange={e => { select([]); setRepo(e.target.value); }}>
        <option value="">All repositories</option>{repos.map(r => <option key={r}>{r}</option>)}
      </select>
    </div>
    <div className={styles.row}>
      <label><input type="checkbox" aria-label="Select all available" checked={!!eligible.length && picked.length === eligible.length} disabled={!eligible.length}
        onChange={e => select(e.target.checked ? eligible.map(i => i.id) : [])} />{picked.length ? `${picked.length} selected` : `${matches.length} results`}</label>
      <select value={priority} aria-label="Pin priority" onChange={e => setPriority(e.target.value as Priority)}>
        <option value="p0">P0 · Today ({availableToday} free)</option><option value="p1">P1 · Next</option><option value="p2">P2 · Later</option>
      </select>
      {picked.length > 0 && <button className={styles.primary} disabled={full} onClick={() => pinItems(picked)}>Pin selected</button>}
    </div>
    {(full || (priority === 'p0' && !availableToday)) && <p role="status">Today holds three tasks. Select fewer or change priority.</p>}
    {notice && <p role="status">{notice}</p>}
    <div ref={results} className={styles.results}>
      {matches.map(item => {
        const state = states.get(item.html_url);
        return <article key={item.id} data-match={item.id} className="relative">
          <input type="checkbox" disabled={!available(item)} aria-label={`Select ${item.repo} #${item.number}`} checked={available(item) && selected.includes(item.id)}
            onChange={e => select(e.target.checked ? [...selected, item.id] : selected.filter(id => id !== item.id))}/>
          <div>
            <small>{item.repo} #{item.number} · {item.draft ? 'Draft PR' : item.pull_request ? 'PR' : 'Issue'}</small>
            <a href={item.html_url} target="_blank" rel="noreferrer">{item.title} <ExternalLink size={12}/></a>
            <small>{item.reasons.map(label).join(' · ')}</small>
          </div>
          <div className={styles.actions}>
            {state ? <span><Check size={14}/>{state}</span> : muted(item) ? (
              <button onClick={() => { const next = { ...hidden }; delete next[item.id]; setHidden(next); }}>Unhide</button>
            ) : <>
              <button title="Hide until updated" aria-label={`Hide #${item.number} until updated`} onClick={event => {
                leave(event.currentTarget.closest('article'), 'hide', all);
                setHidden({ ...hidden, [item.id]: item.updated_at }); select(selected.filter(id => id !== item.id)); setNotice('Hidden until the next update.');
              }}><Clock size={14} /></button>
              <button disabled={priority === 'p0' && !availableToday} onClick={() => pinItems([item])}><Pin size={14} />Pin task</button>
            </>}
          </div>
        </article>;
      })}
      {!matches.length && !loading && <p>No matches here. Try another source or choose All matches to see pinned and hidden items.</p>}
    </div>
    {sections.some(s => s.next) && <button disabled={loading} onClick={() => void fetchItems(filters, true)}>Load more</button>}
    <p><GitPullRequest size={14} className="inline" /> Pins create local tasks. Your work on GitHub stays unchanged.</p>
  </div>;
}
