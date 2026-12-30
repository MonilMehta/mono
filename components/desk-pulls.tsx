'use client';

import type { useGitHubInbox } from './github-inbox';
import type { PullGroup } from '@/lib/github-inbox';
import { ago } from '@/lib/desk';

type Inbox = ReturnType<typeof useGitHubInbox>;

/** The small label beside "Pull requests". */
export function pullsNote({ login, loading, error, loadedAt }: Inbox, now: number) {
  if (loading) return login ? 'Refreshing…' : 'Connecting…';
  if (!login) return 'Not connected';
  return error ? 'Couldn’t refresh' : ago(loadedAt, now);
}

/** Today's pull requests, or the way back in. The GitHub token is never stored, so a reload signs Mono out. */
export function Pulls({ connected, groups, connect }: { connected: boolean; groups: PullGroup[]; connect: () => void }) {
  if (!connected) return <>
    <div className="scrap-text">Mono never saves your GitHub token, so a reload signs you out.</div>
    <button className="scrap-connect" onClick={connect}>Reconnect GitHub</button>
  </>;
  if (!groups.length) return <div className="scrap-text">Nothing to review, and none of yours are open.</div>;
  return <div className="scrap-pulls">
    {groups.map(({ label, total, items }) => <section key={label}>
      <h3>{label} <span>{total}</span></h3>
      {items.map(item => <a key={item.id} href={item.html_url} target="_blank" rel="noreferrer" draggable={false} title={`${item.title}\n${item.repo} #${item.number}`}>
        <span>{item.title}</span><small>#{item.number}</small>
      </a>)}
    </section>)}
  </div>;
}
