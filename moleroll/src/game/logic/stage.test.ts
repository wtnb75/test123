import { describe, expect, it } from 'vitest';
import {
    DODECA_INITIAL_TILT_X,
    DODECA_INITIAL_TURN_Y,
    OCTA_INITIAL_TILT_X,
    OCTA_INITIAL_TURN_Y,
    STAGES,
    TETRA_INITIAL_TILT_X,
    TETRA_INITIAL_TURN_Y,
} from '../params';
import { mul, rotX, rotY, type Mat3 } from './math';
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
import { DODECA, OCTA, popIn, SHAPE, TETRA, seeded } from './testing';
import { isFacing } from './math';

describe('the stage table', () => {
    it('has eight stages and stage 1 keeps the original values', () => {
        expect(STAGE_COUNT).toBe(8);
        expect(STAGES[0]).toEqual({ norma: 15, timeLimitSec: 45, catRatio: 0.2, decoyRatio: 0.5, maxActive: 4, comboRatio: 0.2 });
    });

    it('each stage is harder than the one before, and every ratio stays a valid share', () => {
        // Harder: a higher bar (norma per second), more cats or decoys, or more Pops to sort out.
        const pace = (s: (typeof STAGES)[number]) => s.norma / s.timeLimitSec;
        for (let i = 1; i < STAGES.length; i++) {
            const prev = STAGES[i - 1];
            const cur = STAGES[i];
            expect(pace(cur)).toBeGreaterThanOrEqual(pace(prev));
            expect(cur.catRatio).toBeGreaterThanOrEqual(prev.catRatio);
            expect(cur.decoyRatio).toBeGreaterThanOrEqual(prev.decoyRatio);
            const harder = pace(cur) > pace(prev) || cur.catRatio > prev.catRatio || cur.decoyRatio > prev.decoyRatio;
            expect(harder).toBe(true);
        }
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
        [4, 4],
        [5, 5],
        [6, 6],
        [7, 7],
        [8, 8],
        [undefined, 1],
        [0, 1],
        [9, 1],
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
        expect(stageParams(4)).toBe(STAGES[3]);
        expect(stageParams(5)).toBe(STAGES[4]);
        expect(stageParams(6)).toBe(STAGES[5]);
        expect(stageParams(7)).toBe(STAGES[6]);
        expect(stageParams(8)).toBe(STAGES[7]);
        expect(stageParams(1)).toBe(STAGES[0]);
        expect(stageParams(9)).toBe(STAGES[0]);
    });
});

describe('stage shapes and poses', () => {
    it('stages 1 and 2 use the cube, 3 and 4 the tetrahedron, 5 and 6 the octahedron, 7 and 8 the dodecahedron', () => {
        expect(stageShape(1).faces).toHaveLength(6);
        expect(stageShape(1).holes).toHaveLength(54);
        expect(stageShape(2)).toBe(stageShape(1));
        expect(stageShape(3).faces).toHaveLength(4);
        expect(stageShape(3).holes).toHaveLength(12);
        expect(stageShape(3).faces).toEqual(TETRA.faces);
        expect(stageShape(3).holes).toEqual(TETRA.holes);
        expect(stageShape(4)).toBe(stageShape(3));
        expect(stageShape(5).faces).toHaveLength(8);
        expect(stageShape(5).holes).toHaveLength(24);
        expect(stageShape(5).faces).toEqual(OCTA.faces);
        expect(stageShape(5).holes).toEqual(OCTA.holes);
        expect(stageShape(6)).toBe(stageShape(5));
        expect(stageShape(7).faces).toHaveLength(12);
        expect(stageShape(7).holes).toHaveLength(60);
        for (const f of stageShape(7).faces) expect(f.corners).toHaveLength(5);
        expect(stageShape(7).faces).toEqual(DODECA.faces);
        expect(stageShape(7).holes).toEqual(DODECA.holes);
        expect(stageShape(8)).toBe(stageShape(7));
    });

    it('stage 3 and 4 start with two tetrahedron faces visible (faces 1 and 2)', () => {
        for (const stage of [3, 4]) {
            const rot = stageInitialRotation(stage);
            const visible = stageShape(stage).faces.map((f, i) => (isFacing(rot, f) ? i : -1)).filter((i) => i >= 0);
            expect(visible).toEqual([1, 2]);
        }
    });

    it('stages 5 and 6 start with three octahedron faces visible (faces 4, 5 and 6)', () => {
        for (const stage of [5, 6]) {
            const rot = stageInitialRotation(stage);
            const visible = stageShape(stage).faces.map((f, i) => (isFacing(rot, f) ? i : -1)).filter((i) => i >= 0);
            expect(visible).toEqual([4, 5, 6]);
        }
    });

    it('stages 7 and 8 start with four dodecahedron faces visible (faces 1, 5, 7 and 8)', () => {
        for (const stage of [7, 8]) {
            const rot = stageInitialRotation(stage);
            const visible = stageShape(stage).faces.map((f, i) => (isFacing(rot, f) ? i : -1)).filter((i) => i >= 0);
            expect(visible).toEqual([1, 5, 7, 8]);
        }
    });

    it('uses each solid\'s initial rotation and keeps the cube pose for 1, 2 and an invalid stage', () => {
        const cube = stageInitialRotation(1);
        expect(stageInitialRotation(2)).toEqual(cube);
        expect(stageInitialRotation(9)).toEqual(cube);
        expect(cube).toEqual(createRun(1).rot);
        const tetra: Mat3 = mul(rotX(TETRA_INITIAL_TILT_X), rotY(TETRA_INITIAL_TURN_Y));
        expect(stageInitialRotation(3)).toEqual(tetra);
        expect(stageInitialRotation(4)).toEqual(tetra);
        const octa: Mat3 = mul(rotX(OCTA_INITIAL_TILT_X), rotY(OCTA_INITIAL_TURN_Y));
        expect(stageInitialRotation(5)).toEqual(octa);
        expect(stageInitialRotation(6)).toEqual(octa);
        const dodeca: Mat3 = mul(rotX(DODECA_INITIAL_TILT_X), rotY(DODECA_INITIAL_TURN_Y));
        expect(stageInitialRotation(7)).toEqual(dodeca);
        expect(stageInitialRotation(8)).toEqual(dodeca);
    });
});

