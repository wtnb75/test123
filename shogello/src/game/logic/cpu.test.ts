import { describe, expect, it } from 'vitest';
import { CPU_FLIP_SCORE, CPU_KING_DANGER_SCORE, CPU_KING_FLIP_SCORE, CPU_PROMOTE_SCORE } from '../params';
import { chooseMove, chooseMoveAtDepth, scoreMove } from './cpu';
import { boardFrom, rowsWith, seeded, stateFrom } from './fixtures';
import { allMoves, type Move } from './moves';
import { applyMove, type GameState, newGame } from './rules';

const stateWith = (c: Record<string, string>, over = {}) => stateFrom(boardFrom(rowsWith(c)), over);
const drop = (x: number, y: number): Move => ({ from: null, to: { x, y }, promote: false });
const mid = () => 0.5; // jitter factor exactly 1, constant tie-break

describe('scoreMove', () => {
    it('scores CPU_FLIP_SCORE per flipped piece', () => {
        // The CPU stone anchors (0,4); a stone at (3,4) flips the two player pieces between.
        const s = stateWith({ '0,4': 'o', '1,4': 'P', '2,4': 'P', '8,0': 'k' }, { turn: 1 });
        expect(scoreMove(s, drop(3, 4))).toBe(2 * CPU_FLIP_SCORE);
    });

    it('adds CPU_PROMOTE_SCORE for a promoting move', () => {
        const s = stateWith({ '4,5': 's', '8,0': 'K' }, { turn: 1 });
        const promote: Move = { from: { x: 4, y: 5 }, to: { x: 4, y: 6 }, promote: true };
        expect(scoreMove(s, promote)).toBe(CPU_PROMOTE_SCORE);
        expect(scoreMove(s, { ...promote, promote: false })).toBe(0);
    });

    it('adds CPU_KING_FLIP_SCORE for flipping the player king', () => {
        const s = stateWith({ '4,3': 'p', '4,4': 'K', '4,6': 'g', '0,0': 'k' }, { turn: 1 });
        const m: Move = { from: { x: 4, y: 6 }, to: { x: 4, y: 5 }, promote: false };
        expect(scoreMove(s, m)).toBe(CPU_FLIP_SCORE + CPU_KING_FLIP_SCORE);
    });

    it('scores 0 for a quiet move', () => {
        const s = newGame();
        expect(scoreMove({ ...s, turn: 1 }, { from: { x: 4, y: 2 }, to: { x: 4, y: 3 }, promote: false })).toBe(0);
    });
});

