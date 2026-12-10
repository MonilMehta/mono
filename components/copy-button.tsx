'use client';

import { useState, type ReactNode } from 'react';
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
  const [status, setStatus] = useState<'idle' | 'copied' | 'error'>('idle');

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(typeof text === 'function' ? text() : text);
      setStatus('copied');
    } catch {
      setStatus('error');
    }
    setTimeout(() => setStatus('idle'), 1800);
  }
  const feedback = status === 'copied' ? 'Copied' : 'Clipboard unavailable';

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`p-2 rounded-lg hover:bg-secondary transition-colors text-muted-foreground hover:text-foreground ${className}`}
      title={status === 'idle' ? title : feedback}
    >
      {status === 'error' ? <CircleAlert size={size} /> : status === 'copied' ? <Check size={size} className={label ? '' : 'text-accent'} /> : icon ?? <Copy size={size} />}
      {label && <span>{status === 'idle' ? label : feedback}</span>}
      {!label && status !== 'idle' && <span role="status" className="sr-only">{feedback}</span>}
    </button>
  );
}
