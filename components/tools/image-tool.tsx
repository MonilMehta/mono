'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Lock, Unlock } from 'lucide-react';
import { CopyButton } from '@/components/copy-button';
import { formatBytes } from '@/lib/json-utils';
import { asDataUrl, exportImage, imageFormats, type ImageFormat } from '@/lib/image-export';
import { extractColors, hexToHsl, hexToRgb } from '@/lib/image-palette';
import { ImageIntake } from './image-intake';
import type { ToolProps } from '@/lib/paste-routing';
import styles from './workbench.module.css';

const presets = [
  ['Open Graph', 1200, 630], ['Square', 1080, 1080], ['Story', 1080, 1920],
  ['Dribbble', 1600, 1200], ['Full HD', 1920, 1080], ['4K UHD', 3840, 2160],
] as const;

type Source = { file: File; image: HTMLImageElement };

export default function ImageTool({ initial }: ToolProps) {
  const [file, setFile] = useState(initial?.file);
  const [source, setSource] = useState<Source | null>(null);
  const [error, setError] = useState('');
  const picker = useRef<HTMLInputElement>(null);

  function open(next?: File) {
    setSource(null);
    setError('');
    setFile(next);
  }

  useEffect(() => {
    if (!file) return;
    let current = true;
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => { if (current) setSource({ file, image }); };
    image.onerror = () => {
      if (current) { setError('This browser could not read that image. Try PNG, JPEG, WebP, GIF, AVIF, or SVG.'); setFile(undefined); }
    };
    image.src = url;
    return () => { current = false; URL.revokeObjectURL(url); };
  }, [file]);

  return <div className={styles.workspace}>
    <header className={styles.heading}><h1>Image converter</h1><span>Local processing</span></header>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {!source ? (file ? <p role="status">Opening {file.name}…</p> : <ImageIntake onFile={open} />) :
      <section className={styles.editor} onDragOver={event => event.preventDefault()} onDrop={event => {
        event.preventDefault();
        if (event.dataTransfer.files.length === 1) open(event.dataTransfer.files[0]);
        else setError('Drop one image at a time.');
      }}>
        <ImageEditor source={source} />
        <div className={styles.actions}>
          <button className={styles.button} onClick={() => picker.current?.click()}>Replace image</button>
          <button className={styles.button} onClick={() => open()}>Clear</button>
          <input ref={picker} type="file" hidden accept="image/*" aria-label="Replace image file" onChange={event => {
            if (event.target.files?.[0]) open(event.target.files[0]);
            event.target.value = '';
          }} />
        </div>
      </section>}
  </div>;
}

