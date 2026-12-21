import { describe, expect, it } from 'vitest';
import { PARAMS } from '../params';
import { generateStage } from './generate';
import type { Diff, Shape, ShapeMotion, Stage } from './generate';
import { diffAt, diffsAt, shapeOffset, shapesAt } from './motion';
import { mulberry32, seedFor } from './random';
import { Run } from './run';
import { makeStageFor } from './set';

// Expected values are worked by hand from docs/spec/motion-mode.md ("動き").
const { amplitude: A, periodMs: P, fastRatio: F } = PARAMS.motion;
const STAGES = [1, 2, 3, 4, 5];
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const motionStage = (stage: number, seed: number): Stage => generateStage(stage, mulberry32(seedFor(20261006, seed, stage)), true);
const out = { x: 0, y: 0 };

describe('shapeOffset (hand-worked)', () => {
    const along: ShapeMotion = { dx: 1, dy: 0, phase: 0, fast: false };

    it('starts at home (phase 0), is +amplitude a quarter period later and -amplitude after three quarters', () => {
        expect(shapeOffset(along, 0, 0, { ...out }).x).toBeCloseTo(0, 9);
        expect(shapeOffset(along, 0, P / 4, { ...out }).x).toBeCloseTo(A, 9);
        expect(shapeOffset(along, 0, (3 * P) / 4, { ...out }).x).toBeCloseTo(-A, 9);
        expect(shapeOffset(along, 0, P, { ...out }).x).toBeCloseTo(0, 9);
    });

    it('swings along its direction only, scaled by the amplitude', () => {
        const diag: ShapeMotion = { dx: Math.SQRT1_2, dy: Math.SQRT1_2, phase: 0, fast: false };
        const o = shapeOffset(diag, 0, P / 4, { ...out });
        expect(o.x).toBeCloseTo(A * Math.SQRT1_2, 9);
        expect(o.y).toBeCloseTo(A * Math.SQRT1_2, 9);
        expect(shapeOffset({ dx: 0, dy: -1, phase: 0, fast: false }, 0, P / 4, { ...out }).y).toBeCloseTo(-A, 9);
    });

    it('starts from its phase', () => {
        expect(shapeOffset({ ...along, phase: Math.PI / 2 }, 0, 0, { ...out }).x).toBeCloseTo(A, 9);
    });

    it('is the same in both pictures for a plain shape and for a difference shape in the first picture', () => {
        for (const t of [0, 700, 1234, 2999]) {
            const a = shapeOffset({ ...along, phase: 1 }, 0, t, { ...out }).x;
            expect(shapeOffset({ ...along, phase: 1 }, 1, t, { ...out }).x).toBeCloseTo(a, 9);
            expect(shapeOffset({ ...along, phase: 1, fast: true }, 0, t, { ...out }).x).toBeCloseTo(a, 9);
        }
    });

    it('swings fastRatio times as fast for a difference shape in the second picture', () => {
        const fast: ShapeMotion = { ...along, fast: true };
        expect(shapeOffset(fast, 1, P / 4, { ...out }).x).toBeCloseTo(A * Math.sin((2 * Math.PI * F) / 4), 9);
        // one fast period after the start it is home again, when the slow one is not
        const t = P / F;
        expect(shapeOffset(fast, 1, t, { ...out }).x).toBeCloseTo(0, 9);
        expect(Math.abs(shapeOffset(fast, 0, t, { ...out }).x)).toBeGreaterThan(1);
    });
});