describe('chooseMove', () => {
    it('picks a move that fells the player king over every other move', () => {
        // The king can be flipped (gold to (4,5)) or taken (pawn from (4,3)); either wins. Taking the rook at
        // (8,6) is worth more than one flip, so only the king score puts a winning move first.
        const s = stateWith(
            { '4,3': 'p', '4,4': 'K', '4,6': 'g', '0,0': 'k', '8,5': 'g', '8,6': 'R' },
            { turn: 1, stock: [10, 0] },
        );
        const outcome = applyMove(s, chooseMove(s, mid)!).state.outcome;
        expect(outcome).toMatchObject({ winner: 1, kingCell: { x: 4, y: 4 } });
    });

    it('fells the king even when another move flips more pieces', () => {
        // Winning by the king scores at least 1000. A stone at (3,1) would flip two pieces (20).
        const s = stateWith(
            { '4,3': 'p', '4,4': 'K', '4,6': 'g', '0,0': 'k', '0,1': 'o', '1,1': 'P', '2,1': 'P' },
            { turn: 1, stock: [10, 1] },
        );
        for (const v of [0, 0.5, 0.99]) {
            const m = chooseMove(s, () => v)!;
            expect(applyMove(s, m).state.outcome).toMatchObject({ winner: 1, kingCell: { x: 4, y: 4 } });
        }
    });

    it('prefers the move that flips more pieces', () => {
        // Two stone placements: (3,4) flips two pieces, (2,7) flips one.
        const s = stateWith(
            { '0,4': 'o', '1,4': 'P', '2,4': 'P', '0,7': 'o', '1,7': 'P' },
            { turn: 1, stock: [10, 1] },
        );
        expect(chooseMove(s, mid)!.to).toEqual({ x: 3, y: 4 });
    });

    it('lets the tie-break random number decide between equally good moves', () => {
        // Two placements that each flip one piece: (2,5) comes first in scan order, (2,7) second.
        const s = stateWith(
            { '0,5': 'o', '1,5': 'P', '0,7': 'o', '1,7': 'P' },
            { turn: 1, stock: [10, 1] },
        );
        const seq = (values: number[]) => {
            let i = 0;
            return () => values[i++];
        };
        // Per move: first the jitter number (0.5 = no change), then the tie-break number.
        expect(chooseMove(s, seq([0.5, 0.1, 0.5, 0.9]))!.to).toEqual({ x: 2, y: 7 });
        expect(chooseMove(s, seq([0.5, 0.9, 0.5, 0.1]))!.to).toEqual({ x: 2, y: 5 });
    });

    it('multiplies the score by the jitter factor (1 + (2r - 1) * 0.1), which can outweigh the tie-break', () => {
        // Two placements that each flip one piece (score 10): (2,5) is scanned first, (2,7) second.
        const s = stateWith({ '0,5': 'o', '1,5': 'P', '0,7': 'o', '1,7': 'P' }, { turn: 1, stock: [10, 1] });
        const seq = (values: number[]) => {
            let i = 0;
            return () => values[i++];
        };
        // First move: jitter 0.99 -> 10 * 1.098 = 10.98, tie-break 0. Second: jitter 0 -> 10 * 0.9 = 9, tie-break 0.99.
        // Without the jitter the second move (10 + 0.99) would win; with it the first does.
        expect(chooseMove(s, seq([0.99, 0, 0, 0.99]))!.to).toEqual({ x: 2, y: 5 });
        // Mirrored numbers: the second move gets the high jitter and wins.
        expect(chooseMove(s, seq([0, 0.99, 0.99, 0]))!.to).toEqual({ x: 2, y: 7 });
    });

    it('keeps a larger flip count ahead of the jitter of the other candidates', () => {
        // Jitter alone must not turn a 2-flip move below a 1-flip move (±10% against a factor of 2).
        const s = stateWith(
            { '0,4': 'o', '1,4': 'P', '2,4': 'P', '0,7': 'o', '1,7': 'P' },
            { turn: 1, stock: [10, 1] },
        );
        for (const v of [0, 0.25, 0.75, 0.999]) expect(chooseMove(s, () => v)!.to).toEqual({ x: 3, y: 4 });
    });

    it('is deterministic for a fixed random source and varies with the seed', () => {
        const s = { ...newGame(), turn: 1 as const };
        expect(chooseMove(s, seeded(7))).toEqual(chooseMove(s, seeded(7)));
        const picks = new Set<string>();
        for (let seed = 1; seed <= 40; seed++) picks.add(JSON.stringify(chooseMove(s, seeded(seed))));
        expect(picks.size).toBeGreaterThan(1);
    });

    it('returns one of the legal moves when nothing flips', () => {
        const s = { ...newGame(), turn: 1 as const };
        const m = chooseMove(s, seeded(3))!;
        expect(allMoves(s.board, 1, 10)).toContainEqual(m);
    });

    it('returns null when the side to move has no legal move', () => {
        const s = stateWith({ '4,8': 'p', '4,0': 'K' }, { turn: 1, stock: [10, 0] });
        expect(chooseMove(s, mid)).toBeNull();
    });

    it('also considers stone placements when it has stones', () => {
        const s = stateWith({ '0,4': 'o', '1,4': 'P' }, { turn: 1, stock: [10, 1] });
        const m = chooseMove(s, mid)!;
        expect(m.from).toBeNull();
        expect(m.to).toEqual({ x: 2, y: 4 });
    });

    it('treats a promoting and a non-promoting move as two candidates and prefers the promoting one', () => {
        const s = stateWith({ '4,5': 's', '8,0': 'K', '0,0': 'k' }, { turn: 1 });
        // Moves of the silver into row 6 (the CPU's promotion zone) exist in both forms.
        const moves = allMoves(s.board, 1, 0).filter((m) => m.from?.x === 4 && m.from?.y === 5);
        expect(moves.some((m) => m.promote)).toBe(true);
        expect(moves.some((m) => !m.promote)).toBe(true);
        // Only the king moves of 'k' and the silver compete; the best-scored move is a promoting silver move.
        expect(chooseMove(s, mid)!.promote).toBe(true);
    });
});

