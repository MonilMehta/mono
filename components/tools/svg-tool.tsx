'use client';

import { ChoiceGroup } from '@/components/choice-group';
import { useKeepEdits } from '@/lib/desk-store';
import type { ToolProps } from '@/lib/paste-routing';

import { countLabel, outline } from '@/lib/svg-draw';
import { useCallback, useMemo, useRef, useState } from 'react';
import { play, still } from '@/components/motion';
import { motion, AnimatePresence } from 'framer-motion';
import { Upload, AlertCircle, X, Code2, MonitorPlay, FileJson, Smartphone, Link } from 'lucide-react';
import { CopyButton } from '@/components/copy-button';
import { formatBytes } from '@/lib/json-utils';
import { parseSvg, standaloneSvg, svgComponent } from '@/lib/svg-output';

function toDataUri(svg: string): string {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function toBase64Uri(svg: string): string {
  return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
}

type TabMode = 'minify' | 'jsx' | 'rn' | 'uri';

export default function SvgTool({ initial }: ToolProps) {
  const [input, setInput] = useState(initial?.text ?? '');
  useKeepEdits(initial, 'svg', input);
  const [showOutput, setShowOutput] = useState(Boolean(initial?.text));
  const [isDragging, setIsDragging] = useState(false);
  const [tab, setTab] = useState<TabMode>('minify');
  const [fileError, setFileError] = useState('');
  const job = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const root = useMemo(() => parseSvg(input), [input]);
  const isValidSvg = !!root;
  const minified = useMemo(() => root ? new XMLSerializer().serializeToString(root) : '', [root]);
  const markup = root ? standaloneSvg(root, minified) : '';
  const dataUri = useMemo(() => markup ? toDataUri(markup) : '', [markup]);
  const base64Uri = useMemo(() => markup && tab === 'uri' ? toBase64Uri(markup) : '', [markup, tab]);
  const sourceBytes = new TextEncoder().encode(input).length;
  const savings = minified ? Math.round((1 - new TextEncoder().encode(minified).length / sourceBytes) * 100) : 0;

  const requested = useRef(false);
  const draw = useCallback((panel: HTMLDivElement | null) => {
    if (!panel || !requested.current) return;
    const node = panel.querySelector('img');
    if (!node) return;
    const box = node.getBoundingClientRect();
    if (still() || !box.width || box.bottom <= 0 || box.top >= innerHeight) return;
    const drawing = outline(markup, sourceBytes);
    if (!drawing) return;
    const layer = new Image();
    layer.className = 'absolute inset-0 w-full h-full object-contain pointer-events-none';
    layer.setAttribute('aria-hidden', 'true');
    layer.src = toDataUri(drawing);
    node.after(layer);
    const fill = play(node, { opacity: [0, 1] }, { delay: 440, duration: 260, easing: 'ease-in' });
    const fade = play(layer, { opacity: [1, 0] }, { delay: 500, duration: 200 });
    const stop = countLabel(panel.querySelector<HTMLElement>('[data-saved]'), 700, p => String(Math.round(savings * p)));
    if (fade) fade.onfinish = fade.oncancel = () => layer.remove();
    else layer.remove();
    return () => { fill?.cancel(); fade?.cancel(); layer.remove(); stop?.(); };
  }, [input, markup, savings, sourceBytes, tab]);

  const handleInputChange = (value: string) => {
    requested.current = false;
    job.current++;
    setFileError('');
    setInput(value);
  };

  async function handleFile(file: File) {
    const id = ++job.current;
    setFileError('');
    try {
      const text = await file.text();
      if (id !== job.current) return;
      if (!parseSvg(text)) throw new Error();
      setInput(text);
      setShowOutput(true);
    } catch {
      if (id === job.current) setFileError('Choose a valid SVG file.');
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  };

  const clear = () => {
    handleInputChange('');
    setShowOutput(false);
  };

  const activeOutputText = useMemo(() => {
    if (!root) return '';
    if (tab === 'minify') return minified;
    if (tab === 'jsx' || tab === 'rn') return svgComponent(root, tab === 'rn');
    return `URL Encoded:\n${dataUri}\n\nBase64:\n${base64Uri}`;
  }, [tab, root, minified, dataUri, base64Uri]);

  return (
    <div className="w-full" onDragOver={e => e.preventDefault()} onDrop={handleDrop}>
      {fileError && <p role="alert" className="mb-3 text-sm text-destructive">{fileError}</p>}
      <AnimatePresence mode="wait">
        {!showOutput ? (
          <motion.div 
            key="input"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            transition={{ duration: 0.3 }}
            className="flex flex-col"
          >
            <div
              className={`surface-panel relative rounded-2xl overflow-hidden flex flex-col h-full min-h-80 lg:min-h-[560px] transition-colors duration-200 ${
                isDragging ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : ''
              }`}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
            >
              <AnimatePresence>
                {isDragging && (
                  <motion.div 
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="absolute inset-0 z-20 bg-background/90 flex items-center justify-center pointer-events-none"
                  >
                    <div className="absolute inset-6 border-2 border-dashed border-primary/50 rounded-2xl animate-pulse"></div>
                    <motion.div 
                      animate={{ y: [0, -8, 0] }}
                      transition={{ repeat: Infinity, duration: 2, ease: "easeInOut" }}
                      className="flex flex-col items-center gap-4 text-primary"
                    >
                      <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center">
                        <Upload size={36} />
                      </div>
                      <div className="text-center">
                        <span className="text-lg font-bold block mb-1 text-foreground">Drop SVG file</span>
                        <span className="text-sm text-muted-foreground font-medium">Release to view & convert</span>
                      </div>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>

              <input
                ref={fileInputRef}
                type="file"
                accept=".svg,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFile(file);
                  e.target.value = '';
                }}
              />

              <div className="flex items-center justify-between gap-4 border-b border-border/50 bg-card px-5 py-3.5">
                <div>
                  <h3 className="text-sm font-semibold tracking-tight text-foreground">SVG input</h3>
                  <p className="mt-1 text-sm text-muted-foreground">Paste SVG code or drop a .svg file to preview and convert it.</p>
                </div>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-xl border border-border bg-secondary px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:border-primary/35 hover:bg-secondary/80 active:scale-95"
                >
                  <Upload size={16} />
                  Upload
                </button>
              </div>

              <textarea
                aria-label="SVG input"
                onPaste={event => {
                  const text = event.clipboardData.getData('text/plain');
                  const field = event.currentTarget;
                  if (field.selectionEnd - field.selectionStart === field.value.length && parseSvg(text)) {
                    event.preventDefault();
                    handleInputChange(text);
                    setShowOutput(true);
                  }
                }}
                value={input}
                onChange={(e) => handleInputChange(e.target.value)}
                placeholder={`Paste SVG code or drop a .svg file...\n\n<svg viewBox="0 0 24 24" fill="none">\n  <path d="M12 2L2 22h20L12 2z" />\n</svg>`}
                className="flex-1 bg-background/35 p-5 font-mono text-[13.5px] resize-none focus:outline-none placeholder-muted-foreground/55 leading-7"
              />

              <div className="border-t border-border/50 bg-card px-5 py-3.5 flex items-center justify-between gap-5">
                <div className="flex items-center gap-2 min-w-0">
                  {input && !isValidSvg && <AlertCircle size={16} className="text-destructive shrink-0" />}
                  <span
                    className={`text-sm font-medium truncate ${
                      input && !isValidSvg ? 'text-destructive' : 'text-muted-foreground'
                    }`}
                  >
                    {input && !isValidSvg ? 'Invalid or incomplete SVG' : isValidSvg ? 'Ready to preview' : 'Paste SVG code or upload a file...'}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {input && (
                    <button
                      onClick={clear}
                      className="p-2.5 rounded-xl hover:bg-secondary transition-colors text-muted-foreground hover:text-foreground"
                      title="Clear"
                    >
                      <X size={16} />
                    </button>
                  )}
                  {isValidSvg && (
                    <button
                      onClick={() => { requested.current = true; setShowOutput(true); }}
                      className="ml-2 px-5 py-2.5 rounded-2xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity flex items-center gap-2"
                    >
                      Preview & Convert
                    </button>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        ) : (
          <div ref={draw} key="output" className="flex flex-col h-full min-h-80 lg:min-h-[560px] gap-6"
          >
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
              <ChoiceGroup aria-label="SVG output" className="flex items-center gap-1 bg-secondary/40 p-1.5 rounded-2xl max-w-full w-fit overflow-x-auto no-scrollbar shrink-0 border border-border/30">
                {(['minify', 'jsx', 'rn', 'uri'] as const).map((t) => {
                  const icons = {
                    minify: <MonitorPlay size={14} className="mr-2" />,
                    jsx: <FileJson size={14} className="mr-2" />,
                    rn: <Smartphone size={14} className="mr-2" />,
                    uri: <Link size={14} className="mr-2" />
                  };
                  const labels = {
                    minify: 'Minified',
                    jsx: 'React JSX',
                    rn: 'React Native',
                    uri: 'Data URIs'
                  };
                  return (
                    <button
                      key={t} aria-pressed={tab === t}
                      onClick={() => { requested.current = false; setTab(t); }}
                      className={`flex items-center px-5 py-2.5 text-sm font-semibold rounded-xl capitalize whitespace-nowrap transition-all ${
                        tab === t
                          ? 'bg-background text-foreground shadow-sm ring-1 ring-border/50'
                          : 'text-muted-foreground border-transparent hover:text-foreground hover:bg-secondary/60'
                      }`}
                    >
                      {icons[t]} {labels[t]}
                    </button>
                  );
                })}
              </ChoiceGroup>
              
              <div className="flex items-center gap-1 shrink-0 bg-secondary/40 p-1.5 rounded-2xl border border-border/30">
                {activeOutputText && <CopyButton key={tab} text={activeOutputText} size={14}
                  className="flex items-center gap-2 text-xs font-medium" label="Copy" title="Copy Output" />}
                <div className="w-px h-5 bg-border/50 mx-1"></div>
                <button
                  onClick={clear}
                  className="p-2.5 rounded-xl hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-all active:scale-95 flex items-center gap-2"
                  title="Clear & Edit"
                >
                  <X size={14} /> <span className="text-xs font-medium pr-1 hidden sm:inline">Clear</span>
                </button>
              </div>
            </div>

            <div className="flex-1 surface-panel rounded-2xl overflow-hidden flex flex-col xl:flex-row transition-colors duration-200">
              {/* Left Side: SVG Source Editor */}
              <div className="w-full xl:w-1/2 flex flex-col border-b xl:border-b-0 xl:border-r border-border/50">
                <div className="flex items-center justify-between px-6 py-4 border-b border-border/50 bg-card">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
                    <Code2 size={14} /> Source Code
                  </span>
                  <span className="text-xs text-muted-foreground">{formatBytes(sourceBytes)}</span>
                </div>
                <textarea
                  value={input}
                  aria-label="SVG source"
                  onChange={(e) => handleInputChange(e.target.value)}
                  className="flex-1 bg-background/35 p-6 font-mono text-xs leading-relaxed resize-none focus:outline-none text-foreground/80 whitespace-pre"
                  spellCheck={false}
                />
              </div>
              
              {/* Right Side: Preview and Output */}
              <div className="w-full xl:w-1/2 flex flex-col bg-card/50">
                {/* Preview Panel */}
                <div className="h-64 border-b border-border/50 relative bg-[repeating-conic-gradient(var(--secondary)_0%_25%,transparent_0%_50%)] bg-size-[16px_16px] flex items-center justify-center p-5 shrink-0">
                  <div className="absolute top-4 left-6">
                    <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider bg-background/80 px-2 py-1 rounded-md">Live Preview</span>
                  </div>
                  {isValidSvg ? (
                    <div className="relative h-full w-full">
                      <img src={dataUri} alt="SVG preview" className="h-full w-full object-contain" />
                    </div>
                  ) : (
                    <p role="alert" className="text-xs text-destructive">Invalid or incomplete SVG</p>
                  )}
                </div>
                
                {/* Output Panel */}
                <div className="flex-1 flex flex-col min-h-[300px]">
                  <div className="flex items-center justify-between px-6 py-4 border-b border-border/50 bg-card">
                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      {tab === 'minify' && 'Minified Output'}
                      {tab === 'jsx' && 'React Component'}
                      {tab === 'rn' && 'React Native Component'}
                      {tab === 'uri' && 'Data URIs'}
                    </span>
                    {tab === 'minify' && isValidSvg && savings >= 0 && (
                      <span className="text-xs text-accent font-medium">Saved <span className="relative"><span data-saved>{savings}</span></span>%</span>
                    )}
                  </div>
                  
                  <div className="flex-1 p-6 overflow-auto bg-background/35">
                    {!isValidSvg ? null : tab === 'uri' ? (
                      <div className="space-y-6">
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-semibold text-foreground">URL-encoded</span>
                            <CopyButton text={dataUri} size={14} />
                          </div>
                          <p className="text-xs font-mono break-all text-muted-foreground leading-relaxed bg-secondary/50 p-4 rounded-xl border border-border/30">
                            {dataUri}
                          </p>
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-semibold text-foreground">Base64</span>
                            <CopyButton text={base64Uri} size={14} />
                          </div>
                          <p className="text-xs font-mono break-all text-muted-foreground leading-relaxed bg-secondary/50 p-4 rounded-xl border border-border/30">
                            {base64Uri}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <pre className="text-xs font-mono text-foreground/80 leading-relaxed break-all whitespace-pre-wrap">
                        {activeOutputText}
                      </pre>
                    )}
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
