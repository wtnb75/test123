// The clock Pop: spawn lottery, hit bonus, no arrow, body hit (docs/spec.md "Pop の状態", "ルール").
import { describe, expect, it } from 'vitest';
import { CLOCK_BONUS_SEC, CLOCK_RATE, STAGES } from '../params';
import { hasArrow } from './arrow';
import { findHit, popScreen } from './hit';
import { apply, IDENTITY, project, spun } from './math';
import { createPopLayout, layoutPop } from './popShape';
import { applyHit, createRun, step, tap, type KeyDir } from './run';
import { pickSpawn } from './spawn';
import { popIn, SHAPE, sequence } from './testing';

const O = { x: 270, y: 480 };
const NO_KEYS: KeyDir = { x: 0, y: 0 };
const STAGE1 = STAGES[0];
// With the identity pose only +Z (holes 36-44) is seen; the rest are on the hidden side.
const VISIBLE_IDS = [36, 37, 38, 39, 40, 41, 42, 43, 44];
const hiddenIds = SHAPE.holes.filter((h) => !VISIBLE_IDS.includes(h.id)).map((h) => h.id);
const never = () => {
    throw new Error('no random number expected');
};

describe('clock lottery in pickSpawn', () => {
    it('a draw below clockRate (0.0499) makes a clock in the hidden-side first hole after three draws', () => {
        const { rng, calls } = sequence([0.0499, 0.59, 0]);
        const pick = pickSpawn(SHAPE.holes, new Set(), IDENTITY, rng, STAGE1, false);
        expect(pick).toMatchObject({ kind: 'clock', decoy: false });
        expect(pick?.hole.id).toBe(hiddenIds[0]);
        expect(calls()).toBe(3);
    });

    it('exactly clockRate (0.05) is not a clock: the usual picks follow (shown-side first hole, mole, four draws)', () => {
        const { rng, calls } = sequence([0.05, 0.6, 0, 0.2]);
        const pick = pickSpawn(SHAPE.holes, new Set(), IDENTITY, rng, STAGE1, false);
        expect(pick).toMatchObject({ kind: 'mole', decoy: false });
        expect(pick?.hole.id).toBe(VISIBLE_IDS[0]);
        expect(calls()).toBe(4);
    });

    it('a clock picks its hole with the same side and hole draws as the usual lottery', () => {
        const { rng } = sequence([0.01, 0.9, 0.5]);
        const pick = pickSpawn(SHAPE.holes, new Set(), IDENTITY, rng, STAGE1, false);
        expect(pick).toMatchObject({ kind: 'clock', decoy: false });
        expect(pick?.hole.id).toBe(VISIBLE_IDS[4]);
    });

    it('with a clock already out the clock draw is not taken: mole takes three draws, cat four', () => {
        const mole = sequence([0.6, 0, 0.2]);
        const molePick = pickSpawn(SHAPE.holes, new Set(), IDENTITY, mole.rng, STAGE1, true);
        expect(molePick).toMatchObject({ hole: { id: VISIBLE_IDS[0] }, kind: 'mole', decoy: false });
        expect(mole.calls()).toBe(3);

        const cat = sequence([0.59, 0, 0.1999, 0.4999]);
        const catPick = pickSpawn(SHAPE.holes, new Set(), IDENTITY, cat.rng, STAGE1, true);
        expect(catPick).toMatchObject({ hole: { id: hiddenIds[0] }, kind: 'cat', decoy: true });
        expect(cat.calls()).toBe(4);
    });

    it('a first draw below clockRate with a clock out does not make a second clock (the draw is taken as the side)', () => {
        const { rng, calls } = sequence([0, 0, 0.9]); // side hidden, hole 0, 0.9 ≥ catRatio → mole
        const pick = pickSpawn(SHAPE.holes, new Set(), IDENTITY, rng, STAGE1, true);
        expect(pick?.kind).toBe('mole');
        expect(calls()).toBe(3);
    });

    it('returns null without drawing when no hole is free', () => {
        const { rng, calls } = sequence([]);
        const occupied = new Set(SHAPE.holes.map((h) => h.id));
        expect(pickSpawn(SHAPE.holes, occupied, IDENTITY, rng, STAGE1, false)).toBeNull();
        expect(calls()).toBe(0);
    });

    it('uses the 0.05 clock rate and 3 s bonus from the parameter table', () => {
        expect(CLOCK_RATE).toBe(0.05);
        expect(CLOCK_BONUS_SEC).toBe(3);
    });
});

