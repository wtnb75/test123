import { PARAMS } from '../params';
import type { Point } from './layout';
import { Rng, between, shuffle } from './random';
import { outlinePoints, polygonPoints, ringInnerRadius } from './shapeGeometry';
import type { StripeDir } from './stripe';

export type ShapeKind = 'circle' | 'rect' | 'triangle' | 'star' | 'cross' | 'hexagon' | 'ring';
export type DiffKind =
    | 'color'
    | 'move'
    | 'size'
    | 'missing'
    | 'added'
    | 'shape'
    | 'tone'
    | 'sat'
    | 'motion'
    | 'rotate'
    | 'stripeDir'
    | 'background';

export interface Shape {
    kind: ShapeKind;
    x: number;
    y: number;
    size: number;
    hue: number;
    sat: number;
    light: number;
    /** Degrees clockwise from the upright shape (docs/spec/rotate.md); omitted when upright. Rings and circles never carry one. */
    angle?: number;
    /** Stripe direction (docs/spec/stripes.md); omitted when the shape has no stripes. */
    stripe?: StripeDir;
}

/** A difference and its hit circle (panel-local coordinates). */
export interface Diff {
    kind: DiffKind;
    index: number;
    x: number;
    y: number;
    r: number;
}

/** How a difference shape moves in the second picture (docs/spec/motion-mode.md "動き"). */
export type MotionKind = 'speed' | 'direction' | 'circle';

/** How one shape swings in motion mode: the basic line's unit direction and phase, and a difference's trajectory kind. */
export interface ShapeMotion {
    dx: number;
    dy: number;
    phase: number;
    /** The trajectory kind in the second picture; null for a plain shape (the same line swing as the first picture). */
    kind: MotionKind | null;
}

export interface Dot {
    x: number;
    y: number;
    r: number;
}

export interface Stage {
    stage: number;
    /** The shape set both pictures are built from (before the differences are applied). */
    shapes: Shape[];
    /** Indexed like the shape set; null where an 'added' shape is not drawn in the left picture. */
    left: (Shape | null)[];
    /** Aligned with `left` by index; null where a 'missing' shape is not drawn in the right picture. */
    right: (Shape | null)[];
    diffs: Diff[];
    bgHue: number;
    dots: Dot[];
    /** Background difference: index into `dots` of the decoration circle hidden in the right picture. */
    bgDiffDot?: number;
    /** Motion mode only: aligned with `shapes`. Absent in a still stage. */
    motion?: ShapeMotion[];
}

export const SHAPE_KIND_ORDER: readonly ShapeKind[] = ['circle', 'rect', 'triangle', 'star', 'cross', 'hexagon', 'ring'];
const BASE_DIFF_KINDS: readonly DiffKind[] = ['color', 'move', 'size', 'missing', 'added', 'shape'];
const ANGLE_TRIES = 16;
const LIGHT_EPS = 1e-9;

/** The difference kinds a candidate can get at a stage (`si` = stage - 1): the tone kind joins from `toneFromStage` on,
 * the saturation kind from `satFromStage` on when enabled, rotate when enabled. */
export const diffKindsAt = (si: number, rotate = false, sat = false): readonly DiffKind[] => {
    const kinds: DiffKind[] = si + 1 >= PARAMS.toneFromStage ? [...BASE_DIFF_KINDS, 'tone'] : [...BASE_DIFF_KINDS];
    if (sat && si + 1 >= PARAMS.satFromStage) kinds.push('sat');
    if (rotate) kinds.push('rotate');
    return kinds;
};

/** Stripe-enabled sets pick the other kinds with weights so every kind keeps an 8-25% share next to stripeDir.
 * From `satFromDate` on, the saturation kind joins and the rebalanced weights are used (docs/spec/saturation-diff.md). */
const weightedKind = (si: number, rotate: boolean, sat: boolean, rng: Rng): DiffKind => {
    const moveWeight = sat ? PARAMS.stripeSatMoveWeight : PARAMS.stripeMoveWeight;
    const toneWeight = sat ? PARAMS.stripeSatToneWeight : PARAMS.stripeToneWeight;
    const rotateWeight = sat ? PARAMS.stripeSatRotateWeight : PARAMS.stripeRotateWeight;
    const entries: [DiffKind, number][] = BASE_DIFF_KINDS.map((k) => [k, k === 'move' ? moveWeight : 1]);
    if (si + 1 >= PARAMS.toneFromStage) entries.push(['tone', toneWeight]);
    if (sat) entries.push(['sat', PARAMS.stripeSatWeight]);
    if (rotate) entries.push(['rotate', rotateWeight]);
    const total = entries.reduce((sum, [, w]) => sum + w, 0);
    let r = rng() * total;
    for (const [kind, w] of entries) {
        r -= w;
        if (r < 0) return kind;
    }
    return entries[entries.length - 1][0];
};

