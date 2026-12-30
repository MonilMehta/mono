'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { cleared, CLOCK_ID, dayKey, keepScrap, looksSecret, newId, PULLS_ID, replaced, SCRAP_MAX_CHARS, tidyScraps, type Scrap } from './desk';
import type { ToolInput } from './paste-routing';
import type { ToolId } from './tools-registry';

// Kept apart from the task database, so tasks never depend on it.
const DB_NAME = 'mono-desk';
const STORE = 'scraps';
const DAYS_KEY = 'mono-days';
const CLOCK: Scrap = { id: CLOCK_ID, tool: 'timestamp', text: '', createdAt: 0, usedAt: 0 };
type State = { ready: boolean; scraps: Scrap[]; days: Record<string, number> };
const EMPTY: State = { ready: false, scraps: [], days: {} };

let state = EMPTY;
let loading: Promise<void> | undefined;
let database: IDBDatabase | undefined;
let channel: BroadcastChannel | undefined;
let revision = 0;
const listeners = new Set<() => void>();

function publish(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach(listener => listener());
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readSaved() {
  if (!database) return [];
  const request = database.transaction(STORE).objectStore(STORE).getAll();
  return new Promise<Scrap[]>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readDays(): Record<string, number> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(DAYS_KEY) ?? '{}');
    if (!saved || typeof saved !== 'object') return {};
    return Object.fromEntries(Object.entries(saved).filter(([day, count]) => /^\d{4}-\d\d-\d\d$/.test(day) && Number.isSafeInteger(count) && count > 0));
  } catch { return {}; }
}

function load() {
  return loading ??= (async () => {
    let saved: Scrap[] = [];
    try {
      database = await openDatabase();
      saved = await readSaved();
      channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(DB_NAME) : undefined;
      if (channel) channel.onmessage = async () => {
        // Anything changed here while reading makes that read out of date.
        for (let at = -1; at !== revision;) {
          at = revision;
          const latest = await readSaved().catch(() => null);
          if (!latest) return;
          if (at !== revision) continue;
          // Unsaved scraps belong to this tab alone, and stand in for an older saved copy.
          const own = state.scraps.filter(item => item.unsaved);
          publish({ scraps: withClock([...latest.filter(item => !own.some(other => other.id === item.id)), ...own]), days: readDays() });
        }
      };
    } catch { /* Without storage, the mat still works until reload. */ }
    const scraps = withClock(tidyScraps(saved, Date.now()));
    publish({ ready: true, scraps, days: readDays() });
    write(saved, scraps);
  })();
}

const withClock = (list: Scrap[]) => list.some(item => item.id === CLOCK_ID) ? list : [CLOCK, ...list];

function write(before: readonly Scrap[], after: readonly Scrap[]) {
  const known = new Map(before.map(item => [item.id, item]));
  const changed = after.filter(item => !item.unsaved && known.get(item.id) !== item);
  const ids = new Set(after.filter(item => !item.unsaved).map(item => item.id));
  const gone = before.filter(item => !item.unsaved && !ids.has(item.id));
  if (!changed.length && !gone.length) return;
  if (!database) return turnedAway(changed);
  try {
    const transaction = database.transaction(STORE, 'readwrite');
    const store = transaction.objectStore(STORE);
    changed.forEach(item => store.put(item));
    gone.forEach(item => store.delete(item.id));
    transaction.oncomplete = () => channel?.postMessage('changed');
    transaction.onabort = () => turnedAway(changed);
  } catch { turnedAway(changed); }
}

/** Storage is full or closed. The scraps stay in this tab and say so; the next edit tries again. */
function turnedAway(items: readonly Scrap[]) {
  if (items.length) publish({ scraps: state.scraps.map(item => items.includes(item) ? { ...item, unsaved: 'failed' } : item) });
}

function commit(update: (current: Scrap[]) => Scrap[]) {
  const before = state.scraps, after = update(before);
  if (after === before) return;
  revision++;
  publish({ scraps: after });
  write(before, after);
}

export type Work = { id?: string; tool: ToolId; text?: string; name?: string; compare?: string } & Pick<Scrap, 'boardPosition' | 'boardLayer'>;

/** Leaves work on the mat. Returns its ID, or nothing when it is empty or too large to keep. */
export async function keepWork({ id = newId(), text = '', ...work }: Work) {
  if (!text.trim() || text.length + (work.compare?.length ?? 0) > SCRAP_MAX_CHARS) return;
  await load();
  const now = Date.now(), unsaved = looksSecret(text) || looksSecret(work.compare ?? '') ? 'secret' as const : undefined;
  let isNew = false;
  commit(current => {
    const next = keepScrap(current, { id, text, ...work, unsaved, createdAt: now, usedAt: now });
    isNew = next.isNew;
    return tidyScraps(next.list, now);
  });
  if (isNew) countDay();
  return id;
}

