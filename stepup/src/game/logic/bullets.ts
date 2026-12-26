import {
    BULLET_OFFSCREEN,
    BULLET_R,
    BULLET_X_MARGIN,
    FIRST_SPAWN_DELAY,
    HOMING_TURN_RATE,
    HOMING_TURN_SEC,
    PLAYER_H,
    PLAYER_W,
    SCREEN_WIDTH,
    type StageDef,
    WARN_BACK,
    WARN_HALF_W,
    WARN_HOMING_R,
    WARN_TIME,
    WARN_TIP,
    WARN_Y,
} from '../params';
import { bulletSpeed, bulletsPerSpawn, homingChance, pickBulletVx, spawnInterval } from './difficulty';
import type { Player } from './physics';
import { FIRST_STAGE } from './stages';
import { sweptCircleTouchesWalls, type Wall } from './walls';

export interface Bullet {
    x: number;
    y: number;
    vx: number;
    vy: number;
    /** Remaining seconds of homing (0 once spent); absent on straight (vertical / diagonal) bullets. */
    homingLeft?: number;
}

/** A warning mark: becomes a bullet with the same vx / vy when `t` runs out. */
export interface Warn {
    x: number;
    vx: number;
    vy: number;
    t: number;
    /** Becomes a homing bullet (only drawn above HOMING_START_METERS). */
    homing?: boolean;
}

export interface BulletField {
    bullets: Bullet[];
    warns: Warn[];
    /** Seconds until the next batch of warnings. */
    spawnTimer: number;
}

export function createBulletField(): BulletField {
    return { bullets: [], warns: [], spawnTimer: FIRST_SPAWN_DELAY };
}

/** One warning: x, kind, direction drawn from `rng` in that order; speed fixed by the height `m` now. */
export function createWarn(m: number, rng: () => number, stage: StageDef = FIRST_STAGE): Warn {
    const x = BULLET_X_MARGIN + rng() * (SCREEN_WIDTH - 2 * BULLET_X_MARGIN);
    const kind = rng();
    const sign = rng();
    const warn: Warn = { x, vx: pickBulletVx(m, kind, sign, stage), vy: bulletSpeed(m), t: WARN_TIME };
    // Only above the start height: lower heights keep the same three draws (and never see a homing bullet).
    const chance = homingChance(m);
    if (chance > 0 && rng() < chance) warn.homing = true;
    return warn;
}

/** Turns a homing bullet toward the player's centre by at most HOMING_TURN_RATE x `turn` (rad), keeping speed. */
function steerHoming(b: Bullet, player: Pick<Player, 'x' | 'y'>, turn: number): void {
    const speed = Math.hypot(b.vx, b.vy);
    const heading = Math.atan2(b.vx, b.vy);
    const wanted = Math.atan2(player.x - b.x, player.y - PLAYER_H / 2 - b.y);
    const diff = Math.atan2(Math.sin(wanted - heading), Math.cos(wanted - heading));
    const maxTurn = HOMING_TURN_RATE * turn;
    const next = heading + Math.max(-maxTurn, Math.min(maxTurn, diff));
    b.vx = speed * Math.sin(next);
    b.vy = speed * Math.cos(next);
}

/**
 * One frame of bullets, in the spec's order: (a) move the bullets that exist (homing ones turn toward the
 * player first) and remove any that hit a wall (stages 2 and 3), (b) tick the warnings that exist and turn
 * the expired ones into bullets (not moved this frame), (c) tick the spawn timer and add warnings (not
 * ticked this frame). Then drop bullets that left the view or sit inside a wall. `m` is the current height;
 * `player` is needed to steer homing bullets (none turn without it).
 */
