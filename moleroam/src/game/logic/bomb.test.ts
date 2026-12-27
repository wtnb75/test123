import { describe, expect, it } from 'vitest';
import { PARAMS } from '../params';
import { sweepBomb } from './bomb';
import { holeCenter } from './board';
import { decideDemo, newDemoMove, type DemoSight } from './demoBot';
import { LANDSCAPE } from './layout';
import { judgeStrike, popState, showsArrow, type Pop } from './pop';
import { popExtent } from './popShape';
import { planSpawn, rollDecoy, rollDecoys, stepSpawn } from './spawn';
import { isTargetReached } from './stage';
import { nextStreak, resolveStrike } from './streak';

// docs/spec/items.md (爆弾) "テスト観点". Numbers in the comments are hand-worked from the spec.

/** A rand() that returns the given values in order, counts its calls and fails if asked for more. */
const seq = (values: number[]): { rand: () => number; calls: () => number } => {
    let i = 0;
    return {
        rand: () => {
            if (i >= values.length) throw new Error(`rand() called more than ${values.length} times`);
            return values[i++];
        },
        calls: () => i,
    };
};

const pop = (hole: number, kind: Pop['kind'], spawnedAt = 0): Pop => ({ hole, kind, spawnedAt });

describe('bomb spawn (cat draw -> clock draw -> bomb draw -> golden draw)', () => {
    it('is a bomb for a draw just under bombRate (0.0299) and not at exactly 0.03 or more', () => {
        expect(PARAMS.bombRate).toBe(0.03);
        // combo roll 0.5 (no combo), hole pick 0, cat roll 0.5, clock roll 0.99, bomb roll 0.0299 -> bomb
        expect(planSpawn([], seq([0.5, 0, 0.5, 0.99, 0.0299]).rand)).toEqual([{ hole: 0, kind: 'bomb' }]);
        // bomb roll 0.03 -> not a bomb; golden roll 0.99 -> mole; 0.01 -> golden
        expect(planSpawn([], seq([0.5, 0, 0.5, 0.99, 0.03, 0.99]).rand)).toEqual([{ hole: 0, kind: 'mole' }]);
        expect(planSpawn([], seq([0.5, 0, 0.5, 0.99, 0.03, 0.01]).rand)).toEqual([{ hole: 0, kind: 'golden' }]);
    });

    it('draws the bomb roll only for a pop that is neither a cat nor a clock', () => {
        const cat = seq([0.5, 0, 0.2]); // cat roll 0.2 < friendRate: no clock, bomb or golden draw
        expect(planSpawn([], cat.rand)).toEqual([{ hole: 0, kind: 'cat' }]);
        expect(cat.calls()).toBe(3);
        const clock = seq([0.5, 0, 0.5, 0.0499]); // clock roll under itemRate: a clock, no bomb or golden draw
        expect(planSpawn([], clock.rand)).toEqual([{ hole: 0, kind: 'clock' }]);
        expect(clock.calls()).toBe(4);
        const bomb = seq([0.5, 0, 0.5, 0.99, 0.01]); // a bomb stops before the golden roll
        expect(planSpawn([], bomb.rand)).toEqual([{ hole: 0, kind: 'bomb' }]);
        expect(bomb.calls()).toBe(5);
        const mo = seq([0.5, 0, 0.5, 0.99, 0.99, 0.99]); // a mole took all four rolls
        planSpawn([], mo.rand);
        expect(mo.calls()).toBe(6);
    });

    it('keeps the order for a combo: each pop takes its own cat, clock, bomb and golden draws before the next pop', () => {
        // combo roll 0.1, pattern 0 (cluster), anchor 0, near 0 and 0.99 (holes 0, 1, 9);
        // pop 1: cat 0.9, clock 0.99, bomb 0.01 -> bomb
        // pop 2: cat 0.1 -> cat (no more draws for it)
        // pop 3: cat 0.5, clock 0.99, bomb 0.99, golden 0.99 -> mole
        const r = seq([0.1, 0, 0, 0, 0.99, 0.9, 0.99, 0.01, 0.1, 0.5, 0.99, 0.99, 0.99]);
        expect(planSpawn([], r.rand).map((p) => p.kind)).toEqual(['bomb', 'cat', 'mole']);
        expect(r.calls()).toBe(13);
    });

    it('is never a decoy: the decoy roll is for cats only, so a bomb draws nothing for it', () => {
        const r = seq([]); // any call would throw
        expect(rollDecoy('bomb', r.rand)).toBe(false);
        expect(rollDecoys([{ hole: 3, kind: 'bomb' }], r.rand)).toEqual([{ hole: 3, kind: 'bomb', decoy: false }]);
    });

    it('is spawned by a due check (stepSpawn) with the bomb roll included', () => {
        const r = seq([0.5, 0, 0.5, 0.99, 0.01]);
        expect(stepSpawn(500, 500, [], r.rand).plan).toEqual([{ hole: 0, kind: 'bomb' }]);
    });
});

