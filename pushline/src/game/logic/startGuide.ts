// The first-operation guide of the first game after the page loads (docs/spec/effects.md "first-operation
// guide"). Phaser-free: the Scene draws a pulsing ring and a pointing finger on the target cell.
import { PARAMS } from '../params';
import { DIRS } from './grid';
import { minClearPlan } from './solve';
import type { Dir, Pt, State } from './types';

export interface GuideStep {
    readonly dir: Dir;
    /** The cell to tap: the cell next to the character in `dir` (the block to push, or the empty cell). */
    readonly target: Pt;
}

/** The first move of a shortest line-clearing plan from `state`, or null when no plan is found. */
export function firstGuideStep(state: State): GuideStep | null {
    const plan = minClearPlan(state.grid, state.px, state.py, PARAMS.maxMoves);
    if (!plan || plan.length === 0) return null;
    const dir = plan[0];
    const d = DIRS[dir];
    return { dir, target: { x: state.px + d.x, y: state.py + d.y } };
}

/**
 * Remembers, in memory only (never in storage), whether the guide was already shown since the page loaded.
 * The first `claim()` is true; every later one is false. A page reload creates a fresh memory.
 */
export class GuideMemory {
    private shown = false;

    claim(): boolean {
        if (this.shown) return false;
        this.shown = true;
        return true;
    }
}

/** The page-wide memory used by the Game Scene (Scene restarts do not clear it). */
export const pageGuide = new GuideMemory();

/**
 * Opacity `elapsedMs` after the Game was entered: a linear fade in over `startGuideFadeMs`, full until
 * `startGuideShowMs - startGuideFadeMs`, then a linear fade out that reaches 0 exactly at `startGuideShowMs`.
 */
export function guideAlpha(elapsedMs: number): number {
    if (elapsedMs <= 0 || elapsedMs >= PARAMS.startGuideShowMs) return 0;
    const fadeIn = elapsedMs / PARAMS.startGuideFadeMs;
    const fadeOut = (PARAMS.startGuideShowMs - elapsedMs) / PARAMS.startGuideFadeMs;
    return Math.min(1, fadeIn, fadeOut);
}

/** 0..1 pulse of the ring, one looping wave per `startGuidePulseMs` from the guide's start. */
export function guidePulse(elapsedMs: number): number {
    const phase = (Math.max(0, elapsedMs) % PARAMS.startGuidePulseMs) / PARAMS.startGuidePulseMs;
    return 0.5 - 0.5 * Math.cos(2 * Math.PI * phase);
}

/**
 * The guide of one game. It ends by itself at `startGuideShowMs`, or at once (no fade) when `dismiss()` is
 * called (first move, `ending`, Quit); once gone it never comes back in the same game.
 */
export class StartGuide {
    private dismissed = false;

    constructor(private readonly startMs: number) {}

    dismiss(): void {
        this.dismissed = true;
    }

    /** Whether the guide is over for good (dismissed, or the time has run out). */
    isGone(nowMs: number): boolean {
        return this.dismissed || nowMs - this.startMs >= PARAMS.startGuideShowMs;
    }

    alpha(nowMs: number): number {
        return this.dismissed ? 0 : guideAlpha(nowMs - this.startMs);
    }

    /** 0..1 pulse of the ring at `nowMs` (0 when dismissed). */
    pulse(nowMs: number): number {
        return this.dismissed ? 0 : guidePulse(nowMs - this.startMs);
    }
}
