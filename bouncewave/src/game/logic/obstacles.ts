// The blocks in the middle of the field (pure; no Phaser). See docs/spec/obstacles.md.
import {
    OBSTACLE_FIRST_WAVE,
    OBSTACLE_HEIGHT,
    OBSTACLE_OFFSET_X,
    OBSTACLE_WIDTH,
    SCREEN_WIDTH,
} from '../params';
import { formationBottom, rowsForWave, type Formation } from './formation';
import { bounceOffRect, type Ball, type Rect } from './physics';

/** Floating-point slack when comparing a block's top with the formation bottom (as for the danger line). */
const EPSILON = 0.001;

/**
 * The blocks placed when `wave` starts: none before OBSTACLE_FIRST_WAVE, otherwise two blocks mirrored around
 * the screen centre, halfway between the spawned formation's bottom and the danger line.
 */
export function obstaclesForWave(wave: number, dangerY: number): Rect[] {
    if (wave < OBSTACLE_FIRST_WAVE) return [];
    const y = (formationBottom(rowsForWave(wave)) + dangerY) / 2;
    const cx = SCREEN_WIDTH / 2;
    return [
        { x: cx - OBSTACLE_OFFSET_X, y, w: OBSTACLE_WIDTH, h: OBSTACLE_HEIGHT },
        { x: cx + OBSTACLE_OFFSET_X, y, w: OBSTACLE_WIDTH, h: OBSTACLE_HEIGHT },
    ];
}

/**
 * Bounces an own ball off the blocks, left to right, with the enemy rectangle's rule. Enemy balls pass through.
 */
export function bounceOffObstacles(b: Ball, obstacles: readonly Rect[]): void {
    if (b.owner !== 'mine') return;
    for (const rc of obstacles) bounceOffRect(b, rc);
}

/** Lowest bottom edge of the formation: living enemies and those waiting to return to their cells. */
function formationBottomOf(f: Formation): number {
    let bottom = -Infinity;
    for (const e of f.enemies) bottom = Math.max(bottom, e.rect.y + e.rect.h / 2);
    for (const { enemy } of f.fallen) bottom = Math.max(bottom, enemy.rect.y + enemy.rect.h / 2);
    return bottom;
}

/**
 * Drops every block whose top edge the descending formation has reached (the formation crushes it). Returns the
 * same array when none is crushed, so a view can tell whether to redraw by the reference.
 */
export function crushObstacles(obstacles: Rect[], formation: Formation): Rect[] {
    const bottom = formationBottomOf(formation);
    let kept = 0;
    for (const rc of obstacles) if (bottom + EPSILON < rc.y - rc.h / 2) kept += 1;
    if (kept === obstacles.length) return obstacles;
    const left: Rect[] = [];
    for (const rc of obstacles) if (bottom + EPSILON < rc.y - rc.h / 2) left.push(rc);
    return left;
}
