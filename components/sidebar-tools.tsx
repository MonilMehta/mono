'use client';

import { play, visible } from './motion';
import { pushPin, useLeavingRow } from './row-motion';
import { useLayoutEffect, useEffect, useRef, useState } from 'react';
import { ChevronRight, Pin, PinOff } from 'lucide-react';
import { getTool, TOOL_GROUPS, type ToolDef, type ToolId } from '@/lib/tools-registry';
import type { ToolPins } from './use-pinned-tools';

// Keep the light source and the palette consistent at both sidebar sizes.
const marks = {
  tasks: <>
    <path fill="var(--side)" d="M1.5 7.5V11L10 22v-3.5z" />
    <path fill="var(--front)" d="M10 18.5 22.5 13v3.5L10 22z" />
    <path d="m11.2 19.7 10-4.4" stroke="var(--top)" strokeWidth=".8" />
    <path fill="var(--top)" d="m1.5 7.5 13-5.5 8 11L10 18.5z" />
    <path d="m8.5 10.5 3.5 1.6 3.1-5.3" strokeWidth="2" />
    <path d="m4.2 5 .9 2.5m3-4.1L9 5.9m3-4.1.9 2.4" strokeWidth="1.7" />
  </>,
  github: <>
    <path fill="var(--side)" d="M1.5 10.5 14 4.5l8.5 5V16L10 22l-8.5-5z" />
    <path fill="var(--top)" d="M3.8 6.5 15 1.2l2 11-11.2 5.3z" />
    <path d="m7.5 7.6 5-2.4m-4.5 5.2L13 8" strokeWidth="1.25" />
    <path fill="var(--side)" d="m1.5 10.5 8.5 5V22l-8.5-5z" />
    <path fill="var(--front)" d="m10 15.5 3.2-1.5 1.2 1.6 4.2-2 .7-2.6 3.2-1.5V16L10 22z" />
  </>,
  library: <>
    <path fill="var(--side)" d="m1.5 10 8.5 4.3V22l-8.5-4.3z" />
    <path fill="var(--front)" d="m10 14.3 12.5-6V16L10 22z" />
    <path fill="var(--top)" d="m1.5 10 1.7-2 10.9-5 6.6 3.3 1.8 2-12.5 6z" />
    <path fill="var(--front)" d="m8 12 2 2.3 12.5-6-1.8-2z" />
    <path fill="var(--front)" d="M8 9V4.4l7-3.3v4.6l-1.7.8V3.8L9.7 5.5v2.7z" />
    <path d="m1.5 13 8.5 4.3 12.5-6" />
    <path fill="var(--top)" d="m14.6 13.6 3.1-1.5v3.4L14.6 17z" />
  </>,
  data: <>
    <path fill="var(--front)" d="M3 6v12a9 3.5 0 0 0 18 0V6z" />
    <path fill="var(--side)" stroke="none" d="M3.5 6h4v14.5q-4-1-4-2.5z" />
    <path d="M3 12a9 3.5 0 0 0 18 0" />
    <ellipse cx="12" cy="6" rx="9" ry="3.5" fill="var(--top)" />
  </>,
  build: <>
    <path fill="var(--side)" d="m2 7 10 5v10L2 17z" />
    <path fill="var(--front)" d="m12 12 10-5v10l-10 5z" />
    <path fill="var(--top)" d="M2 7 12 2l10 5-10 5z" />
    <path d="m7 4.5 10 5v3.3" strokeWidth="2" />
  </>,
  design: <>
    <path fill="var(--side)" d="m1 16 11-5.5L23 16l-11 5.5z" />
    <path fill="var(--front)" d="m1 12 11-5.5L23 12l-11 5.5z" />
    <path fill="var(--top)" d="m1 8 11-5.5L23 8l-11 5.5z" />
  </>,
  utilities: <>
    <path fill="var(--side)" d="m2 9 5 6h10l5-6v6l-5 6H7l-5-6z" />
    <path fill="var(--front)" d="M7 15h10v6H7z" />
    <path fill="var(--top)" d="M2 9 7 3h10l5 6-5 6H7z" />
    <ellipse cx="12" cy="9" rx="4.2" ry="2.5" fill="var(--side)" />
  </>,
};

export function WorkspaceMark({ id }: { id: keyof typeof marks }) {
  return (
    <svg className="sidebar-mark" width="24" height="24" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {marks[id]}
    </svg>
  );
}

interface SidebarToolsProps extends ToolPins {
  pendingPin: React.RefObject<ToolId | null>;
  activeTool: ToolId | null;
  onSelect: (id: ToolId) => void;
}