/** A colour difference: the hue moves by `hueDelta` degrees and the lightness by `lightDelta`, each in its own direction (-1 / +1). */
export const shiftColor = (
    src: Pick<Shape, 'hue' | 'light'>,
    hueDelta: number,
    lightDelta: number,
    hueSign: number,
    lightSign: number,
): { hue: number; light: number } => ({
    hue: (src.hue + hueDelta * hueSign + 360) % 360,
    light: src.light + lightDelta * lightSign,
});

/** `light` moved by `delta` in the direction `sign` (-1 down, +1 up); the opposite direction when that leaves [min, max]. */
export const shiftLight = (light: number, delta: number, sign: number, min: number, max: number): number => {
    const moved = light + sign * delta;
    if (moved >= min - LIGHT_EPS && moved <= max + LIGHT_EPS) return moved;
    return light - sign * delta;
};

/** Saturation difference: `sat` moved by `delta` in the direction `sign` (-1 down, +1 up); the opposite direction when
 * that would leave the shape saturation range (docs/spec/saturation-diff.md). */
export const shiftSat = (sat: number, delta: number, sign: number): number =>
    shiftLight(sat, delta, sign, PARAMS.shapeSat.min, PARAMS.shapeSat.max);

export const clampStage = (stage: number): number => Math.min(Math.max(Math.round(stage), 1), PARAMS.stageCount);

/**
 * The shape kinds that can appear at a stage (`si` = stage - 1): the first `shapeKinds[si]` of the order,
 * plus the ring from `ringFromStage` on when `ring` is set (sets dated on or after `ringFromDate`).
 */
export const kindsAt = (si: number, ring = false): readonly ShapeKind[] => {
    const kinds = SHAPE_KIND_ORDER.slice(0, PARAMS.shapeKinds[si]);
    return ring && si + 1 >= PARAMS.ringFromStage ? [...kinds, 'ring'] : kinds;
};

const makeShapes = (rng: Rng, count: number, sizeMax: number, kinds: readonly ShapeKind[], stripe = false): Shape[] => {
    const shapes: Shape[] = [];
    const pad = sizeMax + PARAMS.shapePadding;
    for (let tries = 0; shapes.length < count && tries < PARAMS.placeAttemptsMax; tries++) {
        const size = between(rng, PARAMS.shapeSizeMin, sizeMax);
        const x = between(rng, pad, PARAMS.panelSize - pad);
        const y = between(rng, pad, PARAMS.panelSize - pad);
        const spaced = shapes.every((s) => Math.hypot(s.x - x, s.y - y) > (s.size + size) * PARAMS.overlapFactor);
        if (!spaced) continue;
        const shape: Shape = {
            kind: kinds[Math.floor(rng() * kinds.length)],
            x,
            y,
            size,
            hue: Math.floor(rng() * 360),
            sat: between(rng, PARAMS.shapeSat.min, PARAMS.shapeSat.max),
            light: between(rng, PARAMS.shapeLight.min, PARAMS.shapeLight.max),
        };
        // Only stripe-enabled sets draw stripe randomness; older sets consume exactly the same random numbers as before.
        if (stripe && rng() < PARAMS.stripeRatio) shape.stripe = rng() < 0.5 ? 'h' : 'v';
        shapes.push(shape);
    }
    return shapes;
};

const makeDots = (rng: Rng): Dot[] =>
    Array.from({ length: PARAMS.bgDots }, () => ({
        x: rng() * PARAMS.panelSize,
        y: rng() * PARAMS.panelSize,
        r: between(rng, PARAMS.bgDotRadius.min, PARAMS.bgDotRadius.max),
    }));

const fitsPanel = (x: number, y: number, size: number): boolean =>
    x - size >= 0 && x + size <= PARAMS.panelSize && y - size >= 0 && y + size <= PARAMS.panelSize;

interface Proposal {
    diff: Diff;
    /** The shape as the right picture shows it; null = not drawn there ('missing'). */
    dst: Shape | null;
    /** 'added': the shape is not drawn in the left picture (it exists only in the right one). */
    hideLeft?: boolean;
}

