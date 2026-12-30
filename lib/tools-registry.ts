import type { LucideIcon } from 'lucide-react';
import {
  Braces,
  BriefcaseBusiness,
  Boxes,
  QrCode,
  CaseSensitive,
  Wrench,
  Files,
  Fingerprint,
  Scaling,
  Binary,
  Link,
  Clock,
  Palette,
  GitCompare,
  Regex,
  Smartphone,
  ImageIcon,
  PenTool,
  Hash,
  Layers,
  Table2,
  FileCode2,
  Terminal,
  ScrollText,
  Server,
  ArrowLeftRight,
  FileText,
} from 'lucide-react';

export type ToolId =
  | 'library'
  | 'qr'
  | 'text'
  | 'checksum'
  | 'clamp'
  | 'json'
  | 'markdown'
  | 'base64'
  | 'url'
  | 'timestamp'
  | 'color'
  | 'diff'
  | 'regex'
  | 'deeplink'
  | 'image'
  | 'svg'
  | 'blurhash'
  | 'app-asset'
  | 'csv'
  | 'typegen'
  | 'curl'
  | 'log'
  | 'mock-api'
  | 'transfer';

export interface ToolDef {
  id: ToolId;
  label: string;
  description: string;
  category: 'data' | 'build' | 'design' | 'utilities';
  icon: LucideIcon;
  keywords?: string[];
}