describe('scoreMove: captures', () => {
    const take = (target: string, promoted = false) => {
        // The CPU gold at (4,4) takes the player piece at (4,5); nothing flips and row 5 is outside its zone.
        const s = stateWith({ '4,4': 'g', '4,5': target, '0,0': 'k' }, { turn: 1 });
        s.board[5][4]!.promoted = promoted;
        return scoreMove(s, { from: { x: 4, y: 4 }, to: { x: 4, y: 5 }, promote: false });
    };

    it('values the taken piece by its kind', () => {
        expect(['P', 'L', 'N', 'S', 'G', 'B', 'R', 'O'].map((k) => take(k))).toEqual([5, 10, 10, 15, 15, 25, 25, 5]);
    });

    it('adds the promoted bonus to a taken promoted piece', () => {
        expect(['P', 'L', 'N', 'S', 'B', 'R'].map((k) => take(k, true))).toEqual([10, 15, 15, 20, 30, 30]);
    });

    it('scores a taken king as the king score alone', () => {
        expect(take('K')).toBe(CPU_KING_FLIP_SCORE);
    });

    it('adds the promotion score to a promoting capture of the king', () => {
        const s = stateWith({ '4,5': 's', '4,6': 'K', '0,0': 'k' }, { turn: 1 });
        const m: Move = { from: { x: 4, y: 5 }, to: { x: 4, y: 6 }, promote: true };
        expect(scoreMove(s, m)).toBe(CPU_KING_FLIP_SCORE + CPU_PROMOTE_SCORE);
    });

    it('adds the flips to the value of the capture', () => {
        const s = stateWith({ '4,0': 'r', '4,4': 'P', '4,5': 'P', '4,6': 'g', '0,0': 'k' }, { turn: 1 });
        expect(scoreMove(s, { from: { x: 4, y: 0 }, to: { x: 4, y: 4 }, promote: false })).toBe(5 + CPU_FLIP_SCORE);
    });
});

/** Independent oracle: whether the side to move in `s` has a move after which some king has fallen (taken or flipped). */
const canFellKing = (s: GameState): boolean =>
    allMoves(s.board, s.turn, s.stock[s.turn]).some((m) => applyMove(s, m).state.outcome?.kingCell != null);

/** Whether `move` leaves the mover's king open to a reply (a move that ends the game never does). */
const leavesKingOpen = (s: GameState, move: Move): boolean => {
    const after = applyMove(s, move).state;
    return after.outcome === null && canFellKing(after);
};

const sameMove = (a: Move, b: Move) =>
    a.from?.x === b.from?.x && a.from?.y === b.from?.y && a.to.x === b.to.x && a.to.y === b.to.y && a.promote === b.promote;

