export function uuidV4(source: Crypto = crypto) {
  if (typeof source.randomUUID === 'function') return source.randomUUID();
  // Local HTTP previews can use getRandomValues even when randomUUID is unavailable.
  const bytes = source.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export function encodeBase64(text: string, urlSafe: boolean) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  const encoded = btoa(binary);
  return urlSafe ? encoded.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : encoded;
}

export function decodeBase64(text: string, urlSafe: boolean) {
  const value = text.replace(/\s/g, '');
  const binary = atob(urlSafe ? value.replace(/-/g, '+').replace(/_/g, '/') : value);
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
}

export function parseAddress(input: string) {
  const address = input.trim();
  const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(address) ? address : 'https://' + address);
  const params: Record<string, string | string[]> = Object.create(null);
  for (const [key, value] of url.searchParams) {
    const existing = params[key];
    if (existing === undefined) params[key] = value;
    else if (Array.isArray(existing)) existing.push(value);
    else params[key] = [existing, value];
  }
  return { href: url.href, origin: url.origin, pathname: url.pathname, params, hash: url.hash };
}
