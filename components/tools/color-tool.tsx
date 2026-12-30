'use client';

import { SplitPanes } from '@/components/bubble';
import { useMemo, useState } from 'react';
import { Pipette, Shuffle } from 'lucide-react';
import { ToolCard } from '@/components/tool-card';
import { CopyButton } from '@/components/copy-button';
import type { ToolProps } from '@/lib/paste-routing';
import { hexToRgb, rgbToHex, rgbToHsl, hslToRgb, parseRgb, parseHsl, type Hsl } from '@/lib/color-values';

type Field = 'hex' | 'rgb' | 'hsl';

export default function ColorTool({ initial }: ToolProps) {
  // Gray, black and white lose their hue when converted back from RGB.
  const [{ rgb, hsl }, setColor] = useState(() => {
    const rgb = hexToRgb(initial?.text ?? '') ?? { r: 99, g: 102, b: 241 };
    return { rgb, hsl: rgbToHsl(rgb) };
  });
  const [draft, setDraft] = useState<{ field: Field; text: string; invalid: boolean }>();
  const hex = rgbToHex(rgb);
  const rgbStr = `${rgb.r}, ${rgb.g}, ${rgb.b}`;
  const hslStr = `${hsl.h}, ${hsl.s}%, ${hsl.l}%`;
  const linear = (n: number) => n <= 10 ? n / 3294.6 : ((n / 255 + 0.055) / 1.055) ** 2.4;
  const luminance = linear(rgb.r) * 0.2126 + linear(rgb.g) * 0.7152 + linear(rgb.b) * 0.0722;
  const isLight = luminance > 0.179;
  const palette = useMemo(() => [12, 25, 40, 55, 70, 84, 94].map((lightness) => (
    rgbToHex(hslToRgb({ ...hsl, l: lightness }))
  )), [hsl]);

  function selectHex(value: string) {
    const rgb = hexToRgb(value);
    if (rgb) {
      setColor({ rgb, hsl: rgbToHsl(rgb) });
      setDraft(undefined);
    }
  }

  function updateField(field: Field, text: string) {
    if (field === 'hsl') {
      const hsl = parseHsl(text);
      if (hsl) setColor({ rgb: hslToRgb(hsl), hsl });
      setDraft({ field, text, invalid: !hsl });
    } else {
      const rgb = field === 'hex' ? hexToRgb(text) : parseRgb(text);
      if (rgb) setColor({ rgb, hsl: rgbToHsl(rgb) });
      setDraft({ field, text, invalid: !rgb });
    }
  }

  function updateHslValue(hsl: Hsl) {
    setColor({ rgb: hslToRgb(hsl), hsl });
    setDraft(undefined);
  }

  const randomize = () => {
    const values = new Uint8Array(3);
    crypto.getRandomValues(values);
    selectHex(rgbToHex({ r: values[0], g: values[1], b: values[2] }));
  };

  const fields = { hex, rgb: rgbStr, hsl: hslStr };
  const formats = {
    hex,
    rgb: `rgb(${rgbStr})`,
    hsl: `hsl(${hslStr})`,
    tailwind: `[${hex}]`,
    rn: `'${hex}'`,
  };

  return (
    <SplitPanes className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <ToolCard className="space-y-5 p-4 sm:p-6">
        <div
          className="relative h-48 w-full overflow-hidden rounded-2xl border border-black/10 transition-colors"
          style={{ backgroundColor: hex }}
        >
          <div
            className="absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-3 p-4"
            style={{ color: isLight ? '#000000' : '#ffffff' }}
          >
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] opacity-65">Selected color</p>
              <p className="mt-1 font-mono text-2xl font-semibold tracking-tight">{hex.toUpperCase()}</p>
            </div>
            <div className="flex items-center gap-2">
              <label className="relative inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-current/20 bg-black/65 px-3 text-xs font-semibold text-white backdrop-blur-sm transition-colors hover:bg-black/80">
                <Pipette size={14} />
                Pick
                <input
                  type="color"
                  value={hex}
                  onChange={(e) => selectHex(e.target.value)}
                  className="absolute inset-0 cursor-pointer opacity-0"
                  aria-label="Pick a color"
                />
              </label>
              <button
                type="button"
                onClick={randomize}
                className="inline-flex h-9 items-center gap-2 rounded-xl border border-current/20 bg-black/65 px-3 text-xs font-semibold text-white backdrop-blur-sm transition-colors hover:bg-black/80"
              >
                <Shuffle size={14} />
                Random
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-4 rounded-2xl border border-border/50 bg-secondary/25 p-4">
          <ColorSlider
            label="Hue"
            value={hsl.h}
            max={360}
            unit="°"
            background="linear-gradient(to right, #ef4444, #eab308, #22c55e, #06b6d4, #3b82f6, #a855f7, #ef4444)"
            onChange={(value) => updateHslValue({ ...hsl, h: value })}
          />
          <ColorSlider
            label="Saturation"
            value={hsl.s}
            max={100}
            unit="%"
            background={`linear-gradient(to right, hsl(${hsl.h} 0% ${hsl.l}%), hsl(${hsl.h} 100% ${hsl.l}%))`}
            onChange={(value) => updateHslValue({ ...hsl, s: value })}
          />
          <ColorSlider
            label="Lightness"
            value={hsl.l}
            max={100}
            unit="%"
            background={`linear-gradient(to right, #000, hsl(${hsl.h} ${hsl.s}% 50%), #fff)`}
            onChange={(value) => updateHslValue({ ...hsl, l: value })}
          />
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-medium text-foreground">Tints & shades</p>
            <p className="text-[10px] text-muted-foreground">Click to select</p>
          </div>
          <div className="grid h-12 grid-cols-7 overflow-hidden rounded-xl border border-border/50">
            {palette.map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => selectHex(color)}
                className="relative transition-transform hover:z-10 hover:scale-110 focus:z-10 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-white/80"
                style={{ backgroundColor: color }}
                title={color}
                aria-label={`Select ${color}`}
              />
            ))}
          </div>
        </div>

        <div className="space-y-4">
          {(['hex', 'rgb', 'hsl'] as const).map(field => (
            <ColorField key={field} label={field.toUpperCase()}
              value={draft?.field === field ? draft.text : fields[field]}
              invalid={draft?.field === field && draft.invalid}
              onChange={value => updateField(field, value)}
              onBlur={() => { if (!draft?.invalid) setDraft(undefined); }}
              prefix={field === 'hex' ? '' : field + '('} suffix={field === 'hex' ? '' : ')'} />
          ))}
          {draft?.invalid && <p role="alert" className="text-sm text-destructive">
            {draft.field === 'hex' ? 'Enter 3 or 6 hex digits.' : draft.field === 'rgb'
              ? 'Enter three whole numbers from 0 to 255.' : 'Use a hue from 0 to 360 and two percentages from 0 to 100.'}
          </p>}
        </div>
      </ToolCard>

      <ToolCard className="p-6">
        <p className="text-sm font-medium mb-4">Copy formats</p>
        <div className="space-y-3">
          {draft?.invalid ? <p className="text-sm text-muted-foreground">Finish editing the color to copy it.</p> : Object.entries(formats).map(([label, value]) => (
            <div key={label} className="flex items-center justify-between gap-4 py-2 border-b border-border/20">
              <div>
                <p className="text-[10px] text-muted-foreground uppercase">{label}</p>
                <p className="text-sm font-mono">{value}</p>
              </div>
              <CopyButton text={value} size={14} />
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground mt-6">
          HSL: {hsl.h}° {hsl.s}% {hsl.l}%
        </p>
      </ToolCard>
    </SplitPanes>
  );
}

function ColorSlider({
  label, value, max, unit, background, onChange,
}: {
  label: string;
  value: number;
  max: number;
  unit: string;
  background: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block">
      <span className="mb-2 flex items-center justify-between text-xs">
        <span className="font-medium text-foreground">{label}</span>
        <span className="min-w-12 text-right font-mono text-muted-foreground">{value}{unit}</span>
      </span>
      <input
        type="range"
        min={0}
        max={max}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-2 w-full cursor-pointer appearance-none rounded-full border border-black/10 [&::-moz-range-thumb]:h-5 [&::-moz-range-thumb]:w-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-foreground [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-foreground [&::-webkit-slider-thumb]:shadow-md"
        style={{ background }}
        aria-label={label}
      />
    </label>
  );
}

function ColorField({
  label, value, invalid, onChange, onBlur, prefix = '', suffix = '',
}: {
  label: string; value: string; invalid: boolean; onBlur: () => void; onChange: (v: string) => void; prefix?: string; suffix?: string;
}) {
  return (
    <div>
      <label className="text-xs text-muted-foreground">{label}</label>
      <div className="flex items-center gap-1 mt-1">
        {prefix && !value.trim().toLowerCase().startsWith(prefix) && <span className="text-sm font-mono text-muted-foreground">{prefix}</span>}
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={label}
          aria-invalid={invalid}
          onBlur={onBlur}
          className="min-w-0 flex-1 px-3 py-2 rounded-lg bg-secondary font-mono text-sm focus:outline-none focus:ring-1 focus:ring-primary"
        />
        {suffix && !value.trim().toLowerCase().startsWith(prefix) && <span className="text-sm font-mono text-muted-foreground">{suffix}</span>}
      </div>
    </div>
  );
}
