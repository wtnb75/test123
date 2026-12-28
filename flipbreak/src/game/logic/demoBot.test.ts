import { describe, expect, it } from 'vitest';
import { DEMO_VARIANTS, DEMO_RUN_SECONDS, W } from '../params';
import { decideDemoInput, demoRunParams, type DemoBotSight } from './demoBot';
import { GameSession, type FrameInput, type Phase } from './session';

const DT = 1000 / 60;

interface SightPart {
    phase?: Phase;
    ready?: boolean;
    charge?: number;
    ball?: { x: number; y: number };
    extras?: { x: number; y: number }[];
}

/** A hand-made bot sight (a GameSession has the same shape). */
function makeSight(part: SightPart = {}): DemoBotSight {
    return {
        phase: part.phase ?? 'playing',
        ready: part.ready ?? false,
        charge: part.charge ?? 0,
        world: {
            ball: part.ball ?? { x: 100, y: 100 },
            extras: part.extras ?? [],
        },
    };
}

const newInput = (): FrameInput => ({ left: false, right: false, charge: false });

describe('demoRunParams', () => {
    it('gives the four aims of DEMO_VARIANTS in order and cycles every four runs', () => {
        for (let run = 0; run < 8; run++) {
            expect(demoRunParams(run)).toEqual(DEMO_VARIANTS[run % 4]);
        }
        expect(DEMO_VARIANTS).toHaveLength(4);
    });

    it('changes both the charge and the strike height from one run to the next', () => {
        for (let run = 0; run < 8; run++) {
            const a = demoRunParams(run);
            const b = demoRunParams(run + 1);
            expect(b.charge).not.toBe(a.charge);
            expect(b.strikeHeight).not.toBe(a.strikeHeight);
        }
    });

    it('keeps the aims in their ranges and wraps negative runs (defensive)', () => {
        for (const v of DEMO_VARIANTS) {
            expect(v.charge).toBeGreaterThanOrEqual(0.85);
            expect(v.charge).toBeLessThanOrEqual(1);
            expect(v.strikeHeight).toBeGreaterThanOrEqual(515);
            expect(v.strikeHeight).toBeLessThanOrEqual(550);
        }
        expect(demoRunParams(-1)).toEqual(DEMO_VARIANTS[DEMO_VARIANTS.length - 1]);
        expect(demoRunParams(-4)).toEqual(DEMO_VARIANTS[0]);
    });
});

