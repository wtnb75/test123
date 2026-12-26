import { describe, expect, it } from 'vitest';
import { P } from '../params';
import type { Piece } from './board';
import { shapeCells } from './pieces';
import type { MoveInput, Player } from './player';
import { clearScore, Round } from './round';

const O = 1;
const NONE: MoveInput = { left: false, right: false, jump: false };
const DT = 0.05;

const piece = (kind: number, rot: number, col: number, y: number): Piece => ({
    kind, rot, cells: shapeCells(kind, rot), col, y,
});
const away: Player = { x: 8, y: 5, vy: 0, onGround: false };

/** A round whose player is out of the way and an O ready to lock at `row` in columns 0-1. */
const ready = (row: number): Round => {
    const round = new Round(() => 0.9);
    round.player = away;
    round.flow = { kind: 'drop', piece: piece(O, 0, 0, row - 0.1), plan: { kind: O, rot: 0, col: 0, row } };
    return round;
};

/** Fills columns 2..9 of `row` (leaving 0-1 for the landing O). */
const fillExceptFirstTwo = (round: Round, row: number): void => {
    for (let c = 2; c < P.COLS; c++) round.grid[row][c] = 1;
};

const fillAll = (round: Round, row: number): void => {
    for (let c = 0; c < P.COLS; c++) round.grid[row][c] = 1;
};

const stepToLock = (round: Round): void => {
    for (let i = 0; i < 100 && round.flow.kind !== 'wait'; i++) round.step(DT, NONE);
};

describe('clearScore (docs/spec.md "HUD" / "パラメータ表")', () => {
    it('scores 100 / 300 / 500 / 800 for 1..4 lines at once and 800 for 5 or more', () => {
        expect(clearScore(1)).toBe(100);
        expect(clearScore(2)).toBe(300);
        expect(clearScore(3)).toBe(500);
        expect(clearScore(4)).toBe(800);
        expect(clearScore(5)).toBe(800);
        expect(clearScore(10)).toBe(800);
    });

    it('scores nothing when no row clears', () => {
        expect(clearScore(0)).toBe(0);
    });
});

describe('Round score (the stacking side\'s tetris score)', () => {
    it('starts at 0', () => {
        expect(new Round(() => 0.9).score).toBe(0);
    });

    it('adds 100, 300, 500 and 800 for 1, 2, 3 and 4 rows cleared at once', () => {
        const one = ready(18);
        fillExceptFirstTwo(one, 19);
        stepToLock(one);
        expect(one.grid[19].some((v) => v === 0)).toBe(true);
        expect(one.score).toBe(100);

        const two = ready(18);
        fillExceptFirstTwo(two, 18);
        fillExceptFirstTwo(two, 19);
        stepToLock(two);
        expect(two.score).toBe(300);

        const three = ready(18);
        fillAll(three, 17);
        fillExceptFirstTwo(three, 18);
        fillExceptFirstTwo(three, 19);
        stepToLock(three);
        expect(three.score).toBe(500);

        const four = ready(16);
        fillAll(four, 18);
        fillAll(four, 19);
        fillExceptFirstTwo(four, 16);
        fillExceptFirstTwo(four, 17);
        stepToLock(four);
        expect(four.score).toBe(800);
    });

    it('accumulates the points of several clears', () => {
        const round = ready(18);
        fillExceptFirstTwo(round, 19);
        stepToLock(round);
        expect(round.score).toBe(100);

        fillExceptFirstTwo(round, 19);
        round.flow = { kind: 'drop', piece: piece(O, 0, 0, 17.9), plan: { kind: O, rot: 0, col: 0, row: 18 } };
        stepToLock(round);
        expect(round.score).toBe(200);
    });

    it('does not change when the locked mino clears no row', () => {
        const round = ready(18);
        stepToLock(round);
        expect(round.grid[19][0]).toBe(O + 1);
        expect(round.score).toBe(0);
    });

    it('does not change the player\'s height or the round outcome', () => {
        const scored = ready(18);
        fillExceptFirstTwo(scored, 19);
        const control = ready(18);
        for (let i = 0; i < 100 && scored.flow.kind !== 'wait'; i++) {
            scored.step(DT, NONE);
            control.step(DT, NONE);
        }
        expect(scored.score).toBe(100);
        expect(scored.status).toBe(control.status);
        expect(scored.height).toBe(control.height);
    });

    it('is back to 0 on a fresh round (retry)', () => {
        const round = ready(18);
        fillExceptFirstTwo(round, 19);
        stepToLock(round);
        expect(round.score).toBe(100);
        expect(new Round(() => 0.9).score).toBe(0);
    });
});
