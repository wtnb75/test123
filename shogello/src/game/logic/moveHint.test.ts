import { describe, expect, it } from 'vitest';
import { chooseMove, strongValue } from './cpu';
import { boardFrom, rowsWith, seeded, stateFrom } from './fixtures';
import { IDLE, type Interaction } from './interaction';
import {
    hasPromoteChoice,
    hintAfterMove,
    hintEnabled,
    isMoveHintKey,
    NO_HINT,
    recommendMove,
    toggleHint,
    visibleHint,
} from './moveHint';
import { allMoves, movesOf, type Move } from './moves';
import { applyMove, type GameState, newGame } from './rules';

const stateWith = (cells: Record<string, string>, over: Partial<GameState> = {}) =>
    stateFrom(boardFrom(rowsWith(cells)), over);
const mid = () => 0.5; // jitter factor exactly 1, constant tie-break
const sameMove = (a: Move | null, b: Move) =>
    !!a && a.from?.x === b.from?.x && a.from?.y === b.from?.y && a.to.x === b.to.x && a.to.y === b.to.y && a.promote === b.promote;

describe('recommendMove: the 2-ply evaluation without randomness', () => {
    it('shows a move that takes the CPU king', () => {
        // The player rook at (4,6) can take the CPU king at (4,0); the pawn at (8,6) is worth far less.
        const s = stateWith({ '4,6': 'R', '4,0': 'k', '8,7': 'R', '8,6': 'p', '0,8': 'K' });
        const hint = recommendMove(s)!;
        expect(hint).toEqual({ from: { x: 4, y: 6 }, to: { x: 4, y: 0 }, promote: true });
        expect(applyMove(s, hint).state.outcome).toMatchObject({ winner: 0, reason: 'taken', kingCell: { x: 4, y: 0 } });
    });

    it('shows a move that flips the CPU king', () => {
        // Gold (4,2) moves to (4,3): the CPU king (4,4) is sandwiched between it and the player pawn (4,5).
        const s = stateWith({ '4,2': 'G', '4,4': 'k', '4,5': 'P', '0,8': 'K' });
        const hint = recommendMove(s)!;
        expect(hint.from).toEqual({ x: 4, y: 2 });
        expect(hint.to).toEqual({ x: 4, y: 3 });
        expect(applyMove(s, hint).state.outcome).toMatchObject({ winner: 0, reason: 'king', kingCell: { x: 4, y: 4 } });
    });

    it('avoids taking a defended piece that would be taken back, although weak takes it', () => {
        // The player rook (4,8) can take the CPU pawn (4,5), which the CPU gold (4,4) defends.
        // Taking it gives 5 and the gold takes the rook for 25: 5 - 25 = -20.
        const s = stateWith({ '4,8': 'R', '4,5': 'p', '4,4': 'g', '0,8': 'K', '8,0': 'k' }, { stock: [0, 0] });
        const takesPawn: Move = { from: { x: 4, y: 8 }, to: { x: 4, y: 5 }, promote: false };
        expect(sameMove(chooseMove(s, mid, 'weak'), takesPawn)).toBe(true);
        const hint = recommendMove(s)!;
        expect(sameMove(hint, takesPawn)).toBe(false);
        expect(strongValue(s, hint)).toBeGreaterThan(strongValue(s, takesPawn));
    });

    it('prefers promoting when the same move can promote or not', () => {
        // The pawn (4,3) enters the promotion zone at (4,2): promoting scores CPU_PROMOTE_SCORE (3) more.
        const s = stateWith({ '4,3': 'P', '0,0': 'k', '8,8': 'K' }, { stock: [0, 0] });
        const hint = recommendMove(s)!;
        expect(hint).toEqual({ from: { x: 4, y: 3 }, to: { x: 4, y: 2 }, promote: true });
        expect(hasPromoteChoice(s, hint)).toBe(true);
        expect(hasPromoteChoice(s, { ...hint, promote: false })).toBe(true);
    });

    it('returns the same move for the same position', () => {
        const s = newGame();
        const first = recommendMove(s);
        expect(first).not.toBeNull();
        expect(recommendMove(s)).toEqual(first);
        expect(recommendMove(newGame())).toEqual(first);
    });

    it('does not draw CPU random numbers and leaves the CPU choice unchanged', () => {
        const s = newGame();
        const count = (): number => {
            let n = 0;
            chooseMove(
                s,
                () => {
                    n += 1;
                    return 0.5;
                },
                'strong',
            );
            return n;
        };
        const expectedDraws = 2 * allMoves(s.board, s.turn, s.stock[s.turn]).length;
        expect(count()).toBe(expectedDraws);
        const before = chooseMove(s, seeded(5), 'strong');
        recommendMove(s);
        expect(chooseMove(s, seeded(5), 'strong')).toEqual(before);
        expect(count()).toBe(expectedDraws);
    });

    it('returns null after the game is over or with no legal move', () => {
        // The player pawn at (4,0) cannot move off the top edge; no other player piece and no stones.
        const s = stateWith({ '4,0': 'P', '8,8': 'k' }, { turn: 0, stock: [0, 0] });
        expect(recommendMove(s)).toBeNull();
        const done = stateWith({ '0,8': 'K', '8,0': 'k' }, { outcome: { winner: 0, reason: 'taken', kingCell: null } });
        expect(recommendMove(done)).toBeNull();
    });

    it('matches the maximum of strongValue, taking the first move on ties, in random positions', () => {
        const rand = seeded(31);
        let checked = 0;
        for (let game = 0; game < 2; game++) {
            let s = newGame();
            for (let ply = 0; ply < 60 && !s.outcome; ply++) {
                if (s.turn === 0 && ply % 17 === 0) {
                    const moves = allMoves(s.board, s.turn, s.stock[s.turn]);
                    let expected = moves[0];
                    let best = strongValue(s, expected);
                    for (const move of moves.slice(1)) {
                        const value = strongValue(s, move);
                        if (value > best) {
                            best = value;
                            expected = move;
                        }
                    }
                    expect(recommendMove(s)).toEqual(expected);
                    checked += 1;
                }
                const moves = allMoves(s.board, s.turn, s.stock[s.turn]);
                s = applyMove(s, moves[Math.floor(rand() * moves.length)]).state;
            }
        }
        expect(checked).toBeGreaterThan(0);
    }, 120000);
});