export function SidebarTools({ pendingPin, pinned, togglePin, activeTool, onSelect }: SidebarToolsProps) {
  const activeGroup = activeTool && activeTool !== 'library' ? getTool(activeTool)?.category : undefined;
  const [openGroups, setOpenGroups] = useState<string[]>(() => activeGroup ? [activeGroup] : []);
  const navigation = useRef<HTMLElement>(null);
  const leave = useLeavingRow();
  useLayoutEffect(() => {
    const id = pendingPin.current;
    pendingPin.current = null;
    if (!id) return;
    const row = navigation.current?.querySelector<HTMLElement>(`[data-shortcut="${id}"]`);
    if (!row || !visible(row)) return;
    const animation = play(row, { height: ['0px', row.offsetHeight + 'px'], opacity: [0, 1], overflow: ['hidden', 'hidden'] }, { duration: 240 });
    return () => animation?.cancel();
  }, [pinned, pendingPin]);

  useEffect(() => {
    if (!activeGroup || (activeTool && pinned.includes(activeTool))) return;
    setOpenGroups(open => open.includes(activeGroup) ? open : [...open, activeGroup]);
  }, [activeTool, activeGroup, pinned]);

  useEffect(() => {
    // Keep the row the user actually chose in view when it also has a shortcut.
    const nav = navigation.current;
    if (!nav || nav.contains(document.activeElement)) return;
    const frame = requestAnimationFrame(() => nav.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' }));
    return () => cancelAnimationFrame(frame);
  }, [activeTool, activeGroup]);

  function toolRow({ id, label, category, icon: Icon }: ToolDef, shortcut = false) {
    const selected = activeTool === id;
    const isPinned = pinned.includes(id);
    const PinIcon = isPinned ? PinOff : Pin;
    const action = isPinned ? 'Unpin' : 'Pin';
    return (
      <li key={id} data-group={category} data-shortcut={shortcut ? id : undefined}>
        <button className="sidebar-tool-row" aria-label={label} aria-current={selected ? 'page' : undefined}
          onClick={() => onSelect(id)}>
          <span className="sidebar-tool-icon"><Icon size={16} strokeWidth={1.7} /></span>
          <span className="sidebar-tool-label">{label}</span>
        </button>
        <button className="sidebar-pin" data-marked={!shortcut && isPinned} title={action}
          aria-label={`${action} ${label}`} onClick={event => {
            if (shortcut) leave(event.currentTarget.parentElement, 'unpin');
            else pushPin(event.currentTarget, isPinned);
            togglePin(id);
          }}>
          {!shortcut && isPinned && <Pin className="sidebar-pin-mark" size={12} fill="currentColor" />}
          <PinIcon size={14} />
        </button>
      </li>
    );
  }

  return (
    <nav ref={navigation} aria-label="Tools" className="sidebar-tools">
      {pinned.length > 0 && <section aria-label="Pinned tools">
        <h2 className="sidebar-tools-title">Pinned</h2>
        <ul className="sidebar-tool-list">{pinned.map(id => toolRow(getTool(id)!, true))}</ul>
      </section>}
      <h2 className="sidebar-tools-title">Browse</h2>
      <div className="sidebar-tool-groups">
        {TOOL_GROUPS.map(({ label, id, tools: groupTools }) => {
          const tools = groupTools.filter(tool => tool.id !== 'json' || !pinned.includes('json'));
          const expanded = openGroups.includes(id);
          return (
            <div key={id}>
              <button className="sidebar-tool-group" data-active={id === activeGroup}
                aria-label={label} aria-controls={`group-${id}`} aria-expanded={expanded}
                onClick={() => {
                  setOpenGroups(open => expanded ? open.filter(group => group !== id) : [...open, id]);
                  if (!expanded) requestAnimationFrame(() => {
                    navigation.current?.querySelector(`#group-${id} li`)?.scrollIntoView({ block: 'nearest' });
                  });
                }}>
                <WorkspaceMark id={id} />
                <span className="sidebar-tool-label">{label}</span>
                <small aria-hidden="true">{tools.length}</small>
                <ChevronRight className="sidebar-tool-chevron" size={14} />
              </button>
              <ul className="sidebar-tool-list sidebar-tool-sublist" aria-label={label} id={`group-${id}`} hidden={!expanded}>
                {expanded && tools.map(tool => toolRow(tool))}
              </ul>
            </div>
          );
        })}
      </div>
    </nav>
  );
}
