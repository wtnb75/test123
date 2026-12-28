import {
    GAME_HEIGHT, GAME_WIDTH, KILL_POPUP_HALF_WIDTH, KILL_POPUP_LINE, KILL_POPUP_MARGIN_BOTTOM, KILL_POPUP_MIN_Y,
    KILL_POPUP_OFFSET_Y, KILL_SCORE_BULLET, KILL_SCORE_ENEMY, KILL_SCORE_TOUGH, SCORE_MULTIPLIER
} from './constants';
import type { Explosion } from './minefield';
import { calcScore } from './physics';

// The score of a run (survival time plus what the mines removed) and where its "+N" popups go.

export type ScoreState = { blastPoints: number };

export type ScoredExplosion = Pick<Explosion, 'removedEnemies' | 'removedBulletIds' | 'chainCount'>;

export type Point = { x: number; y: number };

export function createScoreState(): ScoreState {
    return { blastPoints: 0 };
}

/** Points of one explosion: enemies and bullets it removed, times (1 + chain count). A tough enemy is worth more. */
export function explosionPoints(ex: ScoredExplosion): number {
    let enemyPoints = 0;
    for (const enemy of ex.removedEnemies) {
        enemyPoints += enemy.kind === 'tough' ? KILL_SCORE_TOUGH : KILL_SCORE_ENEMY;
    }
    const base = enemyPoints + ex.removedBulletIds.length * KILL_SCORE_BULLET;
    return base * (1 + ex.chainCount);
}

/** Adds one explosion to the run and returns its points. */
export function addExplosionScore(state: ScoreState, ex: ScoredExplosion): number {
    const points = explosionPoints(ex);
    state.blastPoints += points;
    return points;
}

export function totalScore(state: ScoreState, elapsedMs: number): number {
    return calcScore(elapsedMs, SCORE_MULTIPLIER) + state.blastPoints;
}

/**
 * Where the popup of an explosion at (x, y) starts: just below it, kept on screen and clear of the HUD, and moved
 * a line down or up (nearest first) off the popups already placed. With no free line it stays where it wanted.
 */
export function placeKillPopup(x: number, y: number, taken: readonly Point[]): Point {
    const maxY = GAME_HEIGHT - KILL_POPUP_MARGIN_BOTTOM;
    const px = Math.min(Math.max(x, KILL_POPUP_HALF_WIDTH), GAME_WIDTH - KILL_POPUP_HALF_WIDTH);
    const py = Math.min(Math.max(y + KILL_POPUP_OFFSET_Y, KILL_POPUP_MIN_Y), maxY);
    const isFree = (cy: number) => cy >= KILL_POPUP_MIN_Y && cy <= maxY && taken.every(
        (t) => Math.abs(t.x - px) >= KILL_POPUP_HALF_WIDTH * 2 || Math.abs(t.y - cy) >= KILL_POPUP_LINE
    );
    if (isFree(py)) return { x: px, y: py };
    for (let step = KILL_POPUP_LINE; step <= maxY - KILL_POPUP_MIN_Y; step += KILL_POPUP_LINE) {
        if (isFree(py + step)) return { x: px, y: py + step };
        if (isFree(py - step)) return { x: px, y: py - step };
    }
    return { x: px, y: py };
}
