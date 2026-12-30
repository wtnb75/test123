// The first-operation guide at the start of a run (docs/spec/effects.md "first-operation guide"): a finger slides
// along a track to show dragging (scrolling), then taps with an expanding ring to show whacking. Pure timing and
// offsets; the Game Scene draws it. The Title's demo never shows it.
import { PARAMS } from '../params';

export type GuidePhase = 'drag' | 'tap';
export type GuideKind = GuidePhase | 'none';

export interface GuideFrame {
    phase: GuidePhase;
    /** Progress through the current phase, 0 to 1. */
    progress: number;
    /** Finger offset along the track (px) in the drag phase; 0 in the tap phase. */
    fingerX: number;
    /** How deep the finger is pressed in the tap phase (0 at rest, 1 at the tap). */
    press: number;
    /** Radius of the expanding tap ring (px) in the tap phase. */
    ringRadius: number;
    /** Opacity of the tap ring: 1 at the tap, falling to 0. */
    ringAlpha: number;
}

/** One drag phase followed by one tap phase, in ms. */
export const GUIDE_CYCLE_MS = PARAMS.guideDragMs + PARAMS.guideTapMs;

const inCycle = (elapsedMs: number): number => {
    const raw = elapsedMs % GUIDE_CYCLE_MS;
    return raw < 0 ? raw + GUIDE_CYCLE_MS : raw;
};

/**
 * Which phase the guide shows at `elapsedMs`, or `none` once the player has acted or `guideShowMs` has passed.
 */
export function guideKind(elapsedMs: number, playerActed: boolean): GuideKind {
    if (playerActed || elapsedMs >= PARAMS.guideShowMs) return 'none';
    return inCycle(elapsedMs) < PARAMS.guideDragMs ? 'drag' : 'tap';
}

/** The guide's motion at `elapsedMs`: the finger slides sinusoidally along the track, then taps. */
export function guideFrame(elapsedMs: number): GuideFrame {
    const t = inCycle(elapsedMs);
    if (t < PARAMS.guideDragMs) {
        const u = t / PARAMS.guideDragMs;
        return {
            phase: 'drag',
            progress: u,
            fingerX: PARAMS.guideSlideHalf * Math.sin(2 * Math.PI * u),
            press: 0,
            ringRadius: 0,
            ringAlpha: 0,
        };
    }
    const u = (t - PARAMS.guideDragMs) / PARAMS.guideTapMs;
    return {
        phase: 'tap',
        progress: u,
        fingerX: 0,
        press: Math.sin(Math.PI * u),
        ringRadius: PARAMS.guideRingMin + (PARAMS.guideRingMax - PARAMS.guideRingMin) * u,
        ringAlpha: 1 - u,
    };
}