describe('chooseMove at normal: the CPU keeps its own king safe', () => {
    // CPU king (4,0) behind its gold (4,1); the player's rook (4,8) looks up the empty file; the player's pawn (3,2)
    // can only be taken by the gold (diagonally forward), which opens the file.
    const rookLine = () =>
        stateWith({ '4,0': 'k', '4,1': 'g', '3,2': 'P', '4,8': 'R', '0,8': 'K' }, { turn: 1, stock: [0, 0] });
    const goldTakesPawn: Move = { from: { x: 4, y: 1 }, to: { x: 3, y: 2 }, promote: false };

    it('weak takes the pawn with the gold even though the rook then takes the king', () => {
        const s = rookLine();
        expect(scoreMove(s, goldTakesPawn)).toBe(5);
        expect(sameMove(chooseMove(s, mid, 'weak')!, goldTakesPawn)).toBe(true);
        expect(sameMove(chooseMove(s, mid)!, goldTakesPawn)).toBe(true); // weak is the default
        expect(leavesKingOpen(s, goldTakesPawn)).toBe(true);
    });

    it('normal picks a move with the highest value after the king danger', () => {
        // With rand = 0.5 the jitter factor is 1 and the tie-break is equal for every move. The rook line makes the
        // greedy best move unsafe, so the penalty decides; the random-game positions cover ordinary choices.
        for (const s of [rookLine(), ...randomPositions(3, 20)]) {
            const value = (m: Move) => scoreMove(s, m) - (leavesKingOpen(s, m) ? CPU_KING_DANGER_SCORE : 0);
            const best = Math.max(...allMoves(s.board, s.turn, s.stock[s.turn]).map(value));
            expect(value(chooseMove(s, mid, 'normal')!)).toBe(best);
        }
    }, 120000);

    it('normal does not take the pawn when the rook could then take the king', () => {
        const s = rookLine();
        for (const v of [0, 0.5, 0.99]) {
            const m = chooseMove(s, () => v, 'normal')!;
            expect(sameMove(m, goldTakesPawn)).toBe(false);
            expect(leavesKingOpen(s, m)).toBe(false);
        }
    });

    it('normal avoids every gold move that leaves the file, but not the one that stays on it', () => {
        const s = rookLine();
        const off = (x: number, y: number): Move => ({ from: { x: 4, y: 1 }, to: { x, y }, promote: false });
        for (const [x, y] of [[3, 1], [5, 1], [3, 2], [5, 2]]) expect(leavesKingOpen(s, off(x, y))).toBe(true);
        expect(leavesKingOpen(s, off(4, 2))).toBe(false); // still between the rook and the king
        // normal never plays one of the four, whatever the random numbers are.
        for (const v of [0, 0.25, 0.5, 0.75, 0.99]) {
            const m = chooseMove(s, () => v, 'normal')!;
            for (const [x, y] of [[3, 1], [5, 1], [3, 2], [5, 2]]) expect(sameMove(m, off(x, y))).toBe(false);
        }
    });

    it('normal draws the same random numbers as weak (two per legal move)', () => {
        const s = rookLine();
        const count = (level: 'weak' | 'normal') => {
            let n = 0;
            chooseMove(s, () => {
                n += 1;
                return 0.5;
            }, level);
            return n;
        };
        expect(count('normal')).toBe(count('weak'));
        expect(count('weak')).toBe(2 * allMoves(s.board, 1, 0).length);
    });

    // CPU king (4,0) and silver (5,0) in a row, the player's pawn at (6,0): a stone at (3,0) flips both.
    // The gold (0,0) can take the pawn (0,1) for 5; nothing of the CPU's reaches the pawn at (6,0).
    const rowFlip = (playerStones: number) =>
        stateWith(
            { '4,0': 'k', '5,0': 's', '0,0': 'g', '6,0': 'P', '0,1': 'P', '0,8': 'K' },
            { turn: 1, stock: [playerStones, 0] },
        );
    const goldTakesPawn2: Move = { from: { x: 0, y: 0 }, to: { x: 0, y: 1 }, promote: false };

    it('normal counts the player stone placements as replies that flip the king', () => {
        const s = rowFlip(1);
        expect(sameMove(chooseMove(s, mid, 'weak')!, goldTakesPawn2)).toBe(true);
        expect(leavesKingOpen(s, goldTakesPawn2)).toBe(true); // the stone at (3,0) flips the king and the silver
        for (const v of [0, 0.5, 0.99]) {
            const m = chooseMove(s, () => v, 'normal')!;
            expect(leavesKingOpen(s, m)).toBe(false);
        }
    });

    it('normal sees the king flip only when the stone is available: with no stones it takes the pawn like weak', () => {
        const s = rowFlip(0);
        expect(leavesKingOpen(s, goldTakesPawn2)).toBe(false);
        expect(sameMove(chooseMove(s, mid, 'normal')!, goldTakesPawn2)).toBe(true);
        expect(sameMove(chooseMove(s, mid, 'weak')!, goldTakesPawn2)).toBe(true);
    });

    it('normal treats moving the king next to the pawn diagonal as dangerous (flip by a stone at (4,2))', () => {
        const s = rowFlip(1);
        const kingTo51: Move = { from: { x: 4, y: 0 }, to: { x: 5, y: 1 }, promote: false };
        const kingTo30: Move = { from: { x: 4, y: 0 }, to: { x: 3, y: 0 }, promote: false };
        expect(leavesKingOpen(s, kingTo51)).toBe(true);
        expect(leavesKingOpen(s, kingTo30)).toBe(false);
        // The flip by a stone on a diagonal is counted by normal as well: it never steps onto (5,1).
        for (const v of [0, 0.25, 0.5, 0.75, 0.99]) expect(sameMove(chooseMove(s, () => v, 'normal')!, kingTo51)).toBe(false);
    });

    it('normal still fells the player king although its own king would be open afterwards', () => {
        // Gold (4,6) flips the king at (4,4) with the pawn (4,3). The CPU king (0,0) is open to the rook (0,8) in
        // any case, but the winning move ends the game, so it is never counted as dangerous (and keeps its 1000).
        const s = stateWith(
            { '4,3': 'p', '4,4': 'K', '4,6': 'g', '0,0': 'k', '0,8': 'R', '8,5': 'g', '8,6': 'R' },
            { turn: 1, stock: [10, 0] },
        );
        for (const v of [0, 0.5, 0.99]) {
            const m = chooseMove(s, () => v, 'normal')!;
            expect(applyMove(s, m).state.outcome).toMatchObject({ winner: 1, kingCell: { x: 4, y: 4 } });
        }
    });

    it('normal picks the best of the dangerous moves when every move is dangerous, and never returns null', () => {
        // The lone CPU king (0,0) must move; rooks at (8,0), (0,8) and (1,8) each take it on its next square
        // ((1,0), (0,1) and (1,1)). Only the move onto (1,1) takes something (the pawn there, 5 points).
        const s = stateWith(
            { '0,0': 'k', '1,1': 'P', '8,0': 'R', '0,8': 'R', '1,8': 'R', '8,8': 'K' },
            { turn: 1, stock: [0, 0] },
        );
        const moves = allMoves(s.board, 1, 0);
        expect(moves).toHaveLength(3);
        expect(moves.every((m) => leavesKingOpen(s, m))).toBe(true);
        for (const v of [0, 0.5, 0.99]) {
            const m = chooseMove(s, () => v, 'normal')!;
            expect(m.to).toEqual({ x: 1, y: 1 }); // 5 - 800 is still the highest of the three
        }
    });

    it('normal does not judge a move that ends the game by the move limit', () => {
        // The ply count after this move reaches the limit: no reply exists, so the king is not "open".
        // The gold takes the pawn at (3,2) (5 points), which would open the rook's file; but the move ends the game.
        const s = stateWith(
            { '4,0': 'k', '4,1': 'g', '3,2': 'P', '4,8': 'R', '0,8': 'K' },
            { turn: 1, stock: [0, 0], plies: 99 },
        );
        const takePawn: Move = { from: { x: 4, y: 1 }, to: { x: 3, y: 2 }, promote: false };
        expect(applyMove(s, takePawn).state.outcome?.reason).toBe('limit');
        expect(leavesKingOpen(s, takePawn)).toBe(false);
        // The same move one ply earlier does not end the game, and then normal avoids it.
        expect(leavesKingOpen({ ...s, plies: 50 }, takePawn)).toBe(true);
        // Scored like weak: no danger subtraction on a move that ended the game.
        expect(sameMove(chooseMove(s, mid, 'normal')!, takePawn)).toBe(true);
        expect(sameMove(chooseMove({ ...s, plies: 50 }, mid, 'normal')!, takePawn)).toBe(false);
    });

    it('returns null for normal as well when there is no legal move', () => {
        const s = stateWith({ '4,8': 'p', '4,0': 'K' }, { turn: 1, stock: [10, 0] });
        expect(chooseMove(s, mid, 'normal')).toBeNull();
    });

    it('over random positions normal never opens its king when a safe move exists, and weak sometimes does', () => {
        let withChoice = 0;
        let weakOpened = 0;
        const rand = seeded(11);
        for (let game = 0; game < 4; game++) {
            let s = newGame();
            for (let ply = 0; ply < 70 && !s.outcome; ply++) {
                const moves = allMoves(s.board, s.turn, s.stock[s.turn]);
                if (s.turn === 1 && ply >= 6) {
                    const safe = moves.filter((m) => !leavesKingOpen(s, m));
                    if (safe.length > 0 && safe.length < moves.length) {
                        withChoice += 1;
                        const normal = chooseMove(s, seeded(ply), 'normal')!;
                        if (leavesKingOpen(s, normal)) expect.fail(`normal opened its king at game ${game} ply ${ply}`);
                        if (leavesKingOpen(s, chooseMove(s, seeded(ply), 'weak')!)) weakOpened += 1;
                    }
                }
                s = applyMove(s, moves[Math.floor(rand() * moves.length)]).state;
            }
        }
        expect(withChoice).toBeGreaterThan(0);
        expect(weakOpened).toBeGreaterThan(0);
    }, 120000);
});

