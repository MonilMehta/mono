// Three squares wide by five tall, apart from M, N and W. Read left to right, top to bottom.
const GLYPHS: Record<string, string> = {
  A: '010101111101101', B: '110101110101110', C: '111100100100111', D: '110101101101110', E: '111100110100111',
  F: '111100110100100', G: '111100101101111', H: '101101111101101', I: '111010010010111', J: '001001001101111',
  K: '101101110101101', L: '100100100100111', M: '1000111011101011000110001', N: '10011101101110011001', O: '111101101101111',
  P: '111101111100100', Q: '111101101111001', R: '110101110101101', S: '111100111001111', T: '111010010010010',
  U: '101101101101111', V: '101101101101010', W: '1000110001101011101110001', X: '101101010101101', Y: '101101010010010',
  Z: '111001010100111',
  0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001',
  5: '111100111001111', 6: '111100111101111', 7: '111001001001001', 8: '111101111101111', 9: '111101111001111',
  ':': '01010',
};

/** The squares to light for a word, as [column, row] pairs, and how many columns it spans. */
export function pixels(text: string) {
  const cells: [number, number][] = [];
  let column = 0;
  for (const letter of text.toUpperCase()) {
    const bits = GLYPHS[letter];
    if (!bits) { column += 2; continue; }
    const width = bits.length / 5;
    for (let i = 0; i < bits.length; i++) if (bits[i] === '1') cells.push([column + i % width, Math.floor(i / width)]);
    column += width + 1;
  }
  return { cells, width: Math.max(0, column - 1) };
}
