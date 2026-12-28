import { describe, expect, it } from 'vitest';
import { DEMO_RUN_SECONDS, DEMO_STRIKES, DEMO_VARIANTS, LANE_BALL_X, W } from '../params';
import { decideDemoInput, demoRunParams, newDemoBotState, takeDemoStep, DEMO_STEP_SECONDS, type DemoBotSight } from './demoBot';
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
    const STEP = 0.001;

    /** A bot with its own state, stepped in 1 ms frames; returns the input of the last frame. */
    function makeBot(run = 0) {
        const state = newDemoBotState(run);
        const out = newInput();
        const step = (sight: DemoBotSight, ms = 1): FrameInput => {
            for (let i = 0; i < ms; i++) decideDemoInput(sight, aim, state, STEP, out);
            return { ...out };
        };
        return { state, step };
    }

    const low = makeSight({ ball: { x: 100, y: 600 } });
    const high = makeSight({ ball: { x: 100, y: 100 } });
    const none = { left: false, right: false, charge: false };

    it('does nothing outside the playing phase and drops a press in progress', () => {
        for (const phase of ['stageClear', 'ending'] as const) {
            const bot = makeBot();
            bot.step(low, 100);
            expect(bot.state.left.step).toBe('hold');
            expect(bot.step(makeSight({ phase, ready: true, charge: 0 }))).toEqual(none);
            expect(bot.state.left.step).toBe('idle');
        }
    });

    it('holds the plunger while the ball is ready and the charge is below the aim, then releases at the aim', () => {
        const bot = makeBot();
        const at = (charge: number) => bot.step(makeSight({ ready: true, charge }));
        expect(at(0)).toEqual({ left: false, right: false, charge: true });
        expect(at(0.8999).charge).toBe(true);
        expect(at(0.9)).toEqual(none);
        expect(at(1)).toEqual(none);
    });

    it('starts a strike at the strike height shifted by dy, on the side of the ball', () => {
        const bot = makeBot();
        bot.step(makeSight({ ball: { x: 100, y: 532.99 } }));
        expect(bot.state.strikes).toBe(0);
        bot.step(makeSight({ ball: { x: W / 2 - 0.01, y: 533 } }));
        expect(bot.state.strikes).toBe(1);
        expect(bot.state.left.step).toBe('delay');
        expect(bot.state.right.step).toBe('idle');
        const right = makeBot();
        right.step(makeSight({ ball: { x: W / 2, y: 533 } }));
        expect(right.state.right.step).toBe('delay');
        expect(right.state.left.step).toBe('idle');
    });

    it('presses only after the reaction delay', () => {
        const bot = makeBot(); // delay 0.08 s
        expect(bot.step(low, 79).left).toBe(false);
        expect(bot.step(low, 3).left).toBe(true);
    });

    it('keeps the flipper up for the hold time even after the ball has left, then lets go', () => {
        const bot = makeBot(); // hold 0.43 s
        bot.step(low, 82);
        expect(bot.step(high, 420).left).toBe(true);
        expect(bot.step(high, 15).left).toBe(false);
    });

    it('lets go after the hold even with the ball still low, and rests before the next strike', () => {
        const bot = makeBot();
        bot.step(low, 82);
        bot.step(low, 435);
        expect(bot.state.left.step).toBe('rest');
        expect(bot.step(low, 140).left).toBe(false);
        expect(bot.state.strikes).toBe(1);
        expect(bot.step(low, 100).left).toBe(true); // past the rest and strike 1's 0.05 s delay
        expect(bot.state.strikes).toBe(2);
    });

    it('looks at the lowest ball, taking the first one on a tie', () => {
        const lowest = makeBot();
        lowest.step(makeSight({ ball: { x: 100, y: 300 }, extras: [{ x: 250, y: 540 }] }));
        expect(lowest.state.right.step).toBe('delay');
        expect(lowest.state.left.step).toBe('idle');
        const tie = makeBot();
        tie.step(makeSight({ ball: { x: 100, y: 540 }, extras: [{ x: 250, y: 540 }] }));
        expect(tie.state.left.step).toBe('delay');
        expect(tie.state.right.step).toBe('idle');
    });

    it('starts the strike list at the run number modulo the run variants', () => {
        expect(newDemoBotState(2).strikes).toBe(2);
        expect(newDemoBotState(6).strikes).toBe(2);
        expect(newDemoBotState(-1).strikes).toBe(DEMO_VARIANTS.length - 1);
    });

    it('presses in the very frame it decides when the strike has no delay', () => {
        const bot = makeBot(3); // dy 6, delay 0
        expect(bot.step(low).left).toBe(true);
        expect(bot.state.left.step).toBe('hold');
    });

    it('returns to idle while the ball is ready, keeping the strike count', () => {
        const bot = makeBot();
        bot.step(low, 100);
        bot.step(makeSight({ ready: true }));
        expect(bot.state.left.step).toBe('idle');
        expect(bot.state.strikes).toBe(1);
    });

    it('uses the next strike height for the next strike', () => {
        const bot = makeBot(1); // dy -14
        bot.step(makeSight({ ball: { x: 100, y: 515.99 } }));
        expect(bot.state.left.step).toBe('idle');
        bot.step(makeSight({ ball: { x: 100, y: 516 } }));
        expect(bot.state.left.step).toBe('delay');
    });

    it('can strike with one flipper while the other is up', () => {
        const bot = makeBot();
        bot.step(low, 100);
        bot.step(makeSight({ ball: { x: 250, y: 600 } }), 100);
        expect(bot.state.left.step).toBe('hold');
        expect(bot.state.right.step).toBe('hold');
    });

    it('ignores a ball that is still in the launch lane', () => {
        const bot = makeBot();
        bot.step(makeSight({ ball: { x: LANE_BALL_X, y: 600 } }), 100);
        expect(bot.state.strikes).toBe(0);
        bot.step(makeSight({ ball: { x: LANE_BALL_X, y: 600 }, extras: [{ x: 100, y: 590 }] }));
        expect(bot.state.left.step).toBe('delay');
    });

    it('is deterministic and leaves the sight alone', () => {
        const sight = makeSight({ ball: { x: 250, y: 560 }, extras: [{ x: 40, y: 560 }] });
        const before = JSON.stringify(sight);
        const a = makeBot();
        const b = makeBot();
        expect(a.step(sight, 100)).toEqual(b.step(sight, 100));
        expect(a.state).toEqual(b.state);
        expect(JSON.stringify(sight)).toBe(before);
    });
});

