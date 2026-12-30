// Test helpers: boards written as rows of '.', 'B' and 'W', and a seeded random generator.
import { BLACK, Board, Cell, Color, EMPTY, State, WHITE } from './rules';

export const atOf = (size: number, x: number, y: number): number => y * size + x;
export const at = (x: number, y: number): number => atOf(8, x, y);

/** Missing rows and columns are empty. `board` is the 8x8 shorthand. */
export const boardOf = (size: number, ...rows: string[]): Board => {
    const cells: Board = new Array<Cell>(size * size).fill(EMPTY);
    rows.slice(0, size).forEach((row, y) => {
        [...row].slice(0, size).forEach((mark, x) => {
            if (mark === 'B') cells[atOf(size, x, y)] = BLACK;
            if (mark === 'W') cells[atOf(size, x, y)] = WHITE;
        });
    });
    return cells;
};

export const board = (...rows: string[]): Board => boardOf(8, ...rows);

/** A board of `size` with only the given stones set. */
export const boardFrom = (size: number, stones: [number, number, Color][]): Board => {
    const cells: Board = new Array<Cell>(size * size).fill(EMPTY);
    for (const [x, y, color] of stones) cells[atOf(size, x, y)] = color;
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
