// The first-operation guide at the start of a run (docs/spec/effects.md "first-operation guide"): a hand
// slides along a track to show dragging (scrolling), then taps with an expanding ring to show whacking.
// The shared gesture-guide draws it; this holds the game's numbers.
import { GestureGuide, type GuideParams } from 'gesture-guide';
import { PARAMS } from '../params';

/** How far the finger is pushed down at the peak of a tap (px, outside the game's parameter table). */
const GUIDE_PRESS_DEPTH = 4;

export const GUIDE: GuideParams = {
    timing: {
        dragMs: PARAMS.guideDragMs,
        tapMs: PARAMS.guideTapMs,
        showMs: PARAMS.guideShowMs,
        dismissOnAction: true,
    },
    geometry: {
        slideHalf: PARAMS.guideSlideHalf,
        trackHalf: PARAMS.guideTrackHalf,
        ringMin: PARAMS.guideRingMin,
        ringMax: PARAMS.guideRingMax,
    },
    style: {
        pressDepth: GUIDE_PRESS_DEPTH,
        finger: {
            size: PARAMS.guideFingerRadius,
            angle: -Math.PI / 2,
            ring: PARAMS.guideFingerRing,
            ringWidth: 4,
            ringAlpha: 0.85,
            alpha: 0.95,
        },
        track: { width: 5, alpha: 0.6, arrowAlpha: 0.8, arrowHead: 16, arrowHalf: 11 },
        tapRingWidth: 5,
        tapRingAlpha: 0.8,
    },
};

/** A new guide state for one run. */
export function createGuide(): GestureGuide {
    return new GestureGuide(GUIDE);
}
