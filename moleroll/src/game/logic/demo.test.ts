import { describe, expect, it, vi } from 'vitest';
import { TitleDemoRunner, type DemoEvent } from 'title-demo';
import {
    DEMO_ALPHA,
    DEMO_CYCLE_SEC,
    DEMO_FADE_MS,
    DEMO_SPIN_RAD_PER_SEC,
    DEMO_TILT_X,
    DEMO_TURN_Y,
    DEMO_WAIT_MS,
    HIT_RING_END_RADIUS_PX,
    HIT_RING_SEC,
    HIT_RING_START_RADIUS_PX,
    HIT_RING_STROKE_PX,
    LIFE_SEC,
    POP_IN_SEC,
} from '../params';
import { demoAt, TITLE_DEMO_GAME, TITLE_DEMO_OPTIONS } from './demo';
import { popScreen } from './hit';
import { initialRotation, isFacing, mul, rotX, rotY, type Mat3 } from './math';
import { popHeight } from './pop';
import { headRadius } from './popShape';
import { createRun } from './run';
import { buildCube } from './shape';

const O = { x: 270, y: 480 };
const CYCLE_MS = DEMO_CYCLE_SEC * 1000;
const CUBE = buildCube();

/** The show table of docs/spec/title-demo.md "デモの手順" (hit null = retracts by itself). */
const SHOW = [
    { start: 0.3, hit: 1.1, hole: 40 },
    { start: 2.0, hit: 3.3, hole: 13 },
    { start: 3.8, hit: 5.1, hole: 49 },
    { start: 5.6, hit: 6.9, hole: 4 },
    { start: 7.5, hit: null, hole: 3 },
    { start: 10.0, hit: 10.8, hole: 40 },
    { start: 11.1, hit: 11.7, hole: 43 },
] as const;

function expectMatClose(actual: Mat3, expected: Mat3): void {
    actual.forEach((v, i) => expect(v).toBeCloseTo(expected[i], 9));
}

