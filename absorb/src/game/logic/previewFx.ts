import { PREVIEW_RING_MARGIN } from './constants';
import type { Enemy } from './enemy';
import { distanceSq } from './geometry';
import { shortfall, type World } from './world';

/**
 * The enemies a release of the current stock would finish, for the preview rings. Same rules as the
 * first two steps of `World.assignTargets`: on-screen enemies nearest the player first, each given
 * its shortfall from what is left. An enemy counts only when it was short (shortfall >= 1) and got
 * all of it; the first enemy that cannot be filled ends the list, since nothing is left for the
 * ones behind it. The surplus round-robin is not used. Read-only: the world is not touched.
 *
 * `out` receives the result and `scratch` holds the sorted candidates; both are cleared and refilled
 * so a caller drawing every frame allocates nothing.
 */
export function previewKills(world: World, out: Enemy[], scratch: Enemy[]): Enemy[] {
    out.length = 0;
    scratch.length = 0;
    let left = world.stock;
    if (left <= 0) return out;
    const p = world.player;
    for (const e of world.enemies) {
        if (!world.isTargetable(e)) continue;
        // Insertion keeps the candidates nearest-first (ties stay in enemy order, like a stable sort).
        const d = distanceSq(e.x, e.y, p.x, p.y);
        let i = scratch.length;
        scratch.push(e);
        while (i > 0 && distanceSq(scratch[i - 1].x, scratch[i - 1].y, p.x, p.y) > d) {
            scratch[i] = scratch[i - 1];
            i--;
        }
        scratch[i] = e;
    }
    for (const e of scratch) {
        const need = shortfall(e);
        if (need === 0) continue;
        if (need > left) break;
        left -= need;
        out.push(e);
    }
    return out;
}

/** Radius of the preview ring around an enemy: its hit radius plus the margin. */
export function previewRingRadius(e: Enemy): number {
    return e.radius + PREVIEW_RING_MARGIN;
}
