import { ARMORED_SHIELD_HALF_ANGLE } from './constants';
import type { Point } from './geometry';

/** Slack for the arc's boundary, which counts as shielded. */
const ANGLE_EPSILON = 1e-9;

/**
 * Whether the direction from an armored enemy's centre to `from` is within its shield. The shield is fixed
 * facing screen-down, whatever the enemy and the player do (docs/spec/armored.md).
 */
export function shieldBlocks(centre: Point, from: Point, halfAngle = ARMORED_SHIELD_HALF_ANGLE): boolean {
    const dx = from.x - centre.x;
    const dy = from.y - centre.y;
    // The angle away from straight down, 0 to π.
    const off = Math.abs(Math.atan2(dx, dy));
    return off <= halfAngle + ANGLE_EPSILON;
}

/**
 * Where a bullet entered the circle of radius `reach` around `centre`: back along its heading from where it
 * is now (inside the circle). A long frame can carry it past the centre, so its position alone would not do.
 * It goes back at most `travel`, this frame's movement: a bullet fired from inside the circle started there.
 */
export function contactPoint(bullet: Point & { heading: number }, centre: Point, reach: number, travel: number): Point {
    const cos = Math.cos(bullet.heading);
    const sin = Math.sin(bullet.heading);
    const px = bullet.x - centre.x;
    const py = bullet.y - centre.y;
    const along = px * cos + py * sin;
    const back = Math.min(travel, along + Math.sqrt(Math.max(0, along * along - (px * px + py * py) + reach * reach)));
    return { x: bullet.x - back * cos, y: bullet.y - back * sin };
}
