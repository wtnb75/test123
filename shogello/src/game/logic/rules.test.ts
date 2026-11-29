import { describe, expect, it } from 'vitest';
import { BOARD_SIZE, MOVE_LIMIT, STONE_STOCK } from '../params';
import { type Board, type Cell, countPieces, opponent, type Owner } from './board';
import { boardFrom, rowsWith, seeded, stateFrom } from './fixtures';
import { allMoves, type Move, movesOf } from './moves';
import { applyMove, type GameState, newGame } from './rules';

const move = (fx: number, fy: number, tx: number, ty: number, promote = false): Move => ({
    from: { x: fx, y: fy },
    to: { x: tx, y: ty },
    promote,
});
const drop = (tx: number, ty: number): Move => ({ from: null, to: { x: tx, y: ty }, promote: false });
const cells = (list: Cell[]) => list.map((c) => `${c.x},${c.y}`).sort();
const stateWith = (c: Record<string, string>, over: Partial<GameState> = {}) => stateFrom(boardFrom(rowsWith(c)), over);

describe('newGame', () => {
    it('starts with the player to move, no moves played, every stone in stock and no result', () => {
        const s = newGame();
        expect(s.turn).toBe(0);
        expect(s.plies).toBe(0);
        expect(s.stock).toEqual([STONE_STOCK, STONE_STOCK]);
        expect(s.outcome).toBeNull();
        expect(countPieces(s.board, 0)).toBe(20);
    });
});

describe('applyMove: a piece move', () => {
    it('moves the piece, passes the turn and counts one move, leaving the argument untouched', () => {
        const s = newGame();
        const snapshot = JSON.stringify(s);
        const { state } = applyMove(s, move(4, 6, 4, 5));
        expect(state.board[6][4]).toBeNull();
        expect(state.board[5][4]).toEqual({ kind: 'P', promoted: false, owner: 0 });
        expect(state.turn).toBe(1);
        expect(state.plies).toBe(1);
        expect(JSON.stringify(s)).toBe(snapshot);
    });

    it('promotes the piece when the move says so', () => {
        const s = stateWith({ '4,3': 'S', '0,8': 'k', '8,8': 'K' });
        const { state } = applyMove(s, move(4, 3, 4, 2, true));
        expect(state.board[2][4]).toEqual({ kind: 'S', promoted: true, owner: 0 });
    });

    it('lets the CPU move when it is its turn, handing the turn back to the player', () => {
        const s = stateWith({ '4,2': 'p', '0,8': 'K' }, { turn: 1 });
        const { state } = applyMove(s, move(4, 2, 4, 3));
        expect(state.board[3][4]).toEqual({ kind: 'P', promoted: false, owner: 1 });
        expect(state.turn).toBe(0);
    });

    it('does not use up a stone for a piece move', () => {
        const { state } = applyMove(newGame(), move(4, 6, 4, 5));
        expect(state.stock).toEqual([STONE_STOCK, STONE_STOCK]);
    });
});

describe('applyMove: flipping', () => {
    it('flips the enemy run between the landing cell and an own piece, and reports the cells', () => {
        const s = stateWith({ '4,5': 'G', '4,3': 'p', '4,2': 'p', '4,1': 'K', '0,8': 'k' });
        const { state, flips } = applyMove(s, move(4, 5, 4, 4));
        expect(cells(flips)).toEqual(['4,2', '4,3']);
        expect(state.board[3][4]!.owner).toBe(0);
        expect(state.board[2][4]!.owner).toBe(0);
    });

    it('keeps the kind and promotion of a flipped piece', () => {
        const s = stateWith({ '4,5': 'G', '4,3': 'r', '4,2': 'K', '0,8': 'k' });
        s.board[3][4]!.promoted = true;
        const { state } = applyMove(s, move(4, 5, 4, 4));
        expect(state.board[3][4]).toEqual({ kind: 'R', promoted: true, owner: 0 });
    });

    it('gives a flipped piece the moves of its new owner (a flipped CPU pawn now walks toward y=0)', () => {
        // The player's G lands at (4,4) and closes the CPU pawn at (3,4) against the player's K at (2,4).
        const s = stateWith({ '4,5': 'G', '3,4': 'p', '2,4': 'K', '8,0': 'k' });
        expect(movesOf(s.board, 3, 4).map((m) => `${m.to.x},${m.to.y}`)).toEqual(['3,5']); // still the CPU's
        const { state } = applyMove(s, move(4, 5, 4, 4));
        expect(state.board[4][3]!.owner).toBe(0);
        expect(movesOf(state.board, 3, 4).map((m) => `${m.to.x},${m.to.y}`)).toEqual(['3,3']);
    });

    it('does not chain: a flipped piece does not flip further pieces on its own', () => {
        // (4,3) flips; if it then counted as an anchor, (3,3) between it and the player's K at (2,3) would flip too.
        const s = stateWith({ '4,5': 'G', '4,3': 'p', '4,2': 'K', '3,3': 'p', '2,3': 'K', '0,8': 'k' });
        const { state, flips } = applyMove(s, move(4, 5, 4, 4));
        expect(cells(flips)).toEqual(['4,3']);
        expect(state.board[3][3]!.owner).toBe(1);
    });

    it('reports no flips and changes no owner when nothing is sandwiched', () => {
        const { state, flips } = applyMove(newGame(), move(4, 6, 4, 5));
        expect(flips).toEqual([]);
        expect(countPieces(state.board, 0)).toBe(20);
        expect(countPieces(state.board, 1)).toBe(20);
    });
});

