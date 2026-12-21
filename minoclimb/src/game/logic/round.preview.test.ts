import { describe, expect, it } from 'vitest';
import { P } from '../params';
import { planRandom, type Plan } from './ai';
import { clearLines, lockPiece } from './board';
import { shapeCells } from './pieces';
import type { MoveInput } from './player';
import { Round } from './round';

const NONE: MoveInput = { left: false, right: false, jump: false };
const DT = 0.05;

/** A fixed, repeatable stream (mulberry32). */
const stream = (seed: number): (() => number) => {
    let a = seed;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

const newRound = (seed: number): Round => new Round(stream(seed), { crumble: false });

describe('next landing preview', () => {
    it('is empty before the first drop, set while a mino falls, and cleared once it is fixed', () => {
        const round = newRound(1);
        expect(round.next).toBeNull();
        let sawDrop = false;
        for (let i = 0; i < 400 && round.status === 'playing'; i++) {
            round.step(DT, NONE);
            if (round.flow.kind === 'drop') {
                sawDrop = true;
                expect(round.next).not.toBeNull();
            } else {
                expect(round.next).toBeNull();
            }
        }
        expect(sawDrop).toBe(true);
    });

    it('is the placement the AI picks for the next mino on the board left by the falling one', () => {
        const round = newRound(3);
        for (let i = 0; i < 400 && round.flow.kind !== 'drop'; i++) round.step(DT, NONE);
        expect(round.flow.kind).toBe('drop');
        if (round.flow.kind !== 'drop') return;
        const { plan } = round.flow;
        const board = round.grid.map((r) => r.slice());
        lockPiece(board, { ...plan, cells: shapeCells(plan.kind, plan.rot), y: 0 }, plan.row);
        clearLines(board);
        // The same stream as the round's own: its first draw is the well column, then one plan per mino.
        const ref = stream(3);
        const wellCol = ref() < 0.5 ? 0 : P.COLS - 1;
        planRandom(round.grid.map((r) => r.map(() => 0)), ref, wellCol);
        expect(round.next).toEqual(planRandom(board, ref, wellCol));
    });

    it('matches the landing of the next mino and leaves the AI results unchanged', () => {
        let compared = 0;
        for (let seed = 1; seed <= 12; seed++) {
            const round = newRound(seed);
            // What the AI picked before there was a preview: one plan per telegraph, on the board of that moment.
            const ref = stream(seed);
            const wellCol = ref() < 0.5 ? 0 : P.COLS - 1;
            let previewed: Plan | null = null;
            let kind = round.flow.kind;
            for (let i = 0; i < 3000 && round.status === 'playing'; i++) {
                round.step(DT, NONE);
                if (round.status !== 'playing') break;
                if (round.flow.kind === 'drop' && round.next) previewed = round.next;
                if (round.flow.kind === 'telegraph' && kind !== 'telegraph') {
                    expect(round.flow.plan).toEqual(planRandom(round.grid, ref, wellCol));
                    if (previewed) {
                        expect(round.flow.plan).toEqual(previewed);
                        compared++;
                    }
                    previewed = null;
                }
                kind = round.flow.kind;
            }
        }
        expect(compared).toBeGreaterThanOrEqual(10);
    });

    it('is never shown in a round with rising rows, and the AI results stay the same', () => {
        const round = new Round(stream(4), { crumble: false, rising: true });
        const ref = stream(4);
        const wellCol = ref() < 0.5 ? 0 : P.COLS - 1;
        let kind = round.flow.kind;
        let telegraphs = 0;
        for (let i = 0; i < 400 && round.status === 'playing'; i++) {
            round.step(DT, NONE);
            if (round.status !== 'playing') break;
            expect(round.next).toBeNull();
            if (round.flow.kind === 'telegraph' && kind !== 'telegraph') {
                expect(round.flow.plan).toEqual(planRandom(round.grid, ref, wellCol));
                telegraphs++;
            }
            kind = round.flow.kind;
        }
        expect(telegraphs).toBeGreaterThan(0);
    });

    it('is not shown for a mino whose fall tops the field out', () => {
        const round = newRound(5);
        // Every row from TOP_OUT_ROW down is full, so each placement lands above TOP_OUT_ROW.
        for (let r = P.TOP_OUT_ROW; r < P.ROWS; r++) round.grid[r].fill(1);
        for (let i = 0; i < 400 && round.flow.kind !== 'drop'; i++) round.step(DT, NONE);
        expect(round.flow.kind).toBe('drop');
        if (round.flow.kind !== 'drop') return;
        expect(round.flow.plan.row).toBeLessThan(P.TOP_OUT_ROW);
        expect(round.next).toBeNull();
    });
});
