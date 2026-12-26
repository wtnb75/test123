import { PX_PER_METER, type StageDef, STAGE_WALLS, WALL_H } from '../params';

/** Axis-aligned rectangle in world coordinates: (x, y) is the top-left corner and y grows downward. */
export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** A fixed solid wall of a stage (world coordinates). */
export type Wall = Rect;

/** The fixed walls of a stage in world coordinates; empty on stage 1 (docs/spec/stages.md "壁"). */
export function wallsFor(stage: StageDef, startY: number): Wall[] {
    return (STAGE_WALLS[stage.number] ?? []).map((d) => ({
        x: d.x,
        y: startY - d.topMeters * PX_PER_METER,
        w: d.w,
        h: WALL_H,
    }));
}

/** True when two rectangles overlap with positive area (touching edges do not overlap). */
export function rectsOverlap(a: Rect, b: Rect): boolean {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** Squared distance from a point to a rectangle (0 when inside or on the edge). */
function distanceSqToRect(px: number, py: number, r: Rect): number {
    const dx = Math.max(r.x - px, 0, px - (r.x + r.w));
    const dy = Math.max(r.y - py, 0, py - (r.y + r.h));
    return dx * dx + dy * dy;
}

/** Squared distance from a point to the segment (ax, ay) - (bx, by). */
function distanceSqToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
    const qx = ax + t * dx;
    const qy = ay + t * dy;
    return (px - qx) ** 2 + (py - qy) ** 2;
}

/** Whether the segment (ax, ay) - (bx, by) crosses or touches the rectangle (Liang-Barsky clipping). */
function segmentIntersectsRect(ax: number, ay: number, bx: number, by: number, r: Rect): boolean {
    let t0 = 0;
    let t1 = 1;
    const dx = bx - ax;
    const dy = by - ay;
    const p = [-dx, dx, -dy, dy];
    const q = [ax - r.x, r.x + r.w - ax, ay - r.y, r.y + r.h - ay];
    for (let i = 0; i < 4; i++) {
        if (p[i] === 0) {
            if (q[i] < 0) return false;
            continue;
        }
        const t = q[i] / p[i];
        if (p[i] < 0) {
            if (t > t1) return false;
            if (t > t0) t0 = t;
        } else {
            if (t < t0) return false;
            if (t < t1) t1 = t;
        }
    }
    return true;
}

/**
 * True when a circle of `radius` moving from (ax, ay) to (bx, by) touches the rectangle at any point:
 * the segment crosses/touches it, either endpoint disc overlaps it, or a rectangle corner is within the radius
 * of the segment.
 */
export function sweptCircleTouchesRect(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    rect: Rect,
    radius: number,
): boolean {
    if (segmentIntersectsRect(ax, ay, bx, by, rect)) return true;
    const r2 = radius * radius;
    if (distanceSqToRect(ax, ay, rect) <= r2 || distanceSqToRect(bx, by, rect) <= r2) return true;
    const corners: [number, number][] = [
        [rect.x, rect.y],
        [rect.x + rect.w, rect.y],
        [rect.x, rect.y + rect.h],
        [rect.x + rect.w, rect.y + rect.h],
    ];
    for (const [cx, cy] of corners) {
        if (distanceSqToSegment(cx, cy, ax, ay, bx, by) <= r2) return true;
    }
    return false;
}

/** True when a circle of `radius` moving from (ax, ay) to (bx, by) touches any of the walls. */
export function sweptCircleTouchesWalls(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    walls: readonly Wall[],
    radius: number,
): boolean {
    return walls.some((w) => sweptCircleTouchesRect(ax, ay, bx, by, w, radius));
}
