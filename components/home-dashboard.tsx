'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowUp, ExternalLink, ImagePlus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { GitHubInbox, GitHubPage, type useGitHubInbox } from './github-inbox';
import { mergeMatches, pullGroups, taskStates, type Match } from '@/lib/github-inbox';
import { TaskEditor } from './task-editor';
import { detectText, routeFile, type ToolInput, type ToolProps } from '@/lib/paste-routing';
import type { ToolId } from '@/lib/tools-registry';
import { newId, PULLS_ID, type Scrap } from '@/lib/desk';
import { changeScrap, keepWork, removeScraps, restoreScraps, useDesk } from '@/lib/desk-store';
import { growInto, scrapTitle } from './desk-scrap';
import { Pulls, pullsNote } from './desk-pulls';
import { Desk } from './desk';
import { createPortal } from 'react-dom';
import { changedRecords, mergeRecords } from '@/lib/artifact-sync';

type ArtifactKind = 'note' | 'image' | 'json' | 'request' | 'svg' | 'github';
type Priority = 'p0' | 'p1' | 'p2';

/** Older versions also saved where a task sat on the board. That is left as it was. */
type ArtifactRecord = {
  id: string;
  text: string;
  createdAt: number;
  image?: Blob;
  kind?: ArtifactKind;
  priority?: Priority;
  archived?: boolean;
  completed?: boolean;
  completedAt?: number;
  deleted?: boolean;
  stackId?: string;
  sourceUrl?: string;
  sourceRepo?: string;
  sourceNumber?: number;
  sourceType?: 'issue' | 'pull request';
};

type Artifact = ArtifactRecord & { imageUrl?: string };

const DB_NAME = 'mono-home';
const STORE_NAME = 'todos';
const SYNC_CHANNEL_NAME = `${DB_NAME}-sync`;
const PRIORITIES: Priority[] = ['p0', 'p1', 'p2'];
const FOCUS_LIMIT = 3;
const taskDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
/** A task being written, kept while another tool is open. */
const unfinished: { text: string; image: File | null; priority: Priority } = { text: '', image: null, priority: 'p1' };
const TEST_ARTIFACT_IDS = ['sample-json', 'sample-image', 'sample-request', 'sample-study', 'sample-material'];

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, 3);
    request.onupgradeneeded = (event) => {
      const store = request.result.objectStoreNames.contains(STORE_NAME)
        ? request.transaction?.objectStore(STORE_NAME)
        : request.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
      if (event.oldVersion < 3) {
        TEST_ARTIFACT_IDS.forEach((id) => store?.delete(id));
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readArtifacts(database: IDBDatabase): Promise<ArtifactRecord[]> {
  return new Promise((resolve, reject) => {
    const request = database.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve(request.result as ArtifactRecord[]);
    request.onerror = () => reject(request.error);
  });
}

function saveArtifactChanges(database: IDBDatabase, artifacts: ArtifactRecord[]) {
  return new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    artifacts.forEach((artifact) => store.put(artifact));
    transaction.oncomplete = () => resolve();
    transaction.onabort = transaction.onerror = () => reject(transaction.error);
    transaction.commit?.();
  });
}

