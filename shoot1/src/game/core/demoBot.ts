import {
    BULLET_RADIUS, ENEMY_RADIUS, GAME_HEIGHT, GAME_WIDTH, PLAYER_RADIUS, PLAYER_SPEED
} from './constants';
import { canPlaceMine, type MineState } from './mine';
import { mineLandingPoint, type MineBody } from './minefield';

// The Title demo's bot (docs/spec/title-demo.md "ボット"). Pure: no randomness and no Phaser.

export const DEMO_LOOKAHEAD_SEC = 0.5;
export const DEMO_SAMPLES = 10;
export const DEMO_BULLET_MARGIN = 25;
export const DEMO_BULLET_WEIGHT = 30000;
export const DEMO_BULLET_CRASH_PENALTY = 1000000;
export const DEMO_ENEMY_MARGIN = 25;
export const DEMO_ENEMY_WEIGHT = 15000;
export const DEMO_ENEMY_CRASH_PENALTY = 500000;
export const DEMO_MINE_HAZARD_RADIUS = 144;
export const DEMO_MINE_MARGIN = 20;
export const DEMO_MINE_WEIGHT = 40000;
export const DEMO_MINE_CRASH_PENALTY = 500000;
export const DEMO_HOME_WEIGHT = 800;
export const DEMO_HOME_Y_RATIO = 0.74;
export const DEMO_ROAM_X_RATIO = 0.30;
export const DEMO_ROAM_X_PERIOD_SEC = 9;
export const DEMO_ROAM_Y_RATIO = 0.08;
export const DEMO_ROAM_Y_PERIOD_SEC = 5.5;
export const DEMO_MINE_PLACE_NEAR_Y = 160;
export const DEMO_MINE_PLACE_FAR_Y = 340;
export const DEMO_MINE_PLACE_DX = 70;
export const DEMO_MINE_PLACE_GAP = 50;
export const DEMO_MINE_PLACE_BULLET_CLEAR = 70;

export type DemoEnemy = { x: number; y: number; vx: number; vy: number };
export type DemoBullet = { x: number; y: number; vx: number; vy: number };
export type DemoMine = { x: number; y: number };

/**
 * The mines as the bot sees them: a mine on the field at its place, a mine still in the air at its landing
 * point (the bot keeps away from where the blast will be, not where the thrown mine passes).
 */
export function demoMineHazards(mines: readonly MineBody[]): DemoMine[] {
    return mines.map((m) => (m.flight ? { x: m.flight.toX, y: m.flight.toY } : { x: m.x, y: m.y }));
}

export type DemoInputState = {
    px: number;
    py: number;
    elapsedSec: number;
    enemies: readonly DemoEnemy[];
    bullets: readonly DemoBullet[];
    mines: readonly DemoMine[];
    mineState: MineState;
};

export type DemoInput = {
    /** A unit vector of one of 16 directions, or (0, 0) to stop. */
    moveX: number;
    moveY: number;
    placeMine: boolean;
};

const BULLET_SAFE = BULLET_RADIUS + PLAYER_RADIUS + DEMO_BULLET_MARGIN;
const BULLET_HIT = BULLET_RADIUS + PLAYER_RADIUS;
const ENEMY_SAFE = ENEMY_RADIUS + PLAYER_RADIUS + DEMO_ENEMY_MARGIN;
const ENEMY_HIT = ENEMY_RADIUS + PLAYER_RADIUS;
const MINE_SAFE = DEMO_MINE_HAZARD_RADIUS + DEMO_MINE_MARGIN;
const MINE_PLACE_CLEAR = DEMO_MINE_HAZARD_RADIUS + DEMO_MINE_PLACE_GAP;

/** Stop first, then angles 0, pi/8, ..., 15pi/8 (screen coordinates, y down). Ties keep the earlier one. */
const DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
    [0, 0],
    ...Array.from({ length: 16 }, (_, k) => {
        const angle = (k * 2 * Math.PI) / 16;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        return [Math.abs(cos) < 1e-9 ? 0 : cos, Math.abs(sin) < 1e-9 ? 0 : sin] as const;
    })
];

