// The hold skill (docs/spec.md "保留（ホールド）"): one charge every 10 placed numbers, at most one stored;
// holding the current number puts it behind the two NEXT numbers. Pure, no Phaser.

import type { QueueState } from './primtris';
import { waitMs } from './timer';

/** A hold charge is earned every this many finished drops (any result). */
export const HOLD_EVERY_PLACED = 10;
/** How many hold charges can be stored at once. */
export const HOLD_MAX_CHARGES = 1;

/** The HOLD button's size and top-right position (docs/spec.md `holdButton*`). */
export const HOLD_BUTTON_WIDTH = 150;
export const HOLD_BUTTON_HEIGHT = 72;
export const HOLD_BUTTON_RIGHT = 24;
export const HOLD_BUTTON_TOP = 140;
/** The button's text size (docs/spec.md `holdFontPx`). */
export const HOLD_FONT_PX = 26;

export interface HoldState {
    /** Charges available now (0..HOLD_MAX_CHARGES). */
    charges: number;
    /** Drops counted toward the next charge (0..HOLD_EVERY_PLACED - 1). */
    progress: number;
}

export const createHoldState = (): HoldState => ({ charges: 0, progress: 0 });

/**
 * Counts one finished drop. Every `HOLD_EVERY_PLACED` drops adds a charge, up to `HOLD_MAX_CHARGES`;
 * a charge earned while already full is dropped and does not carry over.
 */
export const recordHoldPlacement = (state: HoldState): HoldState => {
    const progress = state.progress + 1;

    if (progress < HOLD_EVERY_PLACED) {
        return { charges: state.charges, progress };
    }

    return { charges: Math.min(HOLD_MAX_CHARGES, state.charges + 1), progress: 0 };
};

/** Spends one charge; when no charge is stored, returns the state unchanged. */
export const spendHoldCharge = (state: HoldState): HoldState => {
    if (state.charges <= 0) {
        return state;
    }

    return { charges: state.charges - 1, progress: state.progress };
};

/**
 * Holds the current number: it goes behind the two NEXT numbers, so it returns as CURRENT after them
 * (the first NEXT number becomes CURRENT, and NEXT becomes [second NEXT, held]). No new number is drawn.
 */
export const holdQueue = (queue: QueueState): QueueState => ({
    current: queue.next[0],
    next: [queue.next[1], queue.current]
});

export interface HoldActionState {
    queue: QueueState;
    hold: HoldState;
    /** Numbers dropped so far (the wait stays based on this count). */
    placed: number;
    /** The current number is at READY (not entering, resolving or game over). */
    ready: boolean;
}

export interface HoldOutcome {
    queue: QueueState;
    hold: HoldState;
    /** The full wait the new CURRENT starts when it reaches READY. */
    waitMs: number;
}

/** Uses one hold charge on the current number; null when no charge is stored or the number is not at READY. */
export const useHold = (state: HoldActionState): HoldOutcome | null => {
    if (!state.ready || state.hold.charges <= 0) {
        return null;
    }

    return {
        queue: holdQueue(state.queue),
        hold: spendHoldCharge(state.hold),
        // The wait is always the formula for the placed count, counted from the start (the old remainder is dropped).
        waitMs: waitMs(state.placed)
    };
};

export interface HoldButtonRect {
    x: number;
    y: number;
    width: number;
    height: number;
    cx: number;
    cy: number;
}

/** The HOLD button in logical px: top-right, below the wait bar and above the READY number. */
export const holdButtonRect = (screenWidth: number): HoldButtonRect => {
    const x = screenWidth - HOLD_BUTTON_RIGHT - HOLD_BUTTON_WIDTH;

    return {
        x,
        y: HOLD_BUTTON_TOP,
        width: HOLD_BUTTON_WIDTH,
        height: HOLD_BUTTON_HEIGHT,
        cx: x + HOLD_BUTTON_WIDTH / 2,
        cy: HOLD_BUTTON_TOP + HOLD_BUTTON_HEIGHT / 2
    };
};

/** The two-line label: `HOLD` and `stored/max` (`1/1` or `0/1`). */
export const holdButtonLabel = (state: HoldState): string => `HOLD\n${state.charges}/${HOLD_MAX_CHARGES}`;
