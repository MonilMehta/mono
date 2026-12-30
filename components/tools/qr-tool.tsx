'use client';

import { still } from '@/components/motion';
import { bulkChange, printOrder } from '@/lib/qr-modules';
import { useLayoutEffect, useRef, useState } from 'react';
import { Download, QrCode } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { EmptyState } from '@/components/tool-card';
import type { ToolProps } from '@/lib/paste-routing';
import styles from './workbench.module.css';

export default function QrTool({ initial }: ToolProps) {
  const [text, setText] = useState(initial?.text ?? '');
  const [size, setSize] = useState(1024);
  const [error, setError] = useState('');
  const svg = useRef<SVGSVGElement>(null);
  const bytes = new TextEncoder().encode(text).length;
  // Match qrcode.react's numeric, alphanumeric and byte encodings at level M.
  const limit = /^\d+$/.test(text) ? 5596 : /^[A-Z0-9 $%*+.\/:-]+$/.test(text) ? 3391 : 2331;
  const valid = !!text.trim() && bytes <= limit;

  const previous = useRef({ text, path: '', size: 0 });
  useLayoutEffect(() => {
    if (initial?.text) edit(initial.text);
  }, [initial]);

  useLayoutEffect(() => {
    const node = svg.current;
    const old = previous.current;
    const size = node?.viewBox.baseVal.width ?? 0;
    const path = node?.querySelector('path:last-of-type')?.getAttribute('d') ?? '';
    previous.current = { text, size, path };
    if (!node || !path || size > 105 || old.text.length > 5600 || still() || !bulkChange(old.text, text)) return;
    const box = node.getBoundingClientRect();
    if (!box.width || box.bottom <= 0 || box.top >= innerHeight) return;

    const layer = document.createElement('canvas');
    layer.width = layer.height = size;
    const ctx = layer.getContext('2d');
    if (!ctx) return;
    ctx.fill(new Path2D(path));
    const next = ctx.getImageData(0, 0, size, size).data;
    ctx.clearRect(0, 0, size, size);
    if (size === old.size) ctx.fill(new Path2D(old.path));
    const rings = printOrder(next, ctx.getImageData(0, 0, size, size).data);
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, size, size);
    layer.className = 'absolute inset-0 w-full h-full pointer-events-none';
    layer.style.imageRendering = 'pixelated';
    layer.setAttribute('aria-hidden', 'true');
    node.after(layer);
    const start = performance.now();
    let index = 0, frame = 0;
    const print = (now: number) => {
      const end = Math.min(rings.length, Math.floor((now - start) / 420 * rings.length));
      while (index < end) {
        for (const i of rings[index++]) ctx.clearRect(i % size, Math.floor(i / size), 1, 1);
      }
      if (index < rings.length && !still()) frame = requestAnimationFrame(print);
      else layer.remove();
    };
    frame = requestAnimationFrame(print);
    return () => { cancelAnimationFrame(frame); layer.remove(); };
  }, [text]);

  function edit(value: string) {
    setError('');
    setText(value);
  }

  async function download(format: 'png' | 'svg') {
    if (!svg.current) return;
    setError('');
    const markup = new XMLSerializer().serializeToString(svg.current);
    const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }));
    try {
      const link = document.createElement('a');
      link.download = `mono-qr.${format}`;
      link.href = url;
      if (format === 'png') {
        const image = new Image();
        image.src = url;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const context = canvas.getContext('2d');
        if (!context) throw new Error();
        context.drawImage(image, 0, 0, size, size);
        link.href = canvas.toDataURL('image/png');
      }
      link.click();
    } catch {
      setError('Could not create the file. Try another size or format.');
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  return (
    <section className={`${styles.panel} ${styles.split}`}>
      <div className={styles.settings}>
        <div className="flex items-center justify-between gap-2 text-sm font-medium">
          <label htmlFor="qr-input">Link or text</label>
          {text ? <button onClick={() => edit('')} className="text-muted-foreground">Clear</button> :
            <button className="text-primary" onClick={() => edit('https://mono.monilmehta.com/')}>Try a sample</button>}
        </div>
        <textarea id="qr-input" value={text} spellCheck={false} onChange={event => edit(event.target.value)}
          placeholder="Paste a URL, deep link, or message…" className="min-h-36 resize-y rounded-xl border bg-background p-4 font-mono text-sm" />
        <p role="status" className={bytes > limit ? styles.error : styles.hint}>
          {bytes > limit ? `Shorten your text to ${limit} bytes or fewer. Currently ${bytes} bytes.` : 'Generated on this device. Scan the preview to test it.'}
        </p>
        <label>Export size
          <select value={size} onChange={event => { setError(''); setSize(Number(event.target.value)); }}>
            {[512, 1024, 2048].map(value => <option key={value} value={value}>{value} × {value} px</option>)}
          </select>
        </label>
        <div className={styles.actions}>
          <button disabled={!valid} className={styles.primary} onClick={() => download('png')}><Download size={16} />Download PNG</button>
          <button disabled={!valid} className={styles.button} onClick={() => download('svg')}><Download size={16} />Download SVG</button>
        </div>
        {error && <p className={styles.error} role="alert">{error}</p>}
      </div>
      <div className="flex min-h-72 items-center justify-center bg-secondary p-6">
        {valid ? <div className="relative w-full max-w-80 overflow-hidden rounded-xl shadow-sm [&_svg]:h-auto [&_svg]:w-full">
          <QRCodeSVG ref={svg} value={text} level="M" size={size} title="QR code preview" marginSize={4} />
        </div> : <EmptyState className="!bg-transparent" icon={QrCode} title="QR code preview" description="Enter a link or text to generate a code." />}
      </div>
    </section>
  );
}
