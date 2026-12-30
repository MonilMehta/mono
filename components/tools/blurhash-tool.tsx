'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { play, still, visible } from '@/components/motion';
import { motion, AnimatePresence } from 'framer-motion';
import { Upload, X, Image as ImageIcon2 } from 'lucide-react';
import { decode, encode } from 'blurhash';
import { rgbaToThumbHash } from 'thumbhash';
import { CopyButton } from '@/components/copy-button';
import { useLocalImage } from '@/lib/use-local-image';

function generateHashes(img: HTMLImageElement, file: File) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error();

  const scale = Math.min(1, 100 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  canvas.width = w;
  canvas.height = h;
  ctx.drawImage(img, 0, 0, w, h);

  const imageData = ctx.getImageData(0, 0, w, h);

  // Generate BlurHash
  const bh = encode(imageData.data, w, h, 4, 3);

  const previewScale = Math.min(64 / w, 64 / h);
  const previewWidth = Math.max(1, Math.round(w * previewScale));
  const previewHeight = Math.max(1, Math.round(h * previewScale));
  const previewPixels = decode(bh, previewWidth, previewHeight);
  const previewCanvas = document.createElement('canvas');
  const previewContext = previewCanvas.getContext('2d');
  previewCanvas.width = previewWidth;
  previewCanvas.height = previewHeight;
  if (!previewContext) throw new Error();
  previewContext.putImageData(new ImageData(previewPixels, previewWidth, previewHeight), 0, 0);

  // Generate ThumbHash
  const th = rgbaToThumbHash(w, h, imageData.data);

  return {
    name: file.name, dataUrl: img.src, width: img.naturalWidth, height: img.naturalHeight,
    blurhash: bh, blurhashPreview: previewCanvas.toDataURL(), thumbhash: btoa(String.fromCharCode(...th)),
  };
}

// The photo sharpens out of its own decoded hash.
function Photo({ image }: { image: Awaited<ReturnType<typeof generateHashes>> }) {
  const photo = useRef<HTMLImageElement>(null);
  useLayoutEffect(() => {
    const node = photo.current;
    if (!node || still() || image.width * image.height > 16_000_000) return;
    const layer = new Image();
    let animations: (Animation | undefined)[] = [];
    // Hidden until decoded, so the sharp photo never flashes first.
    const hide = play(node, { opacity: [0, 0] }, { duration: 1000 });
    layer.src = image.blurhashPreview;
    layer.setAttribute('aria-hidden', 'true');
    layer.className = 'absolute pointer-events-none rounded-md';
    let stopped = false;
    const stop = () => {
      stopped = true;
      hide?.cancel();
      animations.forEach(animation => animation?.cancel());
      layer.remove();
    };
    Promise.all([node.decode(), layer.decode()]).then(() => {
      if (stopped) return;
      hide?.cancel();
      if (!visible(node)) return;
      const { width, height } = node.getBoundingClientRect();
      layer.style.width = width + 'px';
      layer.style.height = height + 'px';
      node.after(layer);
      const fade = play(layer, { opacity: [1, 0] }, { duration: 750, easing: 'ease-in-out' });
      animations = [play(node, [{ filter: 'blur(10px)' }, {}], { duration: 750, easing: 'ease-in-out' }), fade];
      if (fade) fade.onfinish = () => layer.remove();
      else layer.remove();
    }, stop);
    return stop;
  }, [image]);
  return <img ref={photo} src={image.dataUrl} alt={image.name}
    className="max-w-full max-h-96 object-contain drop-shadow-md rounded-md" />;
}

export default function BlurhashTool() {
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { result: image, error, loading, loadFile, clear } = useLocalImage(generateHashes);

  const snippet = image ? `import { Image } from 'expo-image';

<Image
  style={{ width: '100%', height: '100%' }}
  source="https://example.com/image.jpg"
  placeholder={{ blurhash: '${image.blurhash}' }}
  contentFit="cover"
  transition={1000}
/>` : '';

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) loadFile(file);
  };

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
                        <span className="text-sm text-muted-foreground font-medium">Release to generate hashes</span>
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
                  <h3 className="text-sm font-semibold tracking-tight text-foreground">Image to Hash</h3>
                  <p className="mt-1 text-sm text-muted-foreground">Drop an image to generate BlurHash and ThumbHash</p>
                </div>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="hidden sm:inline-flex items-center gap-2 rounded-xl border border-border bg-secondary px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:border-primary/35 hover:bg-secondary/80 active:scale-95"
                >
                  <Upload size={16} />
                  Upload Image
                </button>
              </div>

              <button type="button" className="flex-1 flex flex-col items-center justify-center bg-background/35 p-5 text-center cursor-pointer hover:bg-background/50 transition-colors" onClick={() => fileInputRef.current?.click()}>
                <span className="w-16 h-16 rounded-full bg-secondary/80 flex items-center justify-center mb-4 text-muted-foreground">
                  <ImageIcon2 size={28} />
                </span>
                <span className="font-medium text-foreground mb-1">Click or drag and drop to upload</span>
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

                <div className="flex-1 surface-panel rounded-2xl overflow-hidden flex flex-col xl:flex-row transition-colors duration-200">
                  <div className="min-w-0 flex-1 flex flex-col border-b xl:border-b-0 xl:border-r border-border/50 min-h-[300px]">
                     <div className="flex-1 relative bg-[repeating-conic-gradient(var(--secondary)_0%_25%,transparent_0%_50%)] bg-size-[20px_20px] flex items-center justify-center p-8">
                        <Photo image={image} />
                     </div>
                     <div className="bg-card px-6 py-4 border-t border-border/50 flex justify-between items-center text-xs text-muted-foreground font-mono">
                        <span className="truncate mr-3" title={image.name}>{image.name}</span>
                        <span className="shrink-0">{image.width} × {image.height}px</span>
                     </div>
                  </div>
                  
                  <div className="w-full xl:w-[500px] flex flex-col bg-card/50 overflow-y-auto">
                    <div className="p-6 space-y-6">
                      
                      <div>
                        <div className="flex justify-between items-center mb-2">
                          <h3 className="text-sm font-semibold">BlurHash</h3>
                          <CopyButton text={image.blurhash} size={14} />
                        </div>
                        <div className="bg-secondary/40 border border-border/30 rounded-xl p-3 font-mono text-sm text-foreground break-all">
                          {image.blurhash}
                        </div>
                        {image.blurhashPreview && (
                          <div className="mt-3 overflow-hidden rounded-xl border border-border/30 bg-secondary/40">
                            <img
                              src={image.blurhashPreview}
                              alt="Decoded BlurHash preview"
                              className="h-36 w-full object-contain"
                            />
                            <div className="border-t border-border/30 px-3 py-2 text-xs text-muted-foreground">
                              Decoded preview
                            </div>
                          </div>
                        )}
                      </div>

                      <div>
                        <div className="flex justify-between items-center mb-2">
                          <h3 className="text-sm font-semibold">ThumbHash (Base64)</h3>
                          <CopyButton text={image.thumbhash} size={14} />
                        </div>
                        <div className="bg-secondary/40 border border-border/30 rounded-xl p-3 font-mono text-sm text-foreground break-all">
                          {image.thumbhash}
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between items-center mb-2">
                          <h3 className="text-sm font-semibold">React Native / Expo Snippet</h3>
                          <CopyButton text={snippet} size={14} />
                        </div>
                        <pre className="bg-secondary/40 border border-border/30 rounded-xl p-4 font-mono text-xs text-muted-foreground overflow-x-auto">
                          {snippet}
                        </pre>
                      </div>

                    </div>
                  </div>
                </div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
