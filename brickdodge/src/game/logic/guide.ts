// The first-operation guide at the start of play (docs/spec.md "Game"): a hand drags left and right
// to show moving, then taps with an up arrow to show jumping. The shared gesture-guide package draws
// it; this holds the game's numbers.
import { GestureGuide, type GuideParams } from 'gesture-guide';
import {
    GUIDE_ARROW_HEAD,
    GUIDE_ARROW_LIFT,
    GUIDE_ARROW_OFFSET,
    GUIDE_DRAG_MS,
    GUIDE_FADE_MS,
    GUIDE_FINGER_RING,
    GUIDE_FINGER_SIZE,
    GUIDE_RING_MAX,
    GUIDE_RING_MIN,
    GUIDE_SHOW_MS,
    GUIDE_SLIDE_HALF,
    GUIDE_TAP_MS,
    GUIDE_TRACK_HALF,
} from '../params';

/** Overall opacity of the guide before the fade (kept below 1 so it stays out of the way of the board). */
const GUIDE_MAX_ALPHA = 0.9;

export const GUIDE: GuideParams = {
    timing: {
        dragMs: GUIDE_DRAG_MS,
        tapMs: GUIDE_TAP_MS,
        tapPeriodMs: GUIDE_TAP_MS / 2,
        showMs: GUIDE_SHOW_MS,
        fadeMs: GUIDE_FADE_MS,
        dismissOnAction: true,
        maxAlpha: GUIDE_MAX_ALPHA,
    },
    geometry: {
        slideHalf: GUIDE_SLIDE_HALF,
        trackHalf: GUIDE_TRACK_HALF,
        ringMin: GUIDE_RING_MIN,
        ringMax: GUIDE_RING_MAX,
    },
    style: {
        pressDepth: 3,
        finger: {
            size: GUIDE_FINGER_SIZE,
            angle: 0,
            ring: GUIDE_FINGER_RING,
            ringWidth: 3,
            ringAlpha: 0.7,
            alpha: 1,
        },
        track: { width: 3, alpha: 0.5, arrowAlpha: 1, arrowHead: 12, arrowHalf: 8 },
        tapRingWidth: 3,
        tapRingAlpha: 1,
        tapArrow: {
            offset: GUIDE_ARROW_OFFSET,
            lift: GUIDE_ARROW_LIFT,
            head: GUIDE_ARROW_HEAD,
            half: 8,
            stem: 22,
            width: 4,
        },
    },
};

/** A new guide state for one run (a retry starts from the beginning). */
export function createGuide(): GestureGuide {
    return new GestureGuide(GUIDE);
}
