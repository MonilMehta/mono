import { still } from './motion';

// Paper tickets that carry work around the Desk. They are drawn on top of the page and own no data:
// the task has already changed by the time its ticket moves, so nothing waits for an animation.

export type Slip = { title: string; about?: string; colour: string };
type Box = { left: number; top: number; width: number; height: number };

const OUT = 'cubic-bezier(.23,1,.32,1)', IN_OUT = 'cubic-bezier(.65,0,.35,1)', IN = 'cubic-bezier(.5,0,.9,.4)';
const make = (className: string, parent?: Element, text?: string) => {
  const node = document.createElement('div');
  node.className = className;
  if (text) node.textContent = text;
  parent?.append(node);
  return node;
};

function layer() {
  const found = document.querySelector('.ticket-layer');
  if (found) return found;
  const node = make('ticket-layer', document.body);
  node.setAttribute('aria-hidden', 'true');
  return node;
}

const run = (node: Element, frames: Keyframe[] | PropertyIndexedKeyframes, options: KeyframeAnimationOptions) =>
  node.animate(frames, { fill: 'forwards', ...options }).finished.catch(() => undefined);

export class Ticket {
  node: HTMLElement;
  /** Taken off the page early, by an Undo or by leaving. Whatever was moving it should stop. */
  gone = false;
  onGone?: () => void;
  constructor(public slip: Slip, public box: Box) {
    this.node = make('ticket', layer());
    this.node.style.setProperty('--paper', slip.colour);
    make('ticket-stub', this.node);
    const words = make('ticket-words', this.node, slip.title.slice(0, 160));
    if (slip.about) make('ticket-about', words, slip.about.slice(0, 160));
    this.place(box);
  }

  private place({ left, top, width, height }: Box) {
    Object.assign(this.node.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  }

  /** Off the page and into the hand. */
  lift() {
    return run(this.node, { transform: ['none', 'translateY(-7px) rotate(-1.2deg)'], filter: ['drop-shadow(0 0 0 #0000)', 'drop-shadow(7px 8px 0 #0003)'] }, { duration: 150, easing: OUT });
  }

  /** Along a curve, changing size on the way. */
  async fly(to: Box, { duration = 460, lift = 70, turn = 0, colour = this.slip.colour, land = true }: { duration?: number; lift?: number; turn?: number; colour?: string; land?: boolean } = {}) {
    const from = this.box, steps = 14, side = Math.sign(to.left - from.left) || 1;
    const frames = Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps, ease = t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2, at = (a: number, b: number) => a + (b - a) * ease;
      const width = at(from.width, to.width), height = at(from.height, to.height);
      return {
        left: `${at(from.left, to.left)}px`, top: `${at(from.top, to.top) - Math.sin(ease * Math.PI) * lift - 7 * (1 - ease)}px`,
        width: `${width}px`, height: `${height}px`,
        transform: `rotate(${-1.2 * (1 - ease) + turn * ease + Math.sin(ease * Math.PI) * 5 * side}deg)`,
        filter: `drop-shadow(${7 + Math.sin(ease * Math.PI) * 8}px ${8 + Math.sin(ease * Math.PI) * 10}px 0 #0003)`,
      };
    });
    this.node.animate({ '--paper': colour } as PropertyIndexedKeyframes, { duration, fill: 'forwards' });
    this.node.style.setProperty('--paper', colour);
    await run(this.node, frames, { duration, easing: 'linear' });
    this.box = to;
    this.place(to);
    this.node.getAnimations().forEach(animation => animation.cancel());
    this.node.style.transform = `rotate(${turn}deg)`;
    if (land) await run(this.node, { transform: ['translateY(-3px)', 'translateY(2px)', 'none'], filter: ['drop-shadow(7px 8px 0 #0003)', 'drop-shadow(0 0 0 #0000)', 'drop-shadow(0 0 0 #0000)'] }, { duration: 150, easing: OUT });
  }

  remove() {
    this.gone = true;
    this.node.remove();
    this.onGone?.();
  }
}

const boxOf = (element: Element): Box => { const { left, top, width, height } = element.getBoundingClientRect(); return { left, top, width, height }; };

