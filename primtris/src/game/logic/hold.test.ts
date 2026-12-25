import { describe, expect, it } from 'vitest';

import {
    HOLD_BUTTON_HEIGHT,
    HOLD_BUTTON_RIGHT,
    HOLD_BUTTON_TOP,
    HOLD_BUTTON_WIDTH,
    HOLD_EVERY_PLACED,
    HOLD_FONT_PX,
    HOLD_MAX_CHARGES,
    createHoldState,
    holdButtonLabel,
    holdButtonRect,
    holdQueue,
    recordHoldPlacement,
    spendHoldCharge,
    useHold
} from './hold';
import { advanceQueue, type QueueState } from './primtris';
import { SCREEN_WIDTH, computeScreenSize, fitScale } from './screen';
import { waitMs } from './timer';

describe('hold charges (docs/spec.md "保留（ホールド）")', () => {
    it('starts empty and becomes usable after exactly 10 placed numbers', () => {
        let state = createHoldState();
        expect(state).toEqual({ charges: 0, progress: 0 });

        for (let index = 0; index < HOLD_EVERY_PLACED - 1; index += 1) {
            state = recordHoldPlacement(state);
        }
        expect(state.charges).toBe(0);
        expect(state.progress).toBe(HOLD_EVERY_PLACED - 1);

        state = recordHoldPlacement(state);
        expect(state.charges).toBe(1);
        expect(state.progress).toBe(0);
    });

    it('never stores more than one charge: a charge earned while full is dropped', () => {
        let state = createHoldState();
        for (let index = 0; index < HOLD_EVERY_PLACED * 2; index += 1) {
            state = recordHoldPlacement(state);
        }

        expect(HOLD_EVERY_PLACED).toBe(10);
        expect(HOLD_MAX_CHARGES).toBe(1);
        expect(state).toEqual({ charges: 1, progress: 0 });

        // The extra charge from placed = 20 was dropped: spending leaves 0 until placed = 30.
        const spent = spendHoldCharge(state);
        expect(spent).toEqual({ charges: 0, progress: 0 });
    });

    it('a spent charge comes back after another 10 placements', () => {
        let state = createHoldState();
        for (let index = 0; index < HOLD_EVERY_PLACED; index += 1) {
            state = recordHoldPlacement(state);
        }
        state = spendHoldCharge(state);
        expect(state.charges).toBe(0);

        for (let index = 0; index < HOLD_EVERY_PLACED - 1; index += 1) {
            state = recordHoldPlacement(state);
        }
        expect(state.charges).toBe(0);

        state = recordHoldPlacement(state);
        expect(state.charges).toBe(1);
    });

    it('spending without a charge changes nothing', () => {
        const empty = createHoldState();
        expect(spendHoldCharge(empty)).toBe(empty);
    });

    it('keeps the progress of the current cycle while spending', () => {
        const spent = spendHoldCharge({ charges: 1, progress: 4 });
        expect(spent).toEqual({ charges: 0, progress: 4 });
    });
});

describe('holdQueue (the held number returns after the two NEXT numbers)', () => {
    it('makes the first NEXT number CURRENT and puts the held number behind the second NEXT number', () => {
        const queue: QueueState = { current: 84, next: [135, 462] };

        expect(holdQueue(queue)).toEqual({ current: 135, next: [462, 84] });
    });

    it('brings the held number back as CURRENT after the two NEXT numbers are placed', () => {
        const difficulty = { digitCount: 3, boxCapacity: 8 };
        const held = useHold({
            queue: { current: 84, next: [135, 462] },
            hold: { charges: 1, progress: 0 },
            placed: 5,
            ready: true
        });
        expect(held).not.toBeNull();
        if (!held) {
            return;
        }

        const after135 = advanceQueue(held.queue, difficulty, () => 0.5);
        expect(after135.current).toBe(462);
        expect(after135.next[0]).toBe(84);

        const after462 = advanceQueue(after135, difficulty, () => 0.5);
        expect(after462.current).toBe(84);
    });
});

