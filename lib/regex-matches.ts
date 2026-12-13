export type RegexInput = { pattern: string; flags: string; text: string };
export type RegexResult = {
  matches: { match: string; index: number }[];
  truncated?: boolean;
  error?: string;
};

export function findMatches({ pattern, flags, text }: RegexInput): RegexResult {
  const matches: RegexResult['matches'] = [];
  try {
    const expression = new RegExp(pattern, flags);
    // matchAll advances by a full code point after empty Unicode matches.
    const found = expression.global ? text.matchAll(expression) : [expression.exec(text)];
    for (const match of found) {
      if (!match) break;
      if (matches.length === 1000) return { matches, truncated: true };
      matches.push({ match: match[0], index: match.index });
    }
    return { matches };
  } catch (error) {
    return { matches, error: error instanceof Error ? error.message : 'Invalid pattern' };
  }
}