const sign = (rng: Rng): number => (rng() < 0.5 ? -1 : 1);

/** Picks a direction that keeps the moved shape inside the panel; falls back to heading for the centre. */
const moveTarget = (src: Shape, dist: number, rng: Rng): Point => {
    for (let i = 0; i < ANGLE_TRIES; i++) {
        const ang = rng() * Math.PI * 2;
        const x = src.x + Math.cos(ang) * dist;
        const y = src.y + Math.sin(ang) * dist;
        if (fitsPanel(x, y, src.size)) return { x, y };
    }
    const c = PARAMS.panelSize / 2;
    const ang = Math.atan2(c - src.y, c - src.x);
    return { x: src.x + Math.cos(ang) * dist, y: src.y + Math.sin(ang) * dist };
};

const propose = (si: number, index: number, src: Shape, rng: Rng, rotate = false, ring = false, stripe = false, sat = false, satLight = false): Proposal => {
    // a circle or a ring looks the same at every angle, so it never gets the rotate kind (it keeps the six / seven ordinary kinds)
    const canRotate = rotate && src.kind !== 'circle' && src.kind !== 'ring';
    // only a striped candidate can take the stripe-direction kind; without stripes no random number is drawn
    let kind: DiffKind;
    if (stripe && src.stripe !== undefined && rng() < PARAMS.stripeDirChance) {
        kind = 'stripeDir';
    } else if (stripe) {
        kind = weightedKind(si, canRotate, sat, rng);
    } else {
        const kinds = diffKindsAt(si, canRotate, sat);
        kind = kinds[Math.floor(rng() * kinds.length)];
    }
    const margin = PARAMS.hitMargin;
    if (kind === 'stripeDir') {
        // only the stripe direction changes (h <-> v); position, size, kind, colour and the stripes stay the same
        return {
            dst: { ...src, stripe: src.stripe === 'h' ? 'v' : 'h' },
            diff: { kind, index, x: src.x, y: src.y, r: src.size + margin },
        };
    }
    if (kind === 'color') {
        // the hue and the lightness move together (independent signs); the lightness of a shape (0.4-0.6) never leaves its range
        const hueSign = sign(rng);
        const { hue, light } = shiftColor(src, PARAMS.hueShift[si], PARAMS.colorLightShift, hueSign, sign(rng));
        return { dst: { ...src, hue, light }, diff: { kind, index, x: src.x, y: src.y, r: src.size + margin } };
    }
    if (kind === 'tone') {
        const light = shiftLight(src.light, PARAMS.toneDelta[si], sign(rng), PARAMS.toneLightMin, PARAMS.toneLightMax);
        return { dst: { ...src, light }, diff: { kind, index, x: src.x, y: src.y, r: src.size + margin } };
    }
    if (kind === 'sat') {
        // the saturation moves; hue and everything else stay. From `satLightFromDate` on the lightness moves too, with
        // its own independent sign; earlier sets draw no extra random number (docs/spec/saturation-diff.md)
        const nextSat = shiftSat(src.sat, PARAMS.satDelta[si], sign(rng));
        const dst: Shape = { ...src, sat: nextSat };
        if (satLight) dst.light = src.light + PARAMS.satLightDelta * sign(rng);
        return { dst, diff: { kind, index, x: src.x, y: src.y, r: src.size + margin } };
    }
    if (kind === 'move') {
        const dist = PARAMS.moveDist[si];
        const to = moveTarget(src, dist, rng);
        return {
            dst: { ...src, x: to.x, y: to.y },
            diff: { kind, index, x: (src.x + to.x) / 2, y: (src.y + to.y) / 2, r: src.size + margin + dist / 2 },
        };
    }
    if (kind === 'size') {
        let size = src.size * (1 + PARAMS.scaleDelta[si] * sign(rng));
        if (!fitsPanel(src.x, src.y, size)) size = src.size * (1 - PARAMS.scaleDelta[si]);
        return {
            dst: { ...src, size },
            diff: { kind, index, x: src.x, y: src.y, r: Math.max(src.size, size) + margin },
        };
    }
    if (kind === 'added') {
        // the mirror of 'missing': the right picture keeps the shape as it is, the left one does not draw it
        return { dst: { ...src }, hideLeft: true, diff: { kind, index, x: src.x, y: src.y, r: src.size + margin } };
    }
    if (kind === 'shape') {
        // only the form changes, to one of the kinds of this stage other than the current one; the bounding square (2 * size) stays the same
        const others = kindsAt(si, ring).filter((k) => k !== src.kind);
        const swapped = others[Math.floor(rng() * others.length)];
        return { dst: { ...src, kind: swapped }, diff: { kind, index, x: src.x, y: src.y, r: src.size + margin } };
    }
    if (kind === 'rotate') {
        // the second picture turns the shape by one of the allowed angles, clockwise or anticlockwise; the bounding square stays the same
        const degrees = PARAMS.rotateAngles[Math.floor(rng() * PARAMS.rotateAngles.length)];
        return {
            dst: { ...src, angle: degrees * sign(rng) },
            diff: { kind, index, x: src.x, y: src.y, r: src.size + margin },
        };
    }
    return { dst: null, diff: { kind, index, x: src.x, y: src.y, r: src.size + margin } };
};