function detectKind(text: string, hasImage: boolean): ArtifactKind {
  if (hasImage) return 'image';
  const value = text.trim();
  if (/^curl\s/i.test(value)) return 'request';
  if (/^<svg[\s>]/i.test(value)) return 'svg';
  if (/^[{[]/.test(value)) {
    try {
      JSON.parse(value);
      return 'json';
    } catch {
      return 'note';
    }
  }
  return 'note';
}

function artifactFromRecord(record: ArtifactRecord): Artifact {
  return {
    ...record,
    kind: record.kind ?? detectKind(record.text, Boolean(record.image)),
    priority: record.priority ?? 'p2',
    archived: record.archived ?? false,
    completed: record.completed ?? false,
    imageUrl: record.image ? URL.createObjectURL(record.image) : undefined,
  };
}

/** Today holds three. The oldest one there makes way for a new one. */
function makeRoomForFocus(artifacts: Artifact[], incoming: string): Artifact[] {
  const today = artifacts.filter(item => item.id !== incoming && !item.deleted && !item.archived && !item.completed && item.priority === 'p0');
  const extra = today.slice(FOCUS_LIMIT - 1).map(item => item.id);
  return extra.length ? artifacts.map(item => extra.includes(item.id) ? { ...item, priority: 'p1' } : item) : artifacts;
}

type DashboardProps = Required<Pick<ToolProps, 'openTool'>> & {
  inbox: ReturnType<typeof useGitHubInbox>;
  isInbox: boolean;
  navigate: (page: 'tasks' | 'github') => void;
};

export function HomeDashboard({ openTool, inbox, isInbox, navigate }: DashboardProps) {
  const [editingId, setEditingId] = useState<string>();
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [draft, setDraft] = useState(unfinished.text);
  const [pendingImage, setPendingImage] = useState(unfinished.image);
  const [pendingImageUrl, setPendingImageUrl] = useState<string>();
  useEffect(() => {
    if (!pendingImage) return setPendingImageUrl(undefined);
    const url = URL.createObjectURL(pendingImage);
    setPendingImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingImage]);
  const [draftPriority, setDraftPriority] = useState(unfinished.priority);
  useEffect(() => { Object.assign(unfinished, { text: draft, image: pendingImage, priority: draftPriority }); }, [draft, pendingImage, draftPriority]);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  const [cardQuery, setCardQuery] = useState('');
  const [isReady, setIsReady] = useState(false);
  const [drawerView, setDrawerView] = useState<'archive' | 'completed' | 'trash' | null>(null);
  const sheetOpen = !isInbox && isReady && drawerView !== null;
  useEffect(() => {
    if (!isInbox) return;
    setEditingId(undefined);
    setDrawerView(null);
  }, [isInbox]);
  useEffect(() => {
    if (!sheetOpen) return;
    const trigger = document.activeElement;
    const sheet = document.querySelector<HTMLElement>('.task-sheet');
    const shell = document.querySelector<HTMLElement>('.app-shell');
    if (!sheet || !shell) return;
    shell.inert = true;
    sheet.querySelector('button')?.focus();
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setDrawerView(null);
    };
    window.addEventListener('keydown', dismiss);
    return () => {
      window.removeEventListener('keydown', dismiss);
      shell.inert = false;
      if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true });
    };
  }, [sheetOpen]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const { scraps, ready: deskReady } = useDesk();
  const [cleared, setCleared] = useState<Scrap[]>([]);
  const landingRef = useRef<string | undefined>(undefined);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!cleared.length) return;
    const timer = setTimeout(() => setCleared([]), 10_000);
    return () => clearTimeout(timer);
  }, [cleared]);
  const query = cardQuery.trim().toLowerCase();
  const reducedMotion = useReducedMotion();
  const rows = useRef(new Map<string, HTMLElement>());
  const artifactsRef = useRef<Artifact[]>([]);
  const imageUrlsRef = useRef<string[]>([]);
  const databaseRef = useRef<IDBDatabase | null>(null);
  const [storageUnavailable, setStorageUnavailable] = useState(false);
  const syncChannelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(SYNC_CHANNEL_NAME) : null;
    let disposed = false;
    const pendingRemoteRecords: ArtifactRecord[] = [];
    let isLoaded = false;
    syncChannelRef.current = channel;

    const applyRecords = (records: ArtifactRecord[]) => {
      const incoming = records.map(artifactFromRecord);
      setArtifacts((current) => {
        const merged = mergeRecords(current, incoming).sort((a, b) => b.createdAt - a.createdAt);
        const nextImageUrls = merged.flatMap((artifact) => artifact.imageUrl?.startsWith('blob:') ? [artifact.imageUrl] : []);
        imageUrlsRef.current.filter((url) => !nextImageUrls.includes(url)).forEach((url) => URL.revokeObjectURL(url));
        imageUrlsRef.current = nextImageUrls;
        artifactsRef.current = merged;
        return merged;
      });
    };

    if (channel) channel.onmessage = (event: MessageEvent<ArtifactRecord[]>) => {
      if (!Array.isArray(event.data)) return;
      if (!isLoaded) {
        pendingRemoteRecords.push(...event.data);
        return;
      }
      applyRecords(event.data);
    };

    openDatabase().then(async (database) => {
      if (disposed) { database.close(); return; }
      databaseRef.current = database;
      const records = await readArtifacts(database);
      if (disposed) return;
      isLoaded = true;
      applyRecords(mergeRecords(records, pendingRemoteRecords));
      setIsReady(true);
    }).catch(() => {
      if (disposed) return;
      databaseRef.current?.close();
      databaseRef.current = null;
      isLoaded = true;
      applyRecords(pendingRemoteRecords);
      setStorageUnavailable(true);
      setIsReady(true);
    });

    return () => {
      disposed = true;
      channel?.close();
      syncChannelRef.current = null;
      databaseRef.current?.close();
      databaseRef.current = null;
      imageUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  function commitArtifacts(update: (current: Artifact[]) => Artifact[]) {
    if (!isReady) return;
    const current = artifactsRef.current;
    const next = update(current);
    const changed = changedRecords(current, next);
    if (changed.length === 0) return;

    artifactsRef.current = next;
    setArtifacts(next);
    const records = changed.map(({ imageUrl: _imageUrl, ...artifact }) => artifact);
    const database = databaseRef.current;
    if (database) {
      // Queue the IndexedDB transaction during the action so a reload cannot interrupt opening it.
      void saveArtifactChanges(database, records)
        .then(() => syncChannelRef.current?.postMessage(records))
        .catch(() => setStorageUnavailable(true));
    }
  }

  useEffect(() => {
    if (isInbox) return;
    const handlePaste = (event: ClipboardEvent) => {
      if (document.querySelector('[role=dialog], dialog[open]')) return;
      const files = Array.from(event.clipboardData?.files ?? []);
      const image = files.find((file) => file.type.startsWith('image/'));
      const typing = event.target instanceof HTMLElement && event.target.closest('input, textarea, [contenteditable=true]');
      const text = event.clipboardData?.getData('text/plain') ?? '';
      // Spreadsheets copy a picture of the cells along with their text. The text is what you want.
      // A picture file copied in Finder comes with only its name.
      if (image && (!text.trim() || text.trim() === image.name)) {
        event.preventDefault();
        setAttachment(image);
        return;
      }
      if (typing || (files.length !== 1 && !text.trim())) return;
      event.preventDefault();
      if (files.length === 1 && !image) void dropFile(files[0]);
      else dropWork(detectText(text), { text });
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  });

  function dropWork(tool: ToolId, { text = '', name }: ToolInput) {
    const id = landingRef.current = newId();
    setCardQuery('');
    void keepWork({ id, tool, text, name }).then(kept => { if (!kept) openTool(tool, { text, name }); });
  }

  async function dropFile(file: File) {
    try {
      const { tool, input } = await routeFile(file);
      if (input.file || input.text === undefined) openTool(tool, input);
      else dropWork(tool, input);
    } catch { openTool('checksum', { file }); }
  }

  function openScrap(scrap: Scrap, from?: Element | null) {
    const { id, tool, text, name, compare } = scrap;
    if (tool === 'github') return navigate('github');
    growInto(from, () => openTool(tool, { text, name, compare, work: id }));
  }

  function clearScraps(items: Scrap[]) {
    removeScraps(items.map(item => item.id));
    setCleared(previous => [...previous, ...items]);
  }

  const undoClear = <button className="undo-clear" onClick={() => { restoreScraps(cleared); setCleared([]); }}>Undo</button>;

  function setAttachment(file: File) {
    setPendingImage(file);
  }

  function clearAttachment() {
    setPendingImage(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function addArtifact() {
    const text = draft.trim();
    if (!isReady || (!text && !pendingImage)) return;

    const imageUrl = pendingImage ? URL.createObjectURL(pendingImage) : undefined;
    if (imageUrl) imageUrlsRef.current.push(imageUrl);
    const id = newId();
    commitArtifacts((current) => {
      const prepared = draftPriority === 'p0' ? makeRoomForFocus(current, id) : current;
      return [{
        id,
        text: text || 'Untitled task',
        createdAt: Date.now(),
        image: pendingImage ?? undefined,
        imageUrl,
        kind: detectKind(text, Boolean(pendingImage)),
        priority: draftPriority,
        archived: false,
        completed: false,
      }, ...prepared];
    });
    setDraft('');
    setCardQuery('');
    clearAttachment();
    setDraftPriority('p1');
    // It may land further down the page.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      rows.current.get(id)?.scrollIntoView({ block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' });
    }));
  }

  function editArtifact(id: string, text: string) {
    commitArtifacts(current => current.map(item => item.id === id ? {
      ...item, text, kind: item.kind === 'github' ? 'github' : detectKind(text, Boolean(item.image)),
    } : item));
  }

  function cyclePriority(priority: Priority) {
    return PRIORITIES[(PRIORITIES.indexOf(priority) + 1) % PRIORITIES.length];
  }

  function cycleArtifactPriority(id: string) {
    commitArtifacts((current) => {
      const artifact = current.find((item) => item.id === id);
      if (!artifact) return current;
      const next = cyclePriority(artifact.priority ?? 'p2');
      const prepared = next === 'p0' ? makeRoomForFocus(current, id) : current;
      return prepared.map((item) => item.id === id ? { ...item, priority: next } : item);
    });
  }

  function archiveArtifacts(ids: string[]) {
    commitArtifacts((current) => current.map((artifact) => ids.includes(artifact.id) ? { ...artifact, archived: true, completed: false, completedAt: undefined } : artifact));
  }

  function completeArtifacts(ids: string[]) {
    commitArtifacts((current) => current.map((artifact) => ids.includes(artifact.id) ? { ...artifact, archived: false, completed: true, completedAt: Date.now() } : artifact));
  }

  function deleteArtifacts(ids: string[]) {
    commitArtifacts(current => current.map(item => ids.includes(item.id)
      ? { ...item, deleted: true, archived: false, completed: false } : item));
    setEditingId(undefined);
  }

  function restoreArtifacts(ids: string[]) {
    commitArtifacts((current) => {
      const restored = current.find((artifact) => ids.includes(artifact.id));
      const prepared = restored && (restored.priority ?? 'p2') === 'p0'
        ? makeRoomForFocus(current, restored.id)
        : current;
      return prepared.map((artifact) => ids.includes(artifact.id) ? { ...artifact, deleted: false, archived: false, completed: false, completedAt: undefined } : artifact);
    });
  }

  function pinGithubItems(items: Match[], priority: Priority) {
    commitArtifacts(current => {
      const linked = taskStates(current);
      const additions = items.filter(item => !linked.has(item.html_url)).map((item, index): Artifact => ({
        id: newId(),
        text: item.title,
        createdAt: Date.now() - index,
        kind: 'github', priority,
        sourceUrl: item.html_url,
        sourceRepo: item.repo,
        sourceNumber: item.number,
        sourceType: item.pull_request ? 'pull request' : 'issue',
      }));
      return [...additions, ...current];
    });
    setCardQuery('');
  }

  const activeArtifacts = artifacts.filter((artifact) => !artifact.deleted && !artifact.archived && !artifact.completed);
  const editing = activeArtifacts.find(item => item.id === editingId);
  const matches = !query ? activeArtifacts : activeArtifacts.filter(item =>
    [item.text, item.sourceRepo, item.sourceNumber, item.kind, item.priority, item.sourceType].join(' ').toLowerCase().includes(query)
  );
  const archivedArtifacts = artifacts.filter((artifact) => artifact.archived);
  const completedArtifacts = artifacts.filter((artifact) => artifact.completed);
  const trash = artifacts.filter(artifact => artifact.deleted);
  const drawerArtifacts = drawerView === 'trash' ? trash : drawerView === 'completed' ? completedArtifacts : archivedArtifacts;
  const todayCount = activeArtifacts.filter(item => item.priority === 'p0').length;
  const matchingScraps = scraps.filter(scrap => scrap.id !== PULLS_ID && (!query || `${scrapTitle(scrap)} ${scrap.tool} ${scrap.text.slice(0, 20_000)}`.toLowerCase().includes(query)))
    .sort((left, right) => right.usedAt - left.usedAt);
  const connected = Boolean(inbox.login);
  const pulls = useMemo(() => {
    const states = taskStates(artifacts);
    // The same rule as the inbox: what you pinned or hid does not come back here.
    return pullGroups(mergeMatches(inbox.sections).filter(item => !states.has(item.html_url) && inbox.hidden[item.id] !== item.updated_at && (inbox.filters.drafts || !item.draft)));
  }, [artifacts, inbox.sections, inbox.hidden, inbox.filters]);
  const recent = [...scraps.filter(scrap => scrap.id === PULLS_ID && 'pull requests github'.includes(query)), ...matchingScraps];

  useEffect(() => {
    const id = landingRef.current, scrap = scraps.find(item => item.id === id);
    if (!id || !scrap) return;
    landingRef.current = undefined;
    requestAnimationFrame(() => {
      // Enter opens what was just pasted.
      rows.current.get(id)?.focus();
    });
  });

  if (isInbox) return (
    <GitHubPage count={activeArtifacts.length} onTasks={() => navigate('tasks')}>
      {storageUnavailable && <p role="status">Changes are available in this tab only.</p>}
      {isReady ? (
        <GitHubInbox inbox={inbox} states={taskStates(artifacts)} availableToday={FOCUS_LIMIT - todayCount} pin={pinGithubItems} />
      ) : <p role="status">Opening your inbox…</p>}
    </GitHubPage>
  );

  const search = <label className="task-search">
    <Search size={15} />
    <input type="search" aria-label="Search tasks and recent work" placeholder="Search…" value={cardQuery} onChange={event => setCardQuery(event.target.value)} />
  </label>;
  const composer = <div className="task-capture">
    {pendingImageUrl && <div className="task-attachment-preview"><img src={pendingImageUrl} alt="New task attachment" /><button onClick={clearAttachment} aria-label="Remove attachment"><X size={14} /></button></div>}
    <textarea id="capture-draft" aria-label="Add a task" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="What needs doing?" rows={1} onKeyDown={(event) => {
      if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
      event.preventDefault();
      if (event.metaKey || event.ctrlKey) setDraftPriority((current) => cyclePriority(current));
      else addArtifact();
    }} />
    <div className="task-capture-actions">
      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) setAttachment(file); }} />
      <button onClick={() => fileInputRef.current?.click()} className="task-quiet-button"><ImagePlus size={16} />Attach image</button>
      <button onClick={() => setDraftPriority((current) => cyclePriority(current))} className="task-quiet-button" aria-label={`Draft priority ${draftPriority}`} title="Change priority (⌘ Enter). P0 pins to Today.">
        <span className="priority-bars" data-level={draftPriority} aria-hidden="true"><i/><i/><i/></span>
        {draftPriority.toUpperCase()} · {draftPriority === 'p0' ? 'Today' : draftPriority === 'p1' ? 'Next' : 'Later'}
      </button>
      <button onClick={addArtifact} disabled={!isReady || (!draft.trim() && !pendingImage)} className="task-pin-button" aria-label="Pin task" title="Pin task (Enter)"><ArrowUp size={19} /></button>
    </div>
  </div>;

  return (
    <section className="task-workspace" onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
      onDrop={event => {
        const [file, ...others] = Array.from(event.dataTransfer.files);
        if (!file) return;
        event.preventDefault();
        if (others.length) setNotice('Drop one file at a time.');
        else if (file.type.startsWith('image/')) setAttachment(file);
        else void dropFile(file);
      }}>
      <div role="status">{(storageUnavailable || notice) && <p className="desk-notice">{notice || 'Changes are available in this tab only.'}</p>}</div>
      {isReady && deskReady && <Desk tasks={matches} recent={recent} now={now} searching={Boolean(query)} composer={composer} search={search} undo={cleared.length > 0 && undoClear}
        note={scrap => scrap.id === PULLS_ID ? pullsNote(inbox, now) : undefined} pulls={<Pulls connected={connected} groups={pulls} connect={() => navigate('github')} />}
        counts={{ archive: archivedArtifacts.length, completed: completedArtifacts.length, trash: trash.length }}
        register={(id, element) => { if (element) rows.current.set(id, element); else rows.current.delete(id); }}
        complete={id => completeArtifacts([id])} cycle={cycleArtifactPriority} archive={id => archiveArtifacts([id])} remove={id => deleteArtifacts([id])} edit={setEditingId}
        open={openScrap} clear={scrap => clearScraps([scrap])} pin={scrap => changeScrap(scrap.id, { pinned: !scrap.pinned })} drawer={setDrawerView} />}

      {editing && <TaskEditor key={editing.id} task={editing} openTool={openTool} onDelete={() => deleteArtifacts([editing.id])} onSave={text => editArtifact(editing.id, text)} onClose={() => setEditingId(undefined)} />}

      {isReady && createPortal(
        <>
          <AnimatePresence>
            {drawerView && (
              <>
                <motion.button
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setDrawerView(null)}
                  className="fixed inset-0 z-[56] bg-black/35"
                  aria-label="Close bottom sheet"
                />
                <motion.section
                  initial={{ transform: reducedMotion ? 'none' : 'translateY(100%)', opacity: 0 }}
                  animate={{ transform: 'translateY(0%)', opacity: 1 }}
                  exit={{ transform: reducedMotion ? 'none' : 'translateY(100%)', opacity: 0 }}
                  transition={{ duration: reducedMotion ? 0.12 : 0.28, ease: [0.32, 0.72, 0, 1] }}
                  className="fixed inset-x-0 bottom-0 z-[60] max-h-[62dvh] overflow-auto rounded-t-[12px] border border-b-0 border-border bg-card text-card-foreground task-sheet"
                  role="dialog"
                  aria-modal="true"
                  aria-label="Saved items"
                >
                  <div className="mx-auto mt-2 h-1 w-12 bg-muted-foreground/35" />
                  <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4 sm:px-8">
                    <div>
                      <h2 className="text-[20px] font-bold tracking-tight">Saved items</h2>
                      <p className="mt-0.5 text-[12px] text-muted-foreground">Restore a task to put it back on the Desk.</p>
                    </div>
                    <button onClick={() => setDrawerView(null)} className="flex h-9 w-9 items-center justify-center rounded-[4px] border border-border hover:bg-secondary" aria-label="Close saved items"><X size={16} /></button>
                  </div>
                  <div className="flex flex-wrap border-b border-border px-4 sm:px-8">
                    <button onClick={() => setDrawerView('archive')} className={`border-b-[3px] px-1 py-3 text-[13px] font-semibold ${drawerView === 'archive' ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground'}`}>Archived <span className="ml-1 font-mono text-[11px]">{archivedArtifacts.length}</span></button>
                    <button onClick={() => setDrawerView('completed')} className={`ml-4 border-b-[3px] px-1 py-3 text-[13px] font-semibold ${drawerView === 'completed' ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground'}`}>Completed <span className="ml-1 font-mono text-[11px]">{completedArtifacts.length}</span></button>
                    <button onClick={() => setDrawerView('trash')} className={`ml-4 border-b-[3px] px-1 py-3 text-[13px] font-semibold ${drawerView === 'trash' ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground'}`}>Trash <span className="ml-1 font-mono text-[11px]">{trash.length}</span></button>
                  </div>
                  <div className="max-h-[42dvh] overflow-y-auto px-5 py-4 sm:px-8">
                    {drawerArtifacts.length === 0 ? (
                      <p className="py-12 text-center text-[13px] text-muted-foreground">No {drawerView} items yet.</p>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {drawerArtifacts.map((artifact) => (
                          <div key={artifact.id} className="flex items-center gap-3 rounded-[4px] border border-border bg-background/40 p-3">
                            <span className="look-dot" data-level={artifact.priority ?? 'p2'} />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[13px] font-medium">{artifact.text}</p>
                              <p className="mt-0.5 font-mono text-[11px] uppercase text-muted-foreground">{artifact.kind ?? 'note'} · {artifact.priority ?? 'p2'}{artifact.completed && artifact.completedAt && ` · Done ${taskDate.format(artifact.completedAt)}`}</p>
                            </div>
                            {!artifact.deleted && <button aria-label={`Delete ${artifact.text}`} title="Move to Trash" onClick={() => deleteArtifacts([artifact.id])} className="p-2 text-muted-foreground hover:text-destructive"><Trash2 size={15} /></button>}
                            {artifact.sourceUrl && (
                              <a href={artifact.sourceUrl} target="_blank" rel="noreferrer" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border border-border text-muted-foreground hover:bg-secondary hover:text-foreground" title="Open on GitHub" aria-label={`Open ${artifact.text} on GitHub`}><ExternalLink size={12} /></a>
                            )}
                            <button onClick={() => restoreArtifacts([artifact.id])} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border border-border text-muted-foreground hover:bg-secondary hover:text-foreground" title="Restore"><RotateCcw size={12} /></button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </motion.section>
              </>
            )}
          </AnimatePresence>
        </>,
        document.body
      )}

    </section>
  );
}
