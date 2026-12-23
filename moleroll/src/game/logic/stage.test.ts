import { describe, expect, it } from 'vitest';
import { STAGES } from '../params';
import { createRun, step } from './run';
import { normalizeStage, primaryStage, PRIMARY_LABEL, resultKind, stageParams, STAGE_COUNT } from './stage';
import { popIn, SHAPE, seeded } from './testing';

describe('the stage table', () => {
    it('has two stages and stage 1 keeps the original values', () => {
        expect(STAGE_COUNT).toBe(2);
        expect(STAGES[0]).toEqual({ norma: 15, timeLimitSec: 45, catRatio: 0.2, decoyRatio: 0.5, maxActive: 4, comboRatio: 0.2 });
    });

    it('stage 2 is harder than stage 1 and every ratio stays a valid share', () => {
        const [one, two] = STAGES;
        // Harder: a higher bar (norma per second), more cats or decoys, or more Pops to sort out.
        const pace = (s: (typeof STAGES)[number]) => s.norma / s.timeLimitSec;
        expect(pace(two)).toBeGreaterThan(pace(one));
        expect(two.catRatio).toBeGreaterThan(one.catRatio);
        expect(two.decoyRatio).toBeGreaterThan(one.decoyRatio);
        for (const s of STAGES) {
            expect(s.catRatio).toBeGreaterThanOrEqual(0);
            expect(s.catRatio).toBeLessThanOrEqual(1);
            expect(s.decoyRatio).toBeGreaterThanOrEqual(0);
            expect(s.decoyRatio).toBeLessThanOrEqual(1);
            expect(s.comboRatio).toBeGreaterThan(0);
            expect(s.comboRatio).toBeLessThanOrEqual(1);
            expect(Number.isInteger(s.maxActive) && s.maxActive >= 1).toBe(true);
            expect(s.norma).toBeGreaterThan(0);
            expect(s.timeLimitSec).toBeGreaterThan(0);
        }
    });
});

describe('normalizeStage / stageParams', () => {
    it.each([
        [1, 1],
        [2, 2],
        [undefined, 1],
        [0, 1],
        [3, 1],
        [-1, 1],
        [1.5, 1],
        [NaN, 1],
        ['2', 1],
    ])('stage %s → %i', (given, expected) => {
        expect(normalizeStage(given)).toBe(expected);
    });

    it('stageParams reads the table row of the stage (an invalid number reads stage 1)', () => {
        expect(stageParams(2)).toBe(STAGES[1]);
        expect(stageParams(1)).toBe(STAGES[0]);
        expect(stageParams(9)).toBe(STAGES[0]);
    });
});

describe('Result transitions', () => {
    it('clearing stage 1 leads to stage 2 ("次のステージ")', () => {
        expect(resultKind(1, 'clear')).toBe('next');
        expect(primaryStage(1, 'clear')).toBe(2);
        expect(PRIMARY_LABEL.next).toBe('次のステージ');
    });

    it('failing a stage repeats the same stage ("もう一度")', () => {
        expect(resultKind(1, 'fail')).toBe('retry');
        expect(primaryStage(1, 'fail')).toBe(1);
        expect(resultKind(2, 'fail')).toBe('retry');
        expect(primaryStage(2, 'fail')).toBe(2);
        expect(PRIMARY_LABEL.retry).toBe('もう一度');
    });

    it('clearing the last stage completes the game and "最初から" starts stage 1', () => {
        expect(resultKind(STAGE_COUNT, 'clear')).toBe('complete');
        expect(primaryStage(STAGE_COUNT, 'clear')).toBe(1);
        expect(PRIMARY_LABEL.complete).toBe('最初から');
    });

    it('a missing stage number is stage 1', () => {
        expect(primaryStage(Number.NaN, 'clear')).toBe(2);
    });
});

describe('a Run of a stage', () => {
    it('starts with the stage time limit and norma', () => {
        const run = createRun(2);
        expect(run.stage).toBe(2);
        expect(run.timeLeft).toBe(STAGES[1].timeLimitSec);
        expect(run.params).toBe(STAGES[1]);
    });

    it('defaults to stage 1 and treats an invalid number as stage 1', () => {
        expect(createRun().stage).toBe(1);
        expect(createRun(7).stage).toBe(1);
    });

    it('clears at the stage norma, not before', () => {
        const run = createRun(2);
        run.progress = STAGES[1].norma - 1;
        expect(step(run, 0.01, { x: 0, y: 0 }, SHAPE, seeded(1))).toBe('none');
        run.progress = STAGES[1].norma;
        expect(step(run, 0.01, { x: 0, y: 0 }, SHAPE, seeded(1))).toBe('ended');
        expect(run.outcome).toBe('clear');
    });

    it('spawns no more than the stage maxActive Pops at once', () => {
        const run = createRun(2);
        run.params = { ...run.params, maxActive: 2 };
        run.pops = [popIn(0), popIn(10)];
        run.spawnTimer = 0;
        step(run, 0.01, { x: 0, y: 0 }, SHAPE, seeded(1));
        expect(run.pops).toHaveLength(2);
    });
});
