// The tap and left/right drag guide as plain data and timing: no Phaser here, so the motion, the
// show/hide rules and the marks can be tested without a browser.

/** When the guide's phases run and how it appears and disappears. Times are milliseconds. */
export interface GuideTiming {
    /** Length of the drag (left-right) phase of a cycle. */
    dragMs: number;
    /** Length of the tap phase of a cycle. */
    tapMs: number;
    /** Length of one tap inside the tap phase (default: tapMs, one tap per cycle). */
    tapPeriodMs?: number;
    /** How long the guide shows. */
    showMs: number;
    /** Linear fade-out ending at showMs (default 0: disappears at showMs without fading). */
    fadeMs?: number;
    /** Hide as soon as the player acts (default true). */
    dismissOnAction?: boolean;
    /** Opacity while fully shown, before the fade (default 1). */
    maxAlpha?: number;
}

/** How far the finger and the marks travel, in logical px. */
export interface GuideGeometry {
    /** Finger offset either side of the centre during the drag phase. */
    slideHalf: number;
    /** Half length of the drag track. */
    trackHalf: number;
    /** Tap ripple radius at the start and the end of a tap. */
    ringMin: number;
    ringMax: number;
}

/** The pointing hand and its halo ring, in logical px. */
export interface GuideFinger {
    /** Hand size, as passed to `addHand` (the fingertip is the finger's position). */
    size: number;
    /** Hand rotation in radians (default 0, hanging down from the fingertip). */
    angle?: number;
    /** Halo ring radius around the fingertip. */
    ring: number;
    ringWidth: number;
    ringAlpha: number;
    /** Hand opacity before the guide's overall alpha (default 1). */
    alpha?: number;
}

/** The drag track line and its two end arrows. */
export interface GuideTrack {
    width: number;
    alpha: number;
    arrowAlpha: number;
    /** Arrow head length and half width. */
    arrowHead: number;
    arrowHalf: number;
}

/** The up arrow shown above the finger in the tap phase (px). */
export interface GuideArrow {
    /** Distance from the centre to the arrow base at rest. */
    offset: number;
    /** How far the arrow lifts at the peak of a tap. */
    lift: number;
    head: number;
    half: number;
    /** Length of the stem below the arrow head. */
    stem: number;
    width: number;
}

/** The guide's look, in logical px. */
export interface GuideStyle {
    /** How far the finger is pushed down at the peak of a tap. */
    pressDepth: number;
    finger: GuideFinger;
    track: GuideTrack;
    tapRingWidth: number;
    tapRingAlpha: number;
    /** Up arrow above the finger in the tap phase (omitted when the guide has no arrow). */
    tapArrow?: GuideArrow;
}

/** Everything a guide needs: timing, motion and look. */
export interface GuideParams {
    timing: GuideTiming;
    geometry: GuideGeometry;
    style: GuideStyle;
}

export type GuidePhase = 'drag' | 'tap';

/** One frame of the guide's motion and opacity. */
export interface GuideFrame {
    phase: GuidePhase;
    /** Progress through the phase (through the current tap in the tap phase), 0 to 1. */
    progress: number;
    /** Finger offset along x (px): slides in the drag phase, 0 in the tap phase. */
    fingerX: number;
    /** How deep the finger is pressed in the tap phase (0 at rest, 1 at the tap). */
    press: number;
    /** Radius of the expanding tap ring in the tap phase. */
    ringRadius: number;
    /** Opacity of the tap ring within a tap: 1 at the tap, falling to 0. */
    ringAlpha: number;
    /** Overall opacity of the guide (includes the maximum opacity and the end fade). */
    alpha: number;
}

/** A mark drawn by the guide's view, in logical px. The colour is always white. */
export type GuideMark =
    | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; width: number; alpha: number }
    | {
        kind: 'triangle';
        points: readonly [number, number, number, number, number, number];
        alpha: number;
    }
    | { kind: 'ring'; x: number; y: number; r: number; width: number; alpha: number }
    | { kind: 'hand'; x: number; y: number; alpha: number };

const fadeAt = (elapsedMs: number, timing: GuideTiming): number => {
    const fadeMs = timing.fadeMs ?? 0;
    if (fadeMs <= 0) return 1;
    const fadeStart = timing.showMs - fadeMs;
    if (elapsedMs <= fadeStart) return 1;
    if (elapsedMs >= timing.showMs) return 0;
    return (timing.showMs - elapsedMs) / fadeMs;
};

/**
 * The guide's motion and opacity at `elapsedMs`: the finger slides sinusoidally along the track in the
 * drag phase, then taps (with an expanding ring) in the tap phase, repeating every cycle.
 */
