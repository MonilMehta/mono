'use client';

import type { LucideIcon } from 'lucide-react';

interface ToolCardProps {
  children: React.ReactNode;
  className?: string;
  minHeight?: string;
  /** An editor or its result: takes the height the window has left. */
  fill?: boolean;
}

export function ToolCard({ children, className = '', minHeight = 'min-h-64', fill }: ToolCardProps) {
  return (
    <div
      className={`surface-panel overflow-hidden flex flex-col ${fill ? 'min-h-80 fills' : minHeight} ${className}`}
    >
      {children}
    </div>
  );
}

interface ToolTextareaProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  mono?: boolean;
  label?: string;
}

export function ToolTextarea({ value, onChange, placeholder, className = '', mono = true, label = 'Input' }: ToolTextareaProps) {
  return (
    <textarea
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={`flex-1 resize-none bg-transparent px-6 py-5 text-[15px] leading-7 placeholder-muted-foreground focus:outline-none selection:bg-primary/30 ${mono ? 'font-mono' : 'font-sans'} ${className}`}
    />
  );
}

interface ToolBarProps {
  children: React.ReactNode;
}

export function ToolBar({ children }: ToolBarProps) {
  return (
    <div className="tool-bar flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 py-3.5">
      {children}
    </div>
  );
}

interface ToolSectionProps {
  title?: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function ToolSection({ title, description, actions, children, className = '' }: ToolSectionProps) {
  return (
    <div className={`space-y-3 ${className}`}>
      {(title || actions) && (
        <div className="flex items-end justify-between gap-4 px-0.5">
          <div className="min-w-0">
            {title && <h3 className="text-base font-medium tracking-tight text-foreground">{title}</h3>}
            {description && <p className="mt-0.5 text-sm leading-5 text-muted-foreground">{description}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </div>
  );
}

interface ToolChipProps {
  active?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
  className?: string;
}

export function ToolChip({ active, onClick, children, className = '' }: ToolChipProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`h-9 px-3.5 text-[13px] font-medium transition-colors ${
        active
          ? 'bg-primary text-primary-foreground'
          : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
      } ${className}`}
    >
      {children}
    </button>
  );
}

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  className?: string;
}

export function EmptyState({ icon: Icon, title, description, className = '' }: EmptyStateProps) {
  return (
    <div className={`empty-canvas ${className}`}>
      {Icon && <Icon size={26} strokeWidth={1.75} />}
      <p>{title}</p>
      {description && <span>{description}</span>}
    </div>
  );
}
