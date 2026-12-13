'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Trash2, X } from 'lucide-react';
import { detectText, type ToolProps } from '@/lib/paste-routing';
import { getTool } from '@/lib/tools-registry';

type Props = {
  task: { text: string; image?: Blob; imageUrl?: string };
  onSave: (value: string) => void;
  onClose: () => void;
  onDelete: () => void;
  openTool: NonNullable<ToolProps['openTool']>;
};

export function TaskEditor({ task, onSave, onClose, onDelete, openTool }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState(task.text);
  const tool = task.image ? 'image' : detectText(text);
  const valid = Boolean(text.trim());
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  function save() {
    if (text !== task.text) onSave(text.trim());
    onClose();
  }

  function sendToTool() {
    save();
    if (task.image) {
      const file = task.image instanceof File ? task.image : new File([task.image], 'attachment', { type: task.image.type });
      openTool('image', { file });
    } else {
      openTool(tool, { text });
    }
  }

  return (
    <dialog ref={dialog} className="task-editor" aria-labelledby="edit-task-title" onCancel={onClose}>
      <div className="flex items-center justify-between">
        <h2 id="edit-task-title" className="text-xl font-semibold tracking-tight">Edit task</h2>
        <button onClick={onClose} aria-label="Close editor" className="rounded-lg p-2 hover:bg-secondary"><X size={18} /></button>
      </div>
      {task.imageUrl && <img src={task.imageUrl} className="mx-auto mt-3 max-h-[35dvh] rounded-xl object-contain" alt="Task attachment" />}
      <textarea autoFocus value={text} aria-label="Task text" onChange={event => setText(event.target.value)}
        onKeyDown={event => { if (valid && (event.metaKey || event.ctrlKey) && event.key === 'Enter') save(); }} />
      <div className="flex flex-wrap items-center justify-end gap-3 text-sm">
        <button className="mr-auto flex items-center gap-1 py-2 text-primary disabled:opacity-50" disabled={!valid} onClick={sendToTool}>
          {task.text === text ? 'Open' : 'Save & open'} in {getTool(tool)?.label} <ArrowUpRight size={15} />
        </button>
        <button className="flex items-center gap-1 py-2 text-destructive" onClick={onDelete}><Trash2 size={15} />Delete</button>
        <button className="px-2 py-2" onClick={onClose}>Cancel</button>
        <button className="gum-button px-4 py-2 disabled:opacity-50" onClick={save} disabled={!valid}>Save changes</button>
      </div>
    </dialog>
  );
}
