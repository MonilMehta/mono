import type { ToolId } from './tools-registry';
import type { BoardPosition } from './task-board';

/** Recent work left loose on the mat. Pinning one turns it into a task. */
export type Scrap = {
  id: string;
  tool: ToolId | 'github';
  text: string;
  name?: string;
  /** The other side, when the work was a comparison. */
  compare?: string;
  createdAt: number;
  usedAt: number;
  /** Looks like it holds a credential, so it is never written to storage. */
  unsaved?: boolean;
  /** Kept until removed, instead of clearing after a week. */
  pinned?: boolean;
  boardPosition?: BoardPosition;
  /** Board width when Mono chose the spot. Unset once someone moves it. */
  autoWidth?: number;
  boardLayer?: number;
};
export type Rect = { left: number; top: number; width: number; height: number };

export const CLOCK_ID = 'clock';
/** Pull requests from the connected account. The card holds no GitHub data, only its place on the mat. */
export const PULLS_ID = 'pulls';
export const isFixture = ({ id }: Pick<Scrap, 'id'>) => id === CLOCK_ID || id === PULLS_ID;
export const SCRAP_WIDTH = 242;
export const SCRAP_LIMIT = 12;
export const SCRAP_MAX_CHARS = 256 * 1024;
export const SCRAP_LIFETIME = 7 * 864e5;
export const SQUARE = 22;

const HEIGHTS: Partial<Record<Scrap['tool'], number>> = { github: 198, json: 198, base64: 132, svg: 198, timestamp: 110, url: 110, color: 132, markdown: 154, log: 154 };
export const scrapHeight = ({ tool, compare }: Pick<Scrap, 'tool' | 'compare'>) => compare !== undefined ? 154 : HEIGHTS[tool] ?? 132;

/** Tokens, keys and auth headers stay in memory and disappear on reload. */
export function looksSecret(text: string) {
  return /\beyJ[\w-]{8,}\.[\w-]+\./.test(text)
    || /-----BEGIN [A-Z ]*PRIVATE KEY/.test(text)
    || /\b(?:gh[opsur]_|github_pat_|sk-|sk_live_|rk_live_|xox[abprs]-|AKIA)[\w-]{12,}/.test(text)
    || /:\/\/[^\s/:@]+:[^\s/@]+@/.test(text)
    || /["']?\b[\w-]*(?:authorization|cookie|password|passwd|secret|token|api[-_]?key|private[-_]?key|credential)s?["']?\s*[:=]\s*["']?[^\s"',}]{4,}/i.test(text);
}

// Formatting a document does not make it different work.
function essence(text = '') {
  return /^\s*[[{]/.test(text) ? text.replace(/("(?:\\.|[^"\\])*")|\s+/g, '$1') : text.trim();
}

/** How much of the earlier text is still there, counted from both ends. */
function shared(before: string, after: string) {
  const most = Math.min(before.length, after.length);
  let start = 0, end = 0;
  while (start < most && before[start] === after[start]) start++;
  while (end < most - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
  return start + end;
}

/** One change that takes away most of the text starts different work, unless it only moved spaces around. */
export function replaced(before: string, after: string) {
  if (shared(before, after) * 2 >= before.length) return false;
  const old = essence(before);
  return shared(old, essence(after)) * 2 < old.length;
}

const sameWork = (a: Scrap, b: Scrap) => a.tool === b.tool && a.text.length < SCRAP_MAX_CHARS
  && essence(a.text) === essence(b.text) && essence(a.compare) === essence(b.compare);

/** Adds or refreshes a scrap. The same work keeps its place on the mat instead of piling up. */
export function keepScrap(list: readonly Scrap[], next: Scrap) {
  const twins = list.filter(item => !isFixture(item) && (item.id === next.id || sameWork(item, next)));
  const old = twins.find(item => item.id === next.id) ?? twins[0];
  const kept: Scrap = {
    ...next,
    createdAt: Math.min(next.createdAt, ...twins.map(item => item.createdAt)),
    boardPosition: next.boardPosition ?? old?.boardPosition,
    autoWidth: next.boardPosition ? undefined : old?.autoWidth,
    pinned: twins.some(item => item.pinned) || undefined,
    boardLayer: next.boardLayer ?? old?.boardLayer,
  };
  return { list: [...list.filter(item => !twins.includes(item)), kept], isNew: !twins.length };
}

/** Loose scraps clear themselves after a week. The clock, pull requests and pinned scraps stay. */
export function tidyScraps(list: readonly Scrap[], now: number) {
  const recent = list.filter(item => !isFixture(item) && !item.pinned && now - item.usedAt < SCRAP_LIFETIME)
    .sort((a, b) => b.usedAt - a.usedAt).slice(0, SCRAP_LIMIT);
  return list.filter(item => isFixture(item) || item.pinned || recent.includes(item));
}

/** The first gap on the mat, reading left to right, on the 22px squares. */
export function freeSpot(taken: readonly Rect[], width: number, size: { width: number; height: number }) {
  const columns = Math.max(1, Math.floor((width - 56 - size.width) / SQUARE) + 1);
  for (let row = 0; row < 400; row++) for (let column = 0; column < columns; column++) {
    const left = 28 + column * SQUARE, top = 52 + row * SQUARE;
    // Cards are slightly tilted, so they need more room above and below than beside each other.
    if (!taken.some(other => left < other.left + other.width + 8 && other.left < left + size.width + 8
      && top < other.top + other.height + 16 && other.top < top + size.height + 16)) return { left, top };
  }
  return { left: 28, top: 52 };
}

export const snap = (value: number, origin: number) => origin + Math.round((value - origin) / SQUARE) * SQUARE;

/** Local calendar day, never UTC. */
export function dayKey(time: number | Date) {
  const date = new Date(time);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Tasks added, tasks finished and new work opened, per day. Counts only, never content. */
export function dayCounts(tasks: readonly { createdAt: number; completed?: boolean; completedAt?: number }[], opened: Readonly<Record<string, number>>) {
  const days = new Map(Object.entries(opened));
  const add = (time: number) => days.set(dayKey(time), (days.get(dayKey(time)) ?? 0) + 1);
  for (const task of tasks) {
    add(task.createdAt);
    if (task.completed && task.completedAt) add(task.completedAt);
  }
  return days;
}

export function ago(time: number, now: number) {
  const minutes = Math.floor((now - time) / 6e4);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (dayKey(time) === dayKey(now)) return `${Math.floor(minutes / 60)} h ago`;
  if (dayKey(time) === dayKey(new Date(new Date(now).setDate(new Date(now).getDate() - 1)))) return 'Yesterday';
  return new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
