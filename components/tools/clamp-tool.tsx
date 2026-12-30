'use client';

import { PaneTransitions } from '@/components/bubble';
import { play } from '@/components/motion';
import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { CopyButton } from '@/components/copy-button';
import styles from './workbench.module.css';

export default function ClampTool() {
  const [values, setValues] = useState(['375', '1440', '16', '48']);
  const [position, setPosition] = useState(50);
  const [smallViewport, largeViewport, startSize, endSize] = values.map(Number);
  const slope = (endSize - startSize) / (largeViewport - smallViewport);
  const intercept = startSize - slope * smallViewport;
  const valid = values.every(v => Number.isFinite(Number(v)) && Number(v) >= 0.01)
    && largeViewport > smallViewport && Number.isFinite(intercept) && Number.isFinite(slope * 100);
  const round = (n: number) => Number(n.toPrecision(9));
  const css = `font-size: clamp(${Math.min(startSize, endSize)}px, ${round(intercept)}px ${slope < 0 ? '-' : '+'} ${round(Math.abs(slope) * 100)}vw, ${Math.max(startSize, endSize)}px);`;
  const viewport = smallViewport + (largeViewport - smallViewport) * (position / 100);
  const preview = startSize + (endSize - startSize) * (position / 100);

  const navigated = useContext(PaneTransitions);
  const specimen = useRef<HTMLElement>(null);
  const dirty = useRef(false);
  const [glide, setGlide] = useState(navigated);
  function finish() {
    if (dirty.current) setGlide(true);
    dirty.current = false;
  }
  useLayoutEffect(() => {
    if (!glide) return;
    const node = specimen.current;
    if (!node || !valid || startSize === endSize || Math.max(startSize, endSize) > 160) return;
    const box = node.getBoundingClientRect();
    if (!box.width || box.bottom <= 0 || box.top >= innerHeight) return;
    const animation = play(node, [startSize, endSize, preview].map(size => ({
      transform: `scale(${size / preview})`, easing: 'ease-in-out',
    })), { duration: 700, easing: 'linear' });
    return () => animation?.cancel();
  }, [glide, valid, startSize, endSize, preview]);

  return <section className={`${styles.panel} ${styles.split}`}>
    <div className={styles.typePreview}>
      <span>Type specimen</span>
      <strong ref={specimen} style={{ fontSize: valid ? preview : 32 }}>Ag</strong>
      <span>{valid ? `${round(preview)} px at ${round(viewport)} px` : 'Set the viewport range'}</span>
    </div>
    <div className={styles.settings}>
      <div className="grid grid-cols-2 gap-3">{['From viewport (px)', 'To viewport (px)', 'Starting size (px)', 'Ending size (px)'].map((label, i) =>
        <label key={label}>{label}<input type="number" min="0.01" step="any" value={values[i]} onBlur={finish}
          onKeyDown={event => { if (event.key === 'Enter') finish(); }}
          onChange={event => { setGlide(false); dirty.current = true; setValues(values.map((v, j) => i === j ? event.target.value : v)); }} /></label>)}</div>
      {valid ? <>
        <label>Preview viewport<input type="range" min={0} max={100} value={position} onChange={event => { setGlide(false); setPosition(Number(event.target.value)); }} /></label>
        <div className={styles.result}><code className={styles.hash}>{css}</code><CopyButton text={css} title="Copy CSS declaration" label="Copy CSS" className="flex items-center gap-2 justify-self-start" /></div>
      </> : <p role="alert" className={styles.error}>Use values of at least 0.01 px and an ending viewport wider than the starting viewport.</p>}
    </div>
  </section>;
}
