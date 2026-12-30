'use client';

import { useLayoutEffect, useRef, useState, useMemo } from 'react';
import { play, still } from '@/components/motion';
import { motion, AnimatePresence } from 'framer-motion';
import { Upload, X, Image as ImageIcon2, Download } from 'lucide-react';
import { CopyButton } from '@/components/copy-button';
import { hexToRgb, rgbToHex } from '@/lib/color-values';
import { useLocalImage } from '@/lib/use-local-image';

const assets = [
  { name: 'icon.png', w: 1024, h: 1024, fit: 'cover' },
  { name: 'adaptive-icon.png', w: 1080, h: 1080, fit: 'contain' },
  { name: 'splash.png', w: 1242, h: 2436, fit: 'contain' },
  { name: 'favicon.png', w: 256, h: 256, fit: 'cover' },
] as const;

export default function AppAssetTool() {
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { result: image, loading, error, loadFile, clear } = useLocalImage(image => image);
  const [colorInput, setColorInput] = useState('#ffffff');
  const [committed, setCommitted] = useState(colorInput);
  const color = hexToRgb(colorInput);
  const backgroundColor = color ? rgbToHex(color) : '';
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) loadFile(file);
  };

  const appJsonSnippet = useMemo(() => {
    return JSON.stringify({
      expo: {
        icon: "./assets/icon.png",
        splash: {
          image: "./assets/splash.png",
          resizeMode: "contain",
          backgroundColor: backgroundColor
        },
        android: {
          adaptiveIcon: {
            foregroundImage: "./assets/adaptive-icon.png",
            backgroundColor: backgroundColor
          }
        },
        web: {
          favicon: "./assets/favicon.png"
        }
      }
    }, null, 2);
  }, [backgroundColor]);

  return (
    <div className="w-full" onDragOver={event => event.preventDefault()} onDrop={handleDrop}>
      {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
      {loading && <p role="status" className="mb-3 text-sm text-muted-foreground">Reading image…</p>}
      <AnimatePresence mode="wait">
        {!image ? (
          <motion.div 
            key="input"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            transition={{ duration: 0.3 }}
            className="flex flex-col h-full min-h-80 lg:min-h-[560px]"
          >
            <div
              className={`surface-panel relative rounded-2xl overflow-hidden flex flex-col h-full flex-1 transition-colors duration-200 ${
                isDragging ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : ''
              }`}
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
            >
              <AnimatePresence>
                {isDragging && (
                  <motion.div 
                    initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                    className="absolute inset-0 z-20 bg-background/90 flex items-center justify-center pointer-events-none"
                  >
                    <div className="absolute inset-6 border-2 border-dashed border-primary/50 rounded-2xl animate-pulse"></div>
                    <motion.div 
                      animate={{ y: [0, -8, 0] }} transition={{ repeat: Infinity, duration: 2, ease: "easeInOut" }}
                      className="flex flex-col items-center gap-4 text-primary"
                    >
                      <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center">
                        <Upload size={36} />
                      </div>
                      <div className="text-center">
                        <span className="text-lg font-bold block mb-1 text-foreground">Drop Image</span>
                        <span className="text-sm text-muted-foreground font-medium">Release to generate app assets</span>
                      </div>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) loadFile(f);
                  e.target.value = '';
                }}
              />

              <div className="flex items-center justify-between gap-4 border-b border-border/50 bg-card px-5 py-3.5">
                <div>
                  <h3 className="text-sm font-semibold tracking-tight text-foreground">App Asset Generator</h3>
                  <p className="mt-1 text-sm text-muted-foreground">Upload a logo to generate Expo/React Native icons & splash screens</p>
                </div>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="hidden sm:inline-flex items-center gap-2 rounded-xl border border-border bg-secondary px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:border-primary/35 hover:bg-secondary/80 active:scale-95"
                >
                  <Upload size={16} />
                  Upload Logo
                </button>
              </div>

              <button type="button" className="flex-1 flex flex-col items-center justify-center bg-background/35 p-5 text-center cursor-pointer hover:bg-background/50 transition-colors" onClick={() => fileInputRef.current?.click()}>
                <span className="w-16 h-16 rounded-full bg-secondary/80 flex items-center justify-center mb-4 text-muted-foreground">
                  <ImageIcon2 size={28} />
                </span>
                <span className="font-medium text-foreground mb-1">Click or drag and drop your app logo</span>
                <span className="text-sm text-muted-foreground">Preferably a high-resolution PNG with transparency</span>
              </button>
            </div>
          </motion.div>
        ) : (
          <div key="output" className="flex flex-col h-full min-h-80 lg:min-h-[560px] gap-6"
          >
            <div className="flex flex-col xl:flex-row xl:items-center justify-end gap-4">
              <div className="flex items-center gap-1 shrink-0 bg-secondary/40 p-1.5 rounded-2xl border border-border/30">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="p-2.5 rounded-xl hover:bg-background transition-all active:scale-95 text-muted-foreground hover:text-foreground flex items-center gap-2"
                >
                  <Upload size={14} /> <span className="text-xs font-medium pr-1">Replace</span>
                </button>
                <div className="w-px h-5 bg-border/50 mx-1"></div>
                <button
                  onClick={clear} aria-label="Clear image"
                  className="p-2.5 rounded-xl hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-all active:scale-95 flex items-center gap-2"
                >
                  <X size={14} /> <span className="text-xs font-medium pr-1 hidden sm:inline">Clear</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) loadFile(f);
                    e.target.value = '';
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Configuration Panel */}
              <div className="surface-panel rounded-2xl p-6 h-fit">
                <h3 className="text-sm font-semibold mb-4">Configuration</h3>
                <div className="space-y-4">
                  <div>
                    <label htmlFor="asset-color" className="text-xs text-muted-foreground mb-1.5 block">Background Color</label>
                    <div className="flex items-center gap-3">
                      <input type="color" aria-label="Pick background color" value={backgroundColor || '#ffffff'}
                        ref={node => {
                          if (!node) return;
                          // Native change fires on commit, React onChange also streams input.
                          const finish = () => setCommitted(node.value);
                          node.addEventListener('change', finish);
                          return () => node.removeEventListener('change', finish);
                        }}
                        onChange={e => setColorInput(e.target.value)}
                        className="w-8 h-8 rounded cursor-pointer bg-transparent border-0 p-0" />
                      <input type="text" id="asset-color" aria-invalid={!color} value={colorInput}
                        onChange={e => setColorInput(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                        onBlur={() => { if (color) { setColorInput(backgroundColor); setCommitted(backgroundColor); } }}
                        className="min-w-0 flex-1 bg-secondary border border-border/50 rounded-lg px-3 py-1.5 text-sm font-mono" />
                    </div>
                    {!color && <p role="alert" className="mt-2 text-sm text-destructive">Enter 3 or 6 hex digits.</p>}
                  </div>
                </div>

                {color && <div className="mt-8">
                  <div className="flex justify-between items-center mb-2">
                    <h3 className="text-sm font-semibold">app.json snippet</h3>
                    <CopyButton text={appJsonSnippet} size={14} />
                  </div>
                  <pre className="bg-secondary/40 border border-border/30 rounded-xl p-4 font-mono text-xs text-muted-foreground overflow-x-auto max-h-64">
                    {appJsonSnippet}
                  </pre>
                </div>}
              </div>

              <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {assets.map(asset => (
                  <AssetPreview key={asset.name} asset={asset} image={image} background={backgroundColor} committed={committed} />
                ))}
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

function drawAsset(ctx: CanvasRenderingContext2D, image: HTMLImageElement, fit: string, background: string) {
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, w, h);
  }
  const sx = w / image.naturalWidth, sy = h / image.naturalHeight;
  const scale = fit === 'contain' ? Math.min(sx, sy) * 0.8 : Math.max(sx, sy);
  const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, (w - width) / 2, (h - height) / 2, width, height);
}

