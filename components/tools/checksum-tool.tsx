'use client';

import type { ToolProps } from '@/lib/paste-routing';

import { useEffect, useRef, useState } from 'react';
import { FileUp } from 'lucide-react';
import { CopyButton } from '@/components/copy-button';
import { formatBytes } from '@/lib/json-utils';
import styles from './workbench.module.css';

export default function ChecksumTool({ initial }: ToolProps) {
  const [file, setFile] = useState(initial?.file);
  const [algorithm, setAlgorithm] = useState('SHA-256');
  const [expected, setExpected] = useState('');
  const [result, setResult] = useState<{ hex: string; sri: string }>();
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    setResult(undefined);
    setError('');
    if (file) {
      async function hash(source: File) {
        try {
          const digest = await crypto.subtle.digest(algorithm, await source.arrayBuffer());
          const bytes = new Uint8Array(digest);
          const hex = Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
          const sri = algorithm.replace('-', '').toLowerCase() + '-' + btoa(String.fromCharCode(...bytes));
          if (active) setResult({ hex, sri });
        } catch { if (active) setError('The file could not be hashed. Use HTTPS or localhost and try a smaller file.'); }
      }
      void hash(file);
    }
    return () => { active = false; };
  }, [file, algorithm]);

  return <section className={`${styles.panel} ${styles.split}`}>
    <button className={styles.fileDrop} onClick={() => input.current?.click()} onDragOver={event => event.preventDefault()} onDrop={event => {
      event.preventDefault();
      if (event.dataTransfer.files[0]) setFile(event.dataTransfer.files[0]);
    }}><FileUp size={34} strokeWidth={1.3} /><strong>{file?.name ?? 'Drop a file.'}</strong><span>{file ? `${formatBytes(file.size)} · Click to replace` : 'or choose one from your device'}</span></button>
    <input type="file" hidden ref={input} aria-label="Choose file to hash" onChange={event => { if (event.target.files?.[0]) setFile(event.target.files[0]); event.target.value = ''; }} />
    <div className={styles.settings}>
      <label>Hash algorithm<select value={algorithm} onChange={event => setAlgorithm(event.target.value)}>{['SHA-256','SHA-384','SHA-512'].map(value => <option key={value}>{value}</option>)}</select></label>
      <label>Expected checksum<input placeholder="Paste a hex digest to compare" value={expected} onChange={event => setExpected(event.target.value)} /></label>
      {file && !result && !error && <p role="status">Calculating checksum…</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {result && <>
        {expected.trim() && <strong role="status">{expected.trim().toLowerCase() === result.hex ? 'Checksums match' : 'Checksum mismatch'}</strong>}
        {Object.entries({ 'Hex digest': result.hex, 'Subresource integrity': result.sri }).map(([label, text]) =>
          <div className={styles.result} key={label}><div className="flex items-center justify-between"><strong>{label}</strong><CopyButton text={text} title={`Copy ${label}`} /></div><code className={styles.hash}>{text}</code></div>)}
      </>}
    </div>
  </section>;
}
