'use client';

import { ChoiceGroup } from '@/components/choice-group';
import { countLabel } from '@/lib/svg-draw';
import { play, still } from '@/components/motion';
import { useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Lock, Unlock } from 'lucide-react';
import { CopyButton } from '@/components/copy-button';
import { formatBytes } from '@/lib/json-utils';
import { asDataUrl, exportImage, imageFormats, imageSizeError, type ImageFit, type ImageFormat } from '@/lib/image-export';
import { extractColors, hexToHsl, hexToRgb } from '@/lib/image-palette';
import { editDimension, hasDifferentRatio, sizeDraft, sizePresets } from '@/lib/image-sizing';
import { ImageIntake } from './image-intake';
import type { ToolProps } from '@/lib/paste-routing';
import styles from './workbench.module.css';

const fitOptions = [
  ['contain', 'Fit', 'Keep the whole image and pad the edges'],
  ['cover', 'Crop', 'Fill the frame and crop the edges'],
  ['stretch', 'Stretch', 'Stretch the image to fill the frame'],
] as const;

type Source = { file: File; image: HTMLImageElement };

export default function ImageTool({ initial }: ToolProps) {
  const [pending, setPending] = useState(initial?.file);
  const [source, setSource] = useState<Source | null>(null);
  const [error, setError] = useState('');
  const picker = useRef<HTMLInputElement>(null);

  function open(next?: File) {
    if (!next) setSource(null);
    setError('');
    setPending(next);
  }

  // Keep the last usable image and its export until a replacement decodes.
  useEffect(() => () => { if (source) URL.revokeObjectURL(source.image.src); }, [source]);
  useEffect(() => {
    if (!pending) return;
    const url = URL.createObjectURL(pending);
    const image = new Image();
    let loaded = false;
    function fail() {
      setError('This browser could not read that image. Try PNG, JPEG, WebP, GIF, AVIF, or SVG.');
      setPending(undefined);
    }
    image.onload = () => {
      if (!image.naturalWidth || !image.naturalHeight) return fail();
      loaded = true;
      setSource({ file: pending, image });
      setPending(undefined);
    };
    image.onerror = fail;
    image.src = url;
    return () => {
      image.onload = image.onerror = null;
      if (!loaded) URL.revokeObjectURL(url);
    };
  }, [pending]);

  return <div className={styles.workspace}>
    <header className="workspace-masthead"><div><h1>Image converter</h1><p>Resize, trace and export images. Nothing leaves this device.</p></div></header>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {pending && <p role="status">Opening {pending.name}…</p>}
    {!source ? !pending && <ImageIntake onFile={open} /> :
      <section className={styles.editor} onDragOver={event => event.preventDefault()} onDrop={event => {
        event.preventDefault();
        if (event.dataTransfer.files.length === 1) open(event.dataTransfer.files[0]);
        else setError('Drop one image at a time.');
      }}>
        <ImageEditor key={source.image.src} source={source} />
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
  const original = { width: image.naturalWidth, height: image.naturalHeight };
  const [tab, setTab] = useState<'export' | 'palette'>('export');
  const [format, setFormat] = useState<ImageFormat>('png');
  const [size, setSize] = useState(() => sizeDraft(original));
  const [fit, setFit] = useState<ImageFit>('contain');
  const [iconSize, setIconSize] = useState(64);
  const [quality, setQuality] = useState(82);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [result, setResult] = useState<{ blob: Blob; url: string; name: string } | null>(null);
  const job = useRef<AbortController | null>(null);
  useEffect(() => () => job.current?.abort(), []);
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);

  const locked = !!size.ratio;
  const output = format === 'ico' ? { width: iconSize, height: iconSize }
    : { width: Number(size.width), height: Number(size.height) };
  const sizeError = imageSizeError(output.width, output.height);
  const presets = sizePresets(original);
  const preset = presets.find(p => p.width === output.width && p.height === output.height);
  const showFit = format !== 'ico' && !sizeError && hasDifferentRatio(original, output);
  const mode = format === 'ico' ? 'contain' : showFit ? fit : 'stretch';

  function resetResult() { setResult(null); setCopied(''); setError(''); }
  function resize(value: string, axis: 'width' | 'height') {
    setSize(previous => editDimension(previous, axis, value));
    resetResult();
  }
  async function convert() {
    if (sizeError || busy) return;
    resetResult();
    const controller = new AbortController();
    job.current = controller;
    setBusy(true);
    try {
      const { width, height } = output;
      const blob = await exportImage(image, format, width, height, quality, controller.signal, mode);
      if (controller.signal.aborted) return;
      const base = file.name.replace(/\.[^.]+$/, '') || 'image';
      setResult({ blob, url: URL.createObjectURL(blob), name: `${base}-${width}x${height}.${format}` });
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

  const sourcePreview = tab === 'palette' || !!sizeError;
  const preview = sourcePreview ? original : output;
  const rendered = !sourcePreview && result?.blob.type.startsWith('image/') ? result.url : null;
  const caption = `${sourcePreview ? 'Source' : 'Output'} · ${preview.width} × ${preview.height} px`;
  const picture = useRef<HTMLImageElement>(null);
  const bytes = useRef<HTMLSpanElement>(null);
  const last = useRef<string>(undefined);
  useLayoutEffect(() => {
    if (!result || last.current === result.url) return;
    last.current = result.url;
    const node = picture.current;
    if (!node || sourcePreview || still() || preview.width * preview.height > 16_000_000 ||
        image.naturalWidth * image.naturalHeight > 16_000_000) return;
    const box = node.getBoundingClientRect();
    if (!box.width || box.top >= innerHeight || box.bottom <= 0) return;
    const count = () => countLabel(bytes.current, 450,
      p => `${caption} · ${formatBytes(Math.round(file.size + (result.blob.size - file.size) * p))}`);
    if (!rendered) return count();

    const layer = image.cloneNode() as HTMLImageElement;
    layer.style.cssText = node.style.cssText;
    layer.className = 'absolute pointer-events-none';
    layer.setAttribute('aria-hidden', 'true');
    layer.style.objectFit = mode === 'stretch' ? 'fill' : mode;
    node.after(layer);
    let wipe: Animation | undefined;
    let stop: (() => void) | undefined;
    node.decode().then(() => {
      if (!layer.isConnected || still()) return layer.remove();
      wipe = play(layer, { clipPath: ['inset(0 0 0 0%)', 'inset(0 0 0 100%)'] }, { duration: 450, easing: 'ease-in-out' });
      if (wipe) wipe.onfinish = wipe.oncancel = () => layer.remove();
      else layer.remove();
      stop = count();
    }, () => layer.remove());
    return () => { wipe?.cancel(); layer.remove(); stop?.(); };
  }, [result, caption, sourcePreview, rendered, image, file.size, mode, preview.width, preview.height]);

  return <div className={styles.panel}>
    <div className={styles.split}>
      <figure className={styles.preview}>
        <div className={`relative ${styles.previewStage}`}>
          <img ref={picture} alt={`Preview of ${file.name}`} src={rendered ?? image.src}
            style={{
              width: `min(100cqw, ${preview.width}px, ${100 * preview.width / preview.height}cqh)`,
              aspectRatio: `${preview.width} / ${preview.height}`,
              objectFit: sourcePreview || rendered || mode === 'stretch' ? 'fill' : mode,
              background: !sourcePreview && (format === 'jpg' || format === 'bmp') ? 'white' : undefined,
            }} />
        </div>
        <figcaption className={`relative ${styles.mono}`}>
          <span ref={bytes}>{caption}{!sourcePreview && result && ` · ${formatBytes(result.blob.size)}`}</span>
        </figcaption>
      </figure>
      <div className={styles.settings}>
        <ChoiceGroup className={styles.filters} aria-label="Image tools">
          <button aria-pressed={tab === 'export'} onClick={() => setTab('export')}>Export</button>
          <button aria-pressed={tab === 'palette'} onClick={() => setTab('palette')}>Color palette</button>
        </ChoiceGroup>
        {tab === 'palette' ? <Palette image={image} /> : <>
          <fieldset disabled={busy} className={styles.editor}>
            <label>Output format<select value={format} onChange={event => { setFormat(event.target.value as ImageFormat); resetResult(); }}>
              {Object.entries(imageFormats).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
            {format === 'svg' && <p className={styles.hint}>Trace up to 16 colors into editable paths. Best for logos and flat artwork.</p>}
            {format === 'ico' ? <label>Icon size<select value={iconSize} onChange={event => { setIconSize(Number(event.target.value)); resetResult(); }}>
              {[16, 32, 48, 64, 128, 256].map(n => <option key={n} value={n}>{n} × {n} px</option>)}
            </select></label> : <>
              <label>Size preset<select value={preset?.name ?? ''} onChange={event => {
                const next = presets.find(p => p.name === event.target.value);
                if (next) { setSize(sizeDraft(next, locked)); resetResult(); }
              }}><option value="" disabled>Custom</option>
                {presets.map(p => <option key={p.name} value={p.name}>{p.name} · {p.width} × {p.height}</option>)}
              </select></label>
              <div className={styles.row}>
                <label>Width (px)<input type="number" inputMode="numeric" required min="1" max="16384"
                  value={size.width} onChange={event => resize(event.target.value, 'width')} /></label>
                <button className={styles.button} aria-label="Lock aspect ratio" aria-pressed={locked}
                  title={locked ? 'Unlock aspect ratio' : 'Lock current aspect ratio'} disabled={!locked && !!sizeError}
                  onClick={() => setSize({ ...size, ratio: locked ? null : output })}>
                  {locked ? <Lock size={15} /> : <Unlock size={15} />}
                </button>
                <label>Height (px)<input type="number" inputMode="numeric" required min="1" max="16384"
                  value={size.height} onChange={event => resize(event.target.value, 'height')} /></label>
              </div>
              {sizeError && <p role="alert" className={styles.error}>{sizeError}</p>}
              {showFit && <ChoiceGroup className={styles.fit} aria-label="Image fit">
                {fitOptions.map(([mode, label, title]) =>
                  <button key={mode} aria-pressed={fit === mode} title={title}
                    onClick={() => { if (fit !== mode) { setFit(mode); resetResult(); } }}>{label}</button>)}
              </ChoiceGroup>}
            </>}
            {['jpg', 'webp'].includes(format) && <label>Quality · {quality}%<input type="range" min={10} max={100} value={quality} onChange={event => { setQuality(Number(event.target.value)); resetResult(); }} /></label>}
            {!result && <button className={styles.primary} disabled={busy || !!sizeError} onClick={convert}>{busy ? 'Converting…' : `Convert to ${imageFormats[format]}`}</button>}
          </fieldset>
          {result && <div className={styles.download}>
            <a className={styles.primary} href={result.url} download={result.name}><Download size={15} />Download .{format}</a>
            <p role="status" className={styles.mono}>{formatBytes(file.size)} → {formatBytes(result.blob.size)}</p>
            <button className={styles.button} onClick={() => copyData(false)}>{copied === 'export' ? 'Copied' : result.blob.type.startsWith('text/') ? 'Copy output' : 'Copy output data URL'}</button>
          </div>}
        </>}
        {error && <p role="alert" className={styles.error}>{error}</p>}
      </div>
    </div>
    <div className={styles.info}><div><strong>{file.name}</strong><p className={styles.mono}>Source · {original.width} × {original.height} px · {formatBytes(file.size)} · Still image export</p></div>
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