/** Lifts a row or a card off the page as a ticket. Nothing when motion is off or it is out of sight. */
export function pickUp(element: Element | null | undefined, slip: Slip) {
  if (!element || still()) return;
  const box = boxOf(element);
  if (!box.width || box.top > innerHeight || box.top + box.height < 0) return;
  const height = Math.max(50, Math.min(box.height, 220));
  return new Ticket(slip, { ...box, top: box.height < height ? box.top - (height - box.height) / 2 : box.top, height });
}

/** Carries a ticket to the row it belongs to now. The row waits underneath until it lands. */
export async function deliver(ticket: Ticket, row: HTMLElement, colour: string) {
  // The row may be sliding into place. Its ticket needs to know where it ends up.
  row.getAnimations().forEach(animation => animation.cancel());
  const box = boxOf(row), seen = box.top < innerHeight - 40 && box.top + box.height > 0;
  const hidden = row.animate({ opacity: [0, 0] }, { duration: 4000, fill: 'forwards' });
  const goal = seen ? box : { ...box, top: box.top <= 0 ? -box.height : innerHeight + 20 };
  await ticket.lift();
  await ticket.fly(goal, { colour, duration: 380 + Math.min(260, Math.hypot(goal.left - ticket.box.left, goal.top - ticket.box.top) * .3) });
  hidden.cancel();
  if (ticket.gone) return;
  await run(ticket.node, { opacity: [1, 0] }, { duration: 190, easing: 'ease-out' });
  ticket.remove();
}

const bump = (button: Element | null) => button?.animate({ transform: ['none', 'translateY(-5px)', 'none'], backgroundColor: ['var(--next)', 'var(--next)', 'transparent'], color: ['var(--on-block)', 'var(--on-block)', 'inherit'] }, { duration: 520, easing: OUT });

/** Stamped, then filed away behind its counter. */
export async function stamp(ticket: Ticket, button: Element | null) {
  await ticket.lift();
  const card = { ...ticket.box, width: Math.min(ticket.box.width, 340), height: Math.max(ticket.box.height, 84) };
  await ticket.fly(card, { duration: 170, lift: 0, turn: -2, land: false });
  const mark = make('ticket-stamp', ticket.node, 'Done');
  await run(mark, { transform: ['scale(2.1) rotate(-14deg)', 'scale(.94) rotate(-9deg)', 'scale(1) rotate(-9deg)'], opacity: [0, 1, 1] }, { duration: 210, easing: IN });
  await run(ticket.node, { transform: ['rotate(-2deg)', 'rotate(-3.4deg) translateY(4px)', 'rotate(-2deg)'] }, { duration: 130 });
  await new Promise(resolve => setTimeout(resolve, 120));
  await file(ticket, button);
}

/** Folded in half, then slid behind its counter. */
export async function fold(ticket: Ticket, button: Element | null) {
  await ticket.lift();
  await ticket.fly({ ...ticket.box, width: Math.min(ticket.box.width, 300), height: Math.max(ticket.box.height, 92) }, { duration: 160, lift: 0, land: false });
  make('ticket-crease', ticket.node);
  await run(ticket.node, { clipPath: ['inset(0)', 'inset(0 0 50%)'], transform: ['none', 'translateY(12px)'] }, { duration: 200, easing: IN_OUT });
  await file(ticket, button);
}

async function file(ticket: Ticket, button: Element | null) {
  if (button && !ticket.gone) {
    const to = boxOf(button), from = boxOf(ticket.node);
    const dx = to.left + to.width / 2 - (from.left + from.width / 2), dy = to.top + to.height / 2 - (from.top + from.height / 2);
    await run(ticket.node, [
      { transform: getComputedStyle(ticket.node).transform, easing: IN_OUT },
      { transform: `translate(${dx * .55}px, ${dy * .5 - 60}px) rotate(5deg) scale(.6)`, offset: .5, easing: IN },
      { transform: `translate(${dx}px, ${dy}px) rotate(0deg) scale(.07)` },
    ], { duration: 460 });
    if (!ticket.gone) bump(button);
  }
  ticket.remove();
}

/* ---------- The shredder ---------- */