describe('clock spawns in a run', () => {
    it('step spawns a clock with no combo draw (three draws)', () => {
        const run = createRun();
        run.rot = IDENTITY;
        const { rng, calls } = sequence([0.01, 0.6, 0]);
        step(run, 0.3, NO_KEYS, SHAPE, rng);
        expect(run.pops).toHaveLength(1);
        expect(run.pops[0]).toMatchObject({ kind: 'clock', decoy: false, age: 0 });
        expect(run.pops[0].hole.id).toBe(VISIBLE_IDS[0]);
        expect(calls()).toBe(3);
    });

    it('does not bring out a second clock while one is out', () => {
        const run = createRun();
        run.rot = IDENTITY;
        run.spawnTimer = 0;
        run.pops = [popIn(40, 'clock', 0.5)];
        const { rng, calls } = sequence([0.9, 0, 0.9, 0.9]); // side visible, hole 36, mole, combo miss
        step(run, 0.01, NO_KEYS, SHAPE, rng);
        expect(run.pops.map((p) => p.kind).sort()).toEqual(['clock', 'mole']);
        expect(calls()).toBe(4);
    });

    it('a clock that expires frees the clock slot for a new one in the same update', () => {
        const run = createRun();
        run.rot = IDENTITY;
        run.spawnTimer = 0;
        run.pops = [popIn(40, 'clock', 2.19)];
        const { rng } = sequence([0.0, 0.9, 0]); // clock, visible side, hole 36
        step(run, 0.02, NO_KEYS, SHAPE, rng);
        expect(run.pops).toHaveLength(1);
        expect(run.pops[0]).toMatchObject({ kind: 'clock', age: 0 });
    });

    it('a clock is never part of a combo, even with comboRatio 1', () => {
        const run = createRun();
        run.params = { ...run.params, comboRatio: 1 };
        run.spawnTimer = 0;
        const { rng, calls } = sequence([0.01, 0.6, 0]);
        step(run, 0.01, NO_KEYS, SHAPE, rng);
        expect(run.pops).toHaveLength(1);
        expect(run.pops[0].kind).toBe('clock');
        expect(calls()).toBe(3);
    });
});

describe('hitting a clock', () => {
    const withClock = (progress = 5, timeLeft = 10) => {
        const run = createRun();
        run.rot = IDENTITY;
        run.pops = [popIn(40, 'clock')];
        run.progress = progress;
        run.timeLeft = timeLeft;
        return run;
    };

    it('adds clockBonusSec to the time left and leaves progress alone', () => {
        const run = withClock();
        const hit = tap(run, 270, 480, O);
        expect(hit?.kind).toBe('clock');
        expect(hit?.at).toEqual({ x: 270, y: 480 });
        expect(run.timeLeft).toBeCloseTo(10 + CLOCK_BONUS_SEC, 9);
        expect(run.progress).toBe(5);
        expect(run.pops).toEqual([]);
    });

    it('can push the time left past the stage limit, and does not clear the stage', () => {
        const run = withClock(14, 44);
        tap(run, 270, 480, O);
        expect(run.timeLeft).toBeCloseTo(47, 9);
        expect(run.progress).toBe(14);
        run.spawnTimer = 5;
        expect(step(run, 0.016, NO_KEYS, SHAPE, never)).toBe('none');
    });

    it('a clock that goes away without being hit changes nothing', () => {
        const run = createRun();
        run.rot = IDENTITY;
        run.spawnTimer = 5;
        run.timeLeft = 10;
        run.progress = 5;
        run.pops = [popIn(40, 'clock', 2.0)];
        step(run, 0.3, NO_KEYS, SHAPE, never);
        expect(run.pops).toEqual([]);
        expect(run.timeLeft).toBeCloseTo(9.7, 9);
        expect(run.progress).toBe(5);
    });

    it('leaves progress untouched in applyHit for a clock at any value', () => {
        expect(applyHit(0, 'clock')).toBe(0);
        expect(applyHit(5, 'clock')).toBe(5);
    });
});

describe('a clock has no arrow and is hit like any other body', () => {
    it('gets no arrow on hidden or visible faces', () => {
        expect(hasArrow(popIn(0, 'clock'), IDENTITY)).toBe(false); // +X, edge-on (hidden side)
        expect(hasArrow(popIn(49, 'clock'), IDENTITY)).toBe(false); // -Z, behind
        expect(hasArrow(popIn(40, 'clock'), IDENTITY)).toBe(false); // +Z, in front
    });

    it('is hit within hitRadiusPx and on the root of its body at a slant', () => {
        const run = createRun();
        run.rot = IDENTITY;
        run.pops = [popIn(40, 'clock')];
        expect(tap(run, 270 + 20, 480, O)?.kind).toBe('clock');

        const slant = spun(IDENTITY, 1.2, 0);
        const root = project(apply(slant, popIn(40).hole.center), O);
        const head = popScreen(popIn(40, 'clock'), slant, O);
        expect(Math.hypot(root.x - head.x, root.y - head.y)).toBeGreaterThan(32);
        expect(findHit([popIn(40, 'clock')], slant, root.x, root.y, O)).toBe(0);
    });

    it('does not get a cat ear hit point', () => {
        const layout = createPopLayout();
        layoutPop(layout, popIn(40, 'cat'), IDENTITY, O);
        const [tip, b1, b2] = layout.ears[0].points;
        const x = tip.x * 0.94 + ((b1.x + b2.x) / 2) * 0.06;
        const y = tip.y * 0.94 + ((b1.y + b2.y) / 2) * 0.06;
        expect(findHit([popIn(40, 'cat')], IDENTITY, x, y, O)).toBe(0);
        expect(findHit([popIn(40, 'clock')], IDENTITY, x, y, O)).toBe(-1);
    });
});