describe('takeDemoStep', () => {
    /** Steps taken over `frames` frames of `delta` seconds. */
    function count(delta: number, frames: number): number {
        let acc = 0;
        let steps = 0;
        for (let i = 0; i < frames; i++) {
            const next = takeDemoStep(acc, delta);
            acc = next.acc;
            if (next.step) steps++;
            expect(acc).toBeLessThanOrEqual(DEMO_STEP_SECONDS);
        }
        return steps;
    }

    it('steps every frame at 60 Hz and every other frame at 120 Hz', () => {
        expect(count(1 / 60, 600)).toBe(600);
        expect(count(1 / 120, 600)).toBe(300);
    });

    it('takes one step a frame on a slow display, without piling up time', () => {
        expect(count(1 / 30, 100)).toBe(100);
    });
});

describe('DEMO_STRIKES', () => {
    it('varies the timing from one strike to the next, within a human range', () => {
        expect(DEMO_STRIKES).toHaveLength(5);
        DEMO_STRIKES.forEach((s, i) => {
            const next = DEMO_STRIKES[(i + 1) % DEMO_STRIKES.length];
            expect(s.delay).toBeGreaterThanOrEqual(0);
            expect(s.delay).toBeLessThanOrEqual(0.1);
            expect(s.hold).toBeGreaterThanOrEqual(0.3);
            expect(s.hold).toBeLessThanOrEqual(0.5);
            expect([next.dy, next.delay]).not.toEqual([s.dy, s.delay]);
        });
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
        const state = newDemoBotState(run);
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
            decideDemoInput(s, params, state, DT / 1000, input);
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