describe('hint state: when the mark shows and how it clears', () => {
    const state = () => stateWith({ '4,6': 'P', '4,0': 'k', '0,8': 'K' }, { stock: [0, 0] });
    const selected = (s: GameState): Interaction => ({ phase: 'selected', from: { x: 4, y: 6 }, targets: movesOf(s.board, 4, 6), pending: [] });
    const stone: Interaction = { phase: 'stone', from: null, targets: [], pending: [] };
    const promote: Interaction = { phase: 'promote', from: { x: 4, y: 6 }, targets: [], pending: [] };

    it('toggles the recommended move on and off on the player turn', () => {
        const s = state();
        const shown = toggleHint(NO_HINT, s, IDLE);
        expect(shown).not.toBeNull();
        expect(shown).toEqual(recommendMove(s));
        expect(visibleHint(shown, s, IDLE)).toEqual(shown);
        expect(toggleHint(shown, s, IDLE)).toBeNull();
        expect(visibleHint(null, s, IDLE)).toBeNull();
    });

    it('keeps the mark while a piece is selected or stone mode is on, and hides it while promoting', () => {
        const s = state();
        const shown = toggleHint(NO_HINT, s, IDLE);
        expect(visibleHint(shown, s, selected(s))).toEqual(shown);
        expect(visibleHint(shown, s, stone)).toEqual(shown);
        expect(hintEnabled(s, promote)).toBe(false);
        expect(visibleHint(shown, s, promote)).toBeNull();
        // Pressing while choosing a promotion is ignored, and the mark comes back after cancelling.
        expect(toggleHint(shown, s, promote)).toEqual(shown);
        expect(visibleHint(shown, s, IDLE)).toEqual(shown);
    });

    it('hides and ignores the hint on the CPU turn and after the game is decided', () => {
        const showable = state();
        const shown = toggleHint(NO_HINT, showable, IDLE)!;
        expect(shown).not.toBeNull();
        const cpuTurn = { ...showable, turn: 1 as const };
        expect(hintEnabled(cpuTurn, IDLE)).toBe(false);
        expect(visibleHint(shown, cpuTurn, IDLE)).toBeNull();
        expect(toggleHint(shown, cpuTurn, IDLE)).toEqual(shown);
        expect(toggleHint(NO_HINT, cpuTurn, IDLE)).toBeNull();
        const ended = { ...showable, outcome: { winner: 0 as const, reason: 'taken' as const, kingCell: null } };
        expect(hintEnabled(ended, IDLE)).toBe(false);
        expect(visibleHint(shown, ended, IDLE)).toBeNull();
        expect(toggleHint(shown, ended, IDLE)).toEqual(shown);
        expect(toggleHint(NO_HINT, ended, IDLE)).toBeNull();
    });

    it('clears the mark when a move is played', () => {
        const shown = toggleHint(NO_HINT, state(), IDLE);
        expect(hintAfterMove(shown)).toBeNull();
    });

    it('accepts only T and t as the hint key', () => {
        expect(isMoveHintKey('t')).toBe(true);
        expect(isMoveHintKey('T')).toBe(true);
        for (const key of ['h', 'H', 's', 'S', 'c', 'Enter', ' ', 'ArrowLeft', 'x']) expect(isMoveHintKey(key)).toBe(false);
    });
});

describe('hasPromoteChoice', () => {
    it('is false when only one form exists or for a stone placement', () => {
        // The pawn at (4,1) reaching (4,0) has only the promoting move (it would be stuck otherwise).
        const s = stateWith({ '4,1': 'P', '0,8': 'K', '8,0': 'k' });
        const stuck = movesOf(s.board, 4, 1).filter((m) => m.to.x === 4 && m.to.y === 0);
        expect(stuck).toHaveLength(1);
        expect(stuck[0].promote).toBe(true);
        expect(hasPromoteChoice(s, stuck[0])).toBe(false);
        expect(hasPromoteChoice(s, { from: null, to: { x: 4, y: 4 }, promote: false })).toBe(false);
    });
});