describe('Result transitions', () => {
    it('clearing stage 1 leads to stage 2 ("次のステージ")', () => {
        expect(resultKind(1, 'clear')).toBe('next');
        expect(primaryStage(1, 'clear')).toBe(2);
        expect(PRIMARY_LABEL.next).toBe('次のステージ');
    });

    it('failing a stage repeats the same stage ("もう一度")', () => {
        for (let stage = 1; stage <= STAGE_COUNT; stage++) {
            expect(resultKind(stage, 'fail')).toBe('retry');
            expect(primaryStage(stage, 'fail')).toBe(stage);
        }
        expect(PRIMARY_LABEL.retry).toBe('もう一度');
    });

    it('clearing stages 2 to 7 leads to the next stage', () => {
        for (const stage of [2, 3, 4, 5, 6, 7]) {
            expect(resultKind(stage, 'clear')).toBe('next');
            expect(primaryStage(stage, 'clear')).toBe(stage + 1);
        }
    });

    it('clearing the last stage (8) completes the game and "最初から" starts stage 1', () => {
        expect(STAGE_COUNT).toBe(8);
        expect(resultKind(8, 'clear')).toBe('complete');
        expect(primaryStage(8, 'clear')).toBe(1);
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
        const third = createRun(3);
        expect(third.stage).toBe(3);
        expect(third.timeLeft).toBe(STAGES[2].timeLimitSec);
        expect(third.params).toBe(STAGES[2]);
        expect(third.rot).toEqual(stageInitialRotation(3));
        const fourth = createRun(4);
        expect(fourth.stage).toBe(4);
        expect(fourth.params).toBe(STAGES[3]);
        expect(fourth.rot).toEqual(stageInitialRotation(4));
        const fifth = createRun(5);
        expect(fifth.stage).toBe(5);
        expect(fifth.params).toBe(STAGES[4]);
        expect(fifth.rot).toEqual(stageInitialRotation(5));
        const sixth = createRun(6);
        expect(sixth.stage).toBe(6);
        expect(sixth.params).toBe(STAGES[5]);
        expect(sixth.rot).toEqual(stageInitialRotation(6));
        const seventh = createRun(7);
        expect(seventh.stage).toBe(7);
        expect(seventh.timeLeft).toBe(STAGES[6].timeLimitSec);
        expect(seventh.params).toBe(STAGES[6]);
        expect(seventh.rot).toEqual(stageInitialRotation(7));
        const eighth = createRun(8);
        expect(eighth.stage).toBe(8);
        expect(eighth.timeLeft).toBe(STAGES[7].timeLimitSec);
        expect(eighth.params).toBe(STAGES[7]);
        expect(eighth.rot).toEqual(stageInitialRotation(8));
    });

    it('defaults to stage 1 and treats an invalid number as stage 1', () => {
        expect(createRun().stage).toBe(1);
        expect(createRun(9).stage).toBe(1);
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

    it('stages 4 to 8 use their stage item order, shape and norma', () => {
        for (const stage of [4, 5, 6, 7, 8]) {
            const run = createRun(stage);
            const shape = stageShape(stage);
            run.progress = STAGES[stage - 1].norma - 1;
            expect(step(run, 0.01, { x: 0, y: 0 }, shape, seeded(1))).toBe('none');
            run.progress = STAGES[stage - 1].norma;
            expect(step(run, 0.01, { x: 0, y: 0 }, shape, seeded(1))).toBe('ended');
            expect(run.outcome).toBe('clear');
            expect(run.pops.every((p) => p.hole.id < shape.holes.length)).toBe(true);
        }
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