describe('applyMove: a stone', () => {
    const base = () => stateWith({ '4,3': 'p', '4,2': 'K', '0,8': 'k' });

    it('places a stone of the mover, uses one up, counts a move and flips the run', () => {
        const { state, flips } = applyMove(base(), drop(4, 4));
        expect(state.board[4][4]).toEqual({ kind: 'O', promoted: false, owner: 0 });
        expect(state.stock).toEqual([STONE_STOCK - 1, STONE_STOCK]);
        expect(state.plies).toBe(1);
        expect(state.turn).toBe(1);
        expect(cells(flips)).toEqual(['4,3']);
    });

    it('uses the CPU stock when the CPU places a stone', () => {
        const s = stateWith({ '4,3': 'P', '4,2': 'k', '8,8': 'K' }, { turn: 1 });
        const { state } = applyMove(s, drop(4, 4));
        expect(state.stock).toEqual([STONE_STOCK, STONE_STOCK - 1]);
        expect(state.board[4][4]!.owner).toBe(1);
    });

    it('lets a stone be flipped later like any piece', () => {
        // The CPU stone at (4,4) is closed between the player's G landing at (4,5) and the player's K at (4,3).
        const t = stateWith({ '4,6': 'G', '4,4': 'o', '4,3': 'K', '0,0': 'k' });
        const { state, flips } = applyMove(t, move(4, 6, 4, 5));
        expect(cells(flips)).toEqual(['4,4']);
        expect(state.board[4][4]).toEqual({ kind: 'O', promoted: false, owner: 0 });
    });
});