const WIDTH = 248, HEAD = 44, BIN = 112, PAPER = { width: 204, height: 150 }, STRIPS = 17;
let machine: { well: HTMLElement; head: HTMLElement; bin: HTMLElement; jobs: number; pile: HTMLElement[]; idle?: ReturnType<typeof setTimeout>; ready: Promise<unknown> } | undefined;
let line: Promise<unknown> = Promise.resolve(), waiting = 0;

/** It rises from behind the tray, under whatever is being thrown away. */
function shredder(tray: Element, under: Element) {
  clearTimeout(machine?.idle);
  if (machine?.well.isConnected) { machine.jobs++; return machine; }
  const middle = boxOf(under), left = Math.max(12, Math.min(innerWidth - WIDTH - 12, middle.left + middle.width / 2 - WIDTH / 2));
  const well = make('shredder', layer());
  Object.assign(well.style, { left: `${left}px`, top: `${boxOf(tray).top - HEAD - BIN}px`, width: `${WIDTH}px`, height: `${HEAD + BIN}px` });
  const body = make('shredder-body', well), bin = make('shredder-bin', body), head = make('shredder-head', body);
  make('shredder-slot', head); make('shredder-teeth', head); make('shredder-light', head);
  return machine = { well, head, bin, jobs: 1, pile: [], ready: run(body, { transform: [`translateY(${HEAD + BIN}px)`, 'translateY(-6px)', 'none'] }, { duration: 360, easing: OUT }) };
}

function rest(now: NonNullable<typeof machine>) {
  if (--now.jobs > 0) return;
  now.idle = setTimeout(async () => {
    if (machine === now) machine = undefined;
    await run(now.well.firstElementChild!, { transform: ['none', `translateY(${HEAD + BIN}px)`] }, { duration: 300, easing: IN });
    now.well.remove();
  }, 650);
}

