export const CASES = ['Original', 'UPPERCASE', 'lowercase', 'camelCase', 'PascalCase', 'snake_case', 'kebab-case'] as const;
export type TextOptions = {
  casing: (typeof CASES)[number];
  trim: boolean;
  unique: boolean;
  removeBlank: boolean;
  sort: 'original' | 'asc' | 'desc';
};

function convertLine(line: string, casing: TextOptions['casing']) {
  if (casing === 'Original') return line;
  if (casing === 'UPPERCASE') return line.toUpperCase();
  if (casing === 'lowercase') return line.toLowerCase();
  const words = line.normalize('NFC')
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
    .replace(/([\p{Ll}\d])(\p{Lu})/gu, '$1 $2')
    .toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  if (casing === 'snake_case') return words.join('_');
  if (casing === 'kebab-case') return words.join('-');
  return words.map((word, i) => i === 0 && casing === 'camelCase'
    ? word : word.replace(/^./u, first => first.toUpperCase())).join('');
}

export function transformText(text: string, options: TextOptions) {
  const convert = (line: string) => convertLine(options.trim ? line.trim() : line, options.casing);
  if (!options.removeBlank && !options.unique && options.sort === 'original') {
    return text.replace(/[^\r\n]+/g, convert);
  }
  const newline = text.match(/\r\n?|\n/)?.[0] ?? '\n';
  const trailing = /[\r\n]$/.test(text);
  const input = text.split(/\r\n?|\n/);
  if (trailing) input.pop();
  let lines = input.map(convert);
  if (options.removeBlank) lines = lines.filter(line => line.trim());
  if (options.unique) lines = [...new Set(lines)];
  if (options.sort !== 'original') {
    const collator = new Intl.Collator(undefined, { numeric: true });
    lines.sort(collator.compare);
    if (options.sort === 'desc') lines.reverse();
  }
  return lines.join(newline) + (trailing && lines.length ? newline : '');
}
