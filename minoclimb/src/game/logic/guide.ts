// The first-operation guide at the start of play (docs/spec/effects.md "guide"): a finger slides left and
// right to show dragging, then taps with an up arrow to show jumping. Pure timing, geometry and shapes.
import type { ArtShape } from './art';
import { ART_WHITE } from './art';
import { P } from '../params';

export type GuidePhase = 'move' | 'jump';

export interface GuideFrame {
    phase: GuidePhase;
    /** Finger offset from the guide centre along x (px); only moves in the move phase. */
    fingerX: number;
    /** How far the finger is pressed in the jump phase (0 at rest, 1 at the tap). */
    press: number;
    /** Radius of the expanding tap ring (px). */
    ringRadius: number;
    /** Opacity of the tap ring (1 at the tap, falling to 0). */
    ringAlpha: number;
}

/** Seconds of one move phase and one jump phase. */
export const GUIDE_MOVE_TIME = P.GUIDE_MOVE_TIME;
export const GUIDE_JUMP_TIME = P.GUIDE_JUMP_TIME;
export const GUIDE_CYCLE = GUIDE_MOVE_TIME + GUIDE_JUMP_TIME;
/** Seconds between taps inside the jump phase. */
export const GUIDE_TAP_PERIOD = GUIDE_JUMP_TIME / 2;

/** The guide at `elapsedSeconds` of play: move for GUIDE_MOVE_TIME, then jump (two taps), and so on. */
export function guideFrame(elapsedSeconds: number): GuideFrame {
    const raw = elapsedSeconds % GUIDE_CYCLE;
    const cycle = raw < 0 ? raw + GUIDE_CYCLE : raw;
    if (cycle < GUIDE_MOVE_TIME) {
        const u = cycle / GUIDE_MOVE_TIME;
        return {
            phase: 'move',
            fingerX: P.GUIDE_SLIDE_HALF * Math.sin(2 * Math.PI * u),
            press: 0,
            ringRadius: 0,
            ringAlpha: 0,
        };
    }
    const u = ((cycle - GUIDE_MOVE_TIME) % GUIDE_TAP_PERIOD) / GUIDE_TAP_PERIOD;
    return {
        phase: 'jump',
        fingerX: 0,
        press: Math.sin(Math.PI * u),
        ringRadius: P.GUIDE_RING_MIN + (P.GUIDE_RING_MAX - P.GUIDE_RING_MIN) * u,
        ringAlpha: 1 - u,
    };
}

/**
 * The shapes of a guide frame centred at (cx, cy): in the move phase a double-headed track with the finger
 * on it; in the jump phase the finger with an expanding tap ring and an up arrow above it. `alpha` scales
 * the whole guide.
 */
export function guideShapes(frame: GuideFrame, cx: number, cy: number, alpha: number): ArtShape[] {
    const shapes: ArtShape[] = [];
    if (frame.phase === 'move') {
        const track = P.GUIDE_TRACK_HALF;
        const head = 12;
        const half = 8;
        shapes.push(
            { kind: 'line', x1: cx - track, y1: cy, x2: cx + track, y2: cy, width: 3, color: ART_WHITE, alpha: 0.45 * alpha },
            { kind: 'triangle', points: [cx - track - head, cy, cx - track, cy - half, cx - track, cy + half], color: ART_WHITE, alpha },
            { kind: 'triangle', points: [cx + track + head, cy, cx + track, cy + half, cx + track, cy - half], color: ART_WHITE, alpha },
        );
    }
    const fingerY = cy + (frame.phase === 'jump' ? 3 * frame.press : 0);
    if (frame.phase === 'jump') {
        if (frame.ringAlpha > 0) {
            shapes.push({
                kind: 'ring', x: cx, y: cy, r: frame.ringRadius, width: 3, color: ART_WHITE,
                alpha: frame.ringAlpha * alpha,
            });
        }
        const baseY = cy - P.GUIDE_ARROW_OFFSET - P.GUIDE_ARROW_LIFT * frame.press;
        shapes.push(
            { kind: 'line', x1: cx, y1: cy - 24, x2: cx, y2: baseY, width: 4, color: ART_WHITE, alpha },
            {
                kind: 'triangle',
                points: [cx, baseY - P.GUIDE_ARROW_HEAD, cx - 9, baseY, cx + 9, baseY],
                color: ART_WHITE, alpha,
            },
        );
    }
    const fx = cx + frame.fingerX;
    shapes.push(
        { kind: 'ring', x: fx, y: fingerY, r: P.GUIDE_FINGER_RING, width: 3, color: ART_WHITE, alpha: 0.7 * alpha },
        { kind: 'circle', x: fx, y: fingerY, r: P.GUIDE_FINGER_RADIUS, color: ART_WHITE, alpha },
    );
    return shapes;
}
