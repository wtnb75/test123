import { describe, expect, it } from 'vitest';
import { boardFrom, rowsWith, seeded, stateFrom } from './fixtures';
import { formatKifu } from './kifu';
import { allMoves, type Move } from './moves';
import {
    canStepBack,
    canStepForward,
    createReview,
    isBranching,
    lastMoveOf,
    playInReview,
    returnToMain,
    stepBack,
    stepForward,
} from './review';
import { applyMove, type GameState, newGame } from './rules';

const mv = (fx: number, fy: number, tx: number, ty: number, promote = false): Move => ({
    from: { x: fx, y: fy },
    to: { x: tx, y: ty },
    promote,
});
const drop = (x: number, y: number): Move => ({ from: null, to: { x, y }, promote: false });

const replay = (moves: readonly Move[]): GameState => moves.reduce((s, m) => applyMove(s, m).state, newGame());

/** A random game of exactly `plies` legal moves (both sides), so the record is not empty and goes on. */
function randomRecord(seed: number, plies: number): Move[] {
    for (let s = seed; ; s++) {
        const rand = seeded(s);
        const moves: Move[] = [];
        let state = newGame();
        while (moves.length < plies && !state.outcome) {
            const legal = allMoves(state.board, state.turn, state.stock[state.turn]);
            const move = legal[Math.floor(rand() * legal.length)];
            moves.push(move);
            state = applyMove(state, move).state;
        }
        if (moves.length === plies) return moves;
    }
}

const has = (state: GameState, move: Move): boolean =>
    allMoves(state.board, state.turn, state.stock[state.turn]).some(
        (m) =>
            m.to.x === move.to.x &&
            m.to.y === move.to.y &&
            m.promote === move.promote &&
            (m.from === null ? move.from === null : move.from !== null && m.from.x === move.from.x && m.from.y === move.from.y),
    );

// A mid-game board where both sides can move, promote or not, and drop a stone:
// the player's pawn at (4,2) can promote or not at (4,1); the CPU can drop at (1,4) (flips the pawn at (1,5)
// between the stone and the CPU gold at (1,6)); the player can drop at (7,5) (flips the CPU pawn at (7,4)
// between the stone and the player gold at (7,3)).
const MID_ROWS = [
    '........k',
    '.........',
    '....P....',
    '.......G.',
    '.......p.',
    '.P.......',
    '.g.......',
    '.........',
    '........K',
];
const midInitial = (): GameState =>
    stateFrom(boardFrom(MID_ROWS), { turn: 0, stock: [3, 3], plies: 4, moveLimit: 100 });

describe('createReview and playback', () => {
    const record = randomRecord(1, 8);

    it('opens at the final position of the record, replaying it from the opening', () => {
        const r = createReview(record);
        expect(r.cursor).toBe(record.length);
        expect(r.branch).toEqual([]);
        expect(r.state).toEqual(replay(record));
        expect(r.record).toEqual(record);
        expect(r.record).not.toBe(record);
        expect(isBranching(r)).toBe(false);
    });

    it('steps back to each earlier ply and forward again, matching the replayed position at every ply', () => {
        let r = createReview(record);
        for (let k = record.length - 1; k >= 0; k--) {
            r = stepBack(r);
            expect(r.cursor).toBe(k);
            expect(r.state).toEqual(replay(record.slice(0, k)));
            expect(r.state.plies).toBe(k);
        }
        expect(canStepBack(r)).toBe(false);
        expect(stepBack(r)).toEqual(r);
        for (let k = 1; k <= record.length; k++) {
            r = stepForward(r);
            expect(r.cursor).toBe(k);
            expect(r.state).toEqual(replay(record.slice(0, k)));
        }
        expect(canStepForward(r)).toBe(false);
        expect(stepForward(r)).toEqual(r);
    });

    it('never leaves the record at either end', () => {
        let r = createReview(record);
        for (let i = 0; i < record.length + 3; i++) r = stepBack(r);
        expect(r.cursor).toBe(0);
        expect(stepBack(r).cursor).toBe(0);
        for (let i = 0; i < record.length + 3; i++) r = stepForward(r);
        expect(r.cursor).toBe(record.length);
        expect(stepForward(r).cursor).toBe(record.length);
    });

    it('has no last move at the opening, the previous record move on the main line, and the branch move in a branch', () => {
        let r = createReview(record);
        expect(lastMoveOf(r)).toEqual(record[record.length - 1]);
        r = stepBack(r);
        expect(lastMoveOf(r)).toEqual(record[record.length - 2]);
        for (let i = 0; i < record.length - 1; i++) r = stepBack(r);
        expect(r.cursor).toBe(0);
        expect(lastMoveOf(r)).toBeNull();
        const m = allMoves(r.state.board, r.state.turn, r.state.stock[r.state.turn])[0];
        r = playInReview(r, m);
        expect(lastMoveOf(r)).toEqual(m);
        r = stepBack(r);
        expect(isBranching(r)).toBe(false);
        expect(lastMoveOf(r)).toBeNull();
    });
});