describe('chooseMove: captures', () => {
    it('takes the rook rather than the pawn', () => {
        // The rook is on the side that is scanned later, so equal values would pick the pawn.
        const s = stateWith({ '4,4': 'g', '3,4': 'R', '4,5': 'P', '0,0': 'k' }, { turn: 1, stock: [10, 0] });
        for (const v of [0, 0.5, 0.99]) expect(chooseMove(s, () => v)!.to).toEqual({ x: 3, y: 4 });
    });

    it('takes the king over taking a rook', () => {
        const s = stateWith({ '4,4': 'g', '4,5': 'K', '0,3': 'r', '0,5': 'R', '8,0': 'k' }, { turn: 1, stock: [10, 0] });
        for (const v of [0, 0.5, 0.99]) expect(applyMove(s, chooseMove(s, () => v)!).state.outcome?.reason).toBe('taken');
    });
});

/** Independent oracle for depth 2: the own score minus the best raw score the opponent can reply with. */
const netScore = (s: GameState, move: Move): number => {
    const after = applyMove(s, move).state;
    if (after.outcome) return scoreMove(s, move);
    const replies = allMoves(after.board, after.turn, after.stock[after.turn]);
    return scoreMove(s, move) - Math.max(...replies.map((r) => scoreMove(after, r)));
};