function countDay() {
  const today = dayKey(Date.now()), oldest = dayKey(Date.now() - 400 * 864e5), days = readDays();
  const next = Object.fromEntries(Object.entries({ ...days, [today]: (days[today] ?? 0) + 1 }).filter(([day]) => day >= oldest));
  try { localStorage.setItem(DAYS_KEY, JSON.stringify(next)); } catch { /* Counted until reload. */ }
  publish({ days: next });
}

export function changeScrap(id: string, change: Partial<Pick<Scrap, 'boardPosition' | 'boardLayer' | 'autoWidth' | 'pinned'>>) {
  commit(current => current.map(item => item.id === id ? { ...item, ...change } : item));
}

export function removeScraps(ids: readonly string[]) {
  commit(current => current.filter(item => item.id === CLOCK_ID || !ids.includes(item.id)));
}

/** Connecting GitHub leaves a card on the mat. After a reload it is the way back in. */
export async function showPulls() {
  await load();
  commit(current => current.some(item => item.id === PULLS_ID) ? current
    : [...current, { id: PULLS_ID, tool: 'github', text: '', createdAt: Date.now(), usedAt: Date.now() }]);
}

export function restoreScraps(scraps: readonly Scrap[]) {
  commit(current => [...current, ...scraps.filter(item => !current.some(other => other.id === item.id))]);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  void load();
  return () => { listeners.delete(listener); };
}

export const useDesk = () => useSyncExternalStore(subscribe, () => state, () => EMPTY);

const SETTLE = 1200;

/** Saves the newest version once typing pauses, or at once when the tool or page goes away. */
function useSettled(keep: (work: Work) => void) {
  const [settled] = useState(() => {
    let pending: Work | undefined, timer: ReturnType<typeof setTimeout> | undefined;
    const drop = () => { clearTimeout(timer); pending = undefined; };
    const flush = () => { const work = pending; drop(); if (work) keep(work); };
    return {
      flush,
      pending: () => pending,
      schedule(work: Work) { clearTimeout(timer); pending = work; timer = setTimeout(flush, SETTLE); },
    };
  });
  useEffect(() => {
    window.addEventListener('pagehide', settled.flush);
    return () => {
      window.removeEventListener('pagehide', settled.flush);
      settled.flush();
    };
  }, [settled]);
  return settled;
}

/** Remembers a tool's current document once it settles. `left` notes what this tab last put on each card. */
export function useKeepWork(work: Work | null, left?: RefObject<Map<string, string>>) {
  const settled = useSettled(item => {
    if (item.id) left?.current.set(item.id, item.text ?? '');
    void keepWork(item);
  });
  const { id, tool, text, name, compare } = work ?? {};
  useEffect(() => {
    // Unfinished typing changes nothing: the last complete version still settles.
    if (!tool || !text) return;
    // Another document is in front, so the one before it is done.
    if (settled.pending() && settled.pending()?.id !== id) settled.flush();
    settled.schedule({ id, tool, text, name, compare });
  }, [id, tool, text, name, compare, settled]);
}

/**
 * Edits go back to the card the text came from. Text typed straight into a tool is not remembered,
 * and neither is something new pasted over the old text: that card stays as it was.
 */
export function useKeepEdits(initial: ToolInput | undefined, tool: ToolId, text: string, { name = initial?.name, single = false }: { name?: string; single?: boolean } = {}) {
  const [id] = useState(initial?.work);
  const card = useRef({ text, name });
  const seen = useRef({ text, name });
  const follows = useRef(true);
  const settled = useSettled(work => {
    // Clearing the box one letter at a time ends in a crumb. The card keeps what it had.
    if (!single && cleared(card.current.text, work.text ?? '')) return;
    card.current = { text: work.text ?? '', name: work.name };
    void keepWork(work);
  });

  useEffect(() => {
    const before = seen.current;
    // Too much to keep. The card waits for a version that fits.
    if (!id || text.length > SCRAP_MAX_CHARS || (text === before.text && name === before.name)) return;
    seen.current = { text, name };
    const followed = follows.current;
    // Undoing the replacement picks the card up again.
    follows.current = followed ? single || !replaced(before.text, text) : text === card.current.text;
    if (follows.current && text.trim()) settled.schedule({ id, tool, text, name });
    else if (followed) settled.flush();
  }, [id, tool, text, name, single, settled]);
}