export const TOOLS: ToolDef[] = [
  { id: 'json', label: 'JSON', description: 'Format, repair, edit and compare JSON', category: 'data', icon: Braces, keywords: ['json formatter', 'json editor', 'diff', 'format', 'validate', 'tree', 'api'] },
  { id: 'markdown', label: 'Markdown', description: 'Write and preview Markdown', category: 'data', icon: FileText, keywords: ['md', 'editor', 'viewer', 'notes', 'readme', 'write', 'preview'] },
  { id: 'diff', label: 'Diff', description: 'Compare two texts', category: 'data', icon: GitCompare, keywords: ['compare', 'changes'] },
  { id: 'csv', label: 'CSV', description: 'CSV ↔ JSON ↔ Markdown', category: 'data', icon: Table2, keywords: ['tsv', 'table', 'spreadsheet', 'markdown'] },
  { id: 'typegen', label: 'Schema & Mocks', description: 'Types, schemas & API mocks', category: 'build', icon: FileCode2, keywords: ['typescript', 'interface', 'zod', 'mock', 'factory', 'msw', 'api'] },
  { id: 'mock-api', label: 'Mock API', description: 'Shareable GET, POST & PATCH endpoints', category: 'build', icon: Server, keywords: ['http', 'endpoint', 'response', 'server'] },
  { id: 'transfer', label: 'Transfer', description: 'Send text & files with a code', category: 'build', icon: ArrowLeftRight, keywords: ['share', 'file', 'text', 'code', 'send', 'receive'] },
  { id: 'curl', label: 'cURL', description: 'cURL → fetch, Axios, RN', category: 'build', icon: Terminal, keywords: ['http', 'axios', 'fetch', 'python', 'undici'] },
  { id: 'image', label: 'Image converter', description: 'Resize, trace and export images', category: 'design', icon: ImageIcon, keywords: ['png', 'jpeg', 'jpg', 'webp', 'svg', 'ico', 'pdf', 'bitmap', 'bmp', 'data url', 'css', 'compress', 'resize', 'palette'] },
  { id: 'checksum', label: 'File checksum', description: 'Hash files and verify their integrity', category: 'utilities', icon: Fingerprint, keywords: ['digest', 'hash', 'sha256', 'sha384', 'sha512', 'sri'] },
  { id: 'clamp', label: 'Fluid type', description: 'Build a responsive CSS clamp()', category: 'design', icon: Scaling, keywords: ['font', 'size', 'typography', 'viewport', 'css', 'clamp'] },
  { id: 'svg', label: 'SVG', description: 'Preview, minify & export', category: 'design', icon: PenTool, keywords: ['vector', 'icon', 'jsx', 'react-native'] },
  { id: 'blurhash', label: 'BlurHash', description: 'Generate image hashes', category: 'design', icon: Hash, keywords: ['thumbhash', 'placeholder', 'react-native', 'expo-image'] },
  { id: 'app-asset', label: 'App Assets', description: 'Generate icons & splash', category: 'design', icon: Layers, keywords: ['expo', 'react-native', 'icon', 'splash'] },
  { id: 'deeplink', label: 'Deep Link', description: 'Build Expo / app URLs', category: 'build', icon: Smartphone, keywords: ['expo', 'scheme', 'universal link'] },
  { id: 'base64', label: 'Encode & Auth', description: 'Base64, JWT & UUID utilities', category: 'utilities', icon: Binary, keywords: ['base64', 'jwt', 'token', 'uuid', 'guid', 'auth'] },
  { id: 'url', label: 'URL', description: 'Encode & decode URLs', category: 'utilities', icon: Link, keywords: ['uri', 'query', 'params'] },
  { id: 'timestamp', label: 'Timestamp', description: 'Unix ↔ ISO dates', category: 'utilities', icon: Clock, keywords: ['unix', 'date', 'epoch'] },
  { id: 'color', label: 'Color', description: 'Hex, RGB & HSL', category: 'design', icon: Palette, keywords: ['hex', 'rgb', 'hsl', 'picker'] },
  { id: 'regex', label: 'Regex', description: 'Test patterns live', category: 'utilities', icon: Regex, keywords: ['pattern', 'match'] },
  { id: 'log', label: 'Logs & Traces', description: 'Inspect logs and stack traces', category: 'utilities', icon: ScrollText, keywords: ['logger', 'error', 'stack', 'trace', 'sourcemap', 'node_modules', 'json'] },
  { id: 'text', label: 'Text tools', description: 'Change case, sort and deduplicate lines', category: 'data', icon: CaseSensitive, keywords: ['string', 'words', 'count', 'camelCase', 'snake_case', 'kebab-case', 'uppercase', 'lowercase', 'trim', 'unique', 'lines', 'slug'] },
  { id: 'qr', label: 'QR code', description: 'Turn a link or text into a QR code', category: 'utilities', icon: QrCode, keywords: ['qrcode', 'qr code', 'generate', 'mobile', 'link', 'png', 'svg', 'scan'] },
  { id: 'library', label: 'Toolbox', description: 'Paste text or drop a file to find its tool', category: 'data', icon: BriefcaseBusiness, keywords: ['all', 'tools', 'browse', 'library', 'paste', 'pasteboard', 'clipboard'] },
];

export const TOOL_CATEGORIES: { id: ToolDef['category']; label: string; icon: LucideIcon }[] = [
  { id: 'data', label: 'Data & text', icon: Files },
  { id: 'build', label: 'Build & share', icon: Boxes },
  { id: 'design', label: 'Design', icon: Palette },
  { id: 'utilities', label: 'Utilities', icon: Wrench },
];

export const TOOL_GROUPS = TOOL_CATEGORIES.map(category => ({
  ...category,
  tools: TOOLS.filter(tool => tool.id !== 'library' && tool.category === category.id),
}));

export function getTool(id: string): ToolDef | undefined {
  return TOOLS.find((t) => t.id === id);
}

export function migratePins(saved: unknown[]) {
  // Both pins were on by default, so only a lone editor pin asks for Editor mode.
  const editorPin = saved.includes('json-editor') && !saved.includes('json');
  const ids = saved.map(id => id === 'json-editor' ? 'json' : id);
  const pinned = [...new Set(ids.filter((id): id is ToolId =>
    typeof id === 'string' && id !== 'library' && !!getTool(id)))];
  return { pinned, editorPin };
}
