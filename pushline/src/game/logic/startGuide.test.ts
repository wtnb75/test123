import { describe, expect, it } from 'vitest';
import { createState, move } from './rules';
import { firstGuideStep, GuideMemory, guideAlpha, guidePulse, pageGuide, StartGuide } from './startGuide';
import { board, depsOf } from './testkit';

// Hand-worked like docs/spec/hint.md: the character pushes the next block and one line clears in 1 move.
const ROW_BOARD = ['.....', '.....', '....@', '....o', 'oooo.', '.....'];
const COL_BOARD = ['o....', 'o....', 'o....', 'o....', 'o....', '.o@..'];
const NO_BLOCKS = ['.....', '.....', '.....', '.....', '.....', '..@..'];

describe('guideAlpha', () => {
    it.each([
        [0, 0],
        [150, 0.5],
        [300, 1],
        [3000, 1],
        [5700, 1],
        [5850, 0.5],
        [6000, 0],
        [6500, 0],
        [-10, 0],
    ])('is %i ms after entering -> opacity %f', (t, expected) => {
        expect(guideAlpha(t)).toBeCloseTo(expected, 10);
    });

    it('is nearly 0 but still visible one millisecond before the end', () => {
        const a = guideAlpha(5999);
        expect(a).toBeGreaterThan(0);
        expect(a).toBeLessThan(0.01);
    });
});

describe('guidePulse', () => {
    it('starts at 0, peaks at half the period and returns to 0 at the full period', () => {
        expect(guidePulse(0)).toBeCloseTo(0, 10);
        expect(guidePulse(400)).toBeCloseTo(1, 10);
        expect(guidePulse(800)).toBeCloseTo(0, 10);
        expect(guidePulse(1200)).toBeCloseTo(1, 10);
    });

    it('stays between 0 and 1 for all times, including negative input', () => {
        [-50, 1, 123, 399, 799, 10000].forEach((t) => {
            const p = guidePulse(t);
            expect(p).toBeGreaterThanOrEqual(0);
            expect(p).toBeLessThanOrEqual(1);
        });
    });
});

describe('GuideMemory', () => {
    it('claims once and refuses every later claim', () => {
        const m = new GuideMemory();
        expect([m.claim(), m.claim(), m.claim()]).toEqual([true, false, false]);
    });

    it('gives a fresh memory (a page reload) its own first claim', () => {
        const a = new GuideMemory();
        a.claim();
        expect(new GuideMemory().claim()).toBe(true);
    });

    it('does not touch storage', () => {
        const names = ['localStorage', 'sessionStorage'] as const;
        const calls: string[] = [];
        const originals = names.map((n) => Object.getOwnPropertyDescriptor(globalThis, n));
        names.forEach((n) => Object.defineProperty(globalThis, n, {
            configurable: true,
            get() {
                calls.push(n);
                return undefined;
            },
        }));
        try {
            void (globalThis as { localStorage?: unknown }).localStorage;
            expect(calls).toEqual(['localStorage']);
            calls.length = 0;
            new GuideMemory().claim();
            const guide = new StartGuide(0);
            guide.alpha(100);
            guide.pulse(100);
            guide.isGone(100);
            guide.dismiss();
        } finally {
            names.forEach((n, i) => {
                const original = originals[i];
                if (original) Object.defineProperty(globalThis, n, original);
                else Reflect.deleteProperty(globalThis, n);
            });
        }
        expect(calls).toEqual([]);
    });

    it('exposes a page-wide memory that starts unspent and is spent by its first claim', () => {
        expect(pageGuide.claim()).toBe(true);
        expect(pageGuide.claim()).toBe(false);
    });
});

describe('StartGuide', () => {
    const START = 1000;

    it('measures time from the entry, not from clock 0', () => {
        const guide = new StartGuide(START);
        expect(guide.alpha(START)).toBe(0);
        expect(guide.alpha(START + 300)).toBe(1);
        expect(guide.alpha(START + 5850)).toBeCloseTo(0.5, 10);
    });

    it('is gone exactly at 6000 ms and not one millisecond earlier', () => {
        const guide = new StartGuide(START);
        expect(guide.isGone(START + 5999)).toBe(false);
        expect(guide.isGone(START + 6000)).toBe(true);
        expect(guide.alpha(START + 6000)).toBe(0);
    });

    it('pulses from the entry time, and stops pulsing once dismissed', () => {
        const guide = new StartGuide(START);
        expect(guide.pulse(START + 400)).toBeCloseTo(1, 10);
        expect(guide.pulse(START + 800)).toBeCloseTo(0, 10);
        guide.dismiss();
        expect(guide.pulse(START + 400)).toBe(0);
        expect(guide.alpha(START + 400)).toBe(0);
        expect(guide.isGone(START + 400)).toBe(true);
    });

    it('does not come back once dismissed, whatever the clock says afterwards', () => {
        const guide = new StartGuide(START);
        guide.dismiss();
        [START, START + 300, START + 3000].forEach((t) => expect(guide.alpha(t)).toBe(0));
    });

    it('stays visible during the middle of its time when nothing dismisses it', () => {
        const guide = new StartGuide(START);
        expect(guide.isGone(START + 3000)).toBe(false);
    });
});

describe('firstGuideStep', () => {
    it('points at the adjacent block to push on the hand-worked row board', () => {
        expect(firstGuideStep(board(ROW_BOARD))).toEqual({ dir: 'down', target: { x: 4, y: 3 } });
    });

    it('points at the adjacent block to push on the hand-worked column board', () => {
        expect(firstGuideStep(board(COL_BOARD))).toEqual({ dir: 'left', target: { x: 1, y: 5 } });
    });

    it('is null when no line can be cleared (no blocks at all)', () => {
        expect(firstGuideStep(board(NO_BLOCKS))).toBeNull();
    });

    it('gives a move that actually moves on generated boards (5 seeds)', () => {
        for (let seed = 1; seed <= 5; seed++) {
            const deps = depsOf(seed);
            const state = createState(deps);
            const step = firstGuideStep(state);
            if (!step) expect.fail(`seed ${seed}: a generated board must have a shortest plan`);
            const res = move(state, step.dir, deps);
            expect(res.moved).toBe(true);
            expect(step.target).toEqual({ x: state.px, y: state.py });
        }
    });
});