describe('demoAt: the fixed show', () => {
    it('has no pops and no rings at 0 s, and the rotation of the Game initial pose', () => {
        const f = demoAt(0, O);
        expect(f.pops).toEqual([]);
        expect(f.rings).toEqual([]);
        expectMatClose(f.rot, initialRotation());
    });

    it('turns one full turn per cycle, the halfway pose at 6 s, and repeats every cycle', () => {
        expectMatClose(demoAt(6000, O).rot, mul(rotX(DEMO_TILT_X), rotY(DEMO_TURN_Y + Math.PI)));
        for (const t of [0, 500, 1234, 4567, 7800, 11999]) {
            const base = demoAt(t, O);
            expectMatClose(demoAt(t + CYCLE_MS, O).rot, base.rot);
            expectMatClose(demoAt(t + 2 * CYCLE_MS, O).rot, base.rot);
            expectMatClose(demoAt(t + 3 * CYCLE_MS, O).rot, base.rot);
            expect(demoAt(t + CYCLE_MS, O)).toEqual(base);
        }
        expect(demoAt(-1000, O)).toEqual(demoAt(11000, O));
        expect(demoAt(-CYCLE_MS, O)).toEqual(demoAt(0, O));
    });

    it('brings the first mole out at 0.3 s and goes through popHeight and headRadius', () => {
        expect(demoAt(299, O).pops).toEqual([]);
        const born = demoAt(300, O);
        expect(born.pops).toHaveLength(1);
        expect(born.pops[0].hole.id).toBe(40);
        expect(born.pops[0].kind).toBe('mole');
        expect(born.pops[0].decoy).toBe(false);
        expect(born.pops[0].age).toBeCloseTo(0, 9);
        expect(popHeight(born.pops[0].age)).toBe(0);

        const quarter = demoAt(345, O);
        expect(quarter.pops[0].age).toBeCloseTo(0.045, 9);
        expect(popHeight(quarter.pops[0].age)).toBeCloseTo(0.075, 9);
        expect(headRadius(quarter.pops[0].age)).toBeCloseTo(0.085, 9);

        const half = demoAt(390, O);
        expect(half.pops[0].age).toBeCloseTo(0.09, 9);
        expect(popHeight(half.pops[0].age)).toBeCloseTo(0.15, 9);
        expect(headRadius(half.pops[0].age)).toBeCloseTo(0.17, 9);

        const full = demoAt(480, O);
        expect(full.pops[0].age).toBeCloseTo(0.18, 9);
        expect(popHeight(full.pops[0].age)).toBeCloseTo(0.3, 9);
        expect(headRadius(full.pops[0].age)).toBeCloseTo(0.17, 9);
    });

    it('removes a mole at its hit time and puts a hit ring at the hit-time pop position', () => {
        const before = demoAt(1099, O);
        expect(before.pops.find((p) => p.hole.id === 40)?.age).toBeCloseTo(0.799, 9);
        expect(before.rings).toEqual([]);

        const hit = demoAt(1100, O);
        expect(hit.pops.some((p) => p.hole.id === 40)).toBe(false);
        expect(hit.rings).toHaveLength(1);
        expect(hit.rings[0].progress).toBe(0);
        const hitRot = mul(rotX(DEMO_TILT_X), rotY(DEMO_TURN_Y + DEMO_SPIN_RAD_PER_SEC * 1.1));
        const at = popScreen({ hole: CUBE.holes[40], kind: 'mole', decoy: false, age: POP_IN_SEC }, hitRot, O);
        expect(hit.rings[0].x).toBeCloseTo(at.x, 6);
        expect(hit.rings[0].y).toBeCloseTo(at.y, 6);

        const middle = demoAt(1225, O);
        expect(middle.rings).toHaveLength(1);
        expect(middle.rings[0].progress).toBeCloseTo(0.5, 9);
        expect(middle.rings[0].x).toBeCloseTo(at.x, 6);
        expect(middle.rings[0].y).toBeCloseTo(at.y, 6);

        expect(demoAt(1349, O).rings).toHaveLength(1);
        expect(demoAt(1350, O).rings).toEqual([]);
    });

    it('takes the ring away after HIT_RING_SEC and keeps the ring on screen while it grows', () => {
        // Harness self-check: the radius grows from start to end over the ring's life.
        expect(HIT_RING_END_RADIUS_PX).toBeGreaterThan(HIT_RING_START_RADIUS_PX);
        expect(HIT_RING_STROKE_PX).toBeGreaterThan(0);
        expect(HIT_RING_SEC).toBe(0.25);
        expect(demoAt(1100 + HIT_RING_SEC * 1000, O).rings).toEqual([]);
    });

    it('lets the mole without a hit retract by itself after LIFE_SEC, with no ring', () => {
        expect(demoAt(7499, O).pops.some((p) => p.hole.id === 3)).toBe(false);
        const born = demoAt(7500, O);
        const pop = born.pops.find((p) => p.hole.id === 3);
        expect(pop).toBeDefined();
        expect(pop?.age).toBeCloseTo(0, 9);
        expect(pop?.kind).toBe('mole');
        expect(born.rings).toEqual([]);

        const almost = demoAt(7500 + (LIFE_SEC - 0.09) * 1000, O);
        const shrinking = almost.pops.find((p) => p.hole.id === 3);
        expect(shrinking).toBeDefined();
        expect(popHeight(shrinking?.age ?? 0)).toBeCloseTo(0.15, 6);

        expect(demoAt(7500 + LIFE_SEC * 1000, O).pops.some((p) => p.hole.id === 3)).toBe(false);
        expect(demoAt(7500 + LIFE_SEC * 1000, O).rings).toEqual([]);
    });

    it('follows the whole show table at its boundaries, and keeps every mole on a visible face', () => {
        for (const show of SHOW) {
            const startMs = show.start * 1000;
            const endMs = (show.hit ?? show.start + LIFE_SEC) * 1000;
            if (show.hit !== null) {
                const atHit = demoAt(show.hit * 1000, O);
                expect(atHit.pops.some((p) => p.hole.id === show.hole && p.age < 1)).toBe(false);
                expect(atHit.rings).toHaveLength(1);
                const gone = demoAt(show.hit * 1000 + HIT_RING_SEC * 1000, O);
                expect(gone.rings).toEqual([]);
            }
            for (let ms = startMs; ms < endMs; ms += 10) {
                const f = demoAt(ms, O);
                const pop = f.pops.find((p) => p.hole.id === show.hole);
                expect(pop, `hole ${show.hole} at ${ms} ms`).toBeDefined();
                expect(isFacing(f.rot, pop!.hole), `hole ${show.hole} facing at ${ms} ms`).toBe(true);
                expect(pop!.age).toBeCloseTo((ms - startMs) / 1000, 9);
            }
            expect(demoAt(startMs - 1, O).pops.some((p) => p.hole.id === show.hole && p.age < 1)).toBe(false);
            expect(demoAt(endMs, O).pops.some((p) => p.hole.id === show.hole)).toBe(false);
        }
    });

    it('is deterministic and does not mutate its arguments or shared state', () => {
        const origin = { x: 300, y: 400 };
        const a = demoAt(4567, origin);
        const b = demoAt(4567, origin);
        expect(a).toEqual(b);
        expect(a).not.toBe(b);
        expect(origin).toEqual({ x: 300, y: 400 });
        a.pops.length = 0;
        a.rings.length = 0;
        expect(demoAt(4567, origin)).toEqual(b);
    });
});