describe('useHold and the wait (docs/spec.md "待ち時間")', () => {
    it('returns null without a charge and leaves the queue as it is', () => {
        expect(useHold({
            queue: { current: 84, next: [135, 462] },
            hold: createHoldState(),
            placed: 5,
            ready: true
        })).toBeNull();
    });

    it('returns null while the number is not at READY, even with a charge', () => {
        expect(useHold({
            queue: { current: 84, next: [135, 462] },
            hold: { charges: 1, progress: 0 },
            placed: 5,
            ready: false
        })).toBeNull();
    });

    it('spends one charge, advances the queue and gives the full fresh wait for the placed count', () => {
        const outcome = useHold({
            queue: { current: 84, next: [135, 462] },
            hold: { charges: 1, progress: 0 },
            placed: 3,
            ready: true
        });

        expect(outcome).not.toBeNull();
        expect(outcome?.hold).toEqual({ charges: 0, progress: 0 });
        expect(outcome?.queue).toEqual({ current: 135, next: [462, 84] });
        // placed stays 3 across a hold: waitMs(3) = 8000 - 3 * 250 = 7250, from the start
        expect(outcome?.waitMs).toBe(7250);
        expect(outcome?.waitMs).toBe(waitMs(3));
    });

    it('uses the same wait formula for the returning number (an example at a later placed count)', () => {
        const outcome = useHold({
            queue: { current: 84, next: [135, 462] },
            hold: { charges: 1, progress: 0 },
            placed: 22,
            ready: true
        });

        expect(outcome?.waitMs).toBe(2500);
        expect(outcome?.waitMs).toBe(waitMs(22));
    });
});

describe('HOLD button layout and label', () => {
    it('sits at the top right, below the wait bar and above the READY number', () => {
        const rect = holdButtonRect(SCREEN_WIDTH);

        expect(HOLD_BUTTON_WIDTH).toBe(150);
        expect(HOLD_BUTTON_HEIGHT).toBe(72);
        expect(HOLD_BUTTON_RIGHT).toBe(24);
        expect(HOLD_BUTTON_TOP).toBe(140);
        expect(rect.x).toBe(SCREEN_WIDTH - HOLD_BUTTON_RIGHT - HOLD_BUTTON_WIDTH);
        expect(rect.x + rect.width).toBe(SCREEN_WIDTH - HOLD_BUTTON_RIGHT);
        expect(rect.y).toBe(HOLD_BUTTON_TOP);
        expect(rect.y + rect.height).toBe(HOLD_BUTTON_TOP + HOLD_BUTTON_HEIGHT);
        expect(rect.cx).toBe(rect.x + rect.width / 2);
        expect(rect.cy).toBe(rect.y + rect.height / 2);

        // Wait bar: top 108, height 12 (bottom 120); READY number: top 220.
        expect(rect.y).toBeGreaterThan(120);
        expect(rect.y + rect.height).toBeLessThanOrEqual(220);
        expect(rect.x + rect.width).toBeLessThanOrEqual(SCREEN_WIDTH);
        expect(rect.x).toBeGreaterThan(0);
    });

    it('is at least 44 px tall and its text at least 14 px on a 375 x 550 screen', () => {
        const size = computeScreenSize(375, 550);
        const scale = fitScale(375, 550, size);

        // 375 x 550 clamps to the logical minimum 540 x 880, scale 0.625.
        expect(size).toEqual({ width: SCREEN_WIDTH, height: 880 });
        expect(scale).toBeCloseTo(0.625, 6);
        expect(HOLD_BUTTON_HEIGHT * scale).toBeGreaterThanOrEqual(44);
        expect(HOLD_FONT_PX * scale).toBeGreaterThanOrEqual(14);
    });

    it('shows HOLD and the stored charge count', () => {
        expect(holdButtonLabel({ charges: 1, progress: 0 })).toBe('HOLD\n1/1');
        expect(holdButtonLabel({ charges: 0, progress: 9 })).toBe('HOLD\n0/1');
    });
});
