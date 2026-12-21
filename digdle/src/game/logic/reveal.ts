/** One digit's flip: it shrinks for half of this and grows back for the other half (spec: 判定のめくれ). */
export const FLIP_MS = 80;
/** The longest gap between the starts of two neighbouring digits. */
export const MAX_STEP_MS = 100;
/** The whole reveal never takes longer than this. */
export const MAX_TOTAL_MS = 300;

export interface RevealPlan {
    /** When each digit starts to flip, counted from the start of the reveal. */
    delays: number[];
    stepMs: number;
    totalMs: number;
}

/** The timing of the reveal of a row of `n` digits: left to right, 300 ms at most in all. */
export const revealPlan = (n: number): RevealPlan => {
    const stepMs = n > 1 ? Math.min(MAX_STEP_MS, Math.floor((MAX_TOTAL_MS - FLIP_MS) / (n - 1))) : 0;
    return {
        delays: Array.from({ length: n }, (_, index) => index * stepMs),
        stepMs,
        totalMs: Math.max(0, n - 1) * stepMs + FLIP_MS
    };
};

export interface RevealGate {
    /** True while a reveal runs: the Scene ignores input then. */
    readonly locked: boolean;
    /** Locks input; `onDone` runs once when `finish` is called. A reveal still running is finished first. */
    begin(onDone: () => void): void;
    /** Unlocks, then runs the pending `onDone` (nothing happens when no reveal runs). */
    finish(): void;
}

export const createRevealGate = (): RevealGate => {
    let pending: (() => void) | null = null;
    const gate: RevealGate = {
        get locked() {
            return pending !== null;
        },
        begin(onDone) {
            gate.finish();
            pending = onDone;
        },
        finish() {
            const done = pending;
            pending = null;
            done?.();
        }
    };
    return gate;
};
