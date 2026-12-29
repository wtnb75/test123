import { CLEAR_ANIM_MS, CLEAR_HOLD_RATIO, VANISH_MS, WIN_SCORE } from '../params';
import { CPU, type Line, type Owner, PLAYER, type Scores } from './rules';

export interface Orb {
    owner: Owner;
    /** Cell the orb starts from: the middle of its line. */
    from: number;
    /** Score slot it flies to. */
    slot: number;
}

/** Timing and targets of the effect that clears completed lines (t = 0 when the lines appear). */
export const clearTimeline = (lines: readonly Line[], before: Scores) => {
    const next: Scores = { [PLAYER]: before[PLAYER], [CPU]: before[CPU] };
    return {
        orbDelayMs: CLEAR_ANIM_MS / 2,
        orbMs: CLEAR_ANIM_MS,
        endMs: CLEAR_ANIM_MS * CLEAR_HOLD_RATIO,
        /** The stones of the lines start to vanish, so that they are gone at endMs. */
        vanishDelayMs: CLEAR_ANIM_MS * CLEAR_HOLD_RATIO - VANISH_MS,
        cells: [...new Set(lines.flatMap(({ cells }) => cells))],
        orbs: lines.map(({ owner, cells }): Orb => ({
            owner,
            from: cells[Math.floor(cells.length / 2)],
            slot: Math.min(next[owner]++, WIN_SCORE - 1),
        })),
    };
};

export type ClearTimeline = ReturnType<typeof clearTimeline>;

const unit = (value: number): number => Math.min(Math.max(value, 0), 1);

/**
 * How the effect looks `elapsed` ms after the lines appeared. Everything is derived from this one time, so a
 * slow frame cannot end the effect before an orb has arrived or a stone is gone.
 */
export const clearFrame = (timeline: ClearTimeline, elapsed: number) => {
    const flight = unit((elapsed - timeline.orbDelayMs) / timeline.orbMs);
    const vanish = unit((elapsed - timeline.vanishDelayMs) / (timeline.endMs - timeline.vanishDelayMs));
    return {
        orbShown: elapsed >= timeline.orbDelayMs,
        /** Way flown from the start to the slot, speeding up. */
        orbProgress: flight ** 3,
        orbArrived: flight === 1,
        vanishing: elapsed > timeline.vanishDelayMs,
        stoneScale: 1 - vanish ** 2,
    };
};
