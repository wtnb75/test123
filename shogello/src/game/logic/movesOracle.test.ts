import { describe, expect, it } from 'vitest';
import { BOARD_SIZE } from '../params';
import type { Board, Piece } from './board';
import { seeded } from './fixtures';
import { allMoves, movesOf } from './moves';
import { applyMove, type GameState, newGame } from './rules';

/**
 * An oracle for piece movement written from the shape of the move, not by walking steps like the
 * implementation: for a piece at `from` and any cell `to`, decide from the offset alone whether the piece
 * reaches it, then check the cells in between for sliders. Offsets are normalised so "forward" is positive.
 */
function reaches(piece: Piece, dx: number, f: number): 'step' | 'slide' | null {
    const ax = Math.abs(dx);
    const af = Math.abs(f);
    const goldLike = (f === 1 && ax <= 1) || (f === 0 && ax === 1) || (f === -1 && dx === 0);
    if (piece.promoted) {
        if (piece.kind === 'R') return (dx === 0) !== (f === 0) ? 'slide' : ax === 1 && af === 1 ? 'step' : null;
        if (piece.kind === 'B') return ax === af && ax > 0 ? 'slide' : ax + af === 1 ? 'step' : null;
        return goldLike ? 'step' : null;
    }
    switch (piece.kind) {
        case 'K':
            return Math.max(ax, af) === 1 ? 'step' : null;
        case 'G':
            return goldLike ? 'step' : null;
        case 'S':
            return (f === 1 && ax <= 1) || (f === -1 && ax === 1) ? 'step' : null;
        case 'N':
            return f === 2 && ax === 1 ? 'step' : null;
        case 'P':
            return dx === 0 && f === 1 ? 'step' : null;
        case 'L':
            return dx === 0 && f > 0 ? 'slide' : null;
        case 'R':
            return (dx === 0) !== (f === 0) ? 'slide' : null;
        case 'B':
            return ax === af && ax > 0 ? 'slide' : null;
        case 'O':
            return null;
    }
}

const inZone = (owner: number, y: number) => (owner === 0 ? y <= 2 : y >= 6);

/** Every legal move of the piece at (x, y) as "fx,fy>tx,ty[+]" strings, by the oracle. */
function oracleMoves(board: Board, x: number, y: number): string[] {
    const piece = board[y][x]!;
    const out: string[] = [];
    for (let ty = 0; ty < BOARD_SIZE; ty++) {
        for (let tx = 0; tx < BOARD_SIZE; tx++) {
            if (board[ty][tx]?.owner === piece.owner) continue;
            const dx = tx - x;
            const f = piece.owner === 0 ? y - ty : ty - y; // forward is positive for both sides
            const kind = reaches(piece, dx, f);
            if (kind === null) continue;
            if (kind === 'slide') {
                const sx = Math.sign(dx);
                const sy = Math.sign(ty - y);
                let blocked = false;
                for (let cx = x + sx, cy = y + sy; cx !== tx || cy !== ty; cx += sx, cy += sy) {
                    if (board[cy][cx] !== null) blocked = true;
                }
                if (blocked) continue;
            }
            const base = `${x},${y}>${tx},${ty}`;
            const canPromote = !piece.promoted && piece.kind !== 'K' && piece.kind !== 'G' && piece.kind !== 'O';
            if (!canPromote || !(inZone(piece.owner, ty) || inZone(piece.owner, y))) {
                out.push(base);
                continue;
            }
            // Rows counted from the owner's far edge: 0 = the last row, 1 = the one before it.
            const rowsLeft = piece.owner === 0 ? ty : BOARD_SIZE - 1 - ty;
            const stuck = ((piece.kind === 'P' || piece.kind === 'L') && rowsLeft === 0) || (piece.kind === 'N' && rowsLeft <= 1);
            if (!stuck) out.push(base);
            out.push(`${base}+`);
        }
    }
    return out.sort();
}

const implMoves = (board: Board, x: number, y: number): string[] =>
    movesOf(board, x, y)
        .map((m) => `${m.from!.x},${m.from!.y}>${m.to.x},${m.to.y}${m.promote ? '+' : ''}`)
        .sort();

describe('piece movement against an independent oracle, on boards reached by random play', () => {
    const stats = { boards: 0, pieces: 0, promoting: 0, forced: 0, promotedPieces: 0, slides: 0, blockedSlides: 0, captures: 0 };

    it('agrees on every piece of every position of 60 seeded games', () => {
        for (let seed = 1; seed <= 60; seed++) {
            const rand = seeded(1000 + seed);
            let s: GameState = newGame();
            while (!s.outcome) {
                stats.boards++;
                for (let y = 0; y < BOARD_SIZE; y++) {
                    for (let x = 0; x < BOARD_SIZE; x++) {
                        const p = s.board[y][x];
                        if (!p) continue;
                        stats.pieces++;
                        if (p.promoted) stats.promotedPieces++;
                        const expected = oracleMoves(s.board, x, y);
                        const actual = implMoves(s.board, x, y);
                        if (expected.join('|') !== actual.join('|')) {
                            expect.fail(`seed ${seed} ply ${s.plies} ${p.kind}@${x},${y}: impl ${actual} != oracle ${expected}`);
                        }
                        if (movesOf(s.board, x, y).some((m) => s.board[m.to.y][m.to.x] !== null)) stats.captures++;
                        if (expected.some((m) => m.endsWith('+'))) stats.promoting++;
                        if (expected.length > 0 && expected.every((m) => m.endsWith('+'))) stats.forced++;
                        if (['R', 'B', 'L'].includes(p.kind) || (p.promoted && ['R', 'B'].includes(p.kind))) {
                            stats.slides++;
                            if (expected.length < 8 && expected.length > 0) stats.blockedSlides++;
                        }
                    }
                }
                const moves = allMoves(s.board, s.turn, s.stock[s.turn]);
                s = applyMove(s, moves[Math.floor(rand() * moves.length)]).state;
            }
        }

        // Guard against a vacuous run: the positions must have met promotions, forced promotions,
        // promoted pieces and sliders with a blocked line.
        expect(stats.boards).toBeGreaterThan(1000);
        expect(stats.promoting).toBeGreaterThan(0);
        expect(stats.forced).toBeGreaterThan(0);
        expect(stats.promotedPieces).toBeGreaterThan(0);
        expect(stats.blockedSlides).toBeGreaterThan(0);
        expect(stats.captures).toBeGreaterThan(0);
    });
});

describe('the oracle itself', () => {
    it('knows a lone rook in the middle reaches 16 cells and a lone knight 2', () => {
        const board: Board = Array.from({ length: BOARD_SIZE }, () => Array<Piece | null>(BOARD_SIZE).fill(null));
        board[4][4] = { kind: 'R', promoted: false, owner: 0 };
        expect(oracleMoves(board, 4, 4).filter((m) => !m.endsWith('+'))).toHaveLength(16);
        board[4][4] = { kind: 'N', promoted: false, owner: 1 };
        expect(oracleMoves(board, 4, 4).filter((m) => !m.endsWith('+'))).toEqual(['4,4>3,6', '4,4>5,6']);
    });
});
