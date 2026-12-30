'use client';

import { useEffect, useState } from 'react';
import { migratePins, type ToolId } from '@/lib/tools-registry';

const KEY = 'mono-pinned-tools';
export const DEFAULT_PINS: ToolId[] = ['json', 'markdown', 'curl', 'image'];

function readPins() {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (Array.isArray(saved)) return migratePins(saved);
  } catch { /* Fall back to defaults if preferences can't be read. */ }
  return { pinned: DEFAULT_PINS, editorPin: false };
}

export function usePinnedTools() {
  const [{ pinned, editorPin }, setPinned] = useState({ pinned: DEFAULT_PINS, editorPin: false });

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
    setPinned({ pinned: next, editorPin: editorPin && id !== 'json' });
    try { localStorage.setItem(KEY, JSON.stringify(next.map(pin => editorPin && pin === 'json' ? 'json-editor' : pin))); } catch { /* Session only. */ }
  }

  return { pinned, togglePin, editorPin };
}

export type ToolPins = ReturnType<typeof usePinnedTools>;
