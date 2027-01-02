import { FORBID_SWAP_BACK } from '../params';
import { applyMove, CPU, isSwappable, legalMoves, Move, PLAYER, State } from './rules';

export type Pair = readonly [number, number];

export interface Release {
    selected: number | null;
    move: Move | null;
    /** The pair that was tried although it may not be swapped back: shake it. */
    shake?: Pair;
}

/** The two stones that would be swappable but for the swap-back rule. */
export const bannedPair = (state: State): Pair | null => {
    const pair = state.lastSwap;
    if (!FORBID_SWAP_BACK || !pair) return null;
    const [a, b] = pair;
    return state.board[a] && state.board[b] && state.board[a] !== state.board[b] ? [a, b] : null;
};

const isBanned = (state: State, a: number | null, b: number | null): boolean => {
    const pair = bannedPair(state);
    return pair !== null && a !== b && pair.includes(a as number) && pair.includes(b as number);
};

/**
 * What a press and release on the board means. `pressed` / `released` are cell numbers, or null outside the
 * board. Releasing on the pressed cell is a tap, anywhere else a drag.
 */
export const resolveRelease = (
    state: State,
    selected: number | null,
    pressed: number | null,
    released: number | null,
): Release => {
    if (pressed === null) return { selected: released === null ? null : selected, move: null };
    const onStone = state.board[pressed] !== 0;
    if (pressed !== released) {
        if (!onStone) return { selected, move: null };
        if (isBanned(state, pressed, released)) return { selected: null, move: null, shake: bannedPair(state)! };
        const swap = released !== null && isSwappable(state, pressed, released);
        return { selected: null, move: swap ? { kind: 'swap', a: pressed, b: released } : null };
    }
    if (!onStone) return { selected: null, move: { kind: 'place', at: pressed } };
    if (selected === pressed) return { selected: null, move: null };
    if (selected !== null && isSwappable(state, selected, pressed)) {
        return { selected: null, move: { kind: 'swap', a: selected, b: pressed } };
    }
    if (isBanned(state, selected, pressed)) return { selected: null, move: null, shake: bannedPair(state)! };
    return { selected: pressed, move: null };
};

/** The selection once a drag has left the pressed cell: only the pressed stone's own one survives. */
export const selectionWhileDragging = (selected: number | null, pressed: number): number | null =>
    selected === pressed ? selected : null;

/** The cell the placing finger taps: the center when it is free, else the lowest free cell. */
export const placeHintCell = (state: State): number => {
    const center = Math.floor(state.board.length / 2);
    return state.board[center] === 0 ? center : state.board.indexOf(0);
};

const cpuGains = (before: State, after: State): boolean => after.scores[CPU] > before.scores[CPU];

/**
 * A move the finger may show: it gives the CPU no point, and neither can the CPU's reply.
 * A move that ends the game has no reply, and must not lose.
 */
const isSafeToShow = (state: State, move: Move): boolean => {
    const next = applyMove(state, move).state;
    if (cpuGains(state, next)) return false;
    if (next.result !== null) return next.result !== CPU;
    return !legalMoves(next).some((reply) => cpuGains(next, applyMove(next, reply).state));
};

/** The first safe swap in cell order. */
export const hintSwap = (state: State): { a: number; b: number } | null => {
    for (const move of legalMoves(state)) {
        if (move.kind === 'swap' && isSafeToShow(state, move)) return { a: move.a, b: move.b };
    }
    return null;
};

/** What the hints remember over one game. */
export interface HintMemory {
    hasSwapped: boolean;
    /** Turn on which the swap finger appeared; it is shown on that turn only. */
    swapHintTurn: number | null;
}

export const newHintMemory = (): HintMemory => ({ hasSwapped: false, swapHintTurn: null });

export const isFirstPlayerTurn = (state: State): boolean => state.turns === (state.first === PLAYER ? 0 : 1);

/** Whether the side to move plays its first turn: both sides in two-player mode, only the player in the CPU game. */
export const isFirstTurn = (state: State, twoPlayer = false): boolean =>
    twoPlayer ? state.turns < 2 : isFirstPlayerTurn(state);

export type Finger = { kind: 'tap'; at: number } | { kind: 'drag'; from: number; to: number };

/** The virtual finger to show now, if any. The drag hint teaches a CPU-safe swap, so two-player mode never shows it. */
export const fingerFor = (state: State, selected: number | null, memory: HintMemory, twoPlayer = false): Finger | null => {
    if (state.result || selected !== null) return null;
    if (twoPlayer) return isFirstTurn(state, true) ? { kind: 'tap', at: placeHintCell(state) } : null;
    if (state.turn !== PLAYER) return null;
    if (isFirstPlayerTurn(state)) return { kind: 'tap', at: placeHintCell(state) };
    if (memory.hasSwapped || (memory.swapHintTurn ?? state.turns) !== state.turns) return null;
    const swap = hintSwap(state);
    return swap && { kind: 'drag', from: swap.a, to: swap.b };
};

/** The parts of a Phaser pointer that decide whether a press counts. */
export interface PressPointer {
    wasTouch: boolean;
    button: number;
    isDown: boolean;
}

/** Any touch, or the left mouse button. */
export function isPrimaryButton(pointer: Pick<PressPointer, 'wasTouch' | 'button'>): boolean {
    return pointer.wasTouch || pointer.button === 0;
}

/**
 * What a new press does while `held` is the pointer of the pending press:
 * 'restart' means the pending press lost its release and is dropped first.
 */
export function pressAction(held: PressPointer | null, next: PressPointer): 'ignore' | 'start' | 'restart' {
    if (held && held !== next && held.isDown) return 'ignore';
    if (!isPrimaryButton(next)) return 'ignore';
    return held ? 'restart' : 'start';
}

/** A mouse that moves with its left button up was released without us seeing it. */
export function releaseWasMissed(pointer: { wasTouch: boolean; leftButtonDown(): boolean }): boolean {
    return !pointer.wasTouch && !pointer.leftButtonDown();
}