describe('branching', () => {
    it('plays a move for either side from a mid position and shows the rule result', () => {
        const start = createReview([], midInitial());
        const promote = mv(4, 2, 4, 1, true);
        const plain = mv(4, 2, 4, 1, false);
        expect(has(start.state, promote)).toBe(true);
        expect(has(start.state, plain)).toBe(true);

        const afterPromote = playInReview(start, promote);
        expect(isBranching(afterPromote)).toBe(true);
        expect(afterPromote.cursor).toBe(0);
        expect(afterPromote.branch).toEqual([promote]);
        expect(afterPromote.state.turn).toBe(1);
        expect(afterPromote.state.plies).toBe(5);
        expect(afterPromote.state.board[1][4]).toMatchObject({ kind: 'P', promoted: true, owner: 0 });

        const afterPlain = playInReview(start, plain);
        expect(afterPlain.state.board[1][4]).toMatchObject({ kind: 'P', promoted: false, owner: 0 });
        expect(afterPlain.state).not.toEqual(afterPromote.state);
    });

    it('lets the CPU side drop a stone (flipping a piece and spending one stone), then the player side too', () => {
        const start = createReview([], midInitial());
        const afterPlayer = playInReview(start, mv(4, 2, 4, 1, true));
        const cpuDrop = drop(1, 4);
        expect(has(afterPlayer.state, cpuDrop)).toBe(true);
        const afterCpu = playInReview(afterPlayer, cpuDrop);
        expect(afterCpu.branch).toEqual([mv(4, 2, 4, 1, true), cpuDrop]);
        expect(afterCpu.state.turn).toBe(0);
        expect(afterCpu.state.stock).toEqual([3, 2]);
        expect(afterCpu.state.board[4][1]).toMatchObject({ kind: 'O', owner: 1 });
        expect(afterCpu.state.board[5][1]).toMatchObject({ kind: 'P', owner: 1 });
        expect(afterCpu.state.plies).toBe(6);

        const playerDrop = drop(7, 5);
        expect(has(afterCpu.state, playerDrop)).toBe(true);
        const afterPlayerDrop = playInReview(afterCpu, playerDrop);
        expect(afterPlayerDrop.state.turn).toBe(1);
        expect(afterPlayerDrop.state.stock).toEqual([2, 2]);
        expect(afterPlayerDrop.state.board[5][7]).toMatchObject({ kind: 'O', owner: 0 });
        expect(afterPlayerDrop.state.board[4][7]).toMatchObject({ kind: 'P', owner: 0 });
        expect(afterPlayerDrop.branch).toHaveLength(3);

        // One move back inside the branch returns to the position before the last stone was dropped.
        const undone = stepBack(afterPlayerDrop);
        expect(undone.branch).toHaveLength(2);
        expect(undone.state).toEqual(afterCpu.state);
        // Stepping forward is not possible inside a branch.
        expect(canStepForward(undone)).toBe(false);
        expect(stepForward(undone)).toEqual(undone);
    });

    it('steps back through a branch to the branch start, then returns to the main line there', () => {
        const start = createReview([], midInitial());
        let r = playInReview(start, mv(4, 2, 4, 1, true));
        r = playInReview(r, drop(1, 4));
        const atTwo = r;
        r = stepBack(r);
        expect(r.branch).toHaveLength(1);
        r = stepBack(r);
        expect(isBranching(r)).toBe(false);
        expect(r.branch).toEqual([]);
        expect(r.state).toEqual(start.state);
        expect(canStepBack(r)).toBe(false);

        const again = playInReview(atTwo, drop(7, 5));
        const backToMain = returnToMain(again);
        expect(backToMain.branch).toEqual([]);
        expect(backToMain.cursor).toBe(0);
        expect(backToMain.state).toEqual(start.state);
        expect(returnToMain(start)).toEqual(start);
    });

    it('returns to the main-line position where the branch began, not to the opening', () => {
        const record = randomRecord(2, 8);
        let r = createReview(record);
        for (let i = 0; i < 3; i++) r = stepBack(r);
        const atFive = r.state;
        const move = allMoves(atFive.board, atFive.turn, atFive.stock[atFive.turn])[0];
        r = playInReview(r, move);
        expect(isBranching(r)).toBe(true);
        expect(r.cursor).toBe(5);
        r = returnToMain(r);
        expect(isBranching(r)).toBe(false);
        expect(r.cursor).toBe(5);
        expect(r.state).toEqual(atFive);
        // Forward on the main line works again after returning to it.
        expect(stepForward(r).state).toEqual(replay(record.slice(0, 6)));
    });

    it('ignores a move that is not legal for the side to move', () => {
        const start = createReview([], midInitial());
        expect(playInReview(start, mv(1, 6, 1, 5))).toEqual(start); // a CPU piece on the player's turn
        expect(playInReview(start, mv(4, 2, 4, 0))).toEqual(start); // a pawn cannot jump two rows
        expect(playInReview(start, drop(0, 0))).toEqual(start); // a stone that would flip nothing
        expect(isBranching(playInReview(start, mv(4, 2, 4, 0)))).toBe(false);
    });

    it('does not accept moves from a branch position where the game has ended', () => {
        const board = boardFrom(rowsWith({ '4,0': 'k', '4,1': 'R', '8,8': 'K' }));
        const initial = stateFrom(board, { turn: 0, stock: [1, 1], plies: 10 });
        const start = createReview([], initial);
        const takeKing = mv(4, 1, 4, 0);
        expect(has(start.state, takeKing)).toBe(true);
        const decided = playInReview(start, takeKing);
        expect(decided.state.outcome).toEqual({ winner: 0, reason: 'taken', kingCell: { x: 4, y: 0 } });
        expect(decided.state.plies).toBe(11);

        const another = mv(8, 8, 7, 8); // a legal-looking move in a position where no side may move
        const after = playInReview(decided, another);
        expect(after).toEqual(decided);
        expect(after.state.outcome).not.toBeNull();
        expect(after.branch).toHaveLength(1);

        // Stepping back out of the ending lets the branch go on again.
        const undone = stepBack(decided);
        expect(undone.state.outcome).toBeNull();
        expect(has(undone.state, takeKing)).toBe(true);
    });

    it('does not change the main record or its kifu text when branching', () => {
        const record = randomRecord(3, 8);
        const snapshot = record.map((m) => ({ ...m, from: m.from ? { ...m.from } : null, to: { ...m.to } }));
        const kifu = formatKifu(record);
        let r = createReview(record);
        r = stepBack(r);
        const atSeven = r.state;
        const move = allMoves(atSeven.board, atSeven.turn, atSeven.stock[atSeven.turn])[0];
        r = playInReview(r, move);
        r = returnToMain(r);
        expect(r.state).toEqual(atSeven);
        expect(record).toEqual(snapshot);
        expect(formatKifu(record)).toBe(kifu);
        expect(r.record).toEqual(snapshot);
    });
});

describe('createReview with a resignation', () => {
    const record = [mv(2, 6, 2, 5)];
    const resigned = { winner: 0 as const, reason: 'resign' as const, kingCell: null };

    it('shows the resignation outcome at the final position, and not at earlier ones', () => {
        const r = createReview(record, newGame(), resigned);
        expect(r.state.outcome).toEqual(resigned);
        const before = stepBack(r);
        expect(before.state.outcome).toBeNull();
        expect(stepForward(before).state.outcome).toEqual(resigned);
        // A move can no longer be tried from the resigned final position.
        expect(playInReview(r, record[0])).toEqual(r);
    });

    it('also applies a resignation before any move', () => {
        const r = createReview([], newGame(), resigned);
        expect(r.state.outcome).toEqual(resigned);
        expect(r.state.plies).toBe(0);
    });
});