describe('motion stage generation', () => {
    it('is identical for the same seed and different for another (same generator, same triple)', () => {
        for (const stage of STAGES) {
            expect(motionStage(stage, 3)).toEqual(motionStage(stage, 3));
            expect(motionStage(stage, 3)).not.toEqual(motionStage(stage, 4));
        }
    });

    it('swings every shape, and marks exactly the difference shapes as fast', () => {
        for (const stage of STAGES) {
            for (const seed of SEEDS) {
                const s = motionStage(stage, seed);
                const m = s.motion;
                if (!m) throw new Error('no motion data');
                expect(m).toHaveLength(s.shapes.length);
                const diffShapes = new Set(s.diffs.map((d) => d.index));
                m.forEach((x, i) => {
                    expect(Math.hypot(x.dx, x.dy)).toBeCloseTo(1, 9);
                    expect(x.phase).toBeGreaterThanOrEqual(0);
                    expect(x.phase).toBeLessThan(2 * Math.PI);
                    expect(x.fast).toBe(diffShapes.has(i));
                });
            }
        }
    });

    it('reaches the stage difference count and uses the single kind "motion"', () => {
        for (const stage of STAGES) {
            for (const seed of SEEDS) {
                const s = motionStage(stage, seed);
                expect(s.diffs).toHaveLength(PARAMS.diffCounts[stage - 1]);
                expect(s.diffs.every((d) => d.kind === 'motion')).toBe(true);
                expect(s.shapes).toHaveLength(PARAMS.shapeCounts[stage - 1]);
            }
        }
    });

    it('draws both pictures from the same shape set (the only difference is how they swing)', () => {
        const s = motionStage(2, 5);
        expect(s.left).toEqual(s.shapes);
        expect(s.right).toEqual(s.shapes);
    });

    it('keeps hit circles apart even when each swings by the amplitude (centre gap > r1 + r2 + 2 * amplitude)', () => {
        for (const stage of STAGES) {
            for (const seed of SEEDS) {
                const { diffs } = motionStage(stage, seed);
                for (let i = 0; i < diffs.length; i++) {
                    for (let j = i + 1; j < diffs.length; j++) {
                        const gap = Math.hypot(diffs[i].x - diffs[j].x, diffs[i].y - diffs[j].y);
                        expect(gap).toBeGreaterThan(diffs[i].r + diffs[j].r + 2 * A);
                    }
                }
            }
        }
    });

    it('gives each hit circle the radius size + hitMargin at the shape home', () => {
        const s = motionStage(3, 9);
        for (const d of s.diffs) {
            const shape = s.shapes[d.index];
            expect([d.x, d.y, d.r]).toEqual([shape.x, shape.y, shape.size + PARAMS.hitMargin]);
        }
    });

    it('leaves the still generator untouched (no motion data, the usual kinds)', () => {
        const still = generateStage(3, mulberry32(seedFor(20261006, 1, 3)));
        expect(still.motion).toBeUndefined();
        expect(still.diffs.some((d) => d.kind === 'motion')).toBe(false);
    });
});

