import { CPU, type Cell, newState, PLAYER, type State } from './rules';

/** 'o' is the player, 'x' the CPU, '.' empty; spaces are ignored. */
export const board = (text: string): Cell[] =>
    [...text.replace(/\s/g, '')].map((c) => (c === 'o' ? PLAYER : c === 'x' ? CPU : 0));

export const stateOf = (text: string, patch: Partial<State> = {}): State => ({
    ...newState(patch.first ?? PLAYER),
    board: board(text),
    ...patch,
});

export const points = (player: number, cpu: number): State['scores'] => ({ [PLAYER]: player, [CPU]: cpu });
