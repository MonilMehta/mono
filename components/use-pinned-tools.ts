'use client';

import { useEffect, useState } from 'react';
import { getTool, type ToolId } from '@/lib/tools-registry';

const KEY = 'mono-pinned-tools';
export const DEFAULT_PINS: ToolId[] = ['json', 'json-editor', 'markdown', 'curl', 'image'];

function readPins() {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (Array.isArray(saved)) return [...new Set(saved.filter((id): id is ToolId => id !== 'library' && !!getTool(id)))];
  } catch { /* Fall back to defaults if preferences can't be read. */ }
  return DEFAULT_PINS;
}

export function usePinnedTools() {
  const [pinned, setPinned] = useState(DEFAULT_PINS);

  useEffect(() => {
    setPinned(readPins());
    const sync = (event: StorageEvent) => {
      if (event.key === KEY || event.key === null) setPinned(readPins());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  function togglePin(id: ToolId) {
    const next = pinned.includes(id) ? pinned.filter(pin => pin !== id) : [...pinned, id];
    setPinned(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* Session only. */ }
  }

  return { pinned, togglePin };
}

export type ToolPins = ReturnType<typeof usePinnedTools>;
