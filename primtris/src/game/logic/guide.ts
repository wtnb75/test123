// Wordless operation guides (docs/spec/title-demo.md "hint guide" and docs/spec.md
// "first-operation guide"): pure timing, geometry and shapes. The scenes draw the shapes on a Graphics.

export type GuideShape =
    | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; width: number; color: number; alpha: number }
    | { kind: 'circle'; x: number; y: number; r: number; color: number; alpha: number }
    | { kind: 'ring'; x: number; y: number; r: number; width: number; color: number; alpha: number }
    | { kind: 'triangle'; points: [number, number, number, number, number, number]; color: number; alpha: number };

/** Colour of the guides (the same cream as the falling number). */
export const GUIDE_COLOR = 0xf8f4e3;

// --- Title hint guide ------------------------------------------------------------------------------------

/** One cycle: the finger drags left and right for `TITLE_GUIDE_MOVE_MS`, then releases for `TITLE_GUIDE_RELEASE_MS`. */
export const TITLE_GUIDE_MOVE_MS = 1600;
export const TITLE_GUIDE_RELEASE_MS = 800;
/** Half width of the drag track and how far the finger slides each way. */
export const TITLE_GUIDE_TRACK_HALF = 64;
/** Finger sizes and the release ring at the end of its expansion. */
export const TITLE_GUIDE_FINGER_RADIUS = 7;
export const TITLE_GUIDE_FINGER_RING = 12;
export const TITLE_GUIDE_RING_MAX = 24;
/** Length of the downward arrow below the finger when it releases. */
export const TITLE_GUIDE_DOWN_OFFSET = 14;
export const TITLE_GUIDE_DOWN_LEN = 16;

export type TitleGuidePhase = 'move' | 'release';

export interface TitleGuideFrame {
    phase: TitleGuidePhase;
    /** Finger offset from the guide centre along x (px); only moves in the move phase. */
    fingerX: number;
    /** How far the finger is pressed in the release phase (0 at rest, 1 at the middle). */
    press: number;
    /** Radius of the expanding release ring (px). */
    ringRadius: number;
    /** Opacity of the release ring (1 at the release, falling to 0). */
    ringAlpha: number;
    /** Opacity of the downward arrow, rising and falling in the release phase. */
    arrowAlpha: number;
}

/** The Title hint guide at `elapsedMs` since the Title opened. */
export function titleGuideFrame(elapsedMs: number): TitleGuideFrame {
    const cycle = TITLE_GUIDE_MOVE_MS + TITLE_GUIDE_RELEASE_MS;
    const raw = elapsedMs % cycle;
    const time = raw < 0 ? raw + cycle : raw;

    if (time < TITLE_GUIDE_MOVE_MS) {
        const u = time / TITLE_GUIDE_MOVE_MS;
        return {
            phase: 'move',
            fingerX: TITLE_GUIDE_TRACK_HALF * Math.sin(2 * Math.PI * u),
            press: 0,
            ringRadius: TITLE_GUIDE_FINGER_RADIUS,
            ringAlpha: 0,
            arrowAlpha: 0
        };
    }

    const u = (time - TITLE_GUIDE_MOVE_MS) / TITLE_GUIDE_RELEASE_MS;
    return {
        phase: 'release',
        fingerX: 0,
        press: Math.sin(Math.PI * u),
        ringRadius: TITLE_GUIDE_FINGER_RADIUS + (TITLE_GUIDE_RING_MAX - TITLE_GUIDE_FINGER_RADIUS) * u,
        ringAlpha: 1 - u,
        arrowAlpha: 0.35 + 0.65 * Math.sin(Math.PI * u)
    };
}

/**
 * The shapes of a Title guide frame centred at (cx, cy): in the move phase the drag track with outward
 * arrows and the finger; in the release phase the finger with an expanding ring and a downward arrow.
 */