describe('positions at a time', () => {
    const stage = motionStage(1, 2);
    const home = (i: number): Shape => stage.shapes[i];

    it('returns a still stage as it is, and a difference as it is', () => {
        const still = generateStage(1, mulberry32(7));
        expect(shapesAt(still, 0, 1234, [])).toBe(still.left);
        expect(shapesAt(still, 1, 1234, [])).toBe(still.right);
        const buf: Diff = { kind: 'motion', index: 0, x: 0, y: 0, r: 0 };
        expect(diffAt(still, 0, 0, 1234, buf)).toBe(still.diffs[0]);
    });

    it('moves every shape within the amplitude of its home, and keeps its other fields', () => {
        for (const t of [0, 400, 1500, 2750]) {
            for (const side of [0, 1] as const) {
                const shapes = shapesAt(stage, side, t, []);
                shapes.forEach((s, i) => {
                    if (!s) throw new Error('shape missing');
                    expect(Math.hypot(s.x - home(i).x, s.y - home(i).y)).toBeLessThanOrEqual(A + 1e-9);
                    expect([s.kind, s.size, s.hue, s.sat, s.light]).toEqual([home(i).kind, home(i).size, home(i).hue, home(i).sat, home(i).light]);
                });
            }
        }
    });

    it('moves the difference shape differently in the two pictures but a plain shape the same', () => {
        const t = 1100;
        const left = shapesAt(stage, 0, t, []);
        const right = shapesAt(stage, 1, t, []);
        const fastIdx = new Set(stage.diffs.map((d) => d.index));
        stage.shapes.forEach((_, i) => {
            const same = left[i]?.x === right[i]?.x && left[i]?.y === right[i]?.y;
            expect(same).toBe(!fastIdx.has(i));
        });
    });

    it('fills the buffer in place (the same shape objects each frame)', () => {
        const buf: (Shape | null)[] = [];
        const first = shapesAt(stage, 0, 0, buf);
        const objects = [...first];
        const again = shapesAt(stage, 0, 900, buf);
        expect(again).toBe(buf);
        expect(again.every((s, i) => s === objects[i])).toBe(true);
        expect(again[0]?.x).not.toBe(shapesAt(stage, 0, 0, [])[0]?.x);
    });

    it('keeps a missing shape as null', () => {
        const withHole: Stage = { ...stage, left: [null, ...stage.left.slice(1)] };
        expect(shapesAt(withHole, 0, 500, [])[0]).toBeNull();
    });

    it('moves a hit circle with its shape, per picture, keeping the radius', () => {
        for (const t of [0, 600, 2100]) {
            for (const side of [0, 1] as const) {
                stage.diffs.forEach((d, i) => {
                    const m = stage.motion?.[d.index];
                    if (!m) throw new Error('no motion');
                    const o = shapeOffset(m, side, t, { ...out });
                    const got = diffAt(stage, i, side, t, { kind: 'motion', index: 0, x: 0, y: 0, r: 0 });
                    expect(got.x).toBeCloseTo(d.x + o.x, 9);
                    expect(got.y).toBeCloseTo(d.y + o.y, 9);
                    expect([got.r, got.index, got.kind]).toEqual([d.r, d.index, d.kind]);
                });
            }
        }
    });

    it('lists every circle at a time as separate objects', () => {
        const list = diffsAt(stage, 1, 800);
        expect(list).toHaveLength(stage.diffs.length);
        expect(new Set(list).size).toBe(list.length);
        expect(list[0].x).toBeCloseTo(diffAt(stage, 0, 1, 800, { kind: 'motion', index: 0, x: 0, y: 0, r: 0 }).x, 9);
    });
});

