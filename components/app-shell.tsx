'use client';

import { newId } from '@/lib/desk';
import { keepWork } from '@/lib/desk-store';
import { PaneTransitions } from './bubble';
import { memo, Suspense, useCallback, useDeferredValue, useEffect, useRef, useState, type ComponentType } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams, useRouter } from 'next/navigation';
import { MotionConfig } from 'framer-motion';
import { ChevronRight, Menu, Pin, Search, X } from 'lucide-react';
import { ThemePicker, ThemeProvider, useTheme } from '@/components/theme-provider';
import { CommandPalette } from '@/components/command-palette';
import { MonoLogo } from '@/components/mono-logo';
import { SidebarTools, WorkspaceMark } from '@/components/sidebar-tools';
import { pushPin } from './row-motion';
import { DEFAULT_PINS, usePinnedTools } from './use-pinned-tools';
import { TOOLS, TOOL_GROUPS, type ToolId } from '@/lib/tools-registry';
import type { ToolInput, ToolProps } from '@/lib/paste-routing';
import { useGitHubInbox } from './github-inbox';
import { HomeDashboard } from '@/components/home-dashboard';
import { LookSwitcher, useLook } from './desk-looks';

const ToolLibrary = dynamic(() => import('@/components/tool-library'));

const TOOL_COMPONENTS: Record<Exclude<ToolId, 'library'>, ComponentType<ToolProps>> = {
  qr: dynamic(() => import('@/components/tools/qr-tool')),
  text: dynamic(() => import('@/components/tools/text-tool')),
  json: dynamic(() => import('@/components/tools/json-editor-tool')),
  markdown: dynamic(() => import('@/components/tools/markdown-tool')),
  base64: dynamic(() => import('@/components/tools/base64-tool')),
  url: dynamic(() => import('@/components/tools/url-tool')),
  timestamp: dynamic(() => import('@/components/tools/timestamp-tool')),
  color: dynamic(() => import('@/components/tools/color-tool')),
  diff: dynamic(() => import('@/components/tools/diff-tool')),
  regex: dynamic(() => import('@/components/tools/regex-tool')),
  deeplink: dynamic(() => import('@/components/tools/deeplink-tool')),
  image: dynamic(() => import('@/components/tools/image-tool')),
  checksum: dynamic(() => import('@/components/tools/checksum-tool')),
  clamp: dynamic(() => import('@/components/tools/clamp-tool')),
  svg: dynamic(() => import('@/components/tools/svg-tool')),
  blurhash: dynamic(() => import('@/components/tools/blurhash-tool')),
  'app-asset': dynamic(() => import('@/components/tools/app-asset-tool')),
  csv: dynamic(() => import('@/components/tools/csv-tool')),
  typegen: dynamic(() => import('@/components/tools/typegen-tool')),
  curl: dynamic(() => import('@/components/tools/curl-tool')),
  log: dynamic(() => import('@/components/tools/log-tool')),
  'mock-api': dynamic(() => import('@/components/tools/mock-api-tool')),
  transfer: dynamic(() => import('@/components/tools/transfer-tool')),
};

const NAV_TOOL_IDS = [...new Set<ToolId>(['library', ...DEFAULT_PINS, ...TOOL_GROUPS.flatMap(group => group.tools.map(tool => tool.id))])];
const JsonEditor = memo(TOOL_COMPONENTS.json);
const TAB_USAGE_KEY = 'mono-tab-usage';
const TAB_USAGE_THRESHOLD = 5;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;
}

function AppShellInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const requestedTool = useDeferredValue(searchParams.get('tool'));
  const isInbox = requestedTool === 'github';
  const isHome = requestedTool === null || requestedTool === 'tasks' || isInbox;
  const activeTool = requestedTool === 'json-editor' ? 'json' : requestedTool === 'toolbox' || requestedTool === 'paste' ? 'library' : requestedTool === 'mocker' ? 'typegen' : requestedTool === 'jwt' || requestedTool === 'uuid' ? 'base64' : requestedTool === 'stack' ? 'log' : requestedTool || 'json';
  const { isDark, toggleTheme, changeTheme } = useTheme();
  const look = useLook();
  const storedPins = usePinnedTools();
  const pendingPin = useRef<ToolId | null>(null);
  const pins = { ...storedPins, togglePin(id: ToolId) {
    pendingPin.current = storedPins.pinned.includes(id) ? null : id;
    storedPins.togglePin(id);
  } };
  const inbox = useGitHubInbox();
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const current = TOOLS.find((t) => t.id === activeTool) ?? TOOLS[0];
  const isPinned = pins.pinned.includes(current.id);
  const currentGroup = TOOL_GROUPS.find(group => group.id === current.category);
  const activeToolRef = useRef<ToolId | null>(isHome ? null : current.id);
  const [navigated, setNavigated] = useState(false);
  const startupChecked = useRef(false);
  const lastCountedTab = useRef<string | null>(null);

  useEffect(() => {
    function legacyHash() {
      if (/^#\/?json-editor$/.test(location.hash)) router.replace('/?tool=json-editor');
    }
    const onHistory = () => setNavigated(true);
    window.addEventListener('popstate', onHistory);
    legacyHash();
    window.addEventListener('hashchange', legacyHash);
    return () => {
      window.removeEventListener('popstate', onHistory);
      window.removeEventListener('hashchange', legacyHash);
    };
  }, [router]);

  useEffect(() => {
    try {
      let saved: unknown = {};
      try {
        saved = JSON.parse(sessionStorage.getItem(TAB_USAGE_KEY) ?? '{}');
      } catch {
        // Replace malformed counts on the next visit.
      }
      const counts: Record<string, number> = {};
      for (const id of ['home', ...NAV_TOOL_IDS]) {
        const count = saved && typeof saved === 'object' ? (saved as Record<string, unknown>)[id] : undefined;
        counts[id] = typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 ? count : 0;
      }
      if (!startupChecked.current) {
        startupChecked.current = true;
        if (requestedTool === null && !location.hash) {
          const favorite = Object.keys(counts).reduce((best, id) => counts[id] > counts[best] ? id : best, 'home');
          if (favorite !== 'home' && counts[favorite] > TAB_USAGE_THRESHOLD) {
            // Skip counting the home screen while startup navigation completes.
            lastCountedTab.current = 'home';
            router.replace(`/?tool=${favorite}`, { scroll: false });
            return;
          }
        }
      }
      if (isInbox) return;
      const tab = isHome ? 'home' : current.id;
      if (lastCountedTab.current === tab) return;
      lastCountedTab.current = tab;
      counts[tab] += 1;
      sessionStorage.setItem(TAB_USAGE_KEY, JSON.stringify(counts));
    } catch {
      // Navigation still works when browser storage is unavailable.
      startupChecked.current = true;
    }
  }, [current.id, isHome, isInbox, requestedTool, router]);

  useEffect(() => {
    if (!sidebarOpen) return;
    closeButton.current?.focus();
    const desktop = matchMedia('(min-width: 720px)');
    const close = () => setSidebarOpen(false);
    desktop.addEventListener('change', close);
    return () => {
      desktop.removeEventListener('change', close);
      menuButton.current?.focus({ preventScroll: true });
    };
  }, [sidebarOpen]);

  const setTool = useCallback(
    (id: ToolId | 'tasks' | 'github') => {
      activeToolRef.current = id === 'github' || id === 'tasks' ? null : id;
      setNavigated(true);
      window.history.pushState(null, '', `/?tool=${id === 'library' ? 'toolbox' : id === 'json' && pins.editorPin ? 'json-editor' : id}`);
      window.scrollTo(0, 0);
      setSidebarOpen(false);
    },
    [pins.editorPin]
  );

  const [handoff, setHandoff] = useState<{ tool: ToolId; input: ToolInput }>();
  const openWithInput = useCallback((tool: ToolId, input: ToolInput) => {
    // Work sent to a tool stays on the desk. Credentials are kept in memory only.
    const work = input.text && tool !== 'qr' ? input.work ?? newId() : undefined;
    setHandoff({ tool, input: { ...input, work } });
    if (work) void keepWork({ id: work, tool, text: input.text, name: input.name, compare: input.compare });
    setTool(tool);
  }, [setTool]);
  useEffect(() => {
    setHandoff(previous => previous && previous.tool === current.id && !isHome ? previous : undefined);
  }, [current.id, isHome]);
  const ToolComponent = current.id === 'library' ? null : TOOL_COMPONENTS[current.id];
  const editingJson = !isHome && current.id === 'json';
  const [editorVisited, setEditorVisited] = useState(false);
  useEffect(() => { if (editingJson) setEditorVisited(true); }, [editingJson]);

  useEffect(() => {
    document.title = `${isInbox ? 'GitHub inbox' : isHome ? 'Desk' : current.label} · Mono`;
    activeToolRef.current = isHome ? null : current.id;
  }, [current.id, current.label, isHome, isInbox]);

  const cycleTool = useCallback(
    (dir: 1 | -1) => {
      const activeId = activeToolRef.current;
      const currentIndex = activeId ? NAV_TOOL_IDS.indexOf(activeId) : dir === 1 ? -1 : 0;
      const nextIndex = (currentIndex + dir + NAV_TOOL_IDS.length) % NAV_TOOL_IDS.length;
      setTool(NAV_TOOL_IDS[nextIndex]);
    },
    [setTool]
  );

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open], .task-sheet')) return;
      if (e.key === 'Escape' && !paletteOpen) setSidebarOpen(false);
      const mod = e.metaKey || e.ctrlKey;
      if (mod && (e.key === 'k' || e.key === '/')) {
        e.preventDefault();
        setPaletteOpen((p) => !p);
        return;
      }
      if (isEditableTarget(e.target) || paletteOpen) return;
      if (mod && e.key === ']') {
        e.preventDefault();
        cycleTool(1);
      } else if (mod && e.key === '[') {
        e.preventDefault();
        cycleTool(-1);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [cycleTool, paletteOpen]);

  return (
    <div className={`min-h-screen text-foreground flex app-shell ${isHome ? 'app-shell-home' : ''}`}>
      <CommandPalette
        pinned={pins.pinned}
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onSelect={setTool}
        onToggleTheme={toggleTheme}
        isDark={isDark}
      />

      <aside aria-label="Main navigation" className={`sidebar-rail fixed left-0 top-0 z-40 flex h-dvh shrink-0 flex-col min-[720px]:sticky ${sidebarOpen ? 'is-open' : ''}`}>
        <div className="sidebar-brand">
          <button onClick={() => setTool('tasks')} className="sidebar-logo" aria-label="Mono home">
            <span><MonoLogo className="size-[17px]" /></span><strong>mono</strong>
          </button>
          <ThemePicker />
          <button ref={closeButton} onClick={() => setSidebarOpen(false)} className="sidebar-icon-button sidebar-close-button" aria-label="Close sidebar"><X size={18} /></button>
        </div>
        <nav aria-label="Workspace" className="sidebar-top">
          <button onClick={() => setPaletteOpen(true)} className="sidebar-search" aria-label="Find a tool" title="Find a tool">
            <Search size={16} /><span>Find a tool</span><kbd>⌘ K</kbd>
          </button>
          {([
            ['tasks', 'Desk', isHome && !isInbox],
            ['github', 'GitHub inbox', isInbox],
            ['library', 'Toolbox', !isHome && current.id === 'library'],
          ] as const).map(([id, label, active]) => (
            <button key={id} onClick={() => setTool(id)} aria-current={active ? 'page' : undefined} className="sidebar-home">
              <WorkspaceMark id={id} /><span>{label}</span>
            </button>
          ))}
        </nav>
        <SidebarTools pendingPin={pendingPin} {...pins} activeTool={isHome ? null : current.id} onSelect={setTool} />
      </aside>

      <LookSwitcher look={look} isDark={isDark} changeTheme={changeTheme} />
      {sidebarOpen && <div className="fixed inset-0 z-30 bg-black/35 backdrop-blur-[2px] min-[720px]:hidden" onClick={() => setSidebarOpen(false)} />}
      <div inert={sidebarOpen} className={`flex-1 min-w-0 flex flex-col ${isHome ? 'min-h-0' : 'min-h-dvh'}`}>
        <button ref={menuButton} onClick={() => setSidebarOpen(true)} className="sidebar-mobile-toggle absolute left-3 top-3 z-20 flex size-10 items-center justify-center min-[720px]:hidden"
          aria-label="Open sidebar" aria-expanded={sidebarOpen}>
          <Menu size={20} />
        </button>
        <main data-group={isHome ? undefined : current.category} className={isHome ? 'home-main' : 'tool-workspace mx-auto flex-1 w-full max-w-[1500px] px-4 pb-6 sm:pb-8 lg:px-9'}>
          {!isHome && current.id !== 'library' && (
            <nav className="workspace-nav" aria-label="Tool navigation">
              <button onClick={() => setTool('library')}>Toolbox</button>
              <ChevronRight size={13} /><span>{currentGroup?.label}</span>
              <div className="workspace-nav-actions">
                <button onClick={event => {
                  pushPin(event.currentTarget.querySelector('svg'), isPinned);
                  pins.togglePin(current.id);
                }} aria-pressed={isPinned} aria-label={`${isPinned ? 'Unpin' : 'Pin'} ${current.label}`}
                  title={isPinned ? 'Unpin from sidebar' : 'Pin to sidebar'}>
                  <Pin size={15} fill={isPinned ? 'currentColor' : 'none'} /><span>{isPinned ? 'Pinned' : 'Pin'}</span>
                </button>
                <button onClick={() => setPaletteOpen(true)} aria-label="Switch tool"><Search size={15} /><span>Switch tool</span></button>
              </div>
            </nav>
          )}
          {!isHome && !['library', 'image', 'json', 'markdown', 'curl', 'mock-api', 'transfer'].includes(current.id) && (
            <header className="workspace-masthead"><div>
              <h1>{current.label}</h1>
              <p>{current.description}</p>
            </div></header>
          )}
          {/* Keep one boundary mounted so a tab switch can reveal its content as
              soon as the import resolves, without committing a new fallback. */}
          <Suspense fallback={<div role="status" className="p-6 text-sm text-muted-foreground">Loading {current.label}…</div>}>
            {/* Keep open documents and undo history across tool switches. */}
            {(editingJson || editorVisited) && <div hidden={!editingJson}>
              <JsonEditor initial={editingJson && handoff?.tool === 'json' ? handoff.input : undefined} openTool={openWithInput} />
            </div>}
            {isHome ? (
              <div className="home-page"><HomeDashboard inbox={inbox} isInbox={isInbox} navigate={setTool} openTool={openWithInput} /></div>
            ) : editingJson ? null : (
              <div>
                {current.id === 'library' ? <ToolLibrary onSelect={setTool} openTool={openWithInput} {...pins} /> : ToolComponent && (
                  <PaneTransitions value={navigated}>
                    <ToolComponent initial={handoff?.tool === current.id ? handoff.input : undefined} openTool={openWithInput} />
                  </PaneTransitions>
                )}
              </div>
            )}
          </Suspense>
        </main>
      </div>
    </div>
  );
}

export function AppShell() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <ThemeProvider>
        <MotionConfig reducedMotion="user"><AppShellInner /></MotionConfig>
      </ThemeProvider>
    </Suspense>
  );
}
