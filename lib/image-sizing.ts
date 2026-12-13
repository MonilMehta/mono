type Size = { width: number; height: number };

// Keep the locked ratio separate from the rounded fields to prevent drift.
type SizeDraft = { width: string; height: string; ratio: Size | null };

export function sizeDraft({ width, height }: Size, locked = true): SizeDraft {
  return { width: String(width), height: String(height), ratio: locked ? { width, height } : null };
}

export function editDimension(draft: SizeDraft, axis: keyof Size, value: string): SizeDraft {
  const next = { ...draft, [axis]: value };
  if (draft.ratio) {
    const other = axis === 'width' ? 'height' : 'width';
    const pixels = Number(value);
    next[other] = Number.isSafeInteger(pixels) && pixels > 0
      ? String(Math.max(1, Math.round(pixels * draft.ratio[other] / draft.ratio[axis])))
      : '';
  }
  return next;
}

export function hasDifferentRatio(source: Size, output: Size) {
  // An edit on either axis can round the linked dimension by half a pixel.
  return Math.abs(output.width * source.height - output.height * source.width)
    > Math.max(source.width, source.height) / 2;
}

export function sizePresets(original: Size) {
  const presets = [
    { name: 'Open Graph', width: 1200, height: 630 },
    { name: 'Square', width: 1080, height: 1080 },
    { name: 'Story', width: 1080, height: 1920 },
    { name: 'Dribbble', width: 1600, height: 1200 },
    { name: 'Full HD', width: 1920, height: 1080 },
    { name: '4K UHD', width: 3840, height: 2160 },
  ];
  return [
    { name: 'Original', ...original },
    ...presets.filter(p => p.width !== original.width || p.height !== original.height),
  ];
}
