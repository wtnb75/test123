import { describe, expect, it, vi } from 'vitest';
import { createRevealGate, FLIP_MS, MAX_STEP_MS, MAX_TOTAL_MS, revealPlan } from './reveal';

describe('revealPlan', () => {
    it.each([2, 3, 4, 5, 6])('keeps the whole reveal within 300 ms for %i digits', (n) => {
        const plan = revealPlan(n);
        expect(plan.totalMs).toBeLessThanOrEqual(MAX_TOTAL_MS);
        expect(plan.totalMs).toBe((n - 1) * plan.stepMs + FLIP_MS);
    });

    it('starts each digit later than the one on its left, from 0', () => {
        const plan = revealPlan(4);
        expect(plan.delays).toHaveLength(4);
        expect(plan.delays[0]).toBe(0);
        for (let i = 1; i < 4; i += 1) {
            expect(plan.delays[i]).toBeGreaterThan(plan.delays[i - 1]);
        }
    });

    it('uses 100 ms steps for short rows and squeezes long rows', () => {
        expect(revealPlan(2).stepMs).toBe(MAX_STEP_MS);
        expect(revealPlan(2).totalMs).toBe(180);
        expect(revealPlan(6).stepMs).toBe(44);
        expect(revealPlan(6).totalMs).toBe(300);
    });

    it('handles a single digit without dividing by zero', () => {
        const plan = revealPlan(1);
        expect(plan.delays).toEqual([0]);
        expect(plan.totalMs).toBe(FLIP_MS);
    });
});

describe('createRevealGate', () => {
    it('locks input from begin until finish, and runs the callback once', () => {
        const gate = createRevealGate();
        const done = vi.fn();
        expect(gate.locked).toBe(false);

        gate.begin(done);
        expect(gate.locked).toBe(true);
        expect(done).not.toHaveBeenCalled();

        gate.finish();
        expect(gate.locked).toBe(false);
        expect(done).toHaveBeenCalledTimes(1);

        gate.finish();
        expect(done).toHaveBeenCalledTimes(1);
    });

    it('finishes a reveal that is still running when a new one begins', () => {
        const gate = createRevealGate();
        const first = vi.fn();
        const second = vi.fn();
        gate.begin(first);
        gate.begin(second);
        expect(first).toHaveBeenCalledTimes(1);
        expect(second).not.toHaveBeenCalled();
        expect(gate.locked).toBe(true);
    });

    it('unlocks before the callback runs, so the callback may begin the next step', () => {
        const gate = createRevealGate();
        let lockedInside: boolean | null = null;
        gate.begin(() => {
            lockedInside = gate.locked;
        });
        gate.finish();
        expect(lockedInside).toBe(false);
    });
});