export function stepBullets(
    field: BulletField,
    dt: number,
    viewTop: number,
    viewHeight: number,
    m: number,
    rng: () => number,
    stage: StageDef = FIRST_STAGE,
    player?: Pick<Player, 'x' | 'y'>,
    walls: readonly Wall[] = [],
): void {
    for (const b of field.bullets) {
        if (b.homingLeft !== undefined) {
            const turn = Math.min(dt, Math.max(0, b.homingLeft));
            if (turn > 0 && player) steerHoming(b, player, turn);
            b.homingLeft = Math.max(0, b.homingLeft - dt);
        }
        b.x += b.vx * dt;
        b.y += b.vy * dt;
    }
    for (let i = field.bullets.length - 1; i >= 0; i--) {
        const b = field.bullets[i];
        const fromX = b.x - b.vx * dt;
        const fromY = b.y - b.vy * dt;
        if (sweptCircleTouchesWalls(fromX, fromY, b.x, b.y, walls, BULLET_R)) field.bullets.splice(i, 1);
    }
    for (let i = field.warns.length - 1; i >= 0; i--) {
        const w = field.warns[i];
        w.t -= dt;
        if (w.t <= 0) {
            const bullet: Bullet = { x: w.x, y: viewTop - BULLET_R, vx: w.vx, vy: w.vy };
            if (w.homing) bullet.homingLeft = HOMING_TURN_SEC;
            field.bullets.push(bullet);
            field.warns.splice(i, 1);
        }
    }
    field.spawnTimer -= dt;
    if (field.spawnTimer <= 0) {
        for (let i = bulletsPerSpawn(m, stage); i > 0; i--) field.warns.push(createWarn(m, rng, stage));
        field.spawnTimer = spawnInterval(m, stage);
    }
    const bottom = viewTop + viewHeight + BULLET_OFFSCREEN;
    for (let i = field.bullets.length - 1; i >= 0; i--) {
        const b = field.bullets[i];
        const offscreen =
            b.y > bottom || b.x < -BULLET_OFFSCREEN || b.x > SCREEN_WIDTH + BULLET_OFFSCREEN;
        const inWall = sweptCircleTouchesWalls(b.x, b.y, b.x, b.y, walls, BULLET_R);
        if (offscreen || inWall) field.bullets.splice(i, 1);
    }
}

/** Circle (bullet) against the player's box: touching counts. */
export function bulletHitsPlayer(b: Bullet, player: Player): boolean {
    const left = player.x - PLAYER_W / 2;
    const right = player.x + PLAYER_W / 2;
    const top = player.y - PLAYER_H;
    const bottom = player.y;
    const dx = b.x - Math.max(left, Math.min(b.x, right));
    const dy = b.y - Math.max(top, Math.min(b.y, bottom));
    return dx * dx + dy * dy <= BULLET_R * BULLET_R;
}

/** Tilt of a warning from straight down, in radians (the world-space direction the bullet will fly). */
export function warnTilt(w: Pick<Warn, 'vx' | 'vy'>): number {
    return Math.atan2(w.vx, w.vy);
}

/** The three corners (screen coordinates) of a warning triangle pointing the way the bullet flies. */
export function warnTriangle(x: number, tilt: number): [number, number][] {
    const sin = Math.sin(tilt);
    const cos = Math.cos(tilt);
    // (side, forward) in the bullet's frame -> screen; forward is (sin, cos), side is (cos, -sin).
    const pt = (side: number, forward: number): [number, number] => [
        x + side * cos + forward * sin,
        WARN_Y - side * sin + forward * cos,
    ];
    return [pt(-WARN_HALF_W, -WARN_BACK), pt(WARN_HALF_W, -WARN_BACK), pt(0, WARN_TIP)];
}

/** The four corners (screen coordinates, from the top clockwise) of a homing bullet's warning diamond. */
export function homingDiamond(x: number): [number, number][] {
    return [
        [x, WARN_Y - WARN_HOMING_R],
        [x + WARN_HOMING_R, WARN_Y],
        [x, WARN_Y + WARN_HOMING_R],
        [x - WARN_HOMING_R, WARN_Y],
    ];
}
