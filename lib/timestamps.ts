export type UnixUnit = 'auto' | 's' | 'ms';

export function parseUnix(input: string, unit: UnixUnit) {
  const text = input.trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(text)) return null;
  const value = Number(text);
  const seconds = unit === 's' || (unit === 'auto' && Math.abs(value) < 1e10);
  const date = new Date(seconds ? value * 1000 : value);
  return Number.isFinite(date.getTime()) ? { date, unit: seconds ? 's' : 'ms' } : null;
}

export function parseIso(input: string) {
  const text = input.trim();
  const parts = text.match(/^(\d{4})-(\d\d)-(\d\d)(?:[T ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)?)?$/i);
  if (!parts) return null;
  // Date silently rolls February 30 into March. Check the calendar before applying the offset.
  const calendar = new Date(text.slice(0, 10));
  if (calendar.getUTCDate() !== Number(parts[3])) return null;
  const date = new Date(text.replace(' ', 'T'));
  return Number.isFinite(date.getTime()) ? date : null;
}