describe('Run in motion mode', () => {
    const newRun = (setNo = 1) =>
        new Run({ date: 20261006, setNo, mode: 'motion', makeStage: makeStageFor(20261006, setNo, 'motion') });

    /** The circle of difference 0 on `panel` at the run's clock, with how far it is from home. */
    const circle = (run: Run, panel: 0 | 1) => {
        const d = run.stage.diffs[0];
        const c = diffAt(run.stage, 0, panel, run.motionMs, { kind: 'motion', index: 0, x: 0, y: 0, r: 0 });
        return { c, home: d, off: Math.hypot(c.x - d.x, c.y - d.y) };
    };

    /** A clock time at which the difference-0 circle is clearly away from home on `panel`. */
    const awayRun = (panel: 0 | 1): Run => {
        for (let setNo = 1; setNo < 50; setNo++) {
            const run = newRun(setNo);
            for (const t of [700, 1100, 2300]) {
                run.motionMs = t;
                if (circle(run, panel).off > 6) return run;
            }
        }
        throw new Error('no run with the circle away from home');
    };

    it('counts its clock from the ticks only and starts at 0', () => {
        const run = newRun();
        expect(run.mode).toBe('motion');
        expect(run.motionMs).toBe(0);
        run.tick(16);
        run.tick(34);
        expect(run.motionMs).toBe(50);
    });

    it('freezes the clock while paused and goes on from the same value after the resume', () => {
        const run = newRun();
        run.tick(1000);
        run.hide();
        run.tick(5000);
        expect(run.motionMs).toBe(1000);
        run.show();
        run.tick(400); // the lock runs down while paused; still no motion
        expect(run.motionMs).toBe(1000);
        run.tick(PARAMS.resumeInputLockMs);
        expect(run.resume()).toBe(true);
        run.tick(250);
        expect(run.motionMs).toBe(1250);
    });

    it('goes on in clear and over, and comes back to 0 at the next stage', () => {
        const run = newRun();
        run.tick(500);
        for (let i = 0; i < run.stage.diffs.length; i++) {
            const c = diffAt(run.stage, i, 0, run.motionMs, { kind: 'motion', index: 0, x: 0, y: 0, r: 0 });
            expect(run.click(c.x, c.y, 0)).toBe('hit');
        }
        expect(run.phase).toBe('clear');
        run.tick(PARAMS.stageClearPauseMs - 1);
        expect(run.motionMs).toBe(500 + PARAMS.stageClearPauseMs - 1);
        expect(run.tick(1)).toBe('stage');
        expect(run.stageNo).toBe(2);
        expect(run.motionMs).toBe(0);
    });

    it('judges a tap against the circle where the tapped picture shows its shape now (not its home)', () => {
        const run = awayRun(0);
        const { c, home, off } = circle(run, 0);
        // a point inside the moving circle but outside the circle at home: on the side away from home
        const k = (c.r - 0.5) / off;
        const x = c.x + (c.x - home.x) * k;
        const y = c.y + (c.y - home.y) * k;
        expect(Math.hypot(x - home.x, y - home.y)).toBeGreaterThan(c.r);
        expect(run.click(x, y, 0)).toBe('hit');
        expect(run.found.has(0)).toBe(true);
    });

    it('misses the same point once the circle has moved away from it, and costs the penalty', () => {
        const run = awayRun(0);
        const { c, home, off } = circle(run, 0);
        const k = (c.r + 3) / off;
        // outside the moving circle on the far side from it, but near home
        const x = home.x - (c.x - home.x) * k + (c.x - home.x);
        const y = home.y - (c.y - home.y) * k + (c.y - home.y);
        expect(Math.hypot(x - c.x, y - c.y)).toBeGreaterThan(c.r);
        const before = run.timeLeft;
        expect(run.click(x, y, 0)).toBe('miss');
        expect(run.timeLeft).toBe(before - PARAMS.missPenalty);
    });

    it("uses each picture's own circle for a fast difference", () => {
        const run = newRun();
        run.motionMs = 1300;
        const spot = { kind: 'motion', index: 0, x: 0, y: 0, r: 0 } as const;
        const a = { ...diffAt(run.stage, 0, 0, run.motionMs, { ...spot }) };
        const b = { ...diffAt(run.stage, 0, 1, run.motionMs, { ...spot }) };
        const gap = Math.hypot(b.x - a.x, b.y - a.y);
        expect(gap).toBeGreaterThan(1); // the fast shape is in a different place in the two pictures
        // inside the second picture's circle, outside the first picture's circle
        const k = (b.r - 0.5) / gap;
        const x = b.x + (b.x - a.x) * k;
        const y = b.y + (b.y - a.y) * k;
        expect(Math.hypot(x - a.x, y - a.y)).toBeGreaterThan(a.r);
        expect(run.click(x, y, 0)).toBe('miss');
        expect(run.click(x, y, 1)).toBe('hit');
    });

    it('does not move anything in the still mode (no clock use in judging, panel defaults to 0)', () => {
        const still = new Run({ date: 20261006, setNo: 1, makeStage: makeStageFor(20261006, 1) });
        expect(still.mode).toBe('still');
        still.tick(900);
        const d = still.stage.diffs[0];
        expect(still.click(d.x, d.y)).toBe('hit');
        expect(still.summary().mode).toBe('still');
    });

    it('reports the mode in the summary', () => {
        const run = newRun();
        run.tick(60000);
        run.tick(1500);
        expect(run.summary()).toEqual({ date: 20261006, setNo: 1, mode: 'motion', won: false, stage: 1, score: 0 });
    });
});
