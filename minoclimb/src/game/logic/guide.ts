// The first-operation guide at the start of play (docs/spec/effects.md "guide"): a hand slides left and
// right to show dragging, then taps with an up arrow to show jumping. The shared gesture-guide draws it;
// this holds the game's numbers.
import { GestureGuide, type GuideParams } from 'gesture-guide';
import { P } from '../params';

/** Overall opacity of the guide before the fade (kept faint so it stays out of the way of the board). */
const HINT_MAX_ALPHA = 0.55;

/** The guide's settings in shared gesture-guide terms (its times are in ms). */
export const GUIDE: GuideParams = {
    timing: {
        dragMs: P.GUIDE_MOVE_TIME * 1000,
        tapMs: P.GUIDE_JUMP_TIME * 1000,
        tapPeriodMs: (P.GUIDE_JUMP_TIME / 2) * 1000,
        showMs: P.HINT_TIME * 1000,
        fadeMs: P.HINT_FADE * 1000,
        dismissOnAction: false,
        maxAlpha: HINT_MAX_ALPHA,
    },
    geometry: {
        slideHalf: P.GUIDE_SLIDE_HALF,
        trackHalf: P.GUIDE_TRACK_HALF,
        ringMin: P.GUIDE_RING_MIN,
        ringMax: P.GUIDE_RING_MAX,
    },
    style: {
        pressDepth: 3,
        finger: {
            size: P.GUIDE_FINGER_RADIUS,
            angle: -Math.PI / 2,
            ring: P.GUIDE_FINGER_RING,
            ringWidth: 3,
            ringAlpha: 0.7,
            alpha: 1,
        },
        track: { width: 3, alpha: 0.45, arrowAlpha: 1, arrowHead: 12, arrowHalf: 8 },
        tapRingWidth: 3,
        tapRingAlpha: 1,
        tapArrow: {
            offset: P.GUIDE_ARROW_OFFSET,
            lift: P.GUIDE_ARROW_LIFT,
            head: P.GUIDE_ARROW_HEAD,
            half: 9,
            stem: 24,
            width: 4,
        },
    },
};

/** A new guide state for one play (a retry starts from 0). */
export function createGuide(): GestureGuide {
    return new GestureGuide(GUIDE);
}