/** Hit circles never overlap; `pad` is extra room each circle may move (motion mode: twice the amplitude between two centres). */
const apart = (a: Diff, b: Diff, pad = 0): boolean => Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r + pad;

/** Differences wanted at a stage: the table value, but never more than there are shapes. */
const wantedDiffs = (si: number, shapeCount: number): number => Math.min(PARAMS.diffCounts[si], shapeCount);

const inPolygon = (points: readonly Point[], x: number, y: number): boolean => {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const a = points[i];
        const b = points[j];
        if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
};

/** Whether the upright left-picture shape covers a panel-local point (left shapes carry no angle). */
const shapeCovers = (s: Shape, x: number, y: number): boolean => {
    const dx = x - s.x;
    const dy = y - s.y;
    if (s.kind === 'circle') return dx * dx + dy * dy <= s.size * s.size;
    if (s.kind === 'ring') {
        const d2 = dx * dx + dy * dy;
        const inner = ringInnerRadius(s.size);
        return d2 <= s.size * s.size && d2 >= inner * inner;
    }
    const points = s.kind === 'rect' || s.kind === 'triangle' ? outlinePoints(s.kind, s.size) : polygonPoints(s.kind, s.size);
    return inPolygon(points, dx, dy);
};

/**
 * Index of a decoration dot that can carry the background difference: its hit circle fits inside the panel
 * (no cut-off dot) and its centre is not covered by a shape or another decoration dot (so its disappearance is
 * visible on the left picture), or -1.
 */
const chooseBgDot = (dots: readonly Dot[], shapes: readonly Shape[], rng: Rng): number => {
    const candidates: number[] = [];
    dots.forEach((d, i) => {
        const r = d.r + PARAMS.hitMargin;
        const inPanel = d.x - r >= 0 && d.x + r <= PARAMS.panelSize && d.y - r >= 0 && d.y + r <= PARAMS.panelSize;
        const underDot = dots.some((o, j) => j !== i && Math.hypot(o.x - d.x, o.y - d.y) <= o.r);
        if (inPanel && !underDot && !shapes.some((s) => shapeCovers(s, d.x, d.y))) candidates.push(i);
    });
    if (candidates.length === 0) return -1;
    return candidates[Math.floor(rng() * candidates.length)];
};

const buildPicture = (stage: number, rng: Rng, rotate = false, background = false, ring = false, stripe = false, sat = false, satLight = false): Stage => {
    const si = stage - 1;
    // stripes stay out of stages before `stripeFromStage` (and out of everything when the flag is off)
    const stripeOn = stripe && stage >= PARAMS.stripeFromStage;
    // the saturation difference stays out of stages before `satFromStage` (and out of everything when the flag is off)
    const satOn = sat && stage >= PARAMS.satFromStage;
    const shapes = makeShapes(rng, PARAMS.shapeCounts[si], PARAMS.shapeSizeMax[si], kindsAt(si, ring), stripeOn);
    const left: (Shape | null)[] = shapes.map((s) => ({ ...s }));
    const right: (Shape | null)[] = shapes.map((s) => ({ ...s }));
    const diffs: Diff[] = [];
    const want = wantedDiffs(si, shapes.length);
    const withBg = background && stage >= PARAMS.bgDiffFromStage;
    let dots: Dot[] | null = null;
    let bgDot = -1;
    let bgDiff: Diff | null = null;
    if (withBg) {
        dots = makeDots(rng);
        bgDot = chooseBgDot(dots, shapes, rng);
        if (bgDot >= 0) {
            const d = dots[bgDot];
            bgDiff = { kind: 'background', index: -(bgDot + 1), x: d.x, y: d.y, r: d.r + PARAMS.hitMargin };
        }
    }
    const shapeWant = want - (bgDiff ? 1 : 0);
    for (const index of shuffle(shapes.map((_, i) => i), rng)) {
        if (diffs.length >= shapeWant) break;
        const p = propose(si, index, shapes[index], rng, rotate, ring, stripeOn, satOn, satOn && satLight);
        if (bgDiff && !apart(bgDiff, p.diff)) continue;
        if (!diffs.every((d) => apart(d, p.diff))) continue;
        right[index] = p.dst;
        if (p.hideLeft) left[index] = null;
        diffs.push(p.diff);
    }
    if (bgDiff) diffs.push(bgDiff);
    const bgHue = Math.floor(rng() * 360);
    const finalDots = dots ?? makeDots(rng);
    const result: Stage = { stage, shapes, left, right, diffs, bgHue, dots: finalDots };
    if (bgDot >= 0) result.bgDiffDot = bgDot;
    return result;
};

