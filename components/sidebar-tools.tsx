'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { getTool, type ToolId } from '@/lib/tools-registry';

export type SidebarToolGroup = {
  label: string;
  icon: LucideIcon;
  ids: ToolId[];
};

interface SidebarToolsProps {
  quickTools: ToolId[];
  groups: SidebarToolGroup[];
  activeTool: ToolId | null;
  collapsed: boolean;
  onExpand: () => void;
  onSelect: (id: ToolId) => void;
}

export function SidebarTools({ quickTools, groups, activeTool, collapsed, onExpand, onSelect }: SidebarToolsProps) {
  const activeGroup = groups.find(group => activeTool && group.ids.includes(activeTool))?.label;
  const [openGroups, setOpenGroups] = useState<string[]>(() => activeGroup ? [activeGroup] : []);
  const [groupToReveal, setGroupToReveal] = useState(activeGroup);
  const navigation = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!activeGroup) return;
    setOpenGroups(open => open.includes(activeGroup) ? open : [...open, activeGroup]);
    setGroupToReveal(activeGroup);
  }, [activeTool, activeGroup]);

  useEffect(() => {
    if (collapsed || !groupToReveal || !openGroups.includes(groupToReveal)) return;
    const index = groups.findIndex(group => group.label === groupToReveal);
    const list = navigation.current?.querySelector(`#sidebar-tool-group-${index}`);
    const row = list?.querySelector('[aria-current="page"]') ?? list?.firstElementChild;
    row?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [openGroups, groupToReveal, groups, activeTool, collapsed]);

  function toolRow(id: ToolId) {
    const tool = getTool(id);
    if (!tool) return null;
    const Icon = tool.icon;
    return (
      <li key={id}>
        <button
          className="sidebar-tool-row"
          aria-label={tool.label}
          aria-current={activeTool === id ? 'page' : undefined}
          title={collapsed ? tool.label : undefined}
          onClick={() => onSelect(id)}
        >
          <span className="sidebar-tool-icon"><Icon size={16} strokeWidth={1.65} aria-hidden="true" /></span>
          {!collapsed && <span className="sidebar-tool-label">{tool.label}</span>}
        </button>
      </li>
    );
  }

  return (
    <nav ref={navigation} aria-label="Tools" className={`sidebar-tools ${collapsed ? 'is-collapsed' : ''}`}>
      {!collapsed && <h2 className="sidebar-tools-title">Tools</h2>}
      <ul className="sidebar-tool-list">{quickTools.map(toolRow)}</ul>
      <div className="sidebar-tool-groups">
        {groups.map(({ label, icon: Icon, ids }, index) => {
          const id = `sidebar-tool-group-${index}`;
          const expanded = !collapsed && openGroups.includes(label);

          return (
            <div key={label}>
              <button
                className="sidebar-tool-group"
                data-active={label === activeGroup}
                aria-label={label}
                aria-controls={id}
                aria-expanded={expanded}
                title={collapsed ? label : undefined}
                onClick={() => {
                  if (collapsed) onExpand();
                  setOpenGroups(open => {
                    if (expanded) return open.filter(group => group !== label);
                    return open.includes(label) ? open : [...open, label];
                  });
                  setGroupToReveal(expanded ? undefined : label);
                }}
              >
                <Icon size={16} strokeWidth={1.65} aria-hidden="true" />
                {!collapsed && <><span className="sidebar-tool-label">{label}</span><ChevronRight className="sidebar-tool-chevron" size={14} aria-hidden="true" /></>}
              </button>
              <ul className="sidebar-tool-list sidebar-tool-sublist" id={id} hidden={!expanded}>
                {expanded && ids.map(toolRow)}
              </ul>
            </div>
          );
        })}
      </div>
    </nav>
  );
}