/** Feeds a ticket through the slot. It comes out of the bottom in strips. Deleted tasks also count toward Trash. */
export async function shred(ticket: Ticket, tray: Element | null, under: Element | null, trash?: Element | null) {
  if (!tray || !under) return ticket.remove();
  const unit = shredder(tray, under), wait = line, place = waiting++;
  // Lets the next one in, once.
  let finish = () => {};
  line = new Promise<void>(resolve => { let open = true; finish = () => { if (open) { open = false; waiting = Math.max(0, waiting - 1); resolve(); } }; });
  let feeding = false;
  try {
    const slot = boxOf(unit.well), left = slot.left + (WIDTH - PAPER.width) / 2, above = slot.top - PAPER.height - 16;
    await ticket.lift();
    // Several at once wait in a loose pile above the slot.
    await ticket.fly({ left: left + place * 7, top: above - place * 9, ...PAPER }, { duration: 500, lift: 90, turn: place * 1.6, land: false });
    await Promise.all([wait, unit.ready]);
    if (ticket.gone || !unit.well.isConnected) return;
    if (place) await ticket.fly({ left, top: above, ...PAPER }, { duration: 130, lift: 0, land: false });
    unit.pile.splice(0).forEach(strip => strip.remove());
    const { node } = ticket, gap = 16 + 12, travel = PAPER.height + gap, feed = 780;
    unit.head.dataset.running = 'true';
    feeding = true;
    const strips = Array.from({ length: STRIPS }, (_, i) => {
      const wide = PAPER.width / STRIPS, strip = make('shredder-strip', unit.bin);
      Object.assign(strip.style, { left: `${(WIDTH - PAPER.width) / 2 + i * wide}px`, width: `${wide - .75}px`, height: `${PAPER.height}px` });
      const copy = node.cloneNode(true) as HTMLElement;
      copy.getAnimations().forEach(animation => animation.cancel());
      Object.assign(copy.style, { left: `${-i * wide}px`, top: '0', width: `${PAPER.width}px`, height: `${PAPER.height}px`, transform: 'none', filter: 'none' });
      strip.append(copy);
      return strip;
    });
    unit.pile = strips;
    ticket.onGone = () => strips.forEach(strip => strip.remove());
    // The paper is hidden below the slot at the same rate as it moves, so it looks swallowed.
    const paper = run(node, [
      { transform: 'translateY(0) rotate(0deg)', clipPath: 'inset(0 -20px 0)', filter: 'drop-shadow(0 0 0 #0000)' },
      { transform: `translateY(${gap}px) rotate(0deg)`, clipPath: 'inset(0 -20px 0)', filter: 'drop-shadow(0 0 0 #0000)', offset: gap / travel },
      { transform: `translateY(${travel}px) rotate(0deg)`, clipPath: `inset(0 -20px ${PAPER.height}px)`, filter: 'drop-shadow(0 0 0 #0000)' },
    ], { duration: feed, easing: 'linear' });
    run(unit.well, { transform: ['none', 'translateX(1.5px)', 'translateX(-1.5px)', 'none'] }, { duration: 90, iterations: Math.round(feed / 90), easing: 'steps(3)' });
    const begin = feed * (gap / travel) + 60;
    const shredded = strips.map((strip, i) => {
      const drift = (i - STRIPS / 2) * .9 + Math.sin(i * 7.3) * 5, tilt = Math.sin(i * 4.1) * 7;
      return run(strip, [
        { transform: `translateY(${-PAPER.height}px)`, easing: 'linear' },
        { transform: `translate(${drift * .25}px, -34px) rotate(${tilt * .25}deg)`, offset: .56, easing: IN },
        { transform: `translate(${drift}px, ${BIN - 40 + Math.abs(Math.sin(i * 2.7)) * 16}px) rotate(${tilt * 2.4}deg)`, offset: .86, easing: OUT },
        { transform: `translate(${drift * 1.3}px, ${BIN - 26 + Math.abs(Math.sin(i * 2.7)) * 14}px) rotate(${tilt * 3.4}deg)` },
      ], { duration: feed * 1.5, delay: begin + Math.abs(Math.sin(i * 5.7)) * 60, fill: 'both' });
    });
    setTimeout(() => { if (!ticket.gone && unit.well.isConnected) crumbs(slot, ticket.slip.colour); }, begin);
    await paper;
    // From here only the strips are left.
    if (!ticket.gone) node.style.visibility = 'hidden';
    delete unit.head.dataset.running;
    feeding = false;
    finish();
    await Promise.all(shredded);
    if (!ticket.gone && trash) bump(trash);
    ticket.onGone = undefined;
  } finally {
    if (feeding) delete unit.head.dataset.running;
    finish();
    ticket.remove();
    rest(unit);
  }
}

/** A few square scraps escape at the sides. */
function crumbs(slot: Box, colour: string) {
  for (let i = 0; i < 16; i++) {
    const bit = make('ticket-crumb', layer()), side = i % 2 ? 1 : -1, x = slot.left + WIDTH / 2 + side * (WIDTH / 2 - 26 + (i % 5) * 6), y = slot.top + 6;
    Object.assign(bit.style, { left: `${x}px`, top: `${y}px`, background: i % 6 ? colour : 'var(--foreground)' });
    const out = side * (14 + (i * 13) % 46), up = 16 + (i * 17) % 44;
    void run(bit, [
      { transform: 'none', opacity: 1, easing: OUT },
      { transform: `translate(${out * .6}px, ${-up}px)`, opacity: 1, offset: .35, easing: IN },
      { transform: `translate(${out}px, ${HEAD + BIN - 12}px)`, opacity: 1, offset: .92 },
      { transform: `translate(${out}px, ${HEAD + BIN - 12}px)`, opacity: 0 },
    ], { duration: 720 + (i * 31) % 240, delay: i * 26, fill: 'both' }).then(() => bit.remove());
  }
}

/** Back out of a counter: an Undo, or something restored. */
export function comeBack(button: Element | null, slip: Slip) {
  if (!button || still()) return;
  const { left, top, width } = boxOf(button);
  return new Ticket(slip, { left: left + width / 2 - 60, top: top - 8, width: 120, height: 44 });
}

/** Leaving the page takes every ticket with it. */
export function clearTickets() {
  clearTimeout(machine?.idle);
  machine = undefined;
  line = Promise.resolve();
  waiting = 0;
  document.querySelector('.ticket-layer')?.remove();
}
