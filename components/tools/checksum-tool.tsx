'use client';
import { play, still, visible } from '@/components/motion';

import type { ToolProps } from '@/lib/paste-routing';

import { useEffect, useRef, useState } from 'react';
import { FileUp } from 'lucide-react';
import { CopyButton } from '@/components/copy-button';
import { fileDigest, matchesChecksum } from '@/lib/file-digest';
import { formatBytes } from '@/lib/json-utils';
import styles from './workbench.module.css';

export default function ChecksumTool({ initial }: ToolProps) {
  const [file, setFile] = useState(initial?.file);
  const [algorithm, setAlgorithm] = useState('SHA-256');
  const [expected, setExpected] = useState('');
  const [result, setResult] = useState<{ hex: string; sri: string }>();
  const [error, setError] = useState('');
  const [dropError, setDropError] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const status = useRef<HTMLElement>(null);
  const digest = useRef<HTMLElement>(null);
  const value = expected.trim();
  const match = result && matchesChecksum(value, result);
  const complete = result && value.length === (value.includes('-') ? result.sri.length : result.hex.length);
  const verdict = match ? 'match' : complete ? 'miss' : '';
  const format = match && value === result?.sri ? 'sri' : 'hex';
  useEffect(() => {
    if (!verdict || still()) return;
    if (verdict === 'miss' && status.current && visible(status.current)) {
      const shake = play(status.current, { transform: [0, -3, 3, -3, 3, 0].map(x => `translateX(${x}px)`) },
        { duration: 260, easing: 'ease-in-out' });
      return () => shake?.cancel();
    }
    const node = digest.current;
    if (!node || !visible(node)) return;
    const line = document.createElement('span');
    line.ariaHidden = 'true';
    line.className = 'absolute bottom-0 left-0 h-px w-full origin-left bg-current pointer-events-none';
    node.append(line);
    const run = play(line, { transform: ['scaleX(0)', 'scaleX(1)', 'scaleX(1)'], opacity: [1, 1, 0] }, { duration: 420, easing: 'ease-in-out' });
    if (run) run.onfinish = run.oncancel = () => line.remove();
    else line.remove();
    return () => { run?.cancel(); line.remove(); };
  }, [verdict, result, format]);

  function choose(files: FileList | null) {
    if (!files?.length) return;
    if (files.length > 1) return setDropError('Choose one file at a time.');
    setDropError('');
    setFile(files[0]);
  }

  useEffect(() => {
    let active = true;
    setResult(undefined);
    setError('');
    if (file) {
      async function hash(source: File) {
        try {
          const digest = await fileDigest(source, algorithm);
          if (active) setResult(digest);
        } catch { if (active) setError('The file could not be hashed. Use HTTPS or localhost and try a smaller file.'); }
      }
      void hash(file);
    }
    return () => { active = false; };
  }, [file, algorithm]);

  return <section className={`${styles.panel} ${styles.split}`}>
    <button className={styles.fileDrop} onClick={() => input.current?.click()} onDragOver={event => event.preventDefault()} onDrop={event => {
      event.preventDefault();
      choose(event.dataTransfer.files);
    }}><FileUp size={34} strokeWidth={1.3} /><strong>{file?.name ?? 'Drop a file.'}</strong><span>{file ? `${formatBytes(file.size)} · Click to replace` : 'or choose one from your device'}</span></button>
    <input type="file" hidden ref={input} aria-label="Choose file to hash" onChange={event => { choose(event.target.files); event.target.value = ''; }} />
    <div className={styles.settings}>
      <label>Hash algorithm<select value={algorithm} onChange={event => setAlgorithm(event.target.value)}>{['SHA-256','SHA-384','SHA-512'].map(value => <option key={value}>{value}</option>)}</select></label>
      <label>Expected checksum<input placeholder="Paste a hex or SRI digest" value={expected} onChange={event => setExpected(event.target.value)} /></label>
      {dropError && <p className={styles.error} role="alert">{dropError}</p>}
      {file && !result && !error && <p role="status">Calculating checksum…</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {result && <>
        {expected.trim() && <strong ref={status} role="status">{match ? 'Checksums match' : 'Checksum mismatch'}</strong>}
        {Object.entries({ 'Hex digest': result.hex, 'Subresource integrity': result.sri }).map(([label, text]) =>
          <div className={styles.result} key={label}><div className="flex items-center justify-between"><strong>{label}</strong><CopyButton text={text} title={`Copy ${label}`} /></div><code ref={match && result[format] === text ? digest : null} className={`relative ${styles.hash}`}>{text}</code></div>)}
      </>}
    </div>
  </section>;
}