describe('outcome', () => {
    // The enemy king at (4,4) sits between the player's pawn at (4,3) and the cell (4,5).
    const kingBoard = { '4,3': 'P', '4,4': 'k', '4,6': 'G', '0,8': 'K', '8,0': 'p' };

    it('is an immediate win for the mover who flips the enemy king with a piece move', () => {
        const { state } = applyMove(stateWith(kingBoard), move(4, 6, 4, 5));
        expect(state.outcome).toEqual({ winner: 0, reason: 'king', kingCell: { x: 4, y: 4 } });
    });

    it('is an immediate win for the mover who flips the enemy king by placing a stone', () => {
        const { state } = applyMove(stateWith(kingBoard), drop(4, 5));
        expect(state.outcome).toEqual({ winner: 0, reason: 'king', kingCell: { x: 4, y: 4 } });
    });

    it('wins for the CPU when it flips the player king', () => {
        const s = stateWith({ '4,3': 'p', '4,4': 'K', '4,6': 'g', '0,0': 'k', '8,8': 'P' }, { turn: 1 });
        const { state } = applyMove(s, move(4, 6, 4, 5));
        expect(state.outcome).toEqual({ winner: 1, reason: 'king', kingCell: { x: 4, y: 4 } });
    });

    it('lets a king flip win even on the move that reaches the move limit', () => {
        const { state } = applyMove(stateWith(kingBoard, { plies: MOVE_LIMIT - 1 }), move(4, 6, 4, 5));
        expect(state.outcome?.reason).toBe('king');
        expect(state.plies).toBe(MOVE_LIMIT);
    });

    it('does not end the game on the move before the limit', () => {
        const s = stateWith({ '4,6': 'P', '0,8': 'K', '4,2': 'p', '8,0': 'k' }, { plies: MOVE_LIMIT - 2 });
        expect(applyMove(s, move(4, 6, 4, 5)).state.outcome).toBeNull();
    });

    describe('at the move limit', () => {
        const atLimit = (c: Record<string, string>) =>
            applyMove(stateWith({ '4,6': 'P', '4,2': 'p', ...c }, { plies: MOVE_LIMIT - 1 }), move(4, 6, 4, 5)).state
                .outcome;

        it('is won by the side with more pieces, stones included (player ahead)', () => {
            expect(atLimit({ '0,8': 'G' })).toEqual({ winner: 0, reason: 'limit', kingCell: null });
        });

        it('is won by the CPU when it has more pieces', () => {
            expect(atLimit({ '0,0': 'g' })).toEqual({ winner: 1, reason: 'limit', kingCell: null });
        });

        it('is a draw when the piece counts are equal', () => {
            expect(atLimit({})).toEqual({ winner: 'draw', reason: 'limit', kingCell: null });
        });

        it('counts a stone as a piece', () => {
            expect(atLimit({ '0,8': 'O' })?.winner).toBe(0);
            expect(atLimit({ '0,0': 'o' })?.winner).toBe(1);
        });
    });

    describe('priority of the three endings', () => {
        it('lets the move limit beat "the next side has no move" (limit is judged before stuck)', () => {
            // The CPU's only piece is a pawn on its last row and it has no stone: it is stuck, but the limit comes first.
            const s = stateWith({ '4,6': 'P', '4,8': 'p' }, { plies: MOVE_LIMIT - 1, stock: [STONE_STOCK, 0] });
            expect(applyMove(s, move(4, 6, 4, 5)).state.outcome).toEqual({ winner: 'draw', reason: 'limit', kingCell: null });
        });

        it('lets a king flip beat "the next side has no move"', () => {
            // After the flip the CPU has no piece left at all, yet the game is decided by the king.
            const s = stateWith({ '4,3': 'P', '4,4': 'k', '4,6': 'G' }, { stock: [STONE_STOCK, 0] });
            expect(applyMove(s, move(4, 6, 4, 5)).state.outcome?.reason).toBe('king');
        });

        it('makes the CPU the winner when the player is left with no move after a CPU move', () => {
            // The player's only piece is a pawn on its last row and the player has no stone.
            const s = stateWith({ '0,2': 'g', '4,0': 'P' }, { turn: 1, stock: [0, STONE_STOCK] });
            expect(applyMove(s, move(0, 2, 0, 3)).state.outcome).toEqual({ winner: 1, reason: 'stuck', kingCell: null });
        });
    });

    describe('when the side to move has nothing to play', () => {
        // The CPU has an immobile pawn on its last row and a stone; the player moves G (4,5) -> (4,4).
        const stuckBoard = { '4,5': 'G', '3,4': 'o', '4,8': 'p' };

        it('is a win for the mover when the CPU has no piece move and no stone left', () => {
            const { state } = applyMove(stateWith(stuckBoard, { stock: [STONE_STOCK, 0] }), move(4, 5, 4, 4));
            expect(state.outcome).toEqual({ winner: 0, reason: 'stuck', kingCell: null });
        });

        it('goes on when the CPU still has a stone that would flip something', () => {
            // Placing at (5,4) closes a run over the player G at (4,4) with the stone at (3,4).
            const { state } = applyMove(stateWith(stuckBoard, { stock: [STONE_STOCK, 1] }), move(4, 5, 4, 4));
            expect(state.outcome).toBeNull();
        });

        it('is still stuck when the CPU holds a stone but no cell would flip', () => {
            const s = stateWith({ '4,5': 'G', '4,8': 'p' }, { stock: [STONE_STOCK, 3] });
            expect(applyMove(s, move(4, 5, 4, 4)).state.outcome?.reason).toBe('stuck');
        });
    });
});

// --- an oracle written independently of the implementation, over seeded random games ---------------------------

const RAYS: [number, number][] = [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]];

/**
 * Expected flips by a different formulation: write each ray from the landing cell as a string
 * (e = enemy, m = mover's, . = empty) and match "e+m" at its start.
 */
function oracleFlips(board: Board, x: number, y: number, mover: Owner): string[] {
    const out: string[] = [];
    for (const [dx, dy] of RAYS) {
        let text = '';
        const ray: Cell[] = [];
        for (let cx = x + dx, cy = y + dy; cx >= 0 && cy >= 0 && cx < BOARD_SIZE && cy < BOARD_SIZE; cx += dx, cy += dy) {
            const p = board[cy][cx];
            text += p === null ? '.' : p.owner === mover ? 'm' : 'e';
            ray.push({ x: cx, y: cy });
        }
        const hit = /^(e+)m/.exec(text);
        if (hit) out.push(...cells(ray.slice(0, hit[1].length)));
    }
    return out.sort();
}

