// Test helpers: boards written as rows of '.', 'B' and 'W', and a seeded random generator.
import { BLACK, Board, Cell, Color, EMPTY, State, WHITE } from './rules';

export const at = (x: number, y: number): number => y * 8 + x;

/** Missing rows and columns are empty. */
export const board = (...rows: string[]): Board => {
    const cells: Board = new Array<Cell>(64).fill(EMPTY);
    rows.forEach((row, y) => {
        [...row].forEach((mark, x) => {
            if (mark === 'B') cells[at(x, y)] = BLACK;
            if (mark === 'W') cells[at(x, y)] = WHITE;
        });
    });
    return cells;
};

export const stateOf = (cells: Board, turn: Color = BLACK, used: number[] = []): State => ({
    board: cells,
    turn,
    used,
    result: null,
    passed: null,
});

export const seeded = (seed: number): (() => number) => {
    let value = seed >>> 0;
    return () => {
        value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
        return value / 2 ** 32;
    };
};