describe('decideDemoInput', () => {
    const aim = { charge: 0.9, strikeHeight: 530 };

    it('does nothing outside the playing phase, even with the ball in the lane and low on the table', () => {
        for (const phase of ['stageClear', 'ending'] as const) {
            const out: FrameInput = { left: true, right: true, charge: true };
            decideDemoInput(makeSight({ phase, ready: true, charge: 0 }), aim, out);
            expect(out).toEqual({ left: false, right: false, charge: false });
            decideDemoInput(makeSight({ phase, ready: false, ball: { x: 50, y: 600 } }), aim, out);
            expect(out).toEqual({ left: false, right: false, charge: false });
        }
    });

    it('holds the plunger while the ball is ready and the charge is below the aim, then releases at the aim', () => {
        const out = newInput();
        decideDemoInput(makeSight({ ready: true, charge: 0 }), aim, out);
        expect(out).toEqual({ left: false, right: false, charge: true });
        decideDemoInput(makeSight({ ready: true, charge: 0.8999 }), aim, out);
        expect(out.charge).toBe(true);
        // At the aim (and above) the bot lets go: the session launches on that frame.
        decideDemoInput(makeSight({ ready: true, charge: 0.9 }), aim, out);
        expect(out).toEqual({ left: false, right: false, charge: false });
        decideDemoInput(makeSight({ ready: true, charge: 1 }), aim, out);
        expect(out).toEqual({ left: false, right: false, charge: false });
    });

    it('presses the flipper on the ball side once the ball reaches the strike height', () => {
        const out = newInput();
        decideDemoInput(makeSight({ ball: { x: 100, y: 529.99 } }), aim, out);
        expect(out).toEqual({ left: false, right: false, charge: false });
        decideDemoInput(makeSight({ ball: { x: 100, y: 530 } }), aim, out);
        expect(out).toEqual({ left: true, right: false, charge: false });
        decideDemoInput(makeSight({ ball: { x: 250, y: 600 } }), aim, out);
        expect(out).toEqual({ left: false, right: true, charge: false });
    });

    it('splits the halves at W / 2, the right half taking the middle', () => {
        const out = newInput();
        decideDemoInput(makeSight({ ball: { x: W / 2 - 0.01, y: 530 } }), aim, out);
        expect(out.left).toBe(true);
        decideDemoInput(makeSight({ ball: { x: W / 2, y: 530 } }), aim, out);
        expect(out.right).toBe(true);
        expect(out.left).toBe(false);
    });

    it('looks at the lowest ball, taking the first one on a tie', () => {
        const out = newInput();
        decideDemoInput(makeSight({ ball: { x: 100, y: 300 }, extras: [{ x: 250, y: 540 }] }), aim, out);
        expect(out).toEqual({ left: false, right: true, charge: false });
        decideDemoInput(makeSight({ ball: { x: 100, y: 540 }, extras: [{ x: 250, y: 540 }] }), aim, out);
        expect(out).toEqual({ left: true, right: false, charge: false });
        decideDemoInput(makeSight({ ball: { x: 100, y: 540 }, extras: [{ x: 250, y: 300 }] }), aim, out);
        expect(out).toEqual({ left: true, right: false, charge: false });
    });

    it('is deterministic and leaves the sight alone', () => {
        const sight = makeSight({ ball: { x: 250, y: 560 }, extras: [{ x: 40, y: 560 }] });
        const before = JSON.stringify(sight);
        const a = newInput();
        const b = newInput();
        decideDemoInput(sight, aim, a);
        decideDemoInput(sight, aim, b);
        expect(a).toEqual(b);
        expect(JSON.stringify(sight)).toBe(before);
    });
});

describe('the bot playing a demo run on stage 1', () => {
    interface RunResult {
        launches: number;
        leftFrames: number;
        rightFrames: number;
        minStage1Blocks: number;
        clearedStage1: boolean;
        lostBalls: number;
    }

    /** One run of DEMO_RUN_SECONDS at 60 fps, the same GameSession rules as the Demo scene, input from the bot. */
    function playRun(run: number): RunResult {
        const s = new GameSession();
        const params = demoRunParams(run);
        const input = newInput();
        const frames = Math.round((DEMO_RUN_SECONDS * 1000) / DT);
        const result: RunResult = {
            launches: 0,
            leftFrames: 0,
            rightFrames: 0,
            minStage1Blocks: s.world.blocks.length,
            clearedStage1: false,
            lostBalls: 0,
        };
        for (let f = 0; f < frames; f++) {
            decideDemoInput(s, params, input);
            if (input.left) result.leftFrames++;
            if (input.right) result.rightFrames++;
            const ev = s.frame(input, DT);
            if (ev.launched) result.launches++;
            result.lostBalls += ev.ballsLost;
            if (s.stage === 1) {
                const alive = s.world.blocks.filter((b) => b.alive).length;
                result.minStage1Blocks = Math.min(result.minStage1Blocks, alive);
                if (alive === 0) result.clearedStage1 = true;
            }
        }
        return result;
    }

    it.each([0, 1, 2, 3])('run %i launches, flips on both sides and clears the stage 1 blocks', (run) => {
        const r = playRun(run);
        expect(r.launches).toBeGreaterThan(0);
        expect(r.leftFrames).toBeGreaterThan(0);
        expect(r.rightFrames).toBeGreaterThan(0);
        expect(r.minStage1Blocks).toBe(0);
        expect(r.clearedStage1).toBe(true);
        expect(r.lostBalls).toBe(0);
    });

    it('the run length holds every run (guards against an empty simulation)', () => {
        const r = playRun(0);
        expect(DEMO_RUN_SECONDS).toBe(40);
        expect(r.launches + r.leftFrames + r.rightFrames).toBeGreaterThan(0);
    });
});
