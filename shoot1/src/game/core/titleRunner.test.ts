import { describe, expect, it } from 'vitest';
import { TitleDemoRunner, type DemoGame, type DemoOptions } from 'title-demo';
import { DEMO_FADE, DEMO_RUN_SECONDS } from './titleLayout';

const DEMO_GAME: DemoGame<null, number, null> = {
    start: () => null,
    plan: () => [0],
    play: () => ({ moved: true, roundDone: true, detail: null })
};

const DEMO_OPTIONS: DemoOptions = {
    rounds: 1,
    timing: { stepMs: 0, waitMs: (DEMO_RUN_SECONDS * 1000) / 2, fadeMs: DEMO_FADE * 1000 }
};

describe('Title demo run clock', () => {
    it('fades out at 30 s and rebuilds at 30.5 s, then repeats every 31 s', () => {
        const runner = new TitleDemoRunner(DEMO_GAME, DEMO_OPTIONS);
        const advanceTo = (ms: number): void => {
            runner.update(ms - runner.clock);
        };

        expect(runner.clock).toBe(0);
        expect(runner.director.phase).toBe('waiting');
        expect(runner.director.rounds).toBe(0);

        advanceTo(14999);
        expect(runner.director.phase).toBe('waiting');

        // 15000: the single action finishes the round (ignored by the Title).
        expect(runner.update(1)).toEqual({ kind: 'action', detail: null });
        expect(runner.director.phase).toBe('waiting');
        expect(runner.director.rounds).toBe(1);

        advanceTo(29999);
        expect(runner.director.phase).toBe('waiting');
        expect(runner.update(1)).toEqual({ kind: 'fade-out' });
        expect(runner.director.phase).toBe('fading-out');
        expect(runner.opacity()).toBe(1);

        advanceTo(30250);
        expect(runner.opacity()).toBeCloseTo(0.5, 9);
        expect(runner.director.phase).toBe('fading-out');

        advanceTo(30499);
        expect(runner.director.phase).toBe('fading-out');
        expect(runner.update(1)).toEqual({ kind: 'fade-in' });
        expect(runner.director.phase).toBe('fading-in');
        expect(runner.director.rounds).toBe(0);
        expect(runner.opacity()).toBe(0);

        advanceTo(31000);
        expect(runner.director.phase).toBe('waiting');
        expect(runner.opacity()).toBe(1);

        advanceTo(46000);
        expect(runner.director.phase).toBe('waiting');
        expect(runner.director.rounds).toBe(1);

        advanceTo(61000);
        expect(runner.director.phase).toBe('fading-out');
        advanceTo(61500);
        expect(runner.director.phase).toBe('fading-in');
        expect(runner.director.rounds).toBe(0);
    });

    it('starts only once and freezes the clock after the start is accepted', () => {
        const runner = new TitleDemoRunner(DEMO_GAME, DEMO_OPTIONS);
        runner.update(1234);
        expect(runner.requestStart()).toBe(true);
        expect(runner.leaving).toBe(true);
        expect(runner.requestStart()).toBe(false);
        expect(runner.update(5000)).toBeNull();
        expect(runner.clock).toBe(1234);
    });
});
