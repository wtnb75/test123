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
    STOP_FROM_TOP,
    STOP_SPEED_MULT,
    STOP_TIME,
    type StageDef,
    WARN_BACK,
    WARN_HALF_W,
    WARN_HOMING_R,
    WARN_TIME,
    WARN_TIP,
    WARN_Y,
    WOBBLE_AMPLITUDE,
    WOBBLE_PERIOD,
} from '../params';
import { bulletSpeed, bulletsPerSpawn, homingChance, pickBulletVx, spawnInterval } from './difficulty';
import type { Player } from './physics';
import { FIRST_STAGE } from './stages';
import { sweptCircleTouchesWalls, type Wall } from './walls';

/** A wobbling bullet (docs/spec/bullet-motion.md): swings around `x0` by `age / WOBBLE_PERIOD` cycles. */
export interface Wobble {
    x0: number;
    /** Seconds since it became a bullet. */
    age: number;
}

export type StopPhase = 'to-stop' | 'stopped' | 'boosted';

/** A speed-changing bullet (docs/spec/bullet-motion.md): stops at the stop line, then falls faster. */
export interface StopState {
    phase: StopPhase;
    /** Seconds left at the stop (counted down while `stopped`). */
    left: number;
}

export interface Bullet {
    x: number;
    y: number;
    vx: number;
    vy: number;
    /** Remaining seconds of homing (0 once spent); absent on straight (vertical / diagonal) bullets. */
    homingLeft?: number;
    /** Present on a wobbling bullet. */
    wobble?: Wobble;
    /** Present on a speed-changing bullet. */
    stop?: StopState;
}

/** A warning mark: becomes a bullet with the same vx / vy when `t` runs out. */
export interface Warn {
    x: number;
    vx: number;
    vy: number;
    t: number;
    /** Becomes a homing bullet (only drawn above HOMING_START_METERS). */
    homing?: boolean;
    /** Becomes a wobbling bullet (only on stages with a wobble share). */
    wobble?: boolean;
    /** Becomes a speed-changing bullet (only on stages with a stop share). */
    stop?: boolean;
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

/**
 * One warning: x, kind, direction drawn from `rng` in that order; speed fixed by the height `m` now.
 * Above HOMING_START_METERS one more draw decides a homing bullet. On stages with a wobble or stop share
 * one more draw (straight, non-homing warnings only) picks the bullet's motion kind.
 */
export function createWarn(m: number, rng: () => number, stage: StageDef = FIRST_STAGE): Warn {
    const x = BULLET_X_MARGIN + rng() * (SCREEN_WIDTH - 2 * BULLET_X_MARGIN);
    const kind = rng();
    const sign = rng();
    const warn: Warn = { x, vx: pickBulletVx(m, kind, sign, stage), vy: bulletSpeed(m), t: WARN_TIME };
    // Only above the start height: lower heights keep the same three draws (and never see a homing bullet).
    const chance = homingChance(m);
    if (chance > 0 && rng() < chance) warn.homing = true;
    const wobbleShare = stage.wobbleChance;
    const stopShare = stage.stopChance;
    if (!warn.homing && warn.vx === 0 && wobbleShare + stopShare > 0) {
        const r = rng();
        if (r < wobbleShare) {
            // Only where the whole swing stays on screen; otherwise it stays a straight bullet.
            if (x >= WOBBLE_AMPLITUDE && x <= SCREEN_WIDTH - WOBBLE_AMPLITUDE) warn.wobble = true;
        } else if (r < wobbleShare + stopShare) {
            warn.stop = true;
        }
    }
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

/** One frame of a wobbling bullet: swing about x0 by age, falling straight down. */
function stepWobble(b: Bullet, dt: number): void {
    if (dt <= 0) return;
    const w = b.wobble!;
    w.age += dt;
    b.x = w.x0 + WOBBLE_AMPLITUDE * Math.sin((2 * Math.PI * w.age) / WOBBLE_PERIOD);
    b.y += b.vy * dt;
}

/**
 * One frame of a speed-changing bullet: walk to the stop line (35% down the view), hold there for
 * STOP_TIME at the original speed, then fall at STOP_SPEED_MULT times that speed.
 */
function stepStop(b: Bullet, dt: number, viewTop: number, viewHeight: number): void {
    if (dt <= 0) return;
    const stop = b.stop!;
    if (stop.phase === 'to-stop') {
        const stopY = viewTop + viewHeight * STOP_FROM_TOP;
        const nextY = b.y + b.vy * dt;
        if (nextY >= stopY) {
            if (b.y < stopY) b.y = stopY;
            stop.phase = 'stopped';
            stop.left = STOP_TIME;
            return;
        }
        b.y = nextY;
        return;
    }
    if (stop.phase === 'stopped') {
        const wait = Math.min(dt, stop.left);
        stop.left -= wait;
        if (stop.left > 0) return;
        stop.phase = 'boosted';
        b.vy *= STOP_SPEED_MULT;
        b.y += b.vy * (dt - wait);
        return;
    }
    b.y += b.vy * dt;
}

/**
 * One frame of bullets, in the spec's order: (a) move the bullets that exist (homing ones turn toward the
 * player first; wobbling ones swing; speed-changing ones stop then speed up) and remove any that hit a wall
 * (stages 2 and 3), (b) tick the warnings that exist and turn the expired ones into bullets (not moved this
 * frame), (c) tick the spawn timer and add warnings (not ticked this frame). Then drop bullets that left the
 * view or sit inside a wall. `m` is the current height; `player` is needed to steer homing bullets (none
 * turn without it).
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
    for (let i = field.bullets.length - 1; i >= 0; i--) {
        const b = field.bullets[i];
        const fromX = b.x;
        const fromY = b.y;
        if (b.homingLeft !== undefined) {
            const turn = Math.min(dt, Math.max(0, b.homingLeft));
            if (turn > 0 && player) steerHoming(b, player, turn);
            b.homingLeft = Math.max(0, b.homingLeft - dt);
        }
        if (b.wobble) stepWobble(b, dt);
        else if (b.stop) stepStop(b, dt, viewTop, viewHeight);
        else {
            b.x += b.vx * dt;
            b.y += b.vy * dt;
        }
        if (sweptCircleTouchesWalls(fromX, fromY, b.x, b.y, walls, BULLET_R)) field.bullets.splice(i, 1);
    }
    for (let i = field.warns.length - 1; i >= 0; i--) {
        const w = field.warns[i];
        w.t -= dt;
        if (w.t <= 0) {
            const bullet: Bullet = { x: w.x, y: viewTop - BULLET_R, vx: w.vx, vy: w.vy };
            if (w.homing) bullet.homingLeft = HOMING_TURN_SEC;
            if (w.wobble) bullet.wobble = { x0: w.x, age: 0 };
            if (w.stop) bullet.stop = { phase: 'to-stop', left: 0 };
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
