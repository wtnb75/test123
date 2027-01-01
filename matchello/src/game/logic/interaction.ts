// What a press and release on the board means, and what the guiding finger shows.
import { Color, Move, State, WHITE } from './rules';

/** The CPU plays White in a CPU game and neither side when two people share the device. */
export const cpuToMove = (turn: Color, twoPlayers: boolean): boolean => !twoPlayers && turn === WHITE;

/** Board input counts on the human's turn, with nothing playing or covering it. */
export const acceptsInput = (
    state: Pick<State, 'turn' | 'result'>,
    busy: boolean,
    covered: boolean,
    twoPlayers = false,
): boolean => !busy && !covered && !state.result && !cpuToMove(state.turn, twoPlayers);

export interface Release {
    selected: number | null;
    move: Move | null;
}

export const swapBetween = (moves: Move[], a: number, b: number): Move | null =>
    moves.find((m) => m.type === 'swap' && ((m.from === a && m.to === b) || (m.from === b && m.to === a))) ?? null;

export const inSwap = (moves: Move[], cell: number): boolean =>
    moves.some((m) => m.type === 'swap' && (m.from === cell || m.to === cell));

/** `pressed` / `released` are cells, or null outside the board. */
export const resolveRelease = (
    moves: Move[],
    selected: number | null,
    pressed: number | null,
    released: number | null,
): Release => {
    if (pressed === null || released === null) return { selected, move: null };
    if (pressed !== released) return { selected: null, move: swapBetween(moves, pressed, released) };
    const swap = selected === null ? null : swapBetween(moves, selected, released);
    const move = swap ?? moves.find((m) => m.type === 'place' && m.at === released) ?? null;
    if (move) return { selected: null, move };
    const select = inSwap(moves, released) && selected !== released;
    return { selected: select ? released : null, move: null };
};

export interface Guided {
    swap: boolean;
    place: boolean;
}

export type Finger =
    | { type: 'swap'; from: number; to: number }
    | { type: 'place'; at: number };

/** The one thing to point at: the first swap once per game, else the first placement once. */
export const fingerFor = (moves: Move[], guided: Guided): Finger | null => {
    const swap = moves.find((m) => m.type === 'swap');
    if (swap && !guided.swap) return swap;
    const place = moves.find((m) => m.type === 'place');
    if (place && !guided.place) return place;
    return null;
};

/**
 * How the finger's tween repeats. A swap traces one way and rests at the target: without yoyo,
 * `repeatDelay` would jump back to the start before waiting, so it has to `hold` there instead.
 * A poke goes out and back, and waits after the round trip.
 */
export const fingerTiming = (type: Move['type'], delay: number) =>
    type === 'swap' ? { yoyo: false, hold: delay } : { yoyo: true, repeatDelay: delay };