function hitPoint(x: number, y: number): { x: number; y: number } {
    return {
        x: Math.max(PLAYER_RADIUS, Math.min(GAME_WIDTH - PLAYER_RADIUS, x)),
        y: Math.max(PLAYER_RADIUS, Math.min(GAME_HEIGHT - PLAYER_RADIUS, y))
    };
}

function penalty(d: number, safe: number, weight: number, crash: number, hit: number): number {
    if (d >= safe) return 0;
    const q = (safe - d) / safe;
    return weight * q * q + (d < hit ? crash : 0);
}

function wantsMine(state: DemoInputState): boolean {
    if (!canPlaceMine(state.mineState, false)) return false;
    const { px, py } = state;
    const enemyNear = state.enemies.some((e) =>
        py - DEMO_MINE_PLACE_FAR_Y < e.y && e.y < py - DEMO_MINE_PLACE_NEAR_Y
        && Math.abs(e.x - px) < DEMO_MINE_PLACE_DX);
    if (!enemyNear) return false;
    // the mine lands MINE_THROW_DISTANCE above the player: keep that landing point clear of other mines (no chain)
    const land = mineLandingPoint(px, py);
    for (const mine of state.mines) {
        if (Math.hypot(land.x - mine.x, land.y - mine.y) < MINE_PLACE_CLEAR) return false;
    }
    for (const bullet of state.bullets) {
        if (Math.hypot(px - bullet.x, py - bullet.y) < DEMO_MINE_PLACE_BULLET_CLEAR) return false;
    }
    return true;
}

export function decideDemoInput(state: DemoInputState): DemoInput {
    const t0 = state.elapsedSec;
    const targetX = GAME_WIDTH / 2
        + GAME_WIDTH * DEMO_ROAM_X_RATIO * Math.sin((2 * Math.PI * t0) / DEMO_ROAM_X_PERIOD_SEC);
    const targetY = GAME_HEIGHT * DEMO_HOME_Y_RATIO
        + GAME_HEIGHT * DEMO_ROAM_Y_RATIO * Math.sin((2 * Math.PI * t0) / DEMO_ROAM_Y_PERIOD_SEC);

    let bestScore = -Infinity;
    let bestX = 0;
    let bestY = 0;
    for (const [dx, dy] of DIRECTIONS) {
        const vx = dx * PLAYER_SPEED;
        const vy = dy * PLAYER_SPEED;
        let score = 0;
        for (let k = 1; k <= DEMO_SAMPLES; k += 1) {
            const t = (DEMO_LOOKAHEAD_SEC * k) / DEMO_SAMPLES;
            const p = hitPoint(state.px + vx * t, state.py + vy * t);
            for (const b of state.bullets) {
                const d = Math.hypot(p.x - (b.x + b.vx * t), p.y - (b.y + b.vy * t));
                score -= penalty(d, BULLET_SAFE, DEMO_BULLET_WEIGHT, DEMO_BULLET_CRASH_PENALTY, BULLET_HIT);
            }
            for (const e of state.enemies) {
                const d = Math.hypot(p.x - (e.x + e.vx * t), p.y - (e.y + e.vy * t));
                score -= penalty(d, ENEMY_SAFE, DEMO_ENEMY_WEIGHT, DEMO_ENEMY_CRASH_PENALTY, ENEMY_HIT);
            }
            for (const m of state.mines) {
                const d = Math.hypot(p.x - m.x, p.y - m.y);
                score -= penalty(d, MINE_SAFE, DEMO_MINE_WEIGHT, DEMO_MINE_CRASH_PENALTY, DEMO_MINE_HAZARD_RADIUS);
            }
        }
        const end = hitPoint(state.px + vx * DEMO_LOOKAHEAD_SEC, state.py + vy * DEMO_LOOKAHEAD_SEC);
        score -= (Math.hypot(end.x - targetX, end.y - targetY) / GAME_HEIGHT) * DEMO_HOME_WEIGHT;
        if (score > bestScore) {
            bestScore = score;
            bestX = dx;
            bestY = dy;
        }
    }
    return { moveX: bestX, moveY: bestY, placeMine: wantsMine(state) };
}
