'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Copy, Check, CircleAlert } from 'lucide-react';

interface CopyButtonProps {
  text: string | (() => string);
  className?: string;
  size?: number;
  title?: string;
  label?: string;
  icon?: ReactNode;
}

export function CopyButton({ text, className = '', size = 16, title = 'Copy', label, icon }: CopyButtonProps) {
  const [lastCopy, setLastCopy] = useState<{ source: typeof text; status: 'copied' | 'error' }>();
  const status = lastCopy?.source === text ? lastCopy.status : 'idle';

  useEffect(() => {
    if (!lastCopy) return;
    const timer = setTimeout(() => setLastCopy(undefined), 1800);
    return () => clearTimeout(timer);
  }, [lastCopy]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(typeof text === 'function' ? text() : text);
      setLastCopy({ source: text, status: 'copied' });
    } catch {
      setLastCopy({ source: text, status: 'error' });
    }
  }
  const feedback = status === 'copied' ? 'Copied' : 'Clipboard unavailable';

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`shrink-0 p-2 rounded-lg hover:bg-secondary transition-colors text-muted-foreground hover:text-foreground ${className}`}
      title={status === 'idle' ? title : feedback}
    >
      {status === 'error' ? <CircleAlert size={size} /> : status === 'copied' ? <Check size={size} className={label ? '' : 'text-accent'} /> : icon ?? <Copy size={size} />}
      {label && <span>{status === 'idle' ? label : feedback}</span>}
      {!label && status !== 'idle' && <span role="status" className="sr-only">{feedback}</span>}
    </button>
  );
}