/**
 * Motion mode: the same shape set, every shape swinging along its own direction; a difference shape moves in the second
 * picture along its kind's trajectory (faster swing, a direction turned 90 degrees, or a circle). Every trajectory stays
 * within the amplitude of home, so circles grown by twice the amplitude never overlap even while the shapes move.
 */
const buildMotionPicture = (stage: number, rng: Rng): Stage => {
    const si = stage - 1;
    const shapes = makeShapes(rng, PARAMS.shapeCounts[si], PARAMS.shapeSizeMax[si], kindsAt(si));
    const motion: ShapeMotion[] = shapes.map(() => {
        const ang = rng() * Math.PI * 2;
        return { dx: Math.cos(ang), dy: Math.sin(ang), phase: rng() * Math.PI * 2, kind: null };
    });
    const wantedKinds: readonly MotionKind[] = PARAMS.motion.kinds[si];
    const diffs: Diff[] = [];
    const want = wantedDiffs(si, shapes.length);
    for (const index of shuffle(shapes.map((_, i) => i), rng)) {
        if (diffs.length >= want) break;
        const s = shapes[index];
        const diff: Diff = { kind: 'motion', index, x: s.x, y: s.y, r: s.size + PARAMS.hitMargin };
        if (!diffs.every((d) => apart(d, diff, PARAMS.motion.amplitude * 2))) continue;
        motion[index].kind = wantedKinds[Math.floor(rng() * wantedKinds.length)];
        diffs.push(diff);
    }
    const bgHue = Math.floor(rng() * 360);
    return {
        stage,
        shapes,
        left: shapes.map((s) => ({ ...s })),
        right: shapes.map((s) => ({ ...s })),
        diffs,
        bgHue,
        dots: makeDots(rng),
        motion,
    };
};

/**
 * Builds the pictures of one stage from `rng`. Differences are chosen so their hit circles never overlap;
 * when too few fit, the whole picture is rebuilt (up to `regenMax` times) and the best attempt is kept.
 * `rotate` enables the rotation kind on still pictures (sets dated on or after `rotateFromDate`), `background`
 * allows one background difference (dated on or after `bgDiffFromDate`), `ring` mixes in the ring shape from
 * `ringFromStage` on (dated on or after `ringFromDate`), `stripe` adds stripes and the stripe-direction kind
 * from `stripeFromStage` on (dated on or after `stripeFromDate`), `sat` adds the saturation kind from
 * `satFromStage` on (dated on or after `satFromDate`), and `satLight` also shifts the lightness of a saturation
 * difference (dated on or after `satLightFromDate`); motion mode ignores any of them.
 */
export const generateStage = (
    stage: number,
    rng: Rng,
    motion = false,
    rotate = false,
    background = false,
    ring = false,
    stripe = false,
    sat = false,
    satLight = false,
): Stage => {
    const s = clampStage(stage);
    const build = motion
        ? buildMotionPicture
        : (stageNo: number, source: Rng) => buildPicture(stageNo, source, rotate, background, ring, stripe, sat, satLight);
    let best = build(s, rng);
    for (let i = 1; i <= PARAMS.regenMax && best.diffs.length < wantedDiffs(s - 1, best.left.length); i++) {
        const next = build(s, rng);
        if (next.diffs.length > best.diffs.length) best = next;
    }
    return best;
};
