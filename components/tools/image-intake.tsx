'use client';

import { useRef, useState } from 'react';
import { ArrowUpRight, Plus } from 'lucide-react';
import styles from './workbench.module.css';

export function ImageIntake({ onFile }: { onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');

  function choose(files: FileList | null) {
    setError('');
    if (!files?.length) return;
    if (files.length > 1) return setError('Choose one image at a time.');
    onFile(files[0]);
  }

  async function useSample() {
    try {
      const response = await fetch('/studio-assets/landscape.jpg');
      if (!response.ok) throw new Error();
      onFile(new File([await response.blob()], 'landscape.jpg', { type: 'image/jpeg' }));
    } catch {
      setError('The sample could not be loaded. Choose a local image.');
    }
  }

  return <section className={styles.intake} data-dragging={dragging}
    onDragOver={event => { event.preventDefault(); setDragging(true); }}
    onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
    onDrop={event => { event.preventDefault(); setDragging(false); choose(event.dataTransfer.files); }}>
    <div className={styles.intakeContent}>
      <h2>{dragging ? 'Release your image.' : 'Drop an image.'}</h2>
      <p>Resize it, trace it, or export it for the web.</p>
      <div className={styles.actions}>
        <button className={styles.choose} onClick={() => input.current?.click()}><Plus size={16} /> Choose image</button>
        <button className={styles.sample} onClick={useSample}>Try a sample <ArrowUpRight size={14} /></button>
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
    <div className={styles.print} aria-hidden="true">
      <img src="/studio-assets/landscape.jpg" alt="" />
      <div><span>landscape.jpg</span><span>↗</span></div>
    </div>
    <input aria-label="Choose image file" ref={input} type="file" accept="image/*" hidden onChange={event => { choose(event.target.files); event.target.value = ''; }} />
  </section>;
}