describe('bomb timeline and arrow', () => {
    const bomb = pop(0, 'bomb');

    it('telegraphs for telegraphMs, is up for popLifetimeMs, and is gone at 3800 ms', () => {
        expect(popState(bomb, 799)).toBe('telegraph');
        expect(popState(bomb, 800)).toBe('up');
        expect(popState(bomb, 3799)).toBe('up');
        expect(popState(bomb, 3800)).toBe('gone');
    });

    it('cannot be hit after it times out (no hit, so no blast and nothing changes)', () => {
        const at = holeCenter(0, LANDSCAPE);
        expect(judgeStrike(at, [bomb], 3799)?.kind).toBe('bomb');
        expect(judgeStrike(at, [bomb], 3800)).toBeNull();
    });

    it('cannot be hit while it telegraphs: a tap there is a miss and starts the streak over', () => {
        const at = holeCenter(0, LANDSCAPE);
        expect(judgeStrike(at, [bomb], 0)).toBeNull();
        expect(judgeStrike(at, [bomb], 799)).toBeNull();
        expect(judgeStrike(at, [bomb], 800)?.kind).toBe('bomb');
        expect(resolveStrike(30, 6, 'miss')).toEqual({ score: 30, streak: 0, applied: 0, announce: null });
    });

    it('never shows a direction arrow, while telegraphing or up', () => {
        expect(showsArrow(bomb, 0)).toBe(false);
        expect(showsArrow(bomb, 800)).toBe(false);
        expect(showsArrow(bomb, 1000)).toBe(false);
    });

    it('keeps its own shape inside hitRadius (dark round body, fuse spark)', () => {
        expect(popExtent('bomb')).toBeLessThanOrEqual(PARAMS.hitRadius);
        expect(popExtent('bomb')).toBeGreaterThan(PARAMS.bombRadius);
    });
});

