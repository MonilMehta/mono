'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { CLOCK_ID, dayKey, keepScrap, looksSecret, SCRAP_MAX_CHARS, tidyScraps, type Scrap } from './desk';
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
        const latest = await readSaved().catch(() => null);
        // Unsaved scraps belong to this tab alone.
        if (latest) publish({ scraps: withClock([...latest, ...state.scraps.filter(item => item.unsaved)]), days: readDays() });
      };
    } catch { /* Without storage, the mat still works until reload. */ }
    const scraps = withClock(tidyScraps(saved, Date.now()));
    publish({ ready: true, scraps, days: readDays() });
    write(saved, scraps);
  })();
}

const withClock = (list: Scrap[]) => list.some(item => item.id === CLOCK_ID) ? list : [CLOCK, ...list];

function write(before: readonly Scrap[], after: readonly Scrap[]) {
  if (!database) return;
  const known = new Map(before.map(item => [item.id, item]));
  const changed = after.filter(item => !item.unsaved && known.get(item.id) !== item);
  const ids = new Set(after.filter(item => !item.unsaved).map(item => item.id));
  const gone = before.filter(item => !item.unsaved && !ids.has(item.id));
  if (!changed.length && !gone.length) return;
  try {
    const transaction = database.transaction(STORE, 'readwrite');
    const store = transaction.objectStore(STORE);
    changed.forEach(item => store.put(item));
    gone.forEach(item => store.delete(item.id));
    transaction.oncomplete = () => channel?.postMessage('changed');
  } catch { /* The scraps stay on this mat until reload. */ }
}

function commit(update: (current: Scrap[]) => Scrap[]) {
  const before = state.scraps, after = update(before);
  if (after === before) return;
  publish({ scraps: after });
  write(before, after);
}

export type Work = { id?: string; tool: ToolId; text?: string; name?: string; compare?: string } & Pick<Scrap, 'boardPosition' | 'boardLayer'>;

/** Leaves work on the mat. Returns its ID, or nothing when it is empty or too large to keep. */
export async function keepWork({ id = crypto.randomUUID(), text = '', ...work }: Work) {
  if (!text.trim() || text.length + (work.compare?.length ?? 0) > SCRAP_MAX_CHARS) return;
  await load();
  const now = Date.now(), unsaved = looksSecret(text) || looksSecret(work.compare ?? '') || undefined;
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

export function restoreScraps(scraps: readonly Scrap[]) {
  commit(current => [...current, ...scraps.filter(item => !current.some(other => other.id === item.id))]);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  void load();
  return () => { listeners.delete(listener); };
}

export const useDesk = () => useSyncExternalStore(subscribe, () => state, () => EMPTY);

/** Remembers a tool's current document once it settles. */
export function useKeepWork(work: Work | null) {
  const { id, tool, text, name, compare } = work ?? {};
  useEffect(() => {
    if (!tool || !text) return;
    const timer = setTimeout(() => void keepWork({ id, tool, text, name, compare }), 1200);
    return () => clearTimeout(timer);
  }, [id, tool, text, name, compare]);
}