describe('TitleDemoRunner with the do-nothing demo game', () => {
    function timeline(untilMs: number) {
        const runner = new TitleDemoRunner(TITLE_DEMO_GAME, TITLE_DEMO_OPTIONS);
        const events: { t: number; kind: DemoEvent<undefined>['kind'] }[] = [];
        const opacity = new Map<number, number>();
        const marks = new Set([12000, 12150, 12300, 12450, 12600]);
        for (let t = 1; t <= untilMs; t++) {
            const e = runner.update(1);
            if (e) events.push({ t, kind: e.kind });
            if (marks.has(t)) opacity.set(t, runner.opacity());
        }
        return { events, opacity, runner };
    }

    it('plays one no-op action per wait and fades at the times of docs/spec/title-demo.md', () => {
        const { events } = timeline(25000);
        expect(events).toEqual([
            { t: 6000, kind: 'action' },
            { t: 12000, kind: 'fade-out' },
            { t: 12300, kind: 'fade-in' },
            { t: 18600, kind: 'action' },
            { t: 24600, kind: 'fade-out' },
            { t: 24900, kind: 'fade-in' },
        ]);
    });

    it('fades the demo 1 -> 0.5 -> 0 -> 0.5 -> 1 across 12.0 s .. 12.6 s and stays opaque before', () => {
        const { opacity } = timeline(12600);
        expect(opacity.get(12000)).toBe(1);
        expect(opacity.get(12150)).toBeCloseTo(0.5, 6);
        expect(opacity.get(12300)).toBe(0);
        expect(opacity.get(12450)).toBeCloseTo(0.5, 6);
        expect(opacity.get(12600)).toBe(1);
    });

    it('accepts only the first start request and then stops the clock', () => {
        const runner = new TitleDemoRunner(TITLE_DEMO_GAME, TITLE_DEMO_OPTIONS);
        runner.update(1000);
        expect(runner.requestStart()).toBe(true);
        expect(runner.requestStart()).toBe(false);
        expect(runner.update(1000)).toBeNull();
        expect(runner.clock).toBe(1000);
        expect(runner.leaving).toBe(true);
    });

    it('keeps the Game start state fresh and touches no browser storage', () => {
        const touched: string[] = [];
        const blocked = new Proxy(
            {},
            {
                get(_target, prop) {
                    touched.push(String(prop));
                    throw new Error('storage must not be used');
                },
                set(_target, prop) {
                    touched.push(String(prop));
                    return false;
                },
            },
        );
        vi.stubGlobal('localStorage', blocked);
        vi.stubGlobal('sessionStorage', blocked);
        vi.stubGlobal('indexedDB', blocked);
        try {
            const runner = new TitleDemoRunner(TITLE_DEMO_GAME, TITLE_DEMO_OPTIONS);
            for (let i = 0; i < 1210; i++) {
                runner.update(100);
                demoAt(runner.clock, O);
            }
            expect(touched).toEqual([]);
            const fresh = createRun();
            expect(fresh.stage).toBe(1);
            expect(fresh.params.norma).toBe(15);
            expect(fresh.timeLeft).toBe(45);
            expect(fresh.progress).toBe(0);
            expect(fresh.pops).toEqual([]);
            expect(fresh.spawnTimer).toBe(0.3);
            expect(fresh.phase).toBe('playing');
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('parameter constraints of the demo clock and look', () => {
        expect(DEMO_CYCLE_SEC).toBe(12);
        expect(DEMO_WAIT_MS).toBe((DEMO_CYCLE_SEC * 1000) / 2);
        expect(DEMO_FADE_MS).toBe(300);
        expect(DEMO_FADE_MS).toBeLessThan(DEMO_WAIT_MS);
        expect(DEMO_SPIN_RAD_PER_SEC).toBeCloseTo((2 * Math.PI) / DEMO_CYCLE_SEC, 12);
        expect(DEMO_TILT_X).toBe(0.55);
        expect(DEMO_TURN_Y).toBe(0.7);
        expect(DEMO_ALPHA).toBe(0.4);
        expect(TITLE_DEMO_OPTIONS.rounds).toBe(1);
        expect(TITLE_DEMO_OPTIONS.timing.waitMs).toBe(DEMO_WAIT_MS);
        expect(TITLE_DEMO_OPTIONS.timing.fadeMs).toBe(DEMO_FADE_MS);
    });
});

describe('the demo drawing code', () => {
    // Every demo source file, read as text (Vite inlines them; no Node API needed).
    const SOURCES = import.meta.glob(['./demo.ts', '../scenes/TitleDemoView.ts'], {
        query: '?raw',
        import: 'default',
        eager: true,
    }) as Record<string, string>;

    it('never touches browser storage (docs/spec/title-demo.md "ルール")', () => {
        const files = Object.keys(SOURCES);
        expect(files).toContain('./demo.ts');
        expect(files).toContain('../scenes/TitleDemoView.ts');
        const offenders = files.filter((f) => /localStorage|sessionStorage|indexedDB/i.test(SOURCES[f]));
        expect(offenders).toEqual([]);
    });
});
