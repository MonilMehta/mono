export const imageFormats = {
  png: 'PNG', jpg: 'JPEG', webp: 'WebP', svg: 'SVG paths', ico: 'ICO favicon',
  pdf: 'PDF', bmp: 'Bitmap', txt: 'Data URL', css: 'CSS background',
} as const;

export type ImageFormat = keyof typeof imageFormats;
export type ImageFit = 'contain' | 'cover' | 'stretch';

function encodeCanvas(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob?.type === type) resolve(blob);
    else reject(new Error('This browser cannot write the selected format. Choose another output.'));
  }, type, quality));
}

export function asDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('The file could not be read.'));
    reader.readAsDataURL(file);
  });
}

function trace(pixels: ImageData, signal: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(new URL('./image-trace.worker.ts', import.meta.url));
    function close() {
      worker.terminate();
      signal.removeEventListener('abort', abort);
    }
    function abort() { close(); reject(new Error('Trace cancelled.')); }
    signal.addEventListener('abort', abort, { once: true });
    worker.onmessage = event => { close(); resolve(event.data); };
    worker.onerror = () => { close(); reject(new Error('The image could not be traced.')); };
    worker.postMessage(pixels, [pixels.data.buffer]);
  });
}

function bitmap(pixels: ImageData) {
  // 24-bit BMP stores BGR rows bottom-up and aligns each row to four bytes.
  const { width, height, data } = pixels;
  const stride = Math.ceil(width * 3 / 4) * 4;
  const bytes = new Uint8Array(54 + stride * height);
  const header = new DataView(bytes.buffer);
  bytes.set([0x42, 0x4d]);
  header.setUint32(2, bytes.length, true);
  header.setUint32(10, 54, true);
  header.setUint32(14, 40, true);
  header.setUint32(18, width, true);
  header.setUint32(22, height, true);
  header.setUint16(26, 1, true);
  header.setUint16(28, 24, true);
  header.setUint32(34, stride * height, true);
  for (let y = 0; y < height; y++) {
    let dest = 54 + (height - 1 - y) * stride;
    for (let src = y * width * 4; src < (y + 1) * width * 4; src += 4) {
      bytes[dest++] = data[src + 2];
      bytes[dest++] = data[src + 1];
      bytes[dest++] = data[src];
    }
  }
  return new Blob([bytes], { type: 'image/bmp' });
}

function favicon(png: Blob, size: number) {
  const header = new Uint8Array(22);
  const view = new DataView(header.buffer);
  view.setUint16(2, 1, true); // ICO with one PNG directory entry
  view.setUint16(4, 1, true);
  header[6] = header[7] = size % 256;
  view.setUint16(10, 1, true);
  view.setUint16(12, 32, true);
  view.setUint32(14, png.size, true);
  view.setUint32(18, header.length, true);
  return new Blob([header, png], { type: 'image/x-icon' });
}

export function imageSizeError(width: number, height: number): string {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    return 'Enter a whole number of at least 1 px for each dimension.';
  }
  if (width > 16_384 || height > 16_384) return 'Width and height must each be 16,384 px or less.';
  if (width * height > 32_000_000) return 'Reduce the dimensions to 32 megapixels or less.';
  return '';
}

export async function exportImage(
  image: HTMLImageElement, format: ImageFormat, width: number, height: number,
  quality: number, signal: AbortSignal, fit: ImageFit = 'stretch',
) {
  const sizeError = imageSizeError(width, height);
  if (sizeError) throw new Error(sizeError);
  const canvas = document.createElement('canvas');
  // Trace a bounded color sample, then scale the vector viewBox to the requested dimensions.
  const scale = format === 'svg' ? Math.min(1, 512 / Math.max(width, height)) : 1;
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image rendering is unavailable.');
  if (format === 'jpg' || format === 'bmp') {
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingQuality = 'high';
  const mode = format === 'ico' ? 'contain' : fit;
  if (mode === 'stretch') {
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  } else {
    const ratioX = canvas.width / image.naturalWidth;
    const ratioY = canvas.height / image.naturalHeight;
    const ratio = mode === 'contain' ? Math.min(ratioX, ratioY) : Math.max(ratioX, ratioY);
    const w = image.naturalWidth * ratio, h = image.naturalHeight * ratio;
    ctx.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  }
  switch (format) {
    case 'bmp': return bitmap(ctx.getImageData(0, 0, width, height));
    case 'svg': {
      const svg = await trace(ctx.getImageData(0, 0, canvas.width, canvas.height), signal);
      return new Blob([svg.replace('<svg ', `<svg width="${width}" height="${height}" preserveAspectRatio="none" `)], { type: 'image/svg+xml' });
    }
    case 'jpg': return encodeCanvas(canvas, 'image/jpeg', quality / 100);
    case 'webp': return encodeCanvas(canvas, 'image/webp', quality / 100);
    case 'png': return encodeCanvas(canvas, 'image/png');
    case 'ico': return favicon(await encodeCanvas(canvas, 'image/png'), width);
    case 'pdf': {
      const { PDFDocument } = await import('pdf-lib');
      const pdf = await PDFDocument.create();
      const png = await pdf.embedPng(await (await encodeCanvas(canvas, 'image/png')).arrayBuffer());
      const page = pdf.addPage([width * .75, height * .75]);
      page.drawImage(png, { width: page.getWidth(), height: page.getHeight() });
      return new Blob([await pdf.save()], { type: 'application/pdf' });
    }
    case 'txt':
    case 'css': {
      const url = await asDataUrl(await encodeCanvas(canvas, 'image/png'));
      return format === 'txt' ? new Blob([url], { type: 'text/plain' }) :
        new Blob([`.image {\n  background-image: url("${url}");\n}\n`], { type: 'text/css' });
    }
  }
}