/** CPU positions taken from seeded random games, early to late (stones in hand, drops and promotions). */
function randomPositions(seed: number, every: number): GameState[] {
    const rand = seeded(seed);
    const out: GameState[] = [];
    for (let game = 0; game < 3; game++) {
        let s = newGame();
        for (let ply = 0; ply < 90 && !s.outcome; ply++) {
            if (s.turn === 1 && ply % every === 1) out.push(s);
            const moves = allMoves(s.board, s.turn, s.stock[s.turn]);
            s = applyMove(s, moves[Math.floor(rand() * moves.length)]).state;
        }
    }
    return out;
}

const counted = (s: GameState, run: (rand: () => number) => unknown): number => {
    let n = 0;
    run(() => {
        n += 1;
        return 0.5;
    });
    return n;
};

describe('scoreMove: agrees with the applied move', () => {
    it('matches the value derived from applyMove for every move of positions from random games', () => {
        const value: Record<string, number> = { K: 0, R: 25, B: 25, G: 15, S: 15, N: 10, L: 10, P: 5, O: 5 };
        for (const s of randomPositions(5, 14)) {
            for (const move of allMoves(s.board, s.turn, s.stock[s.turn])) {
                const { state: after, flips } = applyMove(s, move);
                const taken = s.board[move.to.y][move.to.x];
                const expected =
                    flips.length * CPU_FLIP_SCORE +
                    (taken ? value[taken.kind] + (taken.promoted ? 5 : 0) : 0) +
                    (move.promote ? CPU_PROMOTE_SCORE : 0) +
                    (after.outcome?.kingCell ? CPU_KING_FLIP_SCORE : 0);
                expect(scoreMove(s, move)).toBe(expected);
            }
        }
    });
});

