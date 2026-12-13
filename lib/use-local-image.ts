import { useEffect, useRef, useState } from 'react';

// Decode replacements before swapping the current result. Clear and newer
// uploads invalidate any earlier read still in progress.
export function useLocalImage<T>(prepare: (image: HTMLImageElement, file: File) => T) {
  const [result, setResult] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const job = useRef(0);
  useEffect(() => () => { job.current++; }, []);

  async function loadFile(file: File) {
    const id = ++job.current;
    setError('');
    setLoading(true);
    try {
      const image = new Image();
      image.src = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      await image.decode();
      if (!image.naturalWidth || !image.naturalHeight) throw new Error();
      if (id === job.current) setResult(prepare(image, file));
    } catch {
      if (id === job.current) setError('Could not process that image. Try a different PNG, JPEG, WebP or SVG.');
    } finally {
      if (id === job.current) setLoading(false);
    }
  }

  function clear() {
    job.current++;
    setResult(null);
    setError('');
    setLoading(false);
  }

  return { result, loading, error, loadFile, clear };
}