export function guideFrameAt(elapsedMs: number, params: GuideParams): GuideFrame {
    const { timing, geometry } = params;
    const cycleMs = timing.dragMs + timing.tapMs;
    const raw = elapsedMs % cycleMs;
    const t = raw < 0 ? raw + cycleMs : raw;
    const alpha = (timing.maxAlpha ?? 1) * fadeAt(elapsedMs, timing);
    if (t < timing.dragMs) {
        const u = t / timing.dragMs;
        return {
            phase: 'drag',
            progress: u,
            fingerX: geometry.slideHalf * Math.sin(2 * Math.PI * u),
            press: 0,
            ringRadius: 0,
            ringAlpha: 0,
            alpha,
        };
    }
    const tapPeriodMs = timing.tapPeriodMs ?? timing.tapMs;
    const u = ((t - timing.dragMs) % tapPeriodMs) / tapPeriodMs;
    return {
        phase: 'tap',
        progress: u,
        fingerX: 0,
        press: Math.sin(Math.PI * u),
        ringRadius: geometry.ringMin + (geometry.ringMax - geometry.ringMin) * u,
        ringAlpha: 1 - u,
        alpha,
    };
}

/**
 * The guide's show/hide state: its own elapsed time (which stands still while `advance` says the
 * guide is not running, e.g. while paused), the player's action and the show time / fade.
 */
export class GestureGuide {
    private elapsed = 0;
    private acted = false;

    constructor(private readonly params: GuideParams) {}

    /** Milliseconds of guide time so far (only advances while active). */
    get elapsedMs(): number {
        return this.elapsed;
    }

    /** Whether the guide is showing: not dismissed and before the show time ends. */
    get visible(): boolean {
        const dismissed = this.acted && (this.params.timing.dismissOnAction ?? true);
        return !dismissed && this.elapsed < this.params.timing.showMs;
    }

    /**
     * Advances the guide by `dtMs`. While `active` is false (paused, or not being played) the time
     * stands still.
     */
    advance(dtMs: number, active = true): void {
        if (active) this.elapsed += dtMs;
    }

    /** The player acted; hides the guide at once when `dismissOnAction` is on. */
    act(): void {
        this.acted = true;
    }

    /** The current frame, or null while the guide is not showing. */
    frame(): GuideFrame | null {
        return this.visible ? guideFrameAt(this.elapsed, this.params) : null;
    }
}

/**
 * The marks of a guide frame centred at (cx, cy): the drag track and its arrows, or the tap ring and
 * up arrow, then the finger's halo ring and the pointing hand.
 */
export function guideMarks(frame: GuideFrame, cx: number, cy: number, params: GuideParams): GuideMark[] {
    const { style } = params;
    const a = frame.alpha;
    const marks: GuideMark[] = [];
    if (frame.phase === 'drag') {
        const half = params.geometry.trackHalf;
        const { width, alpha, arrowAlpha, arrowHead, arrowHalf } = style.track;
        marks.push(
            { kind: 'line', x1: cx - half, y1: cy, x2: cx + half, y2: cy, width, alpha: alpha * a },
            {
                kind: 'triangle',
                points: [cx - half - arrowHead, cy, cx - half, cy - arrowHalf, cx - half, cy + arrowHalf],
                alpha: arrowAlpha * a,
            },
            {
                kind: 'triangle',
                points: [cx + half + arrowHead, cy, cx + half, cy + arrowHalf, cx + half, cy - arrowHalf],
                alpha: arrowAlpha * a,
            },
        );
    } else {
        if (frame.ringAlpha > 0) {
            marks.push({
                kind: 'ring', x: cx, y: cy, r: frame.ringRadius, width: style.tapRingWidth,
                alpha: style.tapRingAlpha * frame.ringAlpha * a,
            });
        }
        const arrow = style.tapArrow;
        if (arrow) {
            const baseY = cy - arrow.offset - arrow.lift * frame.press;
            marks.push(
                { kind: 'line', x1: cx, y1: cy - arrow.stem, x2: cx, y2: baseY, width: arrow.width, alpha: a },
                {
                    kind: 'triangle',
                    points: [cx, baseY - arrow.head, cx - arrow.half, baseY, cx + arrow.half, baseY],
                    alpha: a,
                },
            );
        }
    }
    const fx = cx + frame.fingerX;
    const fy = cy + style.pressDepth * frame.press;
    const { finger } = style;
    marks.push(
        {
            kind: 'ring', x: fx, y: fy, r: finger.ring, width: finger.ringWidth,
            alpha: finger.ringAlpha * a,
        },
        { kind: 'hand', x: fx, y: fy, alpha: (finger.alpha ?? 1) * a },
    );
    return marks;
}
