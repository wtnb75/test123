// Helpers for the unit tests: small boards written as text, and a seeded random source.
import { BOARD_SIZE, MOVE_LIMIT, STONE_STOCK } from '../params';
import type { Board, Kind, Owner, Piece } from './board';
import type { GameState } from './rules';

const KINDS = new Set(['K', 'R', 'B', 'G', 'S', 'N', 'L', 'P', 'O']);

/**
 * A board from 9 rows of 9 characters: '.' is empty, an upper-case letter is the player's piece, a lower-case
 * letter the CPU's (K king, R rook, B bishop, G gold, S silver, N knight, L lance, P pawn, O stone).
 * All pieces are unpromoted.
 */
export function boardFrom(rows: string[]): Board {
    if (rows.length !== BOARD_SIZE) throw new Error(`need ${BOARD_SIZE} rows`);
    return rows.map((row) => {
        if (row.length !== BOARD_SIZE) throw new Error(`row "${row}" needs ${BOARD_SIZE} characters`);
        return [...row].map((ch): Piece | null => {
            if (ch === '.') return null;
            const kind = ch.toUpperCase();
            if (!KINDS.has(kind)) throw new Error(`unknown piece "${ch}"`);
            return { kind: kind as Kind, promoted: false, owner: (ch === kind ? 0 : 1) as Owner };
        });
    });
}

export const EMPTY_ROWS: readonly string[] = Array<string>(BOARD_SIZE).fill('.'.repeat(BOARD_SIZE));

/** The empty rows with some cells replaced: `with_({ '4,4': 'R' })`. */
export function rowsWith(cells: Record<string, string>): string[] {
    const rows = EMPTY_ROWS.map((r) => [...r]);
    for (const [key, ch] of Object.entries(cells)) {
        const [x, y] = key.split(',').map(Number);
        rows[y][x] = ch;
    }
    return rows.map((r) => r.join(''));
}

export function stateFrom(board: Board, over: Partial<GameState> = {}): GameState {
    return { board, stock: [STONE_STOCK, STONE_STOCK], turn: 0, plies: 0, moveLimit: MOVE_LIMIT, outcome: null, ...over };
}

/** A small deterministic generator (mulberry32): returns [0, 1). */
export function seeded(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