describe('chooseMoveAtDepth: 1 is normal', () => {
    it('picks the same move as normal and draws the same random numbers', () => {
        for (const s of randomPositions(3, 20)) {
            expect(chooseMoveAtDepth(s, seeded(9), 1)).toEqual(chooseMove(s, seeded(9), 'normal'));
            expect(counted(s, (r) => chooseMoveAtDepth(s, r, 1))).toBe(counted(s, (r) => chooseMove(s, r, 'weak')));
        }
    });
});

describe('chooseMove at strong: reads the best reply', () => {
    // The CPU rook (4,0) can take the pawn (4,4), which the player gold (4,5) defends: +5 for a rook (-25).
    const defended = () => stateWith({ '4,0': 'r', '4,4': 'P', '4,5': 'G', '0,0': 'k', '8,8': 'K' }, { turn: 1, stock: [0, 0] });
    const rookTakes: Move = { from: { x: 4, y: 0 }, to: { x: 4, y: 4 }, promote: false };

    it('does not take a defended pawn with the rook, although normal does', () => {
        const s = defended();
        expect(netScore(s, rookTakes)).toBe(5 - 25);
        for (const v of [0, 0.5, 0.99]) {
            expect(sameMove(chooseMove(s, () => v, 'normal')!, rookTakes)).toBe(true);
            const m = chooseMove(s, () => v, 'strong')!;
            expect(sameMove(m, rookTakes)).toBe(false);
            expect(netScore(s, m)).toBeGreaterThanOrEqual(0);
        }
    });

    it('is depth 2, and draws the same random numbers as weak (two per legal move)', () => {
        const s = defended();
        expect(chooseMoveAtDepth(s, seeded(4), 2)).toEqual(chooseMove(s, seeded(4), 'strong'));
        expect(counted(s, (r) => chooseMove(s, r, 'strong'))).toBe(2 * allMoves(s.board, 1, 0).length);
    });

    it('picks a move with the highest net value in positions from random games', () => {
        // With rand = 0.5 the jitter factor is 1 and the tie-break is equal for every move.
        for (const s of randomPositions(8, 16)) {
            const best = Math.max(...allMoves(s.board, s.turn, s.stock[s.turn]).map((m) => netScore(s, m)));
            expect(netScore(s, chooseMove(s, mid, 'strong')!)).toBe(best);
        }
    }, 120000);

    it('fells the player king although its own king would be open afterwards', () => {
        const s = stateWith(
            { '4,3': 'p', '4,4': 'K', '4,6': 'g', '0,0': 'k', '0,8': 'R', '8,5': 'g', '8,6': 'R' },
            { turn: 1, stock: [10, 0] },
        );
        for (const v of [0, 0.5, 0.99]) {
            const m = chooseMove(s, () => v, 'strong')!;
            expect(applyMove(s, m).state.outcome).toMatchObject({ winner: 1, kingCell: { x: 4, y: 4 } });
        }
    });

    it('subtracts nothing from a move that ends the game', () => {
        // At the move limit no reply exists, so the defended pawn is taken as at weak.
        const s = { ...defended(), plies: 99 };
        expect(applyMove(s, rookTakes).state.outcome?.reason).toBe('limit');
        expect(sameMove(chooseMove(s, mid, 'strong')!, rookTakes)).toBe(true);
    });

    it('returns null when there is no legal move', () => {
        const s = stateWith({ '4,8': 'p', '4,0': 'K' }, { turn: 1, stock: [10, 0] });
        expect(chooseMove(s, mid, 'strong')).toBeNull();
    });
});
