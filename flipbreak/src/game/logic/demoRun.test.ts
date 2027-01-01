import { describe, expect, it } from 'vitest';
import { TitleDemoRunner } from 'title-demo';
import { DEMO_FADE_SECONDS, DEMO_RUN_SECONDS } from '../params';
import { DEMO_RUN_GAME, DEMO_RUN_OPTIONS } from './demoRun';

describe('the demo run clock (TitleDemoRunner)', () => {
    it('uses a 40 s run whose curtain takes 0.5 s each way', () => {
        expect(DEMO_RUN_SECONDS).toBe(40);
        expect(DEMO_FADE_SECONDS).toBe(0.5);
        expect(DEMO_RUN_OPTIONS.rounds).toBe(1);
        expect(DEMO_RUN_OPTIONS.timing.stepMs).toBe(0);
        expect(DEMO_RUN_OPTIONS.timing.waitMs).toBe(20000);
        expect(DEMO_RUN_OPTIONS.timing.fadeMs).toBe(500);
    });

    it('rebuilds the run 40 s after it began, then every 41 s, with the curtain closing and opening', () => {
        const runner = new TitleDemoRunner(DEMO_RUN_GAME, DEMO_RUN_OPTIONS);
        expect(runner.director.phase).toBe('waiting');
        expect(runner.update(19999)).toBeNull();
        // 20000: the one no-op action (ignored); a wait of the same length follows.
        expect(runner.update(1)?.kind).toBe('action');
        expect(runner.update(19999)).toBeNull();
        // 40000: the curtain starts to close.
        expect(runner.update(1)?.kind).toBe('fade-out');
        expect(runner.director.phase).toBe('fading-out');
        expect(runner.update(250)).toBeNull();
        expect(runner.opacity()).toBeCloseTo(0.5, 12);
        // 40500: fully black, a new run is made (the Title restarts the Demo scene).
        expect(runner.update(250)?.kind).toBe('fade-in');
        expect(runner.opacity()).toBe(0);
        runner.update(250);
        expect(runner.opacity()).toBeCloseTo(0.5, 12);
        // 41000: the curtain is open and the next wait begins.
        expect(runner.update(250)).toBeNull();
        expect(runner.director.phase).toBe('waiting');
        expect(runner.opacity()).toBe(1);
        // 61000: the next action; 81000: the next rebuild.
        expect(runner.update(20000)?.kind).toBe('action');
        expect(runner.update(20000)?.kind).toBe('fade-out');
    });

    it('accepts only the first start request and then stops its clock', () => {
        const runner = new TitleDemoRunner(DEMO_RUN_GAME, DEMO_RUN_OPTIONS);
        runner.update(1000);
        expect(runner.requestStart()).toBe(true);
        expect(runner.requestStart()).toBe(false);
        expect(runner.leaving).toBe(true);
        expect(runner.update(1000)).toBeNull();
        expect(runner.clock).toBe(1000);
    });
});

describe('the demo files never write the best or browser storage', () => {
    // Every file the demo path runs, read as text (Vite inlines them; no Node API needed).
    const SOURCES = import.meta.glob(
        [
            './demoBot.ts',
            './demoRun.ts',
            '../scenes/DemoGame.ts',
            '../scenes/Game.ts',
            '../scenes/Title.ts',
        ],
        { query: '?raw', import: 'default', eager: true },
    ) as Record<string, string>;

    it('reads the expected files', () => {
        expect(Object.keys(SOURCES).sort()).toEqual([
            '../scenes/DemoGame.ts',
            '../scenes/Game.ts',
            '../scenes/Title.ts',
            './demoBot.ts',
            './demoRun.ts',
        ]);
    });

    it('has no best record call or browser storage in them (docs/spec/title-demo.md "ルール")', () => {
        const offenders = Object.keys(SOURCES).filter((f) =>
            /recordPlay|\.record\(|localStorage|sessionStorage|indexedDB/i.test(SOURCES[f]),
        );
        expect(offenders).toEqual([]);
    });

    it('the demo scene keeps away from Result, so the best is never recorded', () => {
        const demo = SOURCES['../scenes/DemoGame.ts'];
        expect(demo).toMatch(/onResult/);
        expect(demo).not.toMatch(/scene\.start\(\s*'Result'/);
        expect(demo).not.toMatch(/exit\.to\(/);
    });

    it('the demo scene overrides the stage-clear hook, so progress is never saved', () => {
        const demo = SOURCES['../scenes/DemoGame.ts'];
        expect(demo).toMatch(/override onStageCleared/);
        expect(demo).not.toMatch(/saveReachedStage|progressStore|\.reach\(/);
        expect(SOURCES['../scenes/Game.ts']).toMatch(/saveReachedStage\(progressStore/);
    });
});