describe('hitting a bomb', () => {
    // Landscape view 1024 x 768 from the board's origin: holes 0,1,2,8,9,10 are in view; holes 3 and 16 are not.
    const view = { x: 0, y: 0, w: LANDSCAPE.viewW, h: LANDSCAPE.viewH };
    const now = 1000; // up for pops spawned at 0 (up from 800 to 3800)
    const hitBomb = pop(5, 'bomb');

    const pops = [
        hitBomb,
        pop(0, 'mole'),
        pop(1, 'golden'),
        pop(2, 'cat'),
        pop(8, 'clock'),
        pop(9, 'bomb'),
        pop(10, 'mole', now - 400), // still telegraphing
        pop(3, 'mole'), // off screen (col 3 is at x 1120)
        pop(16, 'golden'), // off screen (row 2 is at y 800)
        pop(17, 'cat'), // off screen
        pop(4, 'mole', -5000), // gone
    ];

    it('clears in-view up moles, golden moles and cats: moles and golden score without a multiplier, cats nothing', () => {
        const sweep = sweepBomb(hitBomb, pops, 100, now, view, LANDSCAPE);
        expect(sweep.cleared).toEqual([pop(0, 'mole'), pop(1, 'golden'), pop(2, 'cat')]);
        expect(sweep.gained).toBe(PARAMS.scoreMole + PARAMS.scoreGolden);
        expect(sweep.gained).toBe(60);
        expect(sweep.score).toBe(160);
    });

    it('leaves clocks, other bombs, telegraphing pops, off-screen pops and gone pops alone', () => {
        const sweep = sweepBomb(hitBomb, pops, 0, now, view, LANDSCAPE);
        const kinds = sweep.cleared.map((p) => `${p.hole}:${p.kind}`);
        expect(kinds).toEqual(['0:mole', '1:golden', '2:cat']);
        expect(sweep.cleared.map((p) => p.hole)).not.toContain(8); // clock
        expect(sweep.cleared.map((p) => p.hole)).not.toContain(9); // other bomb
        expect(sweep.cleared.map((p) => p.hole)).not.toContain(10); // telegraphing
        expect(sweep.cleared.map((p) => p.hole)).not.toContain(3); // off screen mole
        expect(sweep.cleared.map((p) => p.hole)).not.toContain(16); // off screen golden
        expect(sweep.cleared.map((p) => p.hole)).not.toContain(17); // off screen cat
        expect(sweep.cleared.map((p) => p.hole)).not.toContain(4); // gone
        expect(sweep.cleared).not.toContain(hitBomb);
    });

    it('does not multiply by the streak and leaves the streak unchanged (at 0, 4 and 12)', () => {
        for (const streak of [0, 4, 12]) {
            const after = resolveStrike(100, streak, 'bomb');
            expect(after.score).toBe(100);
            expect(after.streak).toBe(streak);
            expect(after.applied).toBe(0);
            const sweep = sweepBomb(hitBomb, pops, after.score, now, view, LANDSCAPE);
            expect(sweep.score).toBe(160); // +10 + 50, not x1/x2/x3
            expect(nextStreak(streak, 'bomb')).toBe(streak);
        }
    });

    it('clears a pop whose hole center is exactly on the view border, and not one just outside', () => {
        // hole 2 center is (800, 160); spawned at 1000 it is up at 2100
        const onEdge = sweepBomb(hitBomb, [pop(2, 'cat', 1000)], 0, 2100, { x: 0, y: 0, w: 800, h: 768 }, LANDSCAPE);
        expect(onEdge.cleared).toEqual([pop(2, 'cat', 1000)]);
        const justOut = sweepBomb(hitBomb, [pop(2, 'cat', 1000)], 0, 2100, { x: 0, y: 0, w: 799.99, h: 768 }, LANDSCAPE);
        expect(justOut.cleared).toEqual([]);
    });

    it('reaches the stage target with the blast score (clears the stage)', () => {
        expect(isTargetReached(590, 1)).toBe(false);
        const sweep = sweepBomb(hitBomb, [hitBomb, pop(0, 'mole')], 590, now, view, LANDSCAPE);
        expect(sweep.score).toBe(600);
        expect(isTargetReached(sweep.score, 1)).toBe(true);
        // even a golden mole alone can cross a target: 1450 + 50 = 1500 (stage 2)
        const s2 = sweepBomb(hitBomb, [hitBomb, pop(0, 'golden')], 1450, now, view, LANDSCAPE);
        expect(s2.score).toBe(1500);
        expect(isTargetReached(s2.score, 2)).toBe(true);
    });

    it('adds nothing but the bombs own strike leaves score and streak alone (an empty blast gains 0)', () => {
        const sweep = sweepBomb(hitBomb, [hitBomb, pop(8, 'clock')], 70, now, view, LANDSCAPE);
        expect(sweep).toEqual({ gained: 0, score: 70, cleared: [] });
        expect(resolveStrike(70, 6, 'bomb')).toEqual({ score: 70, streak: 6, applied: 0, announce: null });
    });
});

describe('bomb and the demo bot', () => {
    const sight = (pops: Pop[], now: number): DemoSight => ({
        now,
        view: { x: 500, y: 400, w: LANDSCAPE.viewW, h: LANDSCAPE.viewH },
        layout: LANDSCAPE,
        pops,
    });
    const REACTED = PARAMS.telegraphMs + PARAMS.demoReactionMs + 10;

    it('never taps a bomb, even one that is up in the middle of the view for long enough', () => {
        const bomb = pop(19, 'bomb');
        const out = newDemoMove();
        decideDemo(sight([bomb], REACTED), out);
        expect(out.strike).toBe(false);
        const moleOut = newDemoMove();
        decideDemo(sight([pop(19, 'mole')], REACTED), moleOut);
        expect(moleOut.strike).toBe(true);
    });

    it('does not walk towards a bomb (it is not a target)', () => {
        const far = pop(0, 'bomb');
        const bombOnly = newDemoMove();
        decideDemo(sight([far], 0), bombOnly);
        const none = newDemoMove();
        decideDemo(sight([], 0), none);
        expect([bombOnly.moveX, bombOnly.moveY]).toEqual([none.moveX, none.moveY]);
    });
});
