import { describe, expect, it } from 'vitest';
import { STAGES } from '../params';
import { createRun, step } from './run';
import {
    normalizeStage,
    primaryStage,
    PRIMARY_LABEL,
    resultKind,
    stageInitialRotation,
    stageParams,
    stageShape,
    STAGE_COUNT,
} from './stage';
import { TETRA, popIn, SHAPE, seeded } from './testing';
import { isFacing } from './math';

describe('the stage table', () => {
    it('has three stages and stage 1 keeps the original values', () => {
        expect(STAGE_COUNT).toBe(3);
        expect(STAGES[0]).toEqual({ norma: 15, timeLimitSec: 45, catRatio: 0.2, decoyRatio: 0.5, maxActive: 4, comboRatio: 0.2 });
    });

    it('stage 2 is harder than stage 1, stage 3 is harder than stage 2, and every ratio stays a valid share', () => {
        const [one, two, three] = STAGES;
        // Harder: a higher bar (norma per second), more cats or decoys, or more Pops to sort out.
        const pace = (s: (typeof STAGES)[number]) => s.norma / s.timeLimitSec;
        expect(pace(two)).toBeGreaterThan(pace(one));
        expect(two.catRatio).toBeGreaterThan(one.catRatio);
        expect(two.decoyRatio).toBeGreaterThan(one.decoyRatio);
        expect(pace(three)).toBeGreaterThan(pace(two));
        expect(three.catRatio).toBeGreaterThan(two.catRatio);
        expect(three.decoyRatio).toBeGreaterThan(two.decoyRatio);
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
        [3, 3],
        [undefined, 1],
        [0, 1],
        [4, 1],
        [-1, 1],
        [1.5, 1],
        [NaN, 1],
        ['2', 1],
    ])('stage %s → %i', (given, expected) => {
        expect(normalizeStage(given)).toBe(expected);
    });

    it('stageParams reads the table row of the stage (an invalid number reads stage 1)', () => {
        expect(stageParams(2)).toBe(STAGES[1]);
        expect(stageParams(3)).toBe(STAGES[2]);
        expect(stageParams(1)).toBe(STAGES[0]);
        expect(stageParams(9)).toBe(STAGES[0]);
    });
});

describe('stage shapes and poses', () => {
    it('stages 1 and 2 use the cube, stage 3 the tetrahedron', () => {
        expect(stageShape(1).faces).toHaveLength(6);
        expect(stageShape(1).holes).toHaveLength(54);
        expect(stageShape(2)).toBe(stageShape(1));
        expect(stageShape(3).faces).toHaveLength(4);
        expect(stageShape(3).holes).toHaveLength(12);
        expect(stageShape(3).faces).toEqual(TETRA.faces);
        expect(stageShape(3).holes).toEqual(TETRA.holes);
    });

    it('stage 3 starts with two tetrahedron faces visible (faces 1 and 2)', () => {
        const rot = stageInitialRotation(3);
        const visible = stageShape(3).faces.map((f, i) => (isFacing(rot, f) ? i : -1)).filter((i) => i >= 0);
        expect(visible).toEqual([1, 2]);
    });

    it('stages 1 and 2 keep the cube initial pose; an invalid stage falls back to it', () => {
        const cube = stageInitialRotation(1);
        expect(stageInitialRotation(2)).toEqual(cube);
        expect(stageInitialRotation(9)).toEqual(cube);
        expect(cube).toEqual(createRun(1).rot);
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

    it('clearing stage 2 leads to stage 3 ("次のステージ")', () => {
        expect(resultKind(2, 'clear')).toBe('next');
        expect(primaryStage(2, 'clear')).toBe(3);
    });

    it('clearing the last stage (3) completes the game and "最初から" starts stage 1', () => {
        expect(STAGE_COUNT).toBe(3);
        expect(resultKind(3, 'clear')).toBe('complete');
        expect(primaryStage(3, 'clear')).toBe(1);
        expect(PRIMARY_LABEL.complete).toBe('最初から');
    });

    it('failing stage 3 repeats stage 3', () => {
        expect(resultKind(3, 'fail')).toBe('retry');
        expect(primaryStage(3, 'fail')).toBe(3);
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
        const third = createRun(3);
        expect(third.stage).toBe(3);
        expect(third.timeLeft).toBe(STAGES[2].timeLimitSec);
        expect(third.params).toBe(STAGES[2]);
        expect(third.rot).toEqual(stageInitialRotation(3));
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

    it('stage 3 uses the tetrahedron shape and its norma', () => {
        const run = createRun(3);
        run.progress = STAGES[2].norma - 1;
        expect(step(run, 0.01, { x: 0, y: 0 }, stageShape(3), seeded(1))).toBe('none');
        run.progress = STAGES[2].norma;
        expect(step(run, 0.01, { x: 0, y: 0 }, stageShape(3), seeded(1))).toBe('ended');
        expect(run.outcome).toBe('clear');
        expect(run.pops.every((p) => p.hole.id < 12)).toBe(true);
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
