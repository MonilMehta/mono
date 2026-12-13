// New cards follow the grid until a drag or arrow key saves a free position.
// A record without a slot is always treated as a user placement.
export type BoardPosition = { x: number; y: number; slot?: number };

export const BOARD_CARD_WIDTH = 250;
const BOARD_MARGIN = 28;

export function nextBoardLayer(items: readonly { boardLayer?: number }[]) {
  return Math.max(items.length + 1, ...items.map((item) => item.boardLayer ?? 0)) + 1;
}

export function boardPlacement(index: number, width: number, saved?: BoardPosition) {
  const available = Math.max(0, width - BOARD_CARD_WIDTH - BOARD_MARGIN * 2);
  if (saved && saved.slot === undefined) {
    return { left: BOARD_MARGIN + Math.max(0, Math.min(1, saved.x)) * available, top: Math.max(52, saved.y) };
  }
  const stride = BOARD_CARD_WIDTH + BOARD_MARGIN;
  const columns = Math.max(1, Math.floor((width - BOARD_MARGIN) / stride));
  const slot = saved?.slot ?? index;
  const column = slot % columns;
  return {
    left: BOARD_MARGIN + column * stride,
    top: 64 + Math.floor(slot / columns) * 310 + [0, 48, 12][column % 3],
  };
}

export function boardPosition(x: number, y: number, width: number, height: number, cardHeight: number): BoardPosition {
  return {
    x: Math.max(0, Math.min(1, (x - BOARD_MARGIN) / Math.max(1, width - BOARD_CARD_WIDTH - BOARD_MARGIN * 2))),
    y: Math.max(52, Math.min(height - cardHeight - BOARD_MARGIN, y)),
  };
}