function AssetPreview({ asset, image, background, committed }: {
  asset: typeof assets[number]; image: HTMLImageElement; background: string; committed: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState('');
  const { name, w, h, fit } = asset;

  // Preview the very canvas that gets downloaded. Encode only on demand.
  useLayoutEffect(() => {
    if (!background) return;
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) { setError('Image rendering is unavailable.'); return; }
    setError('');
    drawAsset(ctx, image, fit, background);
  }, [image, background, w, h, fit]);

  const previous = useRef<{ image: HTMLImageElement; committed: string }>(undefined);
  useLayoutEffect(() => () => { previous.current = undefined; }, []);
  useLayoutEffect(() => {
    const old = previous.current;
    previous.current = { image, committed };
    const node = canvas.current;
    const loaded = old?.image !== image;
    if (!node || !background || error || still() || image.naturalWidth * image.naturalHeight > 16_000_000 ||
        (!loaded && (old.committed === committed || background !== committed))) return;
    const box = node.getBoundingClientRect();
    if (!box.width || box.top >= innerHeight || box.bottom <= 0) return;

    // Keep the logo visible above the rising edge, even with a transparent PNG.
    const layer = document.createElement('canvas');
    layer.width = Math.ceil(box.width * 2);
    layer.height = Math.ceil(box.height * 2);
    const ctx = layer.getContext('2d');
    if (!ctx) return;
    drawAsset(ctx, image, fit, loaded ? '' : old.committed);
    layer.className = 'absolute rounded-md pointer-events-none';
    layer.style.width = box.width + 'px';
    layer.style.height = box.height + 'px';
    layer.setAttribute('aria-hidden', 'true');
    node.after(layer);
    const options = { duration: 330, delay: assets.indexOf(asset) * 40 };
    const pour = play(node, { clipPath: ['inset(100% 0 0)', 'inset(0% 0 0)'] }, options);
    const uncover = play(layer, { clipPath: ['inset(0 0 0%)', 'inset(0 0 100%)'] }, options);
    if (uncover) uncover.onfinish = uncover.oncancel = () => layer.remove();
    else layer.remove();
    return () => { pour?.cancel(); uncover?.cancel(); layer.remove(); };
  }, [image, committed, background, error, asset, fit]);

  function download() {
    if (!canvas.current || !background) return;
    try {
      const link = document.createElement('a');
      link.href = canvas.current.toDataURL('image/png');
      link.download = name;
      link.click();
    } catch { setError('Could not export this image.'); }
  }

  return <div className="surface-panel rounded-2xl p-4 flex flex-col">
    <div className="flex justify-between items-start mb-3">
      <div>
        <h4 className="text-sm font-semibold text-foreground">{name}</h4>
        <span className="text-xs text-muted-foreground">{w} × {h}</span>
      </div>
      <button type="button" onClick={download} disabled={!background || !!error}
        className="p-1.5 rounded-lg bg-secondary text-foreground hover:bg-secondary/80 disabled:opacity-40"
        title={`Download ${name}`}>
        <Download size={14} />
      </button>
    </div>
    <div className="relative flex-1 bg-[repeating-conic-gradient(var(--secondary)_0%_25%,transparent_0%_50%)] bg-size-[16px_16px] rounded-xl flex items-center justify-center p-4 overflow-hidden border border-border/30 min-h-[160px]">
      <canvas ref={canvas} width={w} height={h} aria-label={name} hidden={!background || !!error}
        className="max-w-full max-h-60 object-contain rounded-md shadow-sm" />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  </div>;
}
