'use client';

import { useLeavingRow } from './row-motion';
import { ChoiceGroup } from '@/components/choice-group';
import { animate, AnimatePresence, motion, type PanInfo, useMotionTemplate, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import { Archive, ArrowUp, Braces, LayoutGrid, List, CheckCircle2, Circle, ExternalLink, FileText, GitPullRequest, ImagePlus, Link2, Pin, Plus, PenTool, RefreshCw, RotateCcw, Search, Terminal, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { GitHubInbox, GitHubPage, type useGitHubInbox } from './github-inbox';
import { mergeMatches, pullGroups, taskStates, type Match } from '@/lib/github-inbox';
import { TaskEditor } from './task-editor';
import { detectText, routeFile, type ToolInput, type ToolProps } from '@/lib/paste-routing';
import type { ToolId } from '@/lib/tools-registry';
import { ago, CLOCK_ID, freeSpot, isFixture, PULLS_ID, scrapHeight, snap, SCRAP_WIDTH, SQUARE, type Rect, type Scrap } from '@/lib/desk';
import { changeScrap, keepWork, removeScraps, restoreScraps, useDesk } from '@/lib/desk-store';
import { growInto, ScrapIcon, scrapLine, ScrapPaper, scrapTitle } from './desk-scrap';
import { Pulls, pullsNote } from './desk-pulls';
import { MatShelf } from './mat-shelf';
import { DeskLook, useLook } from './desk-looks';
import { createPortal } from 'react-dom';
import { changedRecords, mergeRecords } from '@/lib/artifact-sync';
import { boardPlacement, boardPosition, nextBoardLayer, BOARD_CARD_WIDTH, type BoardPosition } from '@/lib/task-board';

type ArtifactKind = 'note' | 'image' | 'json' | 'request' | 'svg' | 'github';
type DropTarget = 'archive' | 'completed' | 'basket';
type Priority = 'p0' | 'p1' | 'p2';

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
  boardPosition?: BoardPosition;
  boardLayer?: number;
};

type Artifact = ArtifactRecord & { imageUrl?: string };

type DragPreview = {
  id: string;
  kind: ArtifactKind;
  label: string;
  meta: string;
  text?: string;
  image?: string;
  imageAlt?: string;
  angle: number;
  priority: Priority;
  memberIds: string[];
  height: number;
  width: number;
  focused: boolean;
  scrap?: Scrap;
};

const DB_NAME = 'mono-home';
const STORE_NAME = 'todos';
const SYNC_CHANNEL_NAME = `${DB_NAME}-sync`;
const SETTLE_ANGLES = [-1.2, 0.8, -0.45, 1.05, -0.7, 0.4];
const PRIORITIES: Priority[] = ['p0', 'p1', 'p2'];
const FOCUS_LIMIT = 3;
const taskDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const FOCUS_CARD_HEIGHT = 76;
const CARD_SPRING = { type: 'spring', stiffness: 450, damping: 38 } as const;
const PRIORITY_COLORS: Record<Priority, string> = {
  p0: '#475e50',
  p1: '#70736b',
  p2: '#8a8d85',
};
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

function formatArtifactText(artifact: Artifact) {
  if (artifact.kind !== 'json') return artifact.text;
  try {
    return JSON.stringify(JSON.parse(artifact.text), null, 2);
  } catch {
    return artifact.text;
  }
}

function makeRoomForFocus(artifacts: Artifact[], incomingStackKey: string): Artifact[] {
  const focusedStackKeys = Array.from(new Set(artifacts
    .filter((artifact) => !artifact.deleted && !artifact.archived && !artifact.completed && (artifact.priority ?? 'p2') === 'p0')
    .map((artifact) => artifact.stackId ?? artifact.id)))
    .filter((key) => key !== incomingStackKey);
  if (focusedStackKeys.length < FOCUS_LIMIT) return artifacts;
  const displacedStackKey = focusedStackKeys.at(-1);
  return artifacts.map((artifact): Artifact => (artifact.stackId ?? artifact.id) === displacedStackKey
    ? { ...artifact, priority: 'p1' }
    : artifact);
}

function KindMark({ kind }: { kind: ArtifactKind }) {
  if (kind === 'json') return <Braces size={12} />;
  if (kind === 'request') return <Terminal size={12} />;
  if (kind === 'svg') return <PenTool size={12} />;
  if (kind === 'image') return <ImagePlus size={12} />;
  if (kind === 'github') return <GitPullRequest size={12} />;
  return <FileText size={12} />;
}

function taskCardHeight(kind: ArtifactKind) {
  return kind === 'image' ? 286 : kind === 'note' || kind === 'github' ? 220 : 250;
}

function StudioCard({ kind, label, meta, priority, text, image, imageAlt, focused = false }: {
  kind: ArtifactKind;
  label: string;
  meta: string;
  priority: Priority;
  text?: string;
  image?: string;
  imageAlt?: string;
  focused?: boolean;
}) {
  return (
    <article className={`task-paper ${focused ? 'is-focused' : ''}`} style={{ height: focused ? FOCUS_CARD_HEIGHT : taskCardHeight(kind) }}>
      <div className="task-paper-heading">
        <span className="task-priority" data-level={priority}>{priority.toUpperCase()}</span>
        {focused && <KindMark kind={kind} />}
        <span className="sr-only">{label}</span>
      </div>
      {focused ? <p className="task-focus-title">{text?.split('\n')[0]}</p> : image ? (
        <div className="task-paper-image">
          <img draggable={false} src={image} alt={imageAlt ?? label} />
          <p>{text}</p>
        </div>
      ) : kind === 'note' || kind === 'github' ? (
        <div className="task-paper-note"><strong>{text?.split("\n")[0]}</strong>{text?.includes("\n") && <p>{text.split("\n").slice(1).join("\n")}</p>}</div>
      ) : (
        <pre className="task-paper-code">{text}</pre>
      )}
      {!focused && <div className="task-paper-meta"><KindMark kind={kind} /><span>{meta}</span></div>}
    </article>
  );
}

type DashboardProps = Required<Pick<ToolProps, 'openTool'>> & {
  inbox: ReturnType<typeof useGitHubInbox>;
  isInbox: boolean;
  navigate: (page: 'tasks' | 'github') => void;
};

export function HomeDashboard({ openTool, inbox, isInbox, navigate }: DashboardProps) {
  const [view, setView] = useState<'board' | 'list'>('board');
  const [editingId, setEditingId] = useState<string>();
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [draft, setDraft] = useState('');
  const [pendingImage, setPendingImage] = useState<File | null>(null);
  const [pendingImageUrl, setPendingImageUrl] = useState<string>();
  useEffect(() => () => {
    if (pendingImageUrl) URL.revokeObjectURL(pendingImageUrl);
  }, [pendingImageUrl]);
  const [draftPriority, setDraftPriority] = useState<Priority>('p1');
  const [cardQuery, setCardQuery] = useState('');
  const [isReady, setIsReady] = useState(false);
  const [shred, setShred] = useState(0);
  useEffect(() => {
    if (!shred) return;
    const timer = setTimeout(() => setShred(0), 880);
    return () => clearTimeout(timer);
  }, [shred]);
  const [discardingId, setDiscardingId] = useState<string>();
  const [draggingId, setDraggingId] = useState<string>();
  const [dropTarget, setDropTarget] = useState<DropTarget>();
  const [stackTargetId, setStackTargetId] = useState<string>();
  const [dragPreview, setDragPreview] = useState<DragPreview>();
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
  const completeRef = useRef<HTMLButtonElement>(null);
  const basketRef = useRef<HTMLButtonElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const [boardSize, setBoardSize] = useState({ width: 0, height: 0 });
  const boardWidth = boardSize.width;
  const pointerRef = useRef<{ x: number; y: number } | undefined>(undefined);
  const markRef = useRef<HTMLDivElement>(null);
  const { scraps, ready: deskReady } = useDesk();
  const [copied, setCopied] = useState(false);
  const [cleared, setCleared] = useState<Scrap[]>([]);
  const [composerOpen, setComposerOpen] = useState(false);
  const newTaskRef = useRef<HTMLButtonElement>(null);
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
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  const query = cardQuery.trim().toLowerCase();
  const leave = useLeavingRow();
  const look = useLook();
  const showList = look !== 'mat' || view === 'list' || Boolean(query);
  const reducedMotion = useReducedMotion();
  const archiveRef = useRef<HTMLButtonElement>(null);
  const dragProxyRefs = useRef(new Map<string, HTMLButtonElement>());
  const movedCard = useRef(false);
  const dragOriginRef = useRef({ x: 0, y: 0 });
  const dragSessionRef = useRef(0);
  const instantMoveRef = useRef(false);
  const arrivingIdRef = useRef<string | undefined>(undefined);
  const linkOnDropRef = useRef(false);
  const dragOffsetRef = useRef({ x: 125, y: 153 });
  const previewX = useMotionValue(0);
  const previewY = useMotionValue(0);
  const previewTilt = useMotionValue(0);
  const previewScale = useMotionValue(1);
  const previewLiftTransform = useMotionTemplate`scale(${previewScale}) rotate(${previewTilt}deg)`;
  const previewShadow = useTransform(previewScale, [1, 1.03], [0, 1]);
  const previewTransform = useMotionTemplate`translate3d(${previewX}px, ${previewY}px, 0)`;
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

  useEffect(() => {
    try {
      const preference = localStorage.getItem('mono-task-view');
      if (preference === 'list' || (!preference && matchMedia('(max-width: 639px)').matches)) setView('list');
    } catch { /* Use the default board if storage is unavailable. */ }
  }, []);

  function changeView(next: 'board' | 'list') {
    setCardQuery('');
    setView(next);
    try { localStorage.setItem('mono-task-view', next); } catch { /* Session only. */ }
  }

  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const measure = () => {
      // Read now: on a phone the board may already be gone when React applies this.
      const next = { width: board.clientWidth, height: board.clientHeight };
      if (!board.isConnected) return;
      setBoardSize(previous => Object.entries(next).every(([key, value]) => previous[key as keyof typeof next] === value) ? previous : next);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(board);
    measure();
    return () => observer.disconnect();
  }, [showList, isInbox]);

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
      // Spreadsheets copy a picture of the cells along with their text. On the mat, the text is what you want.
      // A picture file copied in Finder comes with only its name.
      if (image && (typing || !text.trim() || text.trim() === image.name)) {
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

  function dropWork(tool: ToolId, { text = '', name }: ToolInput, at = pointerRef.current) {
    const id = crypto.randomUUID();
    const height = scrapHeight({ tool });
    landingRef.current = arrivingIdRef.current = id;
    setCardQuery('');
    void keepWork({
      id, tool, text, name, boardLayer: nextLayer(),
      // Under the pointer when it is on the mat, otherwise wherever there is room.
      boardPosition: at && boardWidth ? boardPosition(snap(at.x - SCRAP_WIDTH / 2, 28), snap(at.y - height / 2 - boardContentTop, 52), boardWidth, Infinity, height) : undefined,
    }).then(kept => { if (!kept) openTool(tool, { text, name }); });
  }

  async function dropFile(file: File, at?: { x: number; y: number }) {
    try {
      const { tool, input } = await routeFile(file);
      if (input.file || input.text === undefined) openTool(tool, input);
      else dropWork(tool, input, at);
    } catch { openTool('checksum', { file }); }
  }

  const nextLayer = () => nextBoardLayer([...artifactsRef.current, ...scraps]);

  function openScrap(scrap: Scrap, card?: Element | null) {
    if (scrap.id === CLOCK_ID) return openTool('timestamp', {});
    const { id, tool, text, name, compare } = scrap;
    if (tool === 'github') return navigate('github');
    growInto(card, () => openTool(tool, { text, name, compare, work: id }));
  }

  function clearScraps(items: Scrap[]) {
    removeScraps(items.map(item => item.id));
    setCleared(previous => [...previous, ...items]);
  }

  const undoClear = <button className="undo-clear" onClick={() => { restoreScraps(cleared); setCleared([]); }}>Undo</button>;

  /** Marks the width of the card in the hand on the ruler. */
  function measureCard(left?: number, width = 0) {
    const mark = markRef.current;
    if (!mark) return;
    mark.toggleAttribute('data-on', left !== undefined);
    if (left === undefined) return;
    mark.style.width = `${width}px`;
    mark.style.transform = `translateX(${Math.max(28, Math.min(boardWidth - 28 - width, left))}px)`;
    mark.firstElementChild!.textContent = `${Math.round(width / SQUARE)} wide`;
  }

  function setAttachment(file: File) {
    setPendingImage(file);
    setPendingImageUrl(URL.createObjectURL(file));
  }

  function clearAttachment() {
    setPendingImage(null);
    setPendingImageUrl(undefined);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function addArtifact(withMotion = false) {
    const text = draft.trim();
    if (!isReady || (!text && !pendingImage)) return;

    const imageUrl = pendingImage ? URL.createObjectURL(pendingImage) : undefined;
    if (imageUrl) imageUrlsRef.current.push(imageUrl);
    const id = crypto.randomUUID();
    arrivingIdRef.current = withMotion ? id : undefined;
    commitArtifacts((current) => {
      const prepared = draftPriority === 'p0' ? makeRoomForFocus(current, id) : current;
      return [{
        id,
        text: text || 'Untitled task',
        createdAt: Date.now(),
        boardLayer: nextBoardLayer(current),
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
    if (composerOpen) {
      setComposerOpen(false);
      newTaskRef.current?.focus();
    }
    // The free place for it may be further down the mat.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      dragProxyRefs.current.get(id)?.scrollIntoView({ block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' });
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
      const stackKey = artifact.stackId ?? artifact.id;
      const memberIds = artifact.stackId
        ? current.filter((item) => item.stackId === artifact.stackId).map((item) => item.id)
        : [id];
      const next = cyclePriority(artifact.priority ?? 'p2');
      const prepared = next === 'p0' ? makeRoomForFocus(current, stackKey) : current;
      const boardLayer = nextBoardLayer(current);
      return prepared.map((item) => {
        if (memberIds.includes(item.id)) return { ...item, priority: next, boardLayer };
        return item;
      });
    });
  }

  function archiveArtifacts(ids: string[]) {
    commitArtifacts((current) => current.map((artifact) => ids.includes(artifact.id) ? { ...artifact, archived: true, completed: false, completedAt: undefined } : artifact));
    setDraggingId(undefined);
    setDropTarget(undefined);
    setDragPreview(undefined);
  }

  function completeArtifacts(ids: string[]) {
    commitArtifacts((current) => current.map((artifact) => ids.includes(artifact.id) ? { ...artifact, archived: false, completed: true, completedAt: Date.now() } : artifact));
    setDiscardingId(undefined);
    setDraggingId(undefined);
    setDropTarget(undefined);
    setDragPreview(undefined);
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
        ? makeRoomForFocus(current, restored.stackId ?? restored.id)
        : current;
      return prepared.map((artifact) => ids.includes(artifact.id) ? { ...artifact, deleted: false, archived: false, completed: false, completedAt: undefined } : artifact);
    });
  }

  function linkArtifacts(sourceIds: string[], targetId: string) {
    commitArtifacts((current) => {
      const target = current.find((artifact) => artifact.id === targetId);
      if (!target) return current;
      const targetIds = target.stackId
        ? current.filter((artifact) => artifact.stackId === target.stackId).map((artifact) => artifact.id)
        : [target.id];
      const stackId = target.stackId ?? target.id;
      const linkedIds = new Set([...sourceIds, ...targetIds]);
      const boardLayer = Math.max(...current.filter((artifact) => linkedIds.has(artifact.id)).map((artifact) => artifact.boardLayer ?? 0));
      return current.map((artifact) => linkedIds.has(artifact.id) ? { ...artifact, stackId, boardLayer } : artifact);
    });
  }

  function pinGithubItems(items: Match[], priority: Priority) {
    commitArtifacts(current => {
      const linked = taskStates(current);
      const layer = nextBoardLayer(current);
      const additions = items.filter(item => !linked.has(item.html_url)).map((item, index): Artifact => ({
        id: crypto.randomUUID(),
        text: item.title,
        createdAt: Date.now() - index,
        boardLayer: layer + index,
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

  function getPreviewPosition(point: PanInfo['point']) {
    return { x: point.x - dragOffsetRef.current.x, y: point.y - dragOffsetRef.current.y };
  }

  const dropRefs = { completed: completeRef, archive: archiveRef, basket: basketRef };

  function dropTargetAt(point: PanInfo['point']): DropTarget | undefined {
    for (const target of ['completed', 'archive', 'basket'] as const) {
      const bounds = dropRefs[target].current?.getBoundingClientRect();
      if (bounds && point.x >= bounds.left && point.x <= bounds.right && point.y >= bounds.top && point.y <= bounds.bottom) return target;
    }
  }

  // The clock always stays, and the pull requests card can only be thrown away.
  function cardTargetAt(point: PanInfo['point'], id?: string) {
    const target = dropTargetAt(point);
    return id === CLOCK_ID || (id === PULLS_ID && target !== 'basket') ? undefined : target;
  }

  function stackTargetAt(point: PanInfo['point'], memberIds: string[]) {
    let target: Artifact | undefined;
    let highestLayer = -1;
    for (const artifact of artifactsRef.current) {
      if (artifact.deleted || artifact.archived || artifact.completed || memberIds.includes(artifact.id)) continue;
      const card = dragProxyRefs.current.get(artifact.id)?.parentElement;
      const bounds = card?.getBoundingClientRect();
      const layer = Number(card?.style.zIndex ?? -1);
      if (bounds && layer > highestLayer && point.x >= bounds.left && point.x <= bounds.right && point.y >= bounds.top && point.y <= bounds.bottom) {
        target = artifact;
        highestLayer = layer;
      }
    }
    return target;
  }

  function pickUpCard(preview: DragPreview, info?: PanInfo, link = false) {
    const bounds = dragProxyRefs.current.get(preview.id)?.parentElement?.getBoundingClientRect();
    if (!bounds) return false;
    dragSessionRef.current += 1;
    instantMoveRef.current = false;
    previewX.stop(); previewY.stop(); previewTilt.stop(); previewScale.stop();
    previewTilt.set(0); previewScale.set(1);
    if (!reducedMotion) void animate(previewScale, 1.03, CARD_SPRING);
    dragOffsetRef.current = info ? { x: info.point.x - info.offset.x - bounds.left, y: info.point.y - info.offset.y - bounds.top } : { x: bounds.width / 2, y: bounds.height / 2 };
    dragOriginRef.current = { x: bounds.left, y: bounds.top };
    linkOnDropRef.current = link;
    previewX.set(bounds.left + (info?.offset.x ?? 0)); previewY.set(bounds.top + (info?.offset.y ?? 0));
    setDraggingId(preview.id); setDiscardingId(undefined);
    setDropTarget(undefined); setStackTargetId(undefined);
    setDragPreview(preview);
    const boardLayer = nextLayer();
    if (preview.scrap) changeScrap(preview.id, { boardLayer });
    else commitArtifacts((current) => current.map((item) => preview.memberIds.includes(item.id) ? { ...item, boardLayer } : item));
    return true;
  }

  function settleCard(position: { x: number; y: number }, velocity: PanInfo['velocity'], session: number) {
    void Promise.all([
      animate(previewX, position.x, reducedMotion ? { duration: 0 } : { ...CARD_SPRING, velocity: velocity.x }),
      animate(previewY, position.y, reducedMotion ? { duration: 0 } : { ...CARD_SPRING, velocity: velocity.y }),
      animate(previewTilt, 0, reducedMotion ? { duration: 0 } : CARD_SPRING),
      animate(previewScale, 1, reducedMotion ? { duration: 0 } : CARD_SPRING),
    ]).then(() => {
      if (session !== dragSessionRef.current) return;
      setDraggingId(undefined); setDragPreview(undefined);
    });
  }

  function putAwayCard(preview: DragPreview, destination: DropTarget) {
    const bounds = dropRefs[destination].current?.getBoundingClientRect();
    if (!bounds) return;
    const session = dragSessionRef.current;
    setDropTarget(destination);
    setStackTargetId(undefined); setDiscardingId(preview.id);
    void animate(previewTilt, 0, reducedMotion ? { duration: 0 } : CARD_SPRING);
    measureCard();
    const { scrap } = preview;
    if (scrap) {
      if (destination === 'basket') {
        clearScraps([scrap]);
        if (!reducedMotion) setShred(n => n + 1);
      } else {
        // Finished work joins the tasks, a comparison with both of its sides. Anything that is not saved is only let go.
        const text = scrap.compare === undefined ? scrap.text : `Before\n${scrap.text}\n\nAfter\n${scrap.compare}`;
        if (scrap.unsaved) clearScraps([scrap]);
        else commitArtifacts(current => [{
          id: crypto.randomUUID(), text, createdAt: Date.now(), kind: detectKind(text, false), priority: 'p2',
          archived: destination === 'archive', completed: destination === 'completed', completedAt: destination === 'completed' ? Date.now() : undefined,
        }, ...current]);
        if (!scrap.unsaved) removeScraps([scrap.id]);
      }
    } else if (destination === 'basket') {
      deleteArtifacts(preview.memberIds);
      if (!reducedMotion) setShred(n => n + 1);
    } else {
      commitArtifacts(current => current.map(item => preview.memberIds.includes(item.id)
        ? { ...item, archived: destination === 'archive', completed: destination === 'completed', completedAt: destination === 'completed' ? Date.now() : undefined } : item));
    }
    const transition = { duration: reducedMotion ? 0.1 : 0.32, ease: [0.77, 0, 0.175, 1] as const };
    void Promise.all([
      animate(previewX, reducedMotion ? previewX.get() : bounds.left + bounds.width / 2 - preview.width / 2, transition),
      animate(previewY, reducedMotion ? previewY.get() : bounds.top + bounds.height * (destination === 'basket' ? 0.25 : 0.5) - preview.height / 2, transition),
    ]).then(() => {
      if (session !== dragSessionRef.current) return;
      setDiscardingId(undefined); setDraggingId(undefined); setDropTarget(undefined); setDragPreview(undefined);
    });
  }

  function updateDrag(info: PanInfo) {
    const position = getPreviewPosition(info.point);
    previewX.set(position.x);
    previewY.set(position.y);
    if (!reducedMotion) void animate(previewTilt, Math.max(-4, Math.min(4, info.velocity.x / 250)), CARD_SPRING);
    const target = cardTargetAt(info.point, dragPreview?.id);
    const board = boardRef.current;
    if (board && dragPreview) {
      if (target) measureCard();
      else measureCard(position.x - board.getBoundingClientRect().left - board.clientLeft, dragPreview.width);
    }
    setDropTarget(target);
    if (!reducedMotion && target !== dropTarget) {
      void animate(previewScale, target ? 0.94 : 1.03, CARD_SPRING);
    }
    setStackTargetId(linkOnDropRef.current && !target && dragPreview && !dragPreview.scrap
      ? stackTargetAt(info.point, dragPreview.memberIds)?.id : undefined);
  }

  function finishDrag(info: PanInfo) {
    if (!dragPreview) return;
    const session = dragSessionRef.current;
    setStackTargetId(undefined);
    measureCard();
    const destination = cardTargetAt(info.point, dragPreview.id);
    if (destination) {
      putAwayCard(dragPreview, destination);
      return;
    }
    // Free placement is the default; linking remains an explicit Shift-drag.
    if (linkOnDropRef.current && !dragPreview.scrap) {
      const target = stackTargetAt(info.point, dragPreview.memberIds);
      const bounds = target && dragProxyRefs.current.get(target.id)?.parentElement?.getBoundingClientRect();
      if (target && bounds) {
        linkArtifacts(dragPreview.memberIds, target.id);
        settleCard({ x: bounds.left, y: bounds.top }, info.velocity, session);
        return;
      }
    }
    const board = boardRef.current;
    const bounds = board?.getBoundingClientRect();
    if (board && bounds && info.point.x >= bounds.left && info.point.x <= bounds.right && info.point.y >= bounds.top && info.point.y <= bounds.bottom) {
      const position = getPreviewPosition(info.point);
      const left = position.x - bounds.left - board.clientLeft, top = position.y - bounds.top - board.clientTop - boardContentTop;
      const { scrap } = dragPreview;
      const savedPosition = boardPosition(scrap ? snap(left, 28) : left, scrap ? snap(top, 52) : top, board.clientWidth, board.clientHeight - boardContentTop, scrap ? dragPreview.height : taskCardHeight(dragPreview.kind));
      if (scrap) changeScrap(scrap.id, { boardPosition: savedPosition, autoWidth: undefined });
      else if (!dragPreview.focused) commitArtifacts((current) => current.map((item) => dragPreview.memberIds.includes(item.id)
        ? { ...item, boardPosition: savedPosition } : item));
      const placed = boardPlacement(0, board.clientWidth, savedPosition);
      // Use the saved destination, never an intermediate layout-animation frame.
      settleCard(dragPreview.focused ? dragOriginRef.current : {
        x: bounds.left + board.clientLeft + placed.left,
        y: bounds.top + board.clientTop + boardContentTop + placed.top,
      }, info.velocity, session);
    } else {
      settleCard(dragOriginRef.current, info.velocity, session);
    }
    setDropTarget(undefined);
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
  const artifactGroups = new Map<string, Artifact[]>();
  activeArtifacts.forEach((artifact) => {
    const key = artifact.stackId ?? artifact.id;
    artifactGroups.set(key, [...(artifactGroups.get(key) ?? []), artifact]);
  });
  const activeGroups = Array.from(artifactGroups.entries()).map(([stackId, group]) => [
    ...group.filter((artifact) => artifact.id === stackId),
    ...group.filter((artifact) => artifact.id !== stackId),
  ]);
  const focusGroups = activeGroups.filter((group) => (group[0].priority ?? 'p2') === 'p0').slice(0, FOCUS_LIMIT);
  // Leave room for the Today row only when it holds a task. Positions stay relative to the wall.
  const boardContentTop = SQUARE * (focusGroups.length ? 6 : 2);
  const focusedIds = new Set(focusGroups.flatMap((group) => group.map((artifact) => artifact.id)));
  const wallItems = activeGroups.filter((group) => !focusedIds.has(group[0].id)).map((group) => group[0]);
  const boardItems = [...focusGroups.map((group) => group[0]), ...wallItems];
  const focusCardWidth = Math.max(1, (boardWidth - 88) / FOCUS_LIMIT);
  const wallIds = wallItems.map((item) => item.id).join(',');
  // The same column count that tasks reflow by, so both rearrange together.
  const columnsAt = (width: number) => Math.floor((width - 28) / (BOARD_CARD_WIDTH + 28));
  const loose = scraps.filter(scrap => !isFixture(scrap));
  const placedScraps = scraps.filter(scrap => scrap.boardPosition);
  const taskRects = wallItems.filter(item => item.boardPosition)
    .map(item => ({ ...boardPlacement(0, boardWidth, item.boardPosition), width: BOARD_CARD_WIDTH, height: taskCardHeight(item.kind ?? 'note') }));
  // Scraps that Mono placed move aside for tasks. Ones placed by hand stay put.
  const inTheWay = (scrap: Scrap) => {
    const { left, top } = boardPlacement(0, boardWidth, scrap.boardPosition), height = scrapHeight(scrap);
    return taskRects.some(task => left < task.left + task.width && task.left < left + SCRAP_WIDTH && top < task.top + task.height && task.top < top + height);
  };
  const scrapsToPlace = scraps.filter(scrap => !scrap.boardPosition || (scrap.autoWidth && (columnsAt(scrap.autoWidth) !== columnsAt(boardWidth) || inTheWay(scrap))))
    .map(scrap => scrap.id).join(',');
  const tasksUnplaced = wallItems.some(item => !item.boardPosition);
  const boardHeight = Math.max(320,
    ...wallItems.map((item, index) => boardContentTop + boardPlacement(index, boardWidth, item.boardPosition).top + taskCardHeight(item.kind ?? 'note') + 56),
    ...placedScraps.map(scrap => boardContentTop + boardPlacement(0, boardWidth, scrap.boardPosition).top + scrapHeight(scrap) + 56));
  const pinnedCount = boardItems.length + loose.filter(scrap => scrap.pinned).length;
  const looseScraps = loose.filter(scrap => !scrap.pinned);
  const matchingScraps = loose.filter(scrap => !query || `${scrapTitle(scrap)} ${scrap.tool} ${scrap.text.slice(0, 20_000)}`.toLowerCase().includes(query))
    .sort((left, right) => right.usedAt - left.usedAt);
  const connected = Boolean(inbox.login);
  const pulls = useMemo(() => {
    const states = taskStates(artifacts);
    // The same rule as the inbox: what you pinned or hid does not come back here.
    return pullGroups(mergeMatches(inbox.sections).filter(item => !states.has(item.html_url) && inbox.hidden[item.id] !== item.updated_at && (inbox.filters.drafts || !item.draft)));
  }, [artifacts, inbox.sections, inbox.hidden, inbox.filters]);
  const openPulls = pulls.reduce((sum, group) => sum + group.total, 0);
  const pullsLabel = connected ? `${openPulls} pull request${openPulls === 1 ? '' : 's'}` : 'Reconnect GitHub';
  const recent = [...scraps.filter(scrap => scrap.id === PULLS_ID && 'pull requests github'.includes(query)), ...matchingScraps];
  const paper = (scrap: Scrap) => scrap.tool === 'github'
    ? <ScrapPaper scrap={scrap} now={now} note={pullsNote(inbox, now)}><Pulls connected={connected} groups={pulls} connect={() => navigate('github')} /></ScrapPaper>
    : <ScrapPaper scrap={scrap} now={now} note={scrap.id === CLOCK_ID && copied ? 'Copied' : undefined} />;
  const composing = showList || composerOpen || Boolean(draft) || Boolean(pendingImage);

  useEffect(() => {
    if (isInbox || showList || !isReady || !deskReady || !boardWidth || !scrapsToPlace || tasksUnplaced) return;
    const ids = scrapsToPlace.split(',');
    const taken: Rect[] = [
      ...taskRects,
      ...scraps.filter(scrap => !ids.includes(scrap.id)).map(scrap => ({ ...boardPlacement(0, boardWidth, scrap.boardPosition), width: SCRAP_WIDTH, height: scrapHeight(scrap) })),
    ];
    const waiting = scraps.filter(scrap => ids.includes(scrap.id)).sort((left, right) => Number(right.id === CLOCK_ID) - Number(left.id === CLOCK_ID) || Number(right.id === PULLS_ID) - Number(left.id === PULLS_ID) || right.usedAt - left.usedAt);
    for (const scrap of waiting) {
      const size = { width: BOARD_CARD_WIDTH, height: scrapHeight(scrap) }, spot = freeSpot(taken, boardWidth, size);
      taken.push({ ...spot, ...size });
      changeScrap(scrap.id, { boardPosition: boardPosition(spot.left, spot.top, boardWidth, Infinity, size.height), autoWidth: boardWidth });
    }
  // Spots are chosen once. Moving one card never shuffles the others.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady, deskReady, boardWidth, scrapsToPlace, tasksUnplaced, showList, isInbox]);

  useEffect(() => {
    const id = landingRef.current, scrap = scraps.find(item => item.id === id);
    if (!id || !scrap || (!showList && !scrap.boardPosition)) return;
    landingRef.current = undefined;
    requestAnimationFrame(() => {
      // Enter opens what was just pasted.
      dragProxyRefs.current.get(id)?.focus();
    });
  });

  useEffect(() => {
    if (isInbox || showList || !isReady || !deskReady || !boardWidth) return;
    const positions = new Map<string, BoardPosition>();
    const occupied = [
      ...wallItems.filter(item => item.boardPosition).map(item => ({ ...boardPlacement(0, boardWidth, item.boardPosition), height: taskCardHeight(item.kind ?? 'note') })),
      ...placedScraps.filter(scrap => !scrap.autoWidth).map(scrap => ({ ...boardPlacement(0, boardWidth, scrap.boardPosition), height: scrapHeight(scrap) })),
    ];
    wallItems.filter((item) => !item.boardPosition).forEach((item) => {
      const height = taskCardHeight(item.kind ?? 'note');
      let slot = 0;
      let point = boardPlacement(slot, boardWidth);
      while (occupied.some(other => Math.abs(other.left - point.left) < BOARD_CARD_WIDTH + 10
        && other.top < point.top + height + 10 && point.top < other.top + other.height + 10)) {
        point = boardPlacement(++slot, boardWidth);
      }
      occupied.push({ ...point, height });
      positions.set(item.stackId ?? item.id, { ...boardPosition(point.left, point.top, boardWidth, Infinity, height), slot });
    });
    if (positions.size) commitArtifacts((current) => current.map((item) => {
      const position = positions.get(item.stackId ?? item.id);
      return position ? { ...item, boardPosition: position } : item;
    }));
  // Only assign slots on insertion. Resizing never rewrites saved positions.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady, deskReady, boardWidth, wallIds, showList, isInbox]);

  const basketActive = dropTarget === 'basket';

  if (isInbox) return (
    <GitHubPage count={activeArtifacts.length} onTasks={() => navigate('tasks')}>
      {storageUnavailable && <p role="status">Changes are available in this tab only.</p>}
      {isReady ? (
        <GitHubInbox inbox={inbox} states={taskStates(artifacts)} availableToday={FOCUS_LIMIT - focusGroups.length} pin={pinGithubItems} />
      ) : <p role="status">Opening your inbox…</p>}
    </GitHubPage>
  );

  const search = <label className="task-search">
          <Search size={15} />
          <input type="search" aria-label="Search tasks" placeholder="Search tasks…" value={cardQuery} onChange={event => setCardQuery(event.target.value)} />
        </label>;
  const composer = <div className="task-capture" onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
        onDrop={event => {
          if (!event.dataTransfer.files.length) return;
          event.preventDefault();
          const file = Array.from(event.dataTransfer.files).find(file => file.type.startsWith('image/'));
          if (file) setAttachment(file);
        }}>
        {pendingImageUrl && <div className="task-attachment-preview"><img src={pendingImageUrl} alt="New task attachment" /><button onClick={clearAttachment} aria-label="Remove attachment"><X size={14} /></button></div>}
        <textarea id="capture-draft" aria-label="Add a task" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="What needs doing?" rows={1} onKeyDown={(event) => {
          if (event.key === 'Escape' && composerOpen) { setComposerOpen(false); setDraft(''); newTaskRef.current?.focus(); return; }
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
            {draftPriority.toUpperCase()} · {draftPriority === 'p0' ? 'Today' : draftPriority === 'p1' ? 'Normal' : 'Low'}
          </button>
          <button onClick={(event) => addArtifact(event.detail !== 0)} disabled={!isReady || (!draft.trim() && !pendingImage)} className="task-pin-button" aria-label="Pin task" title="Pin task (Enter)"><ArrowUp size={19} /></button>
        </div>
      </div>;
  /** Only for comparing the designs. */
  async function addExamples() {
    const texts: [string, Priority][] = [['Review the invoice PR', 'p0'], ['Fix flaky login test', 'p0'], ['Write release notes\nCover the new diff view', 'p1'], ['Reply to design about spacing', 'p1'], ['Clean up feature flags', 'p2'], ['Rotate the staging keys', 'p2']];
    commitArtifacts(current => [...texts.map(([text, priority], i) => ({ id: crypto.randomUUID(), text, priority, kind: 'note' as const, createdAt: Date.now() - i, archived: false, completed: false })), ...current]);
    await keepWork({ tool: 'url', text: 'https://example.com/orders?page=2&status=paid' });
    await keepWork({ tool: 'markdown', text: '# Release notes\n\nThe diff now lists each change.\n\n- Faster paste\n- Undo in List' });
    await keepWork({ tool: 'json', text: '{"order":"A-1042","status":"paid","total":129.5,"items":[{"sku":"MAT-01","qty":2}]}' });
  }
  const setRef = (id: string, element: HTMLElement | null) => { if (element) dragProxyRefs.current.set(id, element as HTMLButtonElement); else dragProxyRefs.current.delete(id); };

  return (
    <section className="task-workspace">
      {!look ? null : look !== 'mat' ? isReady && deskReady && <div className="look-page" onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
        onDrop={event => {
          const [file, ...others] = Array.from(event.dataTransfer.files);
          if (!file || event.defaultPrevented) return;
          event.preventDefault();
          if (file.type.startsWith('image/')) setAttachment(file);
          else if (!others.length) void dropFile(file);
        }}><DeskLook look={look} tasks={matches} recent={recent} now={now} query={query} composer={composer} search={search} undo={cleared.length > 0 && undoClear} copied={copied}
        note={scrap => scrap.tool === 'github' ? pullsNote(inbox, now) : undefined} pulls={<Pulls connected={connected} groups={pulls} connect={() => navigate('github')} />}
        counts={{ archive: archivedArtifacts.length, completed: completedArtifacts.length, trash: trash.length }} register={setRef}
        complete={id => completeArtifacts([id])} cycle={cycleArtifactPriority} archive={id => archiveArtifacts([id])} remove={id => deleteArtifacts([id])} edit={setEditingId}
        open={openScrap} clear={scrap => clearScraps([scrap])} pin={scrap => changeScrap(scrap.id, { pinned: !scrap.pinned })} drawer={setDrawerView}
        copyTime={() => { void navigator.clipboard.writeText(String(Math.floor(Date.now() / 1000))).then(() => setCopied(true), () => {}); }} addExamples={addExamples} /></div> : <>
      <header className="task-header">
        <h1>Desk</h1>
        {!showList && <button ref={newTaskRef} className="task-new" aria-expanded={composing} onClick={() => {
          setComposerOpen(!composing);
          if (!composing) requestAnimationFrame(() => document.getElementById('capture-draft')?.focus());
        }}><Plus size={16} /><span>New task</span></button>}
        <ChoiceGroup aria-label="Task view" className="task-views">
          <button aria-label="Board" title="Board" aria-pressed={!showList} onClick={() => changeView('board')}><LayoutGrid size={15} /><span>Board</span></button>
          <button aria-label="List" title="List" aria-pressed={showList} onClick={() => changeView('list')}><List size={17} /><span>List</span></button>
        </ChoiceGroup>
        {search}
      </header>
      {storageUnavailable && <p role="status" className="mb-3 text-sm text-destructive">Changes are available in this tab only.</p>}

      {composing && composer}

      <div className={`task-board-frame ${showList ? 'is-list' : ''} ${composing ? '' : 'is-open'}`}
        onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
        onDrop={event => {
          const [file, ...others] = Array.from(event.dataTransfer.files), board = boardRef.current?.getBoundingClientRect();
          if (!file) return;
          event.preventDefault();
          if (file.type.startsWith('image/')) setAttachment(file);
          else if (!others.length) void dropFile(file, board && { x: event.clientX - board.left, y: event.clientY - board.top });
        }}>
        {showList ? (
          <div className="task-list">
            {cleared.length > 0 && <div className="task-list-status"><span role="status">Removed {cleared.length === 1 ? scrapTitle(cleared[0]) : `${cleared.length} cards`}</span>{undoClear}</div>}
            {query && <div className="task-list-status">
              <span role="status">{matches.length + recent.length === 1 ? '1 match' : `${matches.length + recent.length} matches`}</span>
              <button onClick={() => setCardQuery('')}>Clear search</button>
            </div>}
            {matches.map(item => (
              <div className="task-list-row" key={item.id}>
                <button className="task-list-action" aria-label={`Complete ${item.text}`} title="Complete" onClick={event => {
                  leave(event.currentTarget.parentElement, 'complete');
                  completeArtifacts([item.id]);
                }}><Circle size={19} /></button>
                <button className="task-list-title" title="Edit task" onClick={() => setEditingId(item.id)}>
                  {item.imageUrl && <img src={item.imageUrl} alt="" />}
                  <span>{item.text}</span>
                </button>
                {item.sourceUrl && <a href={item.sourceUrl} className="task-list-action" target="_blank" rel="noreferrer" aria-label={`Open ${item.text} on GitHub`}><ExternalLink size={15}/></a>}
                <button className="task-priority" data-level={item.priority} aria-label={`Change priority of ${item.text}, currently ${item.priority?.toUpperCase()}`} onClick={() => cycleArtifactPriority(item.id)}>{item.priority?.toUpperCase()}</button>
                <button className="task-list-action" aria-label={`Delete ${item.text}`} title="Move to Trash" onClick={() => deleteArtifacts([item.id])}><Trash2 size={16} /></button>
                <button className="task-list-action" aria-label={`Archive ${item.text}`} title="Archive" onClick={() => archiveArtifacts([item.id])}><Archive size={16} /></button>
              </div>
            ))}
            {recent.map(scrap => (
              <div className="task-list-row" key={scrap.id} data-work={scrap.id}>
                <span className="task-list-action" aria-hidden="true"><ScrapIcon scrap={scrap} size={17} /></span>
                <button className="task-list-title" title="Open" onClick={() => openScrap(scrap)}
                  ref={(element) => { if (element) dragProxyRefs.current.set(scrap.id, element); else dragProxyRefs.current.delete(scrap.id); }}><span>{scrap.tool === 'github' ? pullsLabel : scrapLine(scrap)}</span><small>{scrap.tool === 'github' ? connected && pullsNote(inbox, now) : scrap.unsaved ? 'Not saved' : ago(scrap.usedAt, now)}</small></button>
                <button className="task-list-action" aria-label={`Remove ${scrapTitle(scrap)}`} title="Remove" onClick={() => clearScraps([scrap])}><Trash2 size={16} /></button>
              </div>
            ))}
          </div>
        ) : (
          <div className="task-board-scroll">
            <div ref={boardRef} className="cutting-mat" style={{ height: boardHeight }} aria-label="Task board"
              onPointerMove={event => { const box = event.currentTarget.getBoundingClientRect(); pointerRef.current = { x: event.clientX - box.left, y: event.clientY - box.top }; }}
              onPointerLeave={() => { pointerRef.current = undefined; }}>
              <div className="mat-print" aria-hidden="true">{Array.from({ length: Math.floor((boardSize.height - 52) / 110) }, (_, index) => <span key={index}>{(index + 1) * 5}</span>)}</div>
              <div className="mat-heading">
                <span>{pinnedCount} pinned, {looseScraps.length} loose {looseScraps.length > 0 && <button key="clear" onClick={() => clearScraps(looseScraps)}>Clear loose</button>}
                  {cleared.length > 0 && undoClear}</span>
              </div>
              <div className="mat-ruler" aria-hidden="true">{Array.from({ length: Math.ceil((boardWidth - 56) / 110) }, (_, index) => <span key={index}>{index * 5}</span>)}</div>
              <div ref={markRef} className="mat-mark" aria-hidden="true"><b /></div>
              <div className="mat-focus-heading"><h2>Today <span>P0</span></h2><span className="mat-slots" title="Pin up to three P0 tasks to Today">
                {Array.from({ length: FOCUS_LIMIT }, (_, i) => <i key={i} data-filled={i < focusGroups.length} />)}
                {focusGroups.length} / {FOCUS_LIMIT}
              </span></div>
              <div className="mat-focus-divider" style={{ top: boardContentTop + 30 }} aria-hidden="true" />
              <AnimatePresence>
                {boardItems.map((item, index) => {
                  const kind = item.kind ?? 'note';
                  const members = artifactGroups.get(item.stackId ?? item.id) ?? [item];
                  const memberIds = members.map((member) => member.id);
                  const priority = item.priority ?? 'p2';
                  const label = kind === 'github' ? item.sourceType ?? 'GitHub' : kind;
                  const meta = kind === 'github' ? `${item.sourceRepo?.split('/').pop() ?? 'repo'} #${item.sourceNumber}` : taskDate.format(item.createdAt);
                  const text = formatArtifactText(item);
                  const angle = SETTLE_ANGLES[index % SETTLE_ANGLES.length];
                  const focusIndex = focusGroups.findIndex((group) => group[0].id === item.id);
                  const focused = focusIndex >= 0;
                  const width = focused ? focusCardWidth : BOARD_CARD_WIDTH;
                  const height = focused ? FOCUS_CARD_HEIGHT : taskCardHeight(kind);
                  const wallPosition = boardPlacement(Math.max(0, index - focusGroups.length), boardWidth, item.boardPosition);
                  const position = focused ? { left: 28 + focusIndex * (focusCardWidth + 16), top: 82 } : { left: wallPosition.left, top: wallPosition.top + boardContentTop };
                  const stackTarget = stackTargetId === item.id;
                  const preview: DragPreview = { id: item.id, kind, label, meta, text, image: item.imageUrl, imageAlt: item.text, angle, priority, memberIds, height, width, focused };
                  return <motion.div key={item.id} layout="position" transition={reducedMotion || instantMoveRef.current || draggingId === item.id ? { duration: 0 } : CARD_SPRING} className={`board-task ${focused ? 'is-focused' : ''} ${stackTarget ? 'is-stack-target' : ''}`} data-task-id={item.id} style={{ left: position.left, top: position.top, width, height, zIndex: item.boardLayer ?? index + 2, opacity: draggingId === item.id ? 0 : 1 }}>
                    <motion.div initial={arrivingIdRef.current === item.id ? { opacity: 0, transform: reducedMotion ? 'none' : `translateY(-18px) scale(0.97) rotate(${angle - 3}deg)` } : false}
                      animate={{ opacity: 1, transform: `translateY(${!reducedMotion && stackTarget ? -4 : 0}px) scale(${!reducedMotion && stackTarget ? 1.02 : 1}) rotate(${angle}deg)` }}
                      transition={reducedMotion ? { duration: 0.1, transform: { duration: 0 } } : { ...CARD_SPRING, opacity: { duration: 0.12 } }} className="board-task-paper">
                      {members.length > 1 && <motion.div initial={false} animate={{ transform: `rotate(${!reducedMotion && stackTarget ? 5 : 2}deg)` }} transition={reducedMotion ? { duration: 0 } : CARD_SPRING} className="task-paper-stack" />}
                      <StudioCard kind={kind} label={label} meta={meta} priority={priority} text={text} image={item.imageUrl} imageAlt={item.text} focused={focused} />
                      <span className="task-pushpin" data-priority={priority} aria-hidden="true" />
                    </motion.div>
                    <button onClick={(event) => { instantMoveRef.current = event.detail === 0; cycleArtifactPriority(item.id); }} className="board-priority-control" aria-label={`Change priority of ${item.text}, currently ${priority.toUpperCase()}`} title="Cycle P0 / P1 / P2" />
                    {members.length > 1 && <span className="board-stack-count"><Link2 size={11} />{members.length}</span>}
                    <div className="board-task-actions">
                      <button className="delete-task" onClick={() => { if (pickUpCard(preview)) putAwayCard(preview, 'basket'); else deleteArtifacts(memberIds); }}
                        aria-label={`Delete ${item.text}`} title={members.length > 1 ? `Move all ${members.length} tasks to Trash` : 'Move to Trash'}><Trash2 size={15} /></button>
                      <button onClick={(event) => { if (event.detail === 0 || !pickUpCard(preview)) archiveArtifacts(memberIds); else putAwayCard(preview, 'archive'); }} aria-label={`Archive ${item.text}`} title="Archive"><Archive size={15} /></button>
                      <button onClick={(event) => { if (event.detail === 0 || !pickUpCard(preview)) completeArtifacts(memberIds); else putAwayCard(preview, 'completed'); }} aria-label={`Complete ${item.text}`} title="Complete"><Circle size={19} /></button>
                    </div>
                    {item.sourceUrl && <a href={item.sourceUrl} target="_blank" rel="noreferrer" className="board-source-link" aria-label={`Open ${item.text} on GitHub`}><ExternalLink size={13} /></a>}
                    <motion.button ref={(element) => { if (element) dragProxyRefs.current.set(item.id, element); else dragProxyRefs.current.delete(item.id); }}
                      className="board-task-drag" aria-label={`Edit or move ${item.text}`}
                      onPointerDown={() => { movedCard.current = false; }}
                      onClick={event => {
                        if (event.detail === 0 || !movedCard.current) setEditingId(item.id);
                      }}
                      title={focused ? 'Click to edit. Change priority to return to the board.' : 'Click to edit. Drag to arrange. Shift-drag to stack. Arrow keys move the task.'}
                      drag dragSnapToOrigin dragMomentum={false} dragElastic={0}
                      onKeyDown={(event) => {
                        instantMoveRef.current = true;
                        if (focused) {
                          if (event.key.startsWith('Arrow')) event.preventDefault();
                          return;
                        }
                        const directions: Record<string, [number, number]> = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] };
                        const delta = directions[event.key];
                        if (!delta) return;
                        event.preventDefault();
                        const next = boardPosition(position.left + delta[0], position.top + delta[1] - boardContentTop, boardWidth, boardHeight - boardContentTop, height);
                        const boardLayer = nextBoardLayer(artifactsRef.current);
                        commitArtifacts((current) => current.map((member) => memberIds.includes(member.id) ? { ...member, boardPosition: next, boardLayer } : member));
                      }}
                      onDragStart={(event, info) => {
                        movedCard.current = true;
                        pickUpCard(preview, info, 'shiftKey' in event && event.shiftKey);
                      }}
                      onDrag={(_event, info) => updateDrag(info)} onDragEnd={(_event, info) => finishDrag(info)} />
                  </motion.div>;
                })}
              </AnimatePresence>
              {scraps.map((scrap, index) => {
                if (!scrap.boardPosition || !boardWidth) return null;
                const isClock = scrap.id === CLOCK_ID, isPulls = scrap.id === PULLS_ID, height = scrapHeight(scrap), title = scrapTitle(scrap);
                const place = boardPlacement(0, boardWidth, scrap.boardPosition), left = place.left, top = place.top + boardContentTop;
                const angle = SETTLE_ANGLES[index % SETTLE_ANGLES.length] * (scrap.pinned ? 1 : 1.4);
                const preview: DragPreview = { id: scrap.id, kind: 'note', label: title, meta: '', angle, priority: 'p2', memberIds: [scrap.id], height, width: SCRAP_WIDTH, focused: false, scrap };
                return <div key={scrap.id} data-work={scrap.id} className={`board-task is-scrap ${isPulls ? 'is-pulls' : ''} ${scrap.autoWidth ? 'is-auto' : ''}`} style={{ left, top, width: SCRAP_WIDTH, height, zIndex: scrap.boardLayer ?? index + 2, opacity: draggingId === scrap.id ? 0 : 1 }}>
                  <motion.div className="board-task-paper" initial={arrivingIdRef.current === scrap.id && !reducedMotion ? { opacity: 0, transform: `translateY(-30px) scale(1.07) rotate(${angle - 4}deg)` } : false}
                    animate={{ opacity: 1, transform: `translateY(0px) scale(1) rotate(${angle}deg)` }} transition={{ ...CARD_SPRING, opacity: { duration: 0.12 } }}>
                    {paper(scrap)}
                    {scrap.pinned && <span className="task-pushpin" data-priority="p2" aria-hidden="true" />}
                  </motion.div>
                  <motion.button ref={(element) => { if (element) dragProxyRefs.current.set(scrap.id, element); else dragProxyRefs.current.delete(scrap.id); }}
                    className="board-task-drag" aria-label={isClock ? 'Copy Unix time' : isPulls ? 'Open GitHub inbox' : `Open ${title}`} title={isClock ? 'Click to copy' : 'Click to open. Drag to move. Arrow keys move it too.'}
                    onPointerDown={() => { movedCard.current = false; }}
                    onClick={event => {
                      if (event.detail !== 0 && movedCard.current) return;
                      if (!isClock) return openScrap(scrap, event.currentTarget.parentElement);
                      void navigator.clipboard.writeText(String(Math.floor(Date.now() / 1000))).then(() => setCopied(true), () => {});
                    }}
                    drag dragSnapToOrigin dragMomentum={false} dragElastic={0}
                    onKeyDown={event => {
                      if (event.key === 'Delete' || event.key === 'Backspace') {
                        if (isClock) return;
                        const card = event.currentTarget.parentElement!;
                        // The clock is always there to take over.
                        (card.nextElementSibling ?? card.previousElementSibling)?.querySelector<HTMLElement>('.board-task-drag')?.focus();
                        clearScraps([scrap]);
                        return;
                      }
                      const step = ({ ArrowLeft: [-SQUARE, 0], ArrowRight: [SQUARE, 0], ArrowUp: [0, -SQUARE], ArrowDown: [0, SQUARE] } as Record<string, [number, number]>)[event.key];
                      if (!step) return;
                      event.preventDefault();
                      changeScrap(scrap.id, { boardPosition: boardPosition(snap(place.left, 28) + step[0], snap(place.top, 52) + step[1], boardWidth, Infinity, height), autoWidth: undefined, boardLayer: nextLayer() });
                    }}
                    onDragStart={(_event, info) => { movedCard.current = true; pickUpCard(preview, info); }}
                    onDrag={(_event, info) => updateDrag(info)} onDragEnd={(_event, info) => finishDrag(info)} />
                  <div className="board-task-actions">
                    {isClock ? <button onClick={() => openTool('timestamp', {})} aria-label="Open Timestamp" title="Open Timestamp"><ExternalLink size={14} /></button> : <>
                      {isPulls && connected && <button onClick={() => void inbox.fetchItems()} disabled={inbox.loading} aria-label="Refresh pull requests" title="Refresh"><RefreshCw size={14} /></button>}
                      <button className="delete-task" onClick={() => clearScraps([scrap])} aria-label={`Remove ${title}`} title="Remove"><Trash2 size={15} /></button>
                      {!scrap.unsaved && !isPulls && <button aria-pressed={Boolean(scrap.pinned)} onClick={() => { changeScrap(scrap.id, { pinned: !scrap.pinned, autoWidth: undefined }); }}
                        aria-label={scrap.pinned ? `Unpin ${title}` : `Pin ${title}`} title={scrap.pinned ? 'Unpin' : 'Pin to keep. Loose work clears after a week.'}><Pin size={15} fill={scrap.pinned ? 'currentColor' : 'none'} /></button>}
                    </>}
                  </div>
                </div>;
              })}
            </div>
          </div>
        )}
        {isReady && deskReady && !boardItems.length && !loose.length && !query && (
          <div className="task-board-empty">
            {showList ? <FileText size={28} strokeWidth={1.3} /> : (
              <svg className="empty-notes" width="112" height="83" viewBox="0 0 112 83" fill="none" aria-hidden="true">
                <g transform="rotate(-12 48 44)">
                  <rect x="22" y="18" width="51" height="55" rx="4" fill="#132e24" opacity=".28"/>
                  <rect x="21" y="15" width="51" height="55" rx="4" fill="#b0bda5"/>
                </g>
                <g transform="rotate(7 62 41)">
                  <rect x="40" y="13" width="52" height="57" rx="4" fill="#172f24" opacity=".24"/>
                  <rect x="39" y="10" width="52" height="57" rx="4" fill="#f6f1dd"/>
                  <path d="M50 29h27m-27 7h19m-19 7h24" stroke="#a5ae96" strokeWidth="2.5" strokeLinecap="round"/>
                  <path d="M66 55l4 3 9-10" stroke="#597559" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
                  <circle cx="64" cy="13" r="5" fill="#723e28"/><circle cx="64" cy="11" r="5" fill="#df895e"/><circle cx="62.5" cy="9" r="1.6" fill="#ffdda6"/>
                </g>
              </svg>
            )}
            <h2>{showList ? 'Pin your first task' : 'Paste anything'}</h2>
            <p>{showList ? 'Add a thought or screenshot above.' : 'It lands here and opens in the right tool.'}</p>
          </div>
        )}
        {!query && <MatShelf key={view} items={showList ? recent : recent.filter(scrap => boardWidth && scrap.boardPosition)} open={openScrap} label={scrap => scrap.tool === 'github' ? pullsLabel : undefined} />}
        <footer className="task-board-footer">
          <button ref={archiveRef} onClick={() => setDrawerView('archive')} className={`task-quiet-button ${dropTarget === 'archive' ? 'is-drop-target' : ''}`} aria-label="Open archived items">
            <Archive size={15} />Archive<span className="task-count">{archivedArtifacts.length}</span>
          </button>
          <button ref={completeRef} onClick={() => setDrawerView('completed')} className={`task-quiet-button ${dropTarget === 'completed' ? 'is-drop-target' : ''}`} aria-label="Open completed items">
            <CheckCircle2 size={16} />Completed<span className="task-count">{completedArtifacts.length}</span>
          </button>
          {showList && <button className="task-quiet-button" onClick={() => setDrawerView('trash')} aria-label="Open Trash"><Trash2 size={15} />Trash<span className="task-count">{trash.length}</span></button>}
        </footer>
        {!showList && (
          <motion.button ref={basketRef} onClick={() => setDrawerView('trash')} initial={false}
            data-expanded={basketActive || !!shred} className={`task-waste-bin ${basketActive ? 'is-active' : ''}`} title="Open Trash to restore deleted tasks"
            aria-label="Open Trash"
            animate={reducedMotion || !basketActive ? { y: 0, scale: 1 } : discardingId ? { y: 2, scale: 0.96 } : { y: -3, scale: 1.04 }}
            transition={reducedMotion ? { duration: 0 } : CARD_SPRING}>
            <Trash2 size={15} />Trash<span className="task-count">{trash.length}</span>
            <div className="task-shredder" aria-hidden="true">
            <svg width="72" height="88" viewBox="0 0 72 88" fill="none" aria-hidden="true">
              <defs><pattern id="bin-mesh" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0H9V9" stroke="currentColor" strokeWidth="0.65" opacity="0.65" /></pattern></defs>
              <path d="M10 17L18 76Q36 86 54 76L62 17Z" fill="#20372e" fillOpacity="0.42" stroke="currentColor" strokeWidth="1.5" />
              <path d="M10 17L18 76Q36 86 54 76L62 17Z" fill="url(#bin-mesh)" />
              <motion.g initial={false}
                animate={basketActive && discardingId && !reducedMotion ? { y: [-40, 0], opacity: [0, 1] } : { y: 0, opacity: 1 }}
                transition={basketActive && discardingId ? { delay: 0.19, duration: 0.13, ease: 'easeIn' } : { duration: 0 }}>
                <path d="M25 59L32 51L43 54L48 64L43 74L29 75L23 66Z" fill="#e9e8df" stroke="#b9bbae" />
                <path d="M32 51L34 64L25 59M34 64L43 74M34 64L48 64" stroke="#b2b5a8" />
              </motion.g>
              <motion.ellipse initial={false} animate={{ transform: !reducedMotion && basketActive ? 'translateY(-2px) scaleY(1.25)' : 'translateY(0px) scaleY(1)' }} style={{ transformOrigin: '36px 17px' }} transition={reducedMotion ? { duration: 0 } : CARD_SPRING} cx="36" cy="17" rx="26" ry="8" fill="#183c2e" stroke="currentColor" strokeWidth="2" />
              <path d="M18 76Q36 85 54 76" stroke="currentColor" strokeWidth="1.5" />
            </svg>
            {shred > 0 && !reducedMotion && <div aria-hidden="true" key={shred} className="paper-strips">
              {Array.from({ length: 11 }, (_, index) => <i key={index} style={{ animationDelay: `${210 + (index * 37) % 115}ms` }} />)}
            </div>}
            </div>
          </motion.button>
        )}
      </div>
      </>}

      {editing && <TaskEditor key={editing.id} task={editing} openTool={openTool} onDelete={() => deleteArtifacts([editing.id])} onSave={text => editArtifact(editing.id, text)} onClose={() => setEditingId(undefined)} />}

      {dragPreview && createPortal(<motion.div key={dragPreview.id}
        style={{ position: 'fixed', left: 0, top: 0, transform: previewTransform, zIndex: 1000, width: dragPreview.width, pointerEvents: 'none' }}>
        <motion.div className="task-drag-preview" initial={{ transform: `rotate(${dragPreview.angle}deg)` }}
          animate={discardingId ? { transform: reducedMotion ? `rotate(${dragPreview.angle}deg)` : `scale(0.08) rotate(${dropTarget === 'archive' ? -6 : 16}deg)`, opacity: 0 } : { transform: `rotate(${dragPreview.angle}deg)`, opacity: 1 }}
          transition={reducedMotion ? { duration: 0.1 } : discardingId ? { duration: 0.32, ease: [0.77, 0, 0.175, 1], opacity: { duration: 0.12, delay: 0.2 } } : CARD_SPRING}>
          <motion.div className="task-drag-lift" style={{ transform: previewLiftTransform }}>
            <motion.span className="task-lift-shadow" style={{ opacity: previewShadow }} aria-hidden="true" />
            {dragPreview.memberIds.length > 1 && <div className="task-paper-stack" />}
            {dragPreview.scrap ? paper(dragPreview.scrap) : <StudioCard {...dragPreview} />}
            {(!dragPreview.scrap || dragPreview.scrap.pinned) && <span className="task-pushpin" data-priority={dragPreview.priority} aria-hidden="true" />}
          </motion.div>
        </motion.div>
      </motion.div>, document.body)}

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
                  <div className="mx-auto mt-2 h-1 w-12 rounded-full bg-muted-foreground/35" />
                  <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4 sm:px-8">
                    <div>
                      <h2 className="text-[20px] font-bold tracking-tight">Saved items</h2>
                      <p className="mt-0.5 text-[12px] text-muted-foreground">Restore a task to put it back on the board.</p>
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
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: PRIORITY_COLORS[artifact.priority ?? 'p2'] }} />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[13px] font-medium">{artifact.text}</p>
                              <p className="mt-0.5 font-mono text-[11px] uppercase text-muted-foreground">{artifact.kind ?? 'note'} · {artifact.priority ?? 'p2'}{artifact.completed && artifact.completedAt && ` · Done ${taskDate.format(artifact.completedAt)}`}</p>
                            </div>
                            {!artifact.deleted && <button aria-label={`Delete ${artifact.text}`} title="Move to Trash" onClick={() => deleteArtifacts([artifact.id])} className="p-2 text-muted-foreground hover:text-destructive"><Trash2 size={15} /></button>}
                            {artifact.sourceUrl && (
                              <a href={artifact.sourceUrl} target="_blank" rel="noreferrer" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border border-border text-muted-foreground hover:bg-secondary hover:text-foreground" title="Open on GitHub" aria-label={`Open ${artifact.text} on GitHub`}><ExternalLink size={12} /></a>
                            )}
                            <button onClick={() => restoreArtifacts(artifact.stackId ? drawerArtifacts.filter((item) => item.stackId === artifact.stackId).map((item) => item.id) : [artifact.id])} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border border-border text-muted-foreground hover:bg-secondary hover:text-foreground" title="Restore"><RotateCcw size={12} /></button>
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