describe('seeded random games (oracle and invariants)', () => {
    const stats = { games: 0, plies: 0, drops: 0, promotions: 0, flipMoves: 0, king: 0, limit: 0, stuck: 0, draws: 0 };

    it('keeps every rule invariant over 300 random games, and the games really cover the rules', () => {
        for (let seed = 1; seed <= 300; seed++) {
            const rand = seeded(seed);
            let s = newGame();
            stats.games++;
            while (!s.outcome) {
                const moves = allMoves(s.board, s.turn, s.stock[s.turn]);
                if (moves.length === 0) expect.fail(`seed ${seed}: no move yet no outcome at ply ${s.plies}`);
                const m = moves[Math.floor(rand() * moves.length)];
                const before = s;
                const beforeJson = JSON.stringify(before);
                const { state: after, flips } = applyMove(before, m);
                if (JSON.stringify(before) !== beforeJson) expect.fail(`seed ${seed}: input state mutated`);
                const mover = before.turn;

                // Occupancy: a move keeps the piece count, a stone adds one.
                const total = (b: Board) => b.flat().filter((p) => p !== null).length;
                if (total(after.board) !== total(before.board) + (m.from === null ? 1 : 0)) {
                    expect.fail(`seed ${seed} ply ${before.plies}: piece count changed wrongly`);
                }
                // Flips equal the independent oracle, computed on the board after placing the piece.
                const placed = before.board.map((r) => r.slice());
                if (m.from) placed[m.from.y][m.from.x] = null;
                placed[m.to.y][m.to.x] = { kind: 'O', promoted: false, owner: mover };
                const expected = oracleFlips(placed, m.to.x, m.to.y, mover);
                if (cells(flips).join('|') !== expected.join('|')) {
                    expect.fail(`seed ${seed} ply ${before.plies}: flips ${cells(flips)} != oracle ${expected}`);
                }
                // Only flipped cells change owner; they keep kind and promotion.
                for (let y = 0; y < BOARD_SIZE; y++) {
                    for (let x = 0; x < BOARD_SIZE; x++) {
                        const a = before.board[y][x];
                        const b = after.board[y][x];
                        const isMoveCell = (m.from && m.from.x === x && m.from.y === y) || (m.to.x === x && m.to.y === y);
                        if (isMoveCell) continue;
                        const flipped = flips.some((c) => c.x === x && c.y === y);
                        if (flipped) {
                            if (!a || !b || a.owner === mover || b.owner !== mover || a.kind !== b.kind || a.promoted !== b.promoted) {
                                expect.fail(`seed ${seed}: bad flip at ${x},${y}`);
                            }
                        } else if (JSON.stringify(a) !== JSON.stringify(b)) {
                            expect.fail(`seed ${seed}: untouched cell ${x},${y} changed`);
                        }
                    }
                }
                // Turn, count, stock.
                if (after.turn !== opponent(mover) || after.plies !== before.plies + 1) expect.fail(`seed ${seed}: turn/plies`);
                const expectedStock = before.stock.map((n, i) => (i === mover && m.from === null ? n - 1 : n));
                if (after.stock.join() !== expectedStock.join()) expect.fail(`seed ${seed}: stock`);
                // The result matches what the rules say.
                const kingFlipped = flips.some((c) => before.board[c.y][c.x]!.kind === 'K');
                if (kingFlipped !== (after.outcome?.reason === 'king')) expect.fail(`seed ${seed}: king result mismatch`);
                if (!kingFlipped && after.plies >= MOVE_LIMIT && after.outcome?.reason !== 'limit') {
                    expect.fail(`seed ${seed}: no limit result at ply ${after.plies}`);
                }
                if (after.outcome?.reason === 'limit' && after.plies !== MOVE_LIMIT) expect.fail(`seed ${seed}: early limit`);

                stats.plies++;
                if (m.from === null) stats.drops++;
                if (m.promote) stats.promotions++;
                if (flips.length > 0) stats.flipMoves++;
                s = after;
            }
            stats[s.outcome!.reason]++;
            if (s.outcome!.winner === 'draw') stats.draws++;
        }

        // Guard against a vacuous run: the loop must have met stones, promotions, flips and king-flip endings.
        expect(stats.games).toBe(300);
        expect(stats.drops).toBeGreaterThan(0);
        expect(stats.promotions).toBeGreaterThan(0);
        expect(stats.flipMoves).toBeGreaterThan(0);
        expect(stats.king).toBeGreaterThan(0);
        // Random play ends by king flip or at the move limit (a "stuck" ending does not occur in random play;
        // it is pinned by the dedicated cases above), and draws are rare but possible.
        expect(stats.limit).toBeGreaterThan(0);
    });
});
