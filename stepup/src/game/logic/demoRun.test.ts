import { describe, expect, it } from 'vitest';
import { TitleDemoRunner } from 'title-demo';
import { DEMO_BUILD_Y_RATIO, DEMO_FADE_SECONDS, DEMO_RUN_SECONDS, FIXED_DT, SCREEN_WIDTH } from '../params';
import { advanceDemoRun, createDemoRun, DEMO_RUN_GAME, DEMO_RUN_OPTIONS, type DemoRun } from './demoRun';
import { simMeters } from './sim';

/** mulberry32: a small seeded random source. */
function seeded(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

interface RunStats {
    maxMeters: number;
    builds: number;
    minX: number;
    maxX: number;
    restarts: number;
    frames: number;
    /** Frames with the feet between 45% and 85% of the screen height. */
    bandFrames: number;
    /** Smallest feet position seen, as a ratio of the screen height (0 = top). */
    highest: number;
}

function runDemo(seed: number, seconds: number, height: number): RunStats {
    let run: DemoRun = createDemoRun(height);
    const rng = seeded(seed);
    const stats: RunStats = {
        maxMeters: 0,
        builds: 0,
        minX: run.sim.player.x,
        maxX: run.sim.player.x,
        restarts: 0,
        frames: 0,
        bandFrames: 0,
        highest: 1,
    };
    for (let i = 0; i < Math.round(seconds * 60); i++) {
        const prevSim = run.sim;
        const before = new Set(run.sim.platforms.filter((p) => p.kind === 'built'));
        run = advanceDemoRun(run, 1 / 60, rng);
        if (run.sim !== prevSim) {
            stats.restarts++;
            continue;
        }
        const feet = (run.sim.player.y - run.sim.viewTop) / height;
        stats.frames++;
        if (feet >= 0.45 && feet <= 0.85) stats.bandFrames++;
        stats.highest = Math.min(stats.highest, feet);
        for (const p of run.sim.platforms) {
            if (p.kind === 'built' && !before.has(p)) stats.builds++;
        }
        stats.maxMeters = Math.max(stats.maxMeters, simMeters(run.sim));
        stats.minX = Math.min(stats.minX, run.sim.player.x);
        stats.maxX = Math.max(stats.maxX, run.sim.player.x);
    }
    return stats;
}

describe('the demo run clock (TitleDemoRunner)', () => {
    it('uses a 40 s run whose curtain takes 0.5 s each way', () => {
        expect(DEMO_RUN_SECONDS).toBe(40);
        expect(DEMO_FADE_SECONDS).toBe(0.5);
        expect(DEMO_RUN_OPTIONS).toEqual({ rounds: 1, timing: { stepMs: 0, waitMs: 20000, fadeMs: 500 } });
        expect(DEMO_RUN_GAME.start()).toBeNull();
        expect(DEMO_RUN_GAME.plan(null)).toEqual([0]);
        expect(DEMO_RUN_GAME.play(null, 0)).toMatchObject({ moved: true, roundDone: true });
    });

    it('rebuilds the run 40 s after it began, then every 41 s, with the curtain closing and opening', () => {
        const runner = new TitleDemoRunner(DEMO_RUN_GAME, DEMO_RUN_OPTIONS);
        expect(runner.director.phase).toBe('waiting');
        expect(runner.update(19999)).toBeNull();
        expect(runner.update(1)?.kind).toBe('action');
        expect(runner.update(19999)).toBeNull();
        expect(runner.update(1)?.kind).toBe('fade-out');
        expect(runner.director.phase).toBe('fading-out');
        expect(runner.update(250)).toBeNull();
        expect(runner.opacity()).toBeCloseTo(0.5, 12);
        expect(runner.update(250)?.kind).toBe('fade-in');
        expect(runner.opacity()).toBe(0);
        runner.update(250);
        expect(runner.opacity()).toBeCloseTo(0.5, 12);
        expect(runner.update(250)).toBeNull();
        expect(runner.director.phase).toBe('waiting');
        expect(runner.opacity()).toBe(1);
        expect(runner.update(20000)?.kind).toBe('action');
        expect(runner.update(20000)?.kind).toBe('fade-out');
    });

    it('accepts START once, then stops its clock (the Title then leaves for Game)', () => {
        const runner = new TitleDemoRunner(DEMO_RUN_GAME, DEMO_RUN_OPTIONS);
        runner.update(1000);
        expect(runner.requestStart()).toBe(true);
        expect(runner.requestStart()).toBe(false);
        expect(runner.leaving).toBe(true);
        expect(runner.update(1000)).toBeNull();
        expect(runner.clock).toBe(1000);
    });
});

describe('advanceDemoRun: the bot plays stage 1', () => {
    it('creates a fresh stage-1 run at height 0', () => {
        const run = createDemoRun(779);
        expect(run.elapsed).toBe(0);
        expect(run.sim.height).toBe(779);
        expect(run.sim.stage.number).toBe(1);
        expect(run.sim.viewTop).toBe(0);
        expect(simMeters(run.sim)).toBe(0);
        expect(run.sim.platforms.map((p) => p.kind)).toEqual(['ground', 'goal']);
    });

    it('seed 1 stays in the middle-to-lower screen for 40 s, building platforms and moving across it', () => {
        const stats = runDemo(1, 40, 528);
        expect(stats.restarts).toBe(0);
        expect(stats.maxMeters).toBeGreaterThanOrEqual(120);
        expect(stats.maxMeters).toBeCloseTo(142.3, 1);
        expect(stats.builds).toBeGreaterThanOrEqual(40);
        expect(stats.maxX - stats.minX).toBeGreaterThanOrEqual(SCREEN_WIDTH * 0.4);
        expect(stats.bandFrames / stats.frames).toBeGreaterThanOrEqual(0.9);
    });

    it('presses once per fixed step on frames shorter than FIXED_DT (one platform, not duplicates)', () => {
        let run = createDemoRun(528);
        // In the air, past the jump lock and on the build line: the bot's condition for a platform holds.
        run.sim.player.onGround = false;
        run.sim.player.vy = 0;
        run.sim.player.lock = 0;
        run.sim.player.y = run.sim.viewTop + 528 * DEMO_BUILD_Y_RATIO;
        const rng = seeded(1);
        const half = FIXED_DT / 2;
        run = advanceDemoRun(run, half, rng);
        expect(run.sim.stepAcc).toBeGreaterThan(0); // no step this frame; the condition still holds
        run = advanceDemoRun(run, half, rng);
        expect(run.sim.platforms.filter((p) => p.kind === 'built')).toHaveLength(1);
    });

    it('quality: 40 s runs mostly survive, stay low on the screen, and keep building and moving', () => {
        for (const height of [528, 779]) {
            let alive = 0;
            let frames = 0;
            let bandFrames = 0;
            for (let seed = 1; seed <= 60; seed++) {
                const stats = runDemo(seed, 40, height);
                frames += stats.frames;
                bandFrames += stats.bandFrames;
                expect(stats.highest).toBeGreaterThanOrEqual(0.25);
                if (stats.restarts > 0) continue;
                alive++;
                expect(stats.maxMeters).toBeGreaterThanOrEqual(120);
                expect(stats.builds).toBeGreaterThanOrEqual(40);
                expect(stats.maxX - stats.minX).toBeGreaterThanOrEqual(SCREEN_WIDTH / 3);
            }
            expect(alive / 60).toBeGreaterThanOrEqual(0.9);
            expect(bandFrames / frames).toBeGreaterThanOrEqual(0.9);
        }
    });

    it.each(['hit', 'left-behind', 'clear'] as const)('starts the run over from the beginning after it ends (%s)', (outcome) => {
        let run = createDemoRun(528);
        const rng = seeded(1);
        for (let i = 0; i < 600; i++) run = advanceDemoRun(run, 1 / 60, rng);
        expect(simMeters(run.sim)).toBeGreaterThan(0);
        run.sim.outcome = outcome;
        const restarted = advanceDemoRun(run, 1 / 60, () => 1);
        expect(restarted).not.toBe(run);
        expect(restarted.sim.outcome).toBeNull();
        expect(restarted.sim.platforms.map((p) => p.kind)).toEqual(['ground', 'goal']);
        expect(restarted.sim.player.x).toBe(180);
        expect(restarted.elapsed).toBeCloseTo(1 / 60, 12);
        expect(simMeters(restarted.sim)).toBeLessThan(2); // only the first jump's height
        expect(run.sim.outcome).toBe(outcome); // the ended run itself was left alone
    });
});

describe('the demo files never write the best record or browser storage', () => {
    const SOURCES = import.meta.glob(
        ['./demoBot.ts', './demoRun.ts', '../scenes/Demo.ts', '../scenes/Game.ts', '../scenes/Title.ts'],
        { query: '?raw', import: 'default', eager: true },
    ) as Record<string, string>;

    it('reads the expected files', () => {
        expect(Object.keys(SOURCES).sort()).toEqual(
            ['../scenes/Demo.ts', '../scenes/Game.ts', '../scenes/Title.ts', './demoBot.ts', './demoRun.ts'].sort(),
        );
    });

    it('has no best record call or browser storage in them (docs/spec/title-demo.md "ルール")', () => {
        const offenders = Object.keys(SOURCES).filter((f) =>
            /recordRun|\.record\(|localStorage|sessionStorage|indexedDB/.test(SOURCES[f]),
        );
        expect(offenders).toEqual([]);
    });

    it('the demo scene keeps away from Result and the best store', () => {
        const demo = SOURCES['../scenes/Demo.ts'];
        expect(demo).not.toMatch(/scene\.start\(\s*'Result'|exit\.to\(/);
        expect(demo).not.toMatch(/bestStore|record/);
    });

    it('START leaves for the normal Game at stage 1 and stops the demo', () => {
        const title = SOURCES['../scenes/Title.ts'];
        expect(title).toMatch(/this\.exit\.to\('Game', \{ stage: TITLE_START_STAGE \}\)/);
        expect(title).toMatch(/this\.scene\.stop\('Demo'\)/);
    });
});
