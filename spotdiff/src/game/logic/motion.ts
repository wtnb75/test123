import { PARAMS } from '../params';
import type { Diff, Shape, ShapeMotion, Stage } from './generate';

/** The picture a position is asked for: 0 = the first (left / top) picture, 1 = the second (right / bottom) one. */
export type Side = 0 | 1;

export interface Offset {
    x: number;
    y: number;
}

/**
 * Where a motion shape is, relative to its home position, `tMs` after the stage began on `side`. Every shape swings
 * along the line `(dx, dy)` as `amplitude * sin(2π * t / period + phase)`; a difference shape in the second picture
 * follows its kind instead: `speed` swings at `fastRatio` times that rate, `direction` swings along the line turned
 * 90 degrees `(-dy, dx)`, and `circle` goes round a circle of radius `amplitude` at `(cos, sin)` of the angle.
 */
export const shapeOffset = (m: ShapeMotion, side: Side, tMs: number, out: Offset): Offset => {
    const A = PARAMS.motion.amplitude;
    const turn = (2 * Math.PI * tMs) / PARAMS.motion.periodMs;
    if (side === 1 && m.kind === 'circle') {
        out.x = A * Math.cos(turn + m.phase);
        out.y = A * Math.sin(turn + m.phase);
        return out;
    }
    let dx = m.dx;
    let dy = m.dy;
    let angle = turn + m.phase;
    if (side === 1 && m.kind === 'speed') angle = PARAMS.motion.fastRatio * turn + m.phase;
    else if (side === 1 && m.kind === 'direction') {
        dx = -m.dy;
        dy = m.dx;
    }
    const d = A * Math.sin(angle);
    out.x = dx * d;
    out.y = dy * d;
    return out;
};

const scratch: Offset = { x: 0, y: 0 };

/**
 * The shapes of one picture at time `tMs` (a still stage: the picture as it is). In motion mode `out` is filled in place
 * (its shape objects are reused) so that a per-frame redraw allocates nothing once `out` has the right length.
 */
export const shapesAt = (stage: Stage, side: Side, tMs: number, out: (Shape | null)[]): readonly (Shape | null)[] => {
    const base = side === 0 ? stage.left : stage.right;
    const motion = stage.motion;
    if (!motion) return base;
    out.length = base.length;
    for (let i = 0; i < base.length; i++) {
        const s = base[i];
        if (!s) {
            out[i] = null;
            continue;
        }
        shapeOffset(motion[i], side, tMs, scratch);
        const o = out[i];
        if (o) Object.assign(o, s, { x: s.x + scratch.x, y: s.y + scratch.y });
        else out[i] = { ...s, x: s.x + scratch.x, y: s.y + scratch.y };
    }
    return out;
};

/**
 * Difference `i`'s hit circle in one picture at time `tMs`: it follows its shape. A still stage returns the difference itself;
 * otherwise `out` is filled in place and returned.
 */
export const diffAt = (stage: Stage, i: number, side: Side, tMs: number, out: Diff): Diff => {
    const d = stage.diffs[i];
    const motion = stage.motion;
    if (!motion) return d;
    shapeOffset(motion[d.index], side, tMs, scratch);
    out.kind = d.kind;
    out.index = d.index;
    out.r = d.r;
    out.x = d.x + scratch.x;
    out.y = d.y + scratch.y;
    return out;
};

/** All hit circles in one picture at time `tMs` (a new array: for the rare tap, not for a per-frame call). */
export const diffsAt = (stage: Stage, side: Side, tMs: number): Diff[] =>
    stage.diffs.map((_, i) => ({ ...diffAt(stage, i, side, tMs, { kind: 'motion', index: 0, x: 0, y: 0, r: 0 }) }));
