export async function fileDigest(source: Blob, algorithm: string) {
  const digest = await crypto.subtle.digest(algorithm, await source.arrayBuffer());
  const bytes = new Uint8Array(digest);
  const hex = Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
  const sri = algorithm.replace('-', '').toLowerCase() + '-' + btoa(String.fromCharCode(...bytes));
  return { hex, sri };
}

export function matchesChecksum(expected: string, result: { hex: string; sri: string }) {
  const value = expected.trim();
  return value.toLowerCase() === result.hex || value === result.sri;
}