function ImageEditor({ source: { image, file } }: { source: Source }) {
  const [tab, setTab] = useState<'export' | 'palette'>('export');
  const [format, setFormat] = useState<ImageFormat>('png');
  const [width, setWidth] = useState(String(image.naturalWidth));
  const [height, setHeight] = useState(String(image.naturalHeight));
  const [locked, setLocked] = useState(true);
  const [iconSize, setIconSize] = useState(64);
  const [quality, setQuality] = useState(82);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [result, setResult] = useState<{ blob: Blob; url: string; name: string } | null>(null);
  const job = useRef<AbortController | null>(null);
  useEffect(() => () => job.current?.abort(), []);
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);

  function resetResult() { setResult(null); setCopied(''); setError(''); }
  function resize(value: string, axis: 'width' | 'height') {
    resetResult();
    if (axis === 'width') {
      setWidth(value);
      if (locked) setHeight(value && String(Math.max(1, Math.round(Number(value) * image.naturalHeight / image.naturalWidth))));
    } else {
      setHeight(value);
      if (locked) setWidth(value && String(Math.max(1, Math.round(Number(value) * image.naturalWidth / image.naturalHeight))));
    }
  }
  async function convert() {
    resetResult();
    const controller = new AbortController();
    job.current = controller;
    setBusy(true);
    try {
      const w = format === 'ico' ? iconSize : Number(width);
      const h = format === 'ico' ? iconSize : Number(height);
      const blob = await exportImage(image, format, w, h, quality, controller.signal);
      if (controller.signal.aborted) return;
      const base = file.name.replace(/\.[^.]+$/, '') || 'image';
      setResult({ blob, url: URL.createObjectURL(blob), name: `${base}-${w}x${h}.${format}` });
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Export failed.');
    } finally { if (!controller.signal.aborted) setBusy(false); }
  }
  async function copyData(original: boolean) {
    try {
      const blob = original ? file : result?.blob;
      if (!blob) return;
      const text = blob.type.startsWith('text/') ? await blob.text() : await asDataUrl(blob);
      await navigator.clipboard.writeText(text);
      setCopied(original ? 'original' : 'export');
    } catch { setError('Clipboard access failed. Try the download instead.'); }
  }

  const preview = result?.blob.type.startsWith('image/') ? result.url : image.src;
  return <div className={styles.panel}>
    <div className={styles.split}>
      <div className={styles.preview}><img alt={`Preview of ${file.name}`} src={tab === 'palette' ? image.src : preview} /></div>
      <div className={styles.settings}>
        <div className={styles.filters}>
          <button aria-pressed={tab === 'export'} onClick={() => setTab('export')}>Export</button>
          <button aria-pressed={tab === 'palette'} onClick={() => setTab('palette')}>Color palette</button>
        </div>
        {tab === 'palette' ? <Palette image={image} /> : <>
          <fieldset disabled={busy} className={styles.editor}>
            <label>Output format<select value={format} onChange={event => { setFormat(event.target.value as ImageFormat); resetResult(); }}>
              {Object.entries(imageFormats).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
            {format === 'svg' && <p className={styles.hint}>Trace up to 16 colors into editable paths. Best for logos and flat artwork.</p>}
            {format === 'ico' ? <label>Icon size<select value={iconSize} onChange={event => { setIconSize(Number(event.target.value)); resetResult(); }}>
              {[16, 32, 48, 64, 128, 256].map(n => <option key={n} value={n}>{n} × {n} px</option>)}
            </select></label> : <>
              <div className={styles.row}>
                <label>Width (px)<input type="number" min="1" value={width} onChange={event => resize(event.target.value, 'width')} /></label>
                <button className={styles.button} aria-label="Lock aspect ratio" aria-pressed={locked} onClick={() => {
                  if (!locked) { setHeight(String(Math.max(1, Math.round(Number(width) * image.naturalHeight / image.naturalWidth)))); resetResult(); }
                  setLocked(!locked);
                }}>{locked ? <Lock size={15} /> : <Unlock size={15} />}</button>
                <label>Height (px)<input type="number" min="1" value={height} onChange={event => resize(event.target.value, 'height')} /></label>
              </div>
              <label>Size preset<select value="" onChange={event => {
                const [w, h] = event.target.value.split('x');
                setWidth(w); setHeight(h); setLocked(false); resetResult();
              }}><option value="" disabled>Choose a size…</option>
                <option value={`${image.naturalWidth}x${image.naturalHeight}`}>Original dimensions</option>
                {presets.map(([label, w, h]) => <option key={label} value={`${w}x${h}`}>{label} · {w} × {h}</option>)}
              </select></label>
            </>}
            {['jpg', 'webp'].includes(format) && <label>Quality · {quality}%<input type="range" min={10} max={100} value={quality} onChange={event => { setQuality(Number(event.target.value)); resetResult(); }} /></label>}
            <button className={styles.primary} disabled={busy} onClick={convert}>{busy ? 'Converting…' : `Convert to ${imageFormats[format]}`}</button>
          </fieldset>
          {result && <div className={styles.result}>
            <p role="status" className={styles.mono}>{formatBytes(file.size)} → {formatBytes(result.blob.size)}</p>
            <a className={styles.primary} href={result.url} download={result.name}><Download size={15} />Download .{format}</a>
            <button className={styles.button} onClick={() => copyData(false)}>{copied === 'export' ? 'Copied' : result.blob.type.startsWith('text/') ? 'Copy output' : 'Copy output data URL'}</button>
          </div>}
        </>}
        {error && <p role="alert" className={styles.error}>{error}</p>}
      </div>
    </div>
    <div className={styles.info}><div><strong>{file.name}</strong><p className={styles.mono}>{image.naturalWidth} × {image.naturalHeight} px · {formatBytes(file.size)} · Still image export</p></div>
      <button className={styles.button} onClick={() => copyData(true)}>{copied === 'original' ? 'Copied' : 'Copy source data URL'}</button>
    </div>
  </div>;
}

function Palette({ image }: { image: HTMLImageElement }) {
  const colors = useMemo(() => { try { return extractColors(image); } catch { return []; } }, [image]);
  const [notation, setNotation] = useState('hex');
  return <>
    <label>Color notation<select value={notation} onChange={event => setNotation(event.target.value)}><option>hex</option><option>rgb</option><option>hsl</option></select></label>
    {colors.map(hex => {
      const rgb = hexToRgb(hex)!;
      const text = notation === 'hex' ? hex : notation === 'hsl' ? hexToHsl(hex) : `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
      return <div key={hex} className="flex items-center gap-3"><span className="size-8 rounded-md border" style={{ background: hex }} /><code className="flex-1 text-sm">{text}</code><CopyButton text={text} title={`Copy ${text}`} /></div>;
    })}
    {!colors.length && <p className={styles.hint}>No visible colors could be sampled.</p>}
  </>;
}
