import type { ToolId } from './tools-registry';

/** Recent work on the Desk. */
export type Scrap = {
  id: string;
  tool: ToolId | 'github';
  text: string;
  name?: string;
  /** The other side, when the work was a comparison. */
  compare?: string;
  createdAt: number;
  usedAt: number;
  /** Only in this tab: it looks like it holds a credential, or storage turned it away. Never written to storage. */
  unsaved?: 'secret' | 'failed';
  /** Kept until removed, instead of clearing after a week. */
  pinned?: boolean;
};

/** Pull requests from the connected account. The card holds no GitHub data, only its place on the Desk. */
export const PULLS_ID = 'pulls';
export const SCRAP_LIMIT = 30;
export const SCRAP_MAX_CHARS = 256 * 1024;
export const SCRAP_LIFETIME = 7 * 864e5;

/** Plain http pages have no crypto.randomUUID. */
export const newId = () => crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

/** Tokens, keys, cookies and auth headers stay in memory and disappear on reload. Every repeat is bounded, so long text cannot stall it. */
export function looksSecret(text: string) {
  return /\beyJ[\w-]{8,}\.[\w-]+\./.test(text)
    || /-----BEGIN [A-Z ]*PRIVATE KEY/.test(text)
    || /\b(?:gh[opsur]_|github_pat_|sk-|sk_live_|rk_live_|xox[abprs]-|AKIA|AIza)[\w-]{12,}/.test(text)
    || /\bbearer\s+[\w.~+/-]{8,}/i.test(text)
    // Login and cookie options, as in "Copy as cURL".
    || (/^\s*curl\s/i.test(text) && /\s(?:-[a-zA-Z]{0,8}[ubU]|--(?:user|cookie|proxy-user|oauth2-bearer))(?:[\s='"]|\w+:)/.test(text))
    || /[?&](?:sig|key)=[^\s&"']{8,}/i.test(text)
    || /:\/\/[^\s/:@]{1,256}:[^\s/@]{1,256}@/.test(text)
    || /(?:authorization|cookie|password|passwd|passphrase|\bpwd|secret|token|api[-_]?key|private[-_]?key|access[-_]?key|credential|signature)s?["']?\s{0,8}[:=]\s{0,8}["']?[^\s"',}]{4,}/i.test(text);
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

/** So little left that the text was being cleared, not edited. */
export const cleared = (before: string, after: string) => after.trim().length < Math.max(Math.min(4, before.length), before.length / 20);

/** One change that swaps most of the text for something else starts different work. Cutting, quoting and reformatting do not. */
export function replaced(before: string, after: string) {
  const same = shared(before, after);
  if (same * 2 >= before.length) return false;
  if (cleared(before, after)) return true;
  if (same * 2 >= after.length) return false;
  const letters = (text: string) => text.replace(/[^\p{L}\p{N}]+/gu, '');
  const old = letters(before), next = letters(after);
  return !next.includes(old) && shared(old, next) * 2 < old.length;
}

const sameWork = (a: Scrap, b: Scrap) => a.tool === b.tool && a.text.length < SCRAP_MAX_CHARS
  && essence(a.text) === essence(b.text) && essence(a.compare) === essence(b.compare);

/** Adds or refreshes a scrap. The same work is kept once instead of piling up. */
export function keepScrap(list: readonly Scrap[], next: Scrap) {
  const twins = list.filter(item => item.id !== PULLS_ID && (item.id === next.id || sameWork(item, next)));
  const kept: Scrap = {
    ...next,
    createdAt: Math.min(next.createdAt, ...twins.map(item => item.createdAt)),
    pinned: twins.some(item => item.pinned) || undefined,
  };
  return [...list.filter(item => !twins.includes(item)), kept];
}

/** Loose scraps clear themselves after a week. Pull requests and pinned scraps stay. */
export function tidyScraps(list: readonly Scrap[], now: number) {
  const recent = list.filter(item => item.id !== PULLS_ID && !item.pinned && now - item.usedAt < SCRAP_LIFETIME)
    .sort((a, b) => b.usedAt - a.usedAt).slice(0, SCRAP_LIMIT);
  return list.filter(item => item.id === PULLS_ID || item.pinned || recent.includes(item));
}

/** Local calendar day, never UTC. */
export function dayKey(time: number | Date) {
  const date = new Date(time);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function ago(time: number, now: number) {
  const minutes = Math.floor((now - time) / 6e4);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (dayKey(time) === dayKey(now)) return `${Math.floor(minutes / 60)} h ago`;
  if (dayKey(time) === dayKey(new Date(new Date(now).setDate(new Date(now).getDate() - 1)))) return 'Yesterday';
  return new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