export function titleGuideShapes(frame: TitleGuideFrame, cx: number, cy: number, alpha: number = 1): GuideShape[] {
    const shapes: GuideShape[] = [];

    if (frame.phase === 'move') {
        const track = TITLE_GUIDE_TRACK_HALF;
        const head = 12;
        const half = 8;
        shapes.push(
            { kind: 'line', x1: cx - track, y1: cy, x2: cx + track, y2: cy, width: 3, color: GUIDE_COLOR, alpha: 0.45 * alpha },
            { kind: 'triangle', points: [cx - track - head, cy, cx - track, cy - half, cx - track, cy + half], color: GUIDE_COLOR, alpha },
            { kind: 'triangle', points: [cx + track + head, cy, cx + track, cy + half, cx + track, cy - half], color: GUIDE_COLOR, alpha }
        );
    } else {
        if (frame.ringAlpha > 0) {
            shapes.push({
                kind: 'ring', x: cx, y: cy, r: frame.ringRadius, width: 3, color: GUIDE_COLOR,
                alpha: frame.ringAlpha * alpha
            });
        }
        const top = cy + TITLE_GUIDE_DOWN_OFFSET;
        const bottom = top + TITLE_GUIDE_DOWN_LEN;
        shapes.push(
            { kind: 'line', x1: cx, y1: top, x2: cx, y2: bottom, width: 4, color: GUIDE_COLOR, alpha: frame.arrowAlpha * alpha },
            {
                kind: 'triangle',
                points: [cx, bottom + 10, cx - 9, bottom, cx + 9, bottom],
                color: GUIDE_COLOR, alpha: frame.arrowAlpha * alpha
            }
        );
    }

    const fx = cx + frame.fingerX;
    const fy = cy + (frame.phase === 'release' ? 4 * frame.press : 0);
    shapes.push(
        { kind: 'ring', x: fx, y: fy, r: TITLE_GUIDE_FINGER_RING, width: 3, color: GUIDE_COLOR, alpha: 0.7 * alpha },
        { kind: 'circle', x: fx, y: fy, r: TITLE_GUIDE_FINGER_RADIUS, color: GUIDE_COLOR, alpha }
    );

    return shapes;
}

// --- First-operation guide in Game -----------------------------------------------------------------------

export type PlayGuideKind = 'move' | 'release' | 'none';

/** What the first-operation guide shows: move until the player first moves, then release until the first drop. */
export function playGuideKind(firstDropDone: boolean, moved: boolean): PlayGuideKind {
    if (firstDropDone) {
        return 'none';
    }
    return moved ? 'release' : 'move';
}

/** One pulse of the in-play guide in ms. */
export const PLAY_GUIDE_PERIOD_MS = 900;
/** Distance of the move arrows from the number's centre and the margin they keep from the screen edge. */
export const PLAY_GUIDE_SIDE_OFFSET = 76;
export const PLAY_GUIDE_EDGE_MARGIN = 22;

/** Pulse of the in-play guide: 0 at the start of a cycle, rising to 1 at the half period and back. */
export function playGuidePulse(elapsedMs: number): number {
    const raw = elapsedMs % PLAY_GUIDE_PERIOD_MS;
    const time = raw < 0 ? raw + PLAY_GUIDE_PERIOD_MS : raw;
    return 0.5 - 0.5 * Math.cos((2 * Math.PI * time) / PLAY_GUIDE_PERIOD_MS);
}

export interface PlayGuideGeometry {
    /** Horizontal centre of the falling number. */
    centerX: number;
    /** Vertical centre of the move arrows. */
    centerY: number;
    /** Bottom of the falling number (the release arrow hangs below it). */
    bottomY: number;
    /** Logical screen width. */
    width: number;
}

/** The shapes of the in-play guide at `elapsedMs` of the current run. */
export function playGuideShapes(
    kind: Exclude<PlayGuideKind, 'none'>,
    elapsedMs: number,
    geometry: PlayGuideGeometry,
    alpha: number = 1
): GuideShape[] {
    const strength = alpha * (0.35 + 0.65 * playGuidePulse(elapsedMs));
    const clampX = (x: number, margin: number = PLAY_GUIDE_EDGE_MARGIN): number =>
        Math.min(geometry.width - margin, Math.max(margin, x));

    if (kind === 'move') {
        const half = 9;
        const reach = 14;
        // Keep the tips (the base ± reach), not only the bases, inside the edge margin.
        const baseMargin = PLAY_GUIDE_EDGE_MARGIN + reach;
        const left = clampX(geometry.centerX - PLAY_GUIDE_SIDE_OFFSET, baseMargin);
        const right = clampX(geometry.centerX + PLAY_GUIDE_SIDE_OFFSET, baseMargin);
        return [
            { kind: 'triangle', points: [left - reach, geometry.centerY, left, geometry.centerY - half, left, geometry.centerY + half], color: GUIDE_COLOR, alpha: strength },
            { kind: 'triangle', points: [right + reach, geometry.centerY, right, geometry.centerY + half, right, geometry.centerY - half], color: GUIDE_COLOR, alpha: strength }
        ];
    }

    const x = clampX(geometry.centerX);
    const top = geometry.bottomY + 10;
    const bottom = top + 18;
    const head = 10;
    return [
        { kind: 'line', x1: x, y1: top, x2: x, y2: bottom, width: 5, color: GUIDE_COLOR, alpha: strength },
        { kind: 'triangle', points: [x, bottom + head, x - 10, bottom, x + 10, bottom], color: GUIDE_COLOR, alpha: strength }
    ];
}
